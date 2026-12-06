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

revoke all on function public.book_narration_admit_job(jsonb), public.book_narration_capacity(uuid)
  from public, anon, authenticated;
grant execute on function public.book_narration_admit_job(jsonb), public.book_narration_capacity(uuid)
  to service_role;
