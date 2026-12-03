-- Voice catalog, per-book price quotes and prepaid audio credit (REQ-027 phase 1).
-- Additive: touches only book_* and narration objects. Seeds never overwrite owner edits.

create table if not exists public.narration_engines (
  id text primary key,
  label text not null,
  runner text not null,
  model text not null,
  voices jsonb not null default '[]'::jsonb,
  usd_per_10k_chars numeric(10, 4) not null check (usd_per_10k_chars >= 0),
  enabled boolean not null default false,
  text_destination text not null default '',
  licence text not null default ''
);
alter table public.narration_engines enable row level security;
revoke all on public.narration_engines from public, anon, authenticated;
grant select, insert, update, delete on public.narration_engines to service_role;

insert into public.narration_engines (id, label, runner, model, voices, usd_per_10k_chars, enabled, text_destination, licence) values
  ('qwen', 'Qwen3-TTS', 'modal', 'Qwen/Qwen3-TTS-12Hz-1.7B-Base',
    '[{"id":"stoic-calm","label":"Stoic Calm"},{"id":"warm-storyteller","label":"Warm Storyteller"},{"id":"modern-conversational","label":"Modern Conversational"},{"id":"academic-crisp","label":"Academic Crisp"},{"id":"british-editorial","label":"British Editorial"}]',
    0.35, true, 'Modal', 'Apache-2.0'),
  ('qwen-audio-plus', 'Qwen-Audio 3.1 Plus', 'alibaba', 'qwen-audio-3.1-tts-plus',
    '[{"id":"stoic-calm","label":"Stoic Calm"},{"id":"warm-storyteller","label":"Warm Storyteller"},{"id":"modern-conversational","label":"Modern Conversational"},{"id":"academic-crisp","label":"Academic Crisp"},{"id":"british-editorial","label":"British Editorial"}]',
    0.30, false, 'Alibaba Cloud (Singapore); Modal if that fails', 'Alibaba Cloud Model Studio terms'),
  ('chatterbox', 'Chatterbox', 'colab', 'chatterbox', '[]', 0, false, 'Colab', 'MIT'),
  ('kokoro', 'Kokoro', 'colab', 'kokoro', '[]', 0, false, 'Colab', 'Apache-2.0')
on conflict (id) do nothing;

-- Engines now come from the catalog instead of a fixed list.
alter table public.book_narration_jobs drop constraint if exists book_narration_jobs_engine_check;
do $$ begin
  if not exists (select 1 from pg_constraint
      where conname = 'book_narration_jobs_engine_fkey' and conrelid = 'public.book_narration_jobs'::regclass) then
    alter table public.book_narration_jobs add constraint book_narration_jobs_engine_fkey
      foreign key (engine) references public.narration_engines(id);
  end if;
end $$;

-- Defaults keep inserts from older API versions working.
alter table public.book_narration_jobs
  add column if not exists char_count integer not null default 0 check (char_count >= 0),
  add column if not exists quoted_usd numeric(12, 4) not null default 0 check (quoted_usd >= 0),
  add column if not exists charged_usd numeric(12, 4) not null default 0 check (charged_usd >= 0),
  add column if not exists engine_used text references public.narration_engines(id),
  add column if not exists compute_seconds numeric(12, 3) check (compute_seconds between 0 and 1000000);

-- Append-only: the service role may read and insert, never update or delete.
create table if not exists public.book_credit_ledger (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.book_reader_accounts(id) on delete cascade,
  amount_usd numeric(12, 4) not null check (amount_usd <> 0),
  job_id uuid,
  reason text not null check (reason in ('grant', 'debit', 'refund')),
  created_at timestamptz not null default now(),
  check ((reason = 'grant') = (job_id is null)),
  check (reason <> 'debit' or amount_usd < 0),
  check (reason <> 'refund' or amount_usd > 0)
);
create index if not exists book_credit_ledger_account_idx on public.book_credit_ledger (account_id);
create unique index if not exists book_credit_ledger_job_once_idx
  on public.book_credit_ledger (job_id, reason) where reason in ('debit', 'refund');
alter table public.book_credit_ledger enable row level security;
revoke all on public.book_credit_ledger from public, anon, authenticated, service_role;
grant select, insert on public.book_credit_ledger to service_role;

create or replace function public.book_credit_balance(p_account uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount_usd), 0) from public.book_credit_ledger where account_id = p_account;
$$;

-- Returns the new balance, or null when the account is unknown, the amount is invalid
-- or the balance would go below zero. Shares the admission lock so debits cannot race it.
create or replace function public.book_credit_adjust(p_account uuid, p_amount numeric)
returns numeric language plpgsql security definer set search_path = '' as $$
declare v_balance numeric;
begin
  if p_amount is null or p_amount = 0 or abs(p_amount) > 1000 or p_amount <> round(p_amount, 4) then return null; end if;
  perform pg_advisory_xact_lock(4823061203);
  if not exists (select 1 from public.book_reader_accounts where id = p_account) then return null; end if;
  v_balance := public.book_credit_balance(p_account) + p_amount;
  if v_balance < 0 then return null; end if;
  insert into public.book_credit_ledger (account_id, amount_usd, reason) values (p_account, p_amount, 'grant');
  return v_balance;
end; $$;

create or replace function public.book_narration_admit_job(p_job jsonb)
returns text language plpgsql security definer set search_path = '' as $$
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
end; $$;

-- Covers both worker updates and the sweep: a failed job refunds its debit exactly once
-- and can never become active again.
create or replace function public.book_narration_refund()
returns trigger language plpgsql security definer set search_path = '' as $$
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
end; $$;
drop trigger if exists book_narration_jobs_refund on public.book_narration_jobs;
create trigger book_narration_jobs_refund before update of status on public.book_narration_jobs
  for each row when (old.status is distinct from new.status) execute function public.book_narration_refund();

revoke all on function public.book_credit_balance(uuid), public.book_credit_adjust(uuid, numeric),
  public.book_narration_admit_job(jsonb), public.book_narration_refund() from public, anon, authenticated;
grant execute on function public.book_credit_balance(uuid), public.book_credit_adjust(uuid, numeric),
  public.book_narration_admit_job(jsonb) to service_role;
