alter table public.book_reader_accounts
  add column supabase_user_id uuid unique,
  add column email text,
  alter column password_hash drop not null;

create index book_reader_accounts_supabase_user_id_idx on public.book_reader_accounts (supabase_user_id);
