begin;
-- Internal funds are not sales, purchases, expenses or external funding.
create schema if not exists fund_transfer_private;
revoke all on schema fund_transfer_private from public, anon, authenticated;
grant usage on schema fund_transfer_private to authenticated;

create table public.fund_transfers (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 request_id uuid not null,
 from_type text not null check (from_type in ('cash','bank')),
 from_cash_id uuid references public.cash_accounts(id),
 from_bank_id uuid references public.bank_accounts(id),
 to_type text not null check (to_type in ('cash','bank')),
 to_cash_id uuid references public.cash_accounts(id),
 to_bank_id uuid references public.bank_accounts(id),
 amount numeric(18,2) not null check(amount>0),
 reference text not null check(length(trim(reference)) between 1 and 120),
 description text not null check(length(trim(description)) between 1 and 500),
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 reversal_of uuid unique references public.fund_transfers(id),
 unique(organization_id,request_id),
 check ((from_type='cash' and from_cash_id is not null and from_bank_id is null) or
        (from_type='bank' and from_bank_id is not null and from_cash_id is null)),
 check ((to_type='cash' and to_cash_id is not null and to_bank_id is null) or
        (to_type='bank' and to_bank_id is not null and to_cash_id is null)),
 check (from_type='bank' or to_type='bank'),
 check (from_type<>to_type or from_bank_id<>to_bank_id)
);
create index fund_transfers_org_history on public.fund_transfers(organization_id,created_at desc,id);
alter table public.fund_transfers enable row level security;
revoke all on public.fund_transfers from public,anon,authenticated;
grant select on public.fund_transfers to authenticated;
create function fund_transfer_private.cash_visible(p_cash uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select p_cash is null or exists (
   select 1 from public.cash_accounts a join public.profiles p on p.organization_id=a.organization_id
   where a.id=p_cash and p.id=auth.uid() and p.is_active
   and (a.kind='admin_main' or (a.kind='center' and (p.role='super_admin' or exists(
     select 1 from public.user_center_access u where u.user_id=p.id and u.center_id=a.center_id))))
 )
$$;
revoke all on function fund_transfer_private.cash_visible(uuid) from public,anon,authenticated;
grant execute on function fund_transfer_private.cash_visible(uuid) to authenticated;
create policy fund_transfers_read on public.fund_transfers for select to authenticated using (
 organization_id=(public.current_profile()).organization_id and public.is_admin()
 and public.business_table_access('cash_accounts','{}'::jsonb,false)
 and public.business_table_access('bank_book_entries','{}'::jsonb,false)
 and fund_transfer_private.cash_visible(from_cash_id) and fund_transfer_private.cash_visible(to_cash_id)
);
create trigger fund_transfers_immutable before update or delete on public.fund_transfers
 for each row execute function public.bank_book_reject_mutation();

-- Preserve 078 cheque mappings. A transfer gets a separate control classification.
alter table public.bank_book_contra_entries drop constraint bank_book_contra_entries_control_account_check;
alter table public.bank_book_contra_entries add constraint bank_book_contra_entries_control_account_check
 check(control_account in ('funding_control','purchase_payment_control','sales_receipt_control','fund_transfer_control'));
create or replace function public.bank_book_post_contra() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.bank_book_contra_entries(bank_entry_id,organization_id,control_account,direction,amount)
 values(new.id,new.organization_id,case when new.source_table in ('fund_transfer:from','fund_transfer:to') then 'fund_transfer_control'
 when new.source_table='bank_fundings' then 'funding_control'
 when new.source_table='payments' or new.source_table like 'cheque:purchase:%' or new.source_table like 'cheque:expense:%' then 'purchase_payment_control'
 else 'sales_receipt_control' end,case when new.direction='debit' then 'credit' else 'debit' end,new.amount);
 return new;
end $$;

-- All bank writers serialize on the same lock, including existing payments and cheque clearing.
create function fund_transfer_private.lock_bank_posting() returns trigger language plpgsql set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.bank_account_id::text, 791));
 return new;
end $$;
revoke all on function fund_transfer_private.lock_bank_posting() from public,anon,authenticated;
create trigger bank_book_transfer_lock before insert on public.bank_book_entries
 for each row execute function fund_transfer_private.lock_bank_posting();

create function fund_transfer_private.post_transfer(
 p_from_type text,p_from uuid,p_to_type text,p_to uuid,p_amount numeric,
 p_reference text,p_description text,p_request uuid,p_reversal uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor public.profiles; orig public.fund_transfers; existing public.fund_transfers;
 cash_acc public.cash_accounts; bank_acc public.bank_accounts;
 cash_id uuid; cash_center uuid; locked_bank uuid; clearing uuid; transfer_id uuid;
 available numeric; posted_at timestamptz; debit_id uuid; credit_id uuid;
begin
 perform public.assert_business_operation('cash');
 perform public.assert_business_operation('bank');
 actor:=public.current_profile();
 if auth.uid() is null or not public.is_admin() or not public.has_permission('cash') then raise exception 'Fund transfer access denied' using errcode='42501'; end if;
 if p_request is null or p_from is null or p_to is null or p_from_type is null or p_to_type is null
 or p_from_type not in ('cash','bank') or p_to_type not in ('cash','bank')
 or (p_from_type='cash' and p_to_type='cash') or (p_from_type=p_to_type and p_from=p_to)
 or p_amount is null or p_amount<=0 or p_amount>=1000000000000 or p_amount<>round(p_amount,2)
 or coalesce(length(trim(p_reference)),0) not between 1 and 120
 or coalesce(length(trim(p_description)),0) not between 1 and 500 then raise exception 'Invalid fund transfer'; end if;
 -- Serialize retries before checking balances, so a committed retry cannot post twice.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor.organization_id::text||':'||p_request::text,792));
 select * into existing from public.fund_transfers where organization_id=actor.organization_id and request_id=p_request;
 if found then
   if existing.created_by<>actor.id or existing.from_type<>p_from_type or existing.to_type<>p_to_type
   or coalesce(existing.from_cash_id,existing.from_bank_id)<>p_from or coalesce(existing.to_cash_id,existing.to_bank_id)<>p_to
   or existing.amount<>p_amount or existing.reference<>trim(p_reference) or existing.description<>trim(p_description)
   or existing.reversal_of is distinct from p_reversal then raise exception 'Request already used for a different transfer'; end if;
   return existing.id;
 end if;
 if p_reversal is not null then
   select * into orig from public.fund_transfers where id=p_reversal and organization_id=actor.organization_id for update;
   if not found or orig.reversal_of is not null or orig.to_type<>p_from_type or orig.from_type<>p_to_type
   or coalesce(orig.to_cash_id,orig.to_bank_id)<>p_from or coalesce(orig.from_cash_id,orig.from_bank_id)<>p_to
   or orig.amount<>p_amount or exists(select 1 from public.fund_transfers where reversal_of=orig.id)
   then raise exception 'Transfer cannot be reversed'; end if;
 end if;
 cash_id:=case when p_from_type='cash' then p_from when p_to_type='cash' then p_to end;
 if cash_id is not null then
   select * into cash_acc from public.cash_accounts where id=cash_id and organization_id=actor.organization_id and kind in ('admin_main','center');
   if not found then raise exception 'Select a valid business cash account'; end if;
   cash_center:=cash_acc.center_id;
   if cash_center is not null and (not public.can_access_center(cash_center) or not exists(
     select 1 from public.centers where id=cash_center and organization_id=actor.organization_id and is_active)
     or (actor.role<>'super_admin' and not exists(select 1 from public.user_center_access where user_id=actor.id and center_id=cash_center)))
   then raise exception 'Center cash account access denied'; end if;
   -- Existing cash writers use these identical locks (031 and 039).
   if cash_acc.kind='admin_main' then
     perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor.organization_id::text,31));
   else
     perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(cash_center::text,391));
   end if;
   select id into clearing from public.cash_accounts where organization_id=actor.organization_id and kind='clearing';
   if clearing is null then raise exception 'Cash clearing account unavailable'; end if;
 end if;
 -- Always acquire bank locks in UUID order for bank-to-bank transfers.
 for locked_bank in select distinct x from unnest(array[case when p_from_type='bank' then p_from end,case when p_to_type='bank' then p_to end]) x where x is not null order by x loop
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(locked_bank::text,791));
   select * into bank_acc from public.bank_accounts where id=locked_bank and organization_id=actor.organization_id and is_active for share;
   if not found then raise exception 'Select an active business bank account'; end if;
 end loop;
 if p_from_type='cash' then
   select coalesce(sum(case when debit_account_id=p_from then amount else -amount end),0) into available
   from public.cash_account_entries where organization_id=actor.organization_id and (debit_account_id=p_from or credit_account_id=p_from);
 else
   select coalesce(sum(case when direction='debit' then amount else -amount end),0) into available
   from public.bank_book_entries where organization_id=actor.organization_id and bank_account_id=p_from;
 end if;
 if available<p_amount then raise exception 'Insufficient source account balance'; end if;
 -- Post at actual execution time, rather than rewriting historical running balances.
 posted_at:=clock_timestamp();
 insert into public.fund_transfers(organization_id,request_id,from_type,from_cash_id,from_bank_id,to_type,to_cash_id,to_bank_id,
 amount,reference,description,created_by,created_at,reversal_of)
 values(actor.organization_id,p_request,p_from_type,case when p_from_type='cash' then p_from end,case when p_from_type='bank' then p_from end,
 p_to_type,case when p_to_type='cash' then p_to end,case when p_to_type='bank' then p_to end,p_amount,trim(p_reference),trim(p_description),actor.id,posted_at,p_reversal)
 returning id into transfer_id;
 if cash_id is not null then
   debit_id:=case when p_to_type='cash' then cash_id else clearing end;
   credit_id:=case when p_from_type='cash' then cash_id else clearing end;
   insert into public.cash_account_entries(organization_id,debit_account_id,credit_account_id,amount,source_table,source_id,posting_key,note,created_at)
   values(actor.organization_id,debit_id,credit_id,p_amount,'fund_transfers',transfer_id,'posted',trim(p_description)||' · '||trim(p_reference),posted_at);
 end if;
 if p_from_type='bank' then
   insert into public.bank_book_entries(organization_id,bank_account_id,center_id,direction,amount,source_table,source_id,description,reference,created_at,created_by)
   values(actor.organization_id,p_from,cash_center,'credit',p_amount,'fund_transfer:from',transfer_id,'Fund transfer out · '||trim(p_description),trim(p_reference),posted_at,actor.id);
 end if;
 if p_to_type='bank' then
   insert into public.bank_book_entries(organization_id,bank_account_id,center_id,direction,amount,source_table,source_id,description,reference,created_at,created_by)
   values(actor.organization_id,p_to,cash_center,'debit',p_amount,'fund_transfer:to',transfer_id,'Fund transfer in · '||trim(p_description),trim(p_reference),posted_at,actor.id);
 end if;
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_data)
 values(actor.organization_id,actor.id,case when p_reversal is null then 'fund_transfer_posted' else 'fund_transfer_reversed' end,'fund_transfer',transfer_id::text,
 jsonb_build_object('from_type',p_from_type,'from_id',p_from,'to_type',p_to_type,'to_id',p_to,'amount',p_amount,'reference',p_reference,'reversal_of',p_reversal));
 return transfer_id;
end $$;
revoke all on function fund_transfer_private.post_transfer(text,uuid,text,uuid,numeric,text,text,uuid,uuid) from public,anon,authenticated;
-- The private callable is fully guarded, including validation of any reversal arguments.
grant execute on function fund_transfer_private.post_transfer(text,uuid,text,uuid,numeric,text,text,uuid,uuid) to authenticated;
create function public.create_fund_transfer(p_from_type text,p_from uuid,p_to_type text,p_to uuid,p_amount numeric,p_reference text,p_description text,p_request uuid)
returns uuid language sql security invoker set search_path='' as $$
 select fund_transfer_private.post_transfer(p_from_type,p_from,p_to_type,p_to,p_amount,p_reference,p_description,p_request,null);
$$;
create function public.reverse_fund_transfer(p_transfer uuid,p_reason text,p_request uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare t public.fund_transfers;
begin
 select * into t from public.fund_transfers where id=p_transfer;
 if not found then raise exception 'Transfer not found'; end if;
 return fund_transfer_private.post_transfer(t.to_type,coalesce(t.to_cash_id,t.to_bank_id),t.from_type,coalesce(t.from_cash_id,t.from_bank_id),t.amount,t.reference,p_reason,p_request,t.id);
end $$;
revoke all on function public.create_fund_transfer(text,uuid,text,uuid,numeric,text,text,uuid),public.reverse_fund_transfer(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.create_fund_transfer(text,uuid,text,uuid,numeric,text,text,uuid),public.reverse_fund_transfer(uuid,text,uuid) to authenticated;
commit;
