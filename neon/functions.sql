-- Database functions and trigger of the reader API, copied from the Supabase catalog.
-- Only the server (database owner) calls them. Safe to run again.
CREATE OR REPLACE FUNCTION public.book_credit_adjust(p_account uuid, p_amount numeric)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_balance numeric;
begin
  if p_amount is null or p_amount = 0 or abs(p_amount) > 1000 or p_amount <> round(p_amount, 4) then return null; end if;
  perform pg_advisory_xact_lock(4823061203);
  if not exists (select 1 from public.book_reader_accounts where id = p_account) then return null; end if;
  v_balance := public.book_credit_balance(p_account) + p_amount;
  if v_balance < 0 then return null; end if;
  insert into public.book_credit_ledger (account_id, amount_usd, reason) values (p_account, p_amount, 'grant');
  return v_balance;
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_credit_balance(p_account uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(sum(amount_usd), 0) from public.book_credit_ledger where account_id = p_account;
$function$
;
CREATE OR REPLACE FUNCTION public.book_narration_admit_job(p_job jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_account uuid := (p_job->>'account_id')::uuid;
  v_role text; v_active boolean; v_supabase uuid; v_email text;
  v_admin boolean; v_total integer; v_readers integer;
  v_engine public.narration_engines%rowtype;
  v_chars integer := (p_job->>'char_count')::integer;
  v_accepted numeric := (p_job->>'accepted_usd')::numeric;
  v_quote numeric; v_charge numeric;
begin
  -- Fixed key serialises admission so concurrent requests cannot exceed the limits or overspend credit.
  perform pg_advisory_xact_lock(4823061203);
  perform public.book_narration_sweep();
  select role, active, supabase_user_id, email into v_role, v_active, v_supabase, v_email
    from public.book_reader_accounts where id = v_account;
  if not found or v_active is distinct from true then return 'inactive'; end if;
  v_admin := coalesce(v_role = 'admin', false);
  if not v_admin and (v_supabase is null or nullif(btrim(v_email), '') is null) then return 'unverified'; end if;
  select * into v_engine from public.narration_engines where id = p_job->>'engine';
  if not found or v_engine.enabled is distinct from true or (p_job->>'voice_preset' is not null
      and not exists (select 1 from jsonb_array_elements(v_engine.voices) v where v->>'id' = p_job->>'voice_preset')) then
    return 'bad_engine';
  end if;
  if v_chars is null or v_chars < 0 then return 'invalid'; end if;
  if exists (select 1 from public.book_narration_jobs
      where account_id = v_account and status in ('queued', 'synthesizing', 'aligning', 'packaging')) then
    return 'active_limit';
  end if;
  if not v_admin and exists (select 1 from public.book_narration_jobs
      where account_id = v_account and created_at > now() - interval '24 hours'
      having count(*) filter (where status <> 'failed') >= 3 or count(*) >= 6) then
    return 'daily_limit';
  end if;
  select count(*), count(*) filter (where a.role is distinct from 'admin') into v_total, v_readers
    from public.book_narration_jobs j left join public.book_reader_accounts a on a.id = j.account_id
    where j.status in ('queued', 'synthesizing', 'aligning', 'packaging');
  if v_total >= 10 or (not v_admin and v_readers >= 9) then return 'busy'; end if;
  -- Same rounding as quoteUsd in packages/core: up to the next 0.0001 USD.
  v_quote := round(ceil(v_chars * v_engine.usd_per_10k_chars) / 10000, 4);
  v_charge := case when v_admin then 0 else v_quote end;
  if not v_admin and (v_accepted is null or v_accepted < v_quote) then return 'price_changed'; end if;
  if not v_admin and public.book_credit_balance(v_account) < v_quote then return 'insufficient_credit'; end if;
  insert into public.book_narration_jobs
    (id, account_id, book_id, title, author, engine, voice_preset, source_json, status, progress_pct, current_chapter,
     char_count, quoted_usd, charged_usd, created_at, updated_at)
  values ((p_job->>'id')::uuid, v_account, p_job->>'book_id', p_job->>'title', coalesce(p_job->>'author', ''),
    v_engine.id, p_job->>'voice_preset', p_job->'source_json', 'queued', 0, '', v_chars, v_quote, v_charge, now(), now());
  if v_charge > 0 then
    insert into public.book_credit_ledger (account_id, amount_usd, job_id, reason)
      values (v_account, -v_charge, (p_job->>'id')::uuid, 'debit');
  end if;
  return 'created';
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_narration_capacity(p_account uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_admin boolean; v_total integer; v_readers integer;
begin
  select role = 'admin' into v_admin from public.book_reader_accounts where id = p_account;
  select count(*), count(*) filter (where a.role is distinct from 'admin') into v_total, v_readers
    from public.book_narration_jobs j left join public.book_reader_accounts a on a.id = j.account_id
    where j.status in ('queued', 'synthesizing', 'aligning', 'packaging');
  if v_admin is true then
    return jsonb_build_object('limit', 10, 'free', greatest(0, 10 - v_total));
  end if;
  return jsonb_build_object('limit', 9, 'free', greatest(0, least(10 - v_total, 9 - v_readers)));
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_narration_refund()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if old.status = 'failed' then raise exception 'A failed narration job cannot be reopened.'; end if;
  if new.status = 'failed' then
    insert into public.book_credit_ledger (account_id, amount_usd, job_id, reason)
      select d.account_id, -d.amount_usd, d.job_id, 'refund' from public.book_credit_ledger d
        where d.job_id = new.id and d.reason = 'debit'
      on conflict do nothing;
    new.charged_usd := 0;
  end if;
  return new;
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_narration_sweep()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.book_narration_jobs
    set status = 'failed', error = 'The audio generator stopped responding. Please try again.', updated_at = now()
    where status in ('synthesizing', 'aligning', 'packaging') and updated_at < now() - interval '10 minutes';
  update public.book_narration_jobs
    set status = 'failed', error = 'No audio generator picked this book up. Please try again.', updated_at = now()
    where status = 'queued' and created_at < now() - interval '30 minutes';
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_reader_claim_invite(p_hash text, p_username text, p_name text, p_password text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare invite_role text; new_id uuid;
begin
  update public.book_reader_invites set used_at=now()
    where token_hash=p_hash and used_at is null and expires_at>now()
    returning role into invite_role;
  if invite_role is null then return null; end if;
  insert into public.book_reader_accounts(username,display_name,password_hash,role)
    values(p_username,p_name,p_password,invite_role) returning id into new_id;
  return new_id;
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_reader_consume_attempt(p_key text, p_limit integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n integer;
begin
  delete from public.book_reader_rate_limits where key in (select key from public.book_reader_rate_limits where window_start<now()-interval '1 day' order by window_start limit 500);
  delete from public.book_reader_sessions where token_hash in (select token_hash from public.book_reader_sessions where expires_at<now() order by expires_at limit 500);
  delete from public.book_reader_invites where token_hash in (select token_hash from public.book_reader_invites where expires_at<now()-interval '7 days' order by expires_at limit 500);
  insert into public.book_reader_rate_limits as r(key,hits,window_start) values(p_key,1,now())
  on conflict(key) do update set
    hits=case when r.window_start<now()-interval '15 minutes' then 1 else r.hits+1 end,
    window_start=case when r.window_start<now()-interval '15 minutes' then now() else r.window_start end
  returning hits into n;
  return n<=p_limit;
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_reader_issue_session(p_account uuid, p_hash text, p_expires timestamp with time zone, p_version integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare current_version integer; enabled boolean;
begin
  select session_version,active into current_version,enabled from public.book_reader_accounts where id=p_account for update;
  if enabled is distinct from true or current_version<>p_version then return false; end if;
  insert into public.book_reader_sessions(token_hash,account_id,expires_at,session_version) values(p_hash,p_account,p_expires,p_version);
  return true;
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_reader_set_access(p_account uuid, p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  update public.book_reader_accounts set active=p_active,session_version=session_version+1 where id=p_account;
  delete from public.book_reader_sessions where account_id=p_account;
end; $function$
;
CREATE OR REPLACE FUNCTION public.book_reader_shared_begin(p_id text, p_owner uuid, p_package jsonb, p_files jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare existing public.book_reader_shared_books; total bigint;
begin
  perform pg_advisory_xact_lock(hashtext('pagechime-shared-library'));
  if not exists(select 1 from public.book_reader_accounts where id=p_owner and active and role='admin') then return false; end if;
  select * into existing from public.book_reader_shared_books where id=p_id;
  if found then return existing.owner_id=p_owner and existing.package=p_package and existing.files=p_files; end if;
  if (select count(*) from public.book_reader_shared_books where owner_id=p_owner and status='draft') >= 3 then return false; end if;
  select sum((f->>'size')::bigint) into total from jsonb_array_elements(p_files) f;
  if total is null or total<1 or total + coalesce((select sum(reserved_bytes) from public.book_reader_shared_books),0)>419430400 then return false; end if;
  insert into public.book_reader_shared_books(id,owner_id,package,files,reserved_bytes) values(p_id,p_owner,p_package,p_files,total);
  return true;
end $function$
;
CREATE OR REPLACE FUNCTION public.book_reader_shared_publish(p_id text, p_owner uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  update public.book_reader_shared_books b set status='published',published_at=now()
  where id=p_id and owner_id=p_owner and status='draft'
    and exists(select 1 from public.book_reader_accounts where id=p_owner and active and role='admin')
    and not exists(select 1 from jsonb_array_elements(b.files) f where b.verified->>(f->>'key') is distinct from f->>'sha256');
  return found;
end $function$
;
CREATE OR REPLACE FUNCTION public.book_reader_shared_verify(p_id text, p_owner uuid, p_key text, p_hash text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  update public.book_reader_shared_books b set verified=jsonb_set(verified,array[p_key],to_jsonb(p_hash),true)
  where id=p_id and owner_id=p_owner and status='draft'
    and exists(select 1 from public.book_reader_accounts where id=p_owner and active and role='admin')
    and exists(select 1 from jsonb_array_elements(b.files) f where f->>'key'=p_key and f->>'sha256'=p_hash);
  return found;
end $function$
;
CREATE OR REPLACE FUNCTION public.book_reader_write_state(p_account uuid, p_key text, p_value jsonb, p_revision integer)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare new_revision integer; held integer; used bigint; previous integer; added integer;
begin
  -- Serialize one account's writes so parallel requests cannot pass the limits together.
  perform 1 from public.book_reader_accounts where id=p_account for no key update;
  added := coalesce(octet_length(p_value::text),0);
  select count(*), coalesce(sum(octet_length(value::text)),0),
         coalesce(max(octet_length(value::text)) filter (where key=p_key),0)
    into held, used, previous
    from public.book_reader_state where account_id=p_account;
  if p_revision=0 then
    if exists(select 1 from public.book_reader_state where account_id=p_account and key=p_key) then return null; end if;
    if held>=3000 or used+added>4194304 then raise exception 'Reader storage limit' using errcode='BR001'; end if;
    insert into public.book_reader_state(account_id,key,value) values(p_account,p_key,p_value)
    on conflict do nothing returning revision into new_revision;
  else
    if added>previous and used-previous+added>4194304
       and exists(select 1 from public.book_reader_state where account_id=p_account and key=p_key and revision=p_revision)
    then raise exception 'Reader storage limit' using errcode='BR001'; end if;
    update public.book_reader_state set value=p_value,revision=revision+1,updated_at=now()
      where account_id=p_account and key=p_key and revision=p_revision
      returning revision into new_revision;
  end if;
  return new_revision;
end; $function$
;
DROP TRIGGER IF EXISTS book_narration_jobs_refund ON public.book_narration_jobs;
CREATE TRIGGER book_narration_jobs_refund BEFORE UPDATE OF status ON public.book_narration_jobs FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.book_narration_refund();

-- Newer rules from supabase/migrations/20261207000000_parallel_narration_jobs.sql (without the Supabase role grants).
update public.narration_engines
  set enabled = true, text_destination = 'Alibaba Cloud (Singapore); Modal fallback'
  where id = 'qwen-audio-plus';

create or replace function public.book_narration_admit_job(p_job jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_account uuid := (p_job->>'account_id')::uuid;
  v_role text; v_active boolean; v_supabase uuid; v_email text;
  v_admin boolean; v_total integer; v_readers integer; v_own_active integer;
  v_engine public.narration_engines%rowtype;
  v_chars integer := (p_job->>'char_count')::integer;
  v_accepted numeric := (p_job->>'accepted_usd')::numeric;
  v_quote numeric; v_charge numeric;
begin
  -- Fixed key serialises admission so concurrent requests cannot exceed the limits or overspend credit.
  perform pg_advisory_xact_lock(4823061203);
  perform public.book_narration_sweep();
  select role, active, supabase_user_id, email into v_role, v_active, v_supabase, v_email
    from public.book_reader_accounts where id = v_account;
  if not found or v_active is distinct from true then return 'inactive'; end if;
  v_admin := coalesce(v_role = 'admin', false);
  if not v_admin and (v_supabase is null or nullif(btrim(v_email), '') is null) then return 'unverified'; end if;
  select * into v_engine from public.narration_engines where id = p_job->>'engine';
  if not found or v_engine.enabled is distinct from true or (p_job->>'voice_preset' is not null
      and not exists (select 1 from jsonb_array_elements(v_engine.voices) v where v->>'id' = p_job->>'voice_preset')) then
    return 'bad_engine';
  end if;
  if v_chars is null or v_chars < 0 then return 'invalid'; end if;
  if exists (select 1 from public.book_narration_jobs
      where account_id = v_account and book_id = p_job->>'book_id'
        and coalesce(voice_preset, '') = coalesce(p_job->>'voice_preset', '')
        and status in ('queued', 'synthesizing', 'aligning', 'packaging')) then
    return 'duplicate_job';
  end if;
  select count(*) into v_own_active from public.book_narration_jobs
    where account_id = v_account and status in ('queued', 'synthesizing', 'aligning', 'packaging');
  if not v_admin and v_own_active >= 5 then return 'active_limit'; end if;
  if not v_admin and exists (select 1 from public.book_narration_jobs
      where account_id = v_account and created_at > now() - interval '24 hours'
      having count(*) filter (where status <> 'failed') >= 10 or count(*) >= 15) then
    return 'daily_limit';
  end if;
  select count(*), count(*) filter (where a.role is distinct from 'admin') into v_total, v_readers
    from public.book_narration_jobs j left join public.book_reader_accounts a on a.id = j.account_id
    where j.status in ('queued', 'synthesizing', 'aligning', 'packaging');
  if v_total >= 50 or (not v_admin and v_readers >= 45) then return 'busy'; end if;
  -- Same rounding as quoteUsd in packages/core: up to the next 0.0001 USD.
  v_quote := round(ceil(v_chars * v_engine.usd_per_10k_chars) / 10000, 4);
  v_charge := case when v_admin then 0 else v_quote end;
  if not v_admin and (v_accepted is null or v_accepted < v_quote) then return 'price_changed'; end if;
  if not v_admin and public.book_credit_balance(v_account) < v_quote then return 'insufficient_credit'; end if;
  insert into public.book_narration_jobs
    (id, account_id, book_id, title, author, engine, voice_preset, source_json, status, progress_pct, current_chapter,
     char_count, quoted_usd, charged_usd, created_at, updated_at)
  values ((p_job->>'id')::uuid, v_account, p_job->>'book_id', p_job->>'title', coalesce(p_job->>'author', ''),
    v_engine.id, p_job->>'voice_preset', p_job->'source_json', 'queued', 0, '', v_chars, v_quote, v_charge, now(), now());
  if v_charge > 0 then
    insert into public.book_credit_ledger (account_id, amount_usd, job_id, reason)
      values (v_account, -v_charge, (p_job->>'id')::uuid, 'debit');
  end if;
  return 'created';
end; $$;

create or replace function public.book_narration_capacity(p_account uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_admin boolean; v_total integer; v_readers integer;
begin
  select role = 'admin' into v_admin from public.book_reader_accounts where id = p_account;
  select count(*), count(*) filter (where a.role is distinct from 'admin') into v_total, v_readers
    from public.book_narration_jobs j left join public.book_reader_accounts a on a.id = j.account_id
    where j.status in ('queued', 'synthesizing', 'aligning', 'packaging');
  if v_admin is true then
    return jsonb_build_object('limit', 50, 'free', greatest(0, 50 - v_total));
  end if;
  return jsonb_build_object('limit', 45, 'free', greatest(0, least(50 - v_total, 45 - v_readers)));
end; $$;
