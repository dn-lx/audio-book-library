-- Narration admission limits: 10 active jobs in total (1 held for administrators),
-- one active job per account, daily quotas for readers and automatic release of stuck jobs.
-- Existing indexes (account_id, created_at) and (status, created_at) cover these queries.

create or replace function public.book_narration_sweep()
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.book_narration_jobs
    set status = 'failed', error = 'The audio generator stopped responding. Please try again.', updated_at = now()
    where status in ('synthesizing', 'aligning', 'packaging') and updated_at < now() - interval '10 minutes';
  update public.book_narration_jobs
    set status = 'failed', error = 'No audio generator picked this book up. Please try again.', updated_at = now()
    where status = 'queued' and created_at < now() - interval '30 minutes';
end; $$;

create or replace function public.book_narration_admit_job(p_job jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_account uuid := (p_job->>'account_id')::uuid;
  v_role text; v_active boolean; v_supabase uuid; v_email text;
  v_admin boolean; v_total integer; v_readers integer;
begin
  -- Fixed key serialises admission so concurrent requests cannot exceed the limits.
  perform pg_advisory_xact_lock(4823061203);
  perform public.book_narration_sweep();
  select role, active, supabase_user_id, email into v_role, v_active, v_supabase, v_email
    from public.book_reader_accounts where id = v_account;
  if not found or v_active is distinct from true then return 'inactive'; end if;
  v_admin := coalesce(v_role = 'admin', false);
  if not v_admin and (v_supabase is null or nullif(btrim(v_email), '') is null) then return 'unverified'; end if;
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
  insert into public.book_narration_jobs
    (id, account_id, book_id, title, author, engine, voice_preset, source_json, status, progress_pct, current_chapter, created_at, updated_at)
  values ((p_job->>'id')::uuid, v_account, p_job->>'book_id', p_job->>'title', coalesce(p_job->>'author', ''),
    p_job->>'engine', p_job->>'voice_preset', p_job->'source_json', 'queued', 0, '', now(), now());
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
    return jsonb_build_object('limit', 10, 'free', greatest(0, 10 - v_total));
  end if;
  return jsonb_build_object('limit', 9, 'free', greatest(0, least(10 - v_total, 9 - v_readers)));
end; $$;

revoke all on function public.book_narration_sweep(), public.book_narration_admit_job(jsonb), public.book_narration_capacity(uuid) from public, anon, authenticated;
grant execute on function public.book_narration_sweep(), public.book_narration_admit_job(jsonb), public.book_narration_capacity(uuid) to service_role;
