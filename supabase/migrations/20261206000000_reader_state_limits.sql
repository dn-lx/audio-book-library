-- One account may hold 3,000 saved items and 4 MB of values. Account creation is
-- open and this database is shared, so a single account must not be able to fill it.
-- Deleting and shrinking always succeed, including for an account already over a limit.
create or replace function public.book_reader_write_state(p_account uuid,p_key text,p_value jsonb,p_revision integer)
returns integer language plpgsql security invoker set search_path = '' as $$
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
end; $$;
-- CREATE OR REPLACE preserves privileges; restate the intended contract.
revoke all on function public.book_reader_write_state(uuid,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.book_reader_write_state(uuid,text,jsonb,integer) to service_role;
