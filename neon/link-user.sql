-- Connects an existing reader account (library, role, credit) to its new Neon login.
-- Run after signing up on the test site with the same email: psql ... -v email=you@example.com -f neon/link-user.sql
begin;
create temporary table link on commit drop as
select
  (select id from neon_auth."user" where lower(email) = lower(:'email')) as login,
  (select id from public.book_reader_accounts where lower(email) = lower(:'email') order by created_at, id limit 1) as account;
-- The sign-up may have created a second, empty reader account: release the login from it.
update public.book_reader_accounts a set supabase_user_id = null
  from link where link.login is not null and link.account is not null
  and a.supabase_user_id = link.login and a.id <> link.account;
update public.book_reader_accounts a set supabase_user_id = link.login
  from link where link.login is not null and a.id = link.account;
select login is not null as login_found, account is not null as account_found from link;
commit;
