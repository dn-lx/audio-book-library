create table if not exists public.book_narration_jobs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.book_reader_accounts(id) on delete cascade,
  book_id text not null,
  title text not null,
  author text not null default '',
  engine text not null check (engine in ('chatterbox', 'qwen', 'kokoro')),
  voice_preset text,
  source_json jsonb not null,
  status text not null default 'queued' check (status in ('queued', 'synthesizing', 'aligning', 'packaging', 'ready', 'failed')),
  progress_pct integer not null default 0 check (progress_pct between 0 and 100),
  current_chapter text not null default '',
  result_zip_path text,
  worker_kind text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists book_narration_jobs_account_idx
  on public.book_narration_jobs (account_id, created_at desc);

create index if not exists book_narration_jobs_status_idx
  on public.book_narration_jobs (status, created_at asc);

alter table public.book_narration_jobs enable row level security;
revoke all on public.book_narration_jobs from public, anon, authenticated;
grant select, insert, update, delete on public.book_narration_jobs to service_role;

insert into storage.buckets (id, name, public)
values ('pagechime-narration-results', 'pagechime-narration-results', false)
on conflict (id) do nothing;
