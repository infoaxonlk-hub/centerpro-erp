-- Run ONLY on staging/test with an active super_admin, a center and one existing
-- active bank account. Every fixture and posting is rolled back.
begin;
do $$
declare actor public.profiles; b public.bank_accounts; a uuid; c uuid; clearing uuid; b2 uuid;
 req uuid:=gen_random_uuid(); t uuid; t2 uuid; cash_before numeric; bank_before numeric; bank2_before numeric; center_before numeric;
begin
 select * into actor from public.profiles p where p.role='super_admin' and p.is_active
 and public.business_operational(p.organization_id) and public.business_module_enabled(p.organization_id,'cash') and public.business_module_enabled(p.organization_id,'bank') limit 1;
 if actor.id is null then raise exception 'Staging test actor missing'; end if;
 select * into b from public.bank_accounts where organization_id=actor.organization_id and is_active limit 1;
 if b.id is null then raise exception 'Staging bank fixture missing'; end if;
 select id into a from public.cash_accounts where organization_id=actor.organization_id and kind='admin_main';
 select ca.id into c from public.cash_accounts ca join public.centers ce on ce.id=ca.center_id where ca.organization_id=actor.organization_id and ca.kind='center' and ce.is_active limit 1;
 select id into clearing from public.cash_accounts where organization_id=actor.organization_id and kind='clearing';
 if a is null or c is null or clearing is null then raise exception 'Staging cash fixture missing'; end if;
 insert into public.bank_accounts(organization_id,bank_id,account_number,branch_name,branch_code,account_name)
 values(actor.organization_id,b.bank_id,'QA-'||gen_random_uuid()::text,b.branch_name,b.branch_code,'Rollback test only') returning id into b2;
 -- Add rollback-only float, including enough to overcome any pre-existing negative balance.
 insert into public.cash_account_entries(organization_id,debit_account_id,credit_account_id,amount,source_table,source_id)
 select actor.organization_id,x,clearing,greatest(1000,1000-coalesce((select sum(case when debit_account_id=x then amount else -amount end) from public.cash_account_entries where debit_account_id=x or credit_account_id=x),0)),'fund_transfer_qa',gen_random_uuid() from unnest(array[a,c]) x;
 perform set_config('request.jwt.claim.sub',actor.id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor.id,'role','authenticated')::text,true);
 execute 'set local role authenticated';
 cash_before:=public.cash_account_balance(a); center_before:=public.cash_account_balance(c);
 bank_before:=public.bank_book_balance(b.id); bank2_before:=public.bank_book_balance(b2);
 -- Deposit from Center Cash.
 t:=public.create_fund_transfer('cash',c,'bank',b.id,100,'QA-DEPOSIT','Rollback test',req);
 assert public.cash_account_balance(c)=center_before-100;
 assert public.bank_book_balance(b.id)=bank_before+100;
 assert public.create_fund_transfer('cash',c,'bank',b.id,100,'QA-DEPOSIT','Rollback test',req)=t;
 assert public.bank_book_balance(b.id)=bank_before+100;
 -- Reversal (if pre-existing bank balance was negative, seed enough bank float first).
 if bank_before<0 then
   perform public.record_admin_bank_funding(b.id,-bank_before+100,'owner_contribution','QA rollback funding','QA',gen_random_uuid(),null);
   bank_before:=100;
 end if;
 t2:=public.reverse_fund_transfer(t,'QA reversal',gen_random_uuid());
 assert public.cash_account_balance(c)=center_before;
 assert public.bank_book_balance(b.id)=bank_before;
 assert (select reversal_of=t from public.fund_transfers where id=t2);
 begin
   perform public.reverse_fund_transfer(t,'Duplicate reversal',gen_random_uuid());
   raise exception 'Duplicate reversal unexpectedly succeeded';
 exception when others then
   if sqlerrm not like '%cannot be reversed%' then raise; end if;
 end;
 -- Admin Cash to Bank and Bank to Bank, then Bank to Admin Cash.
 perform public.create_fund_transfer('cash',a,'bank',b.id,300,'QA-ADMIN','Rollback test',gen_random_uuid());
 assert public.cash_account_balance(a)=cash_before-300;
 assert public.bank_book_balance(b.id)=bank_before+300;
 perform public.create_fund_transfer('bank',b.id,'bank',b2,200,'QA-BANK','Rollback test',gen_random_uuid());
 assert public.bank_book_balance(b.id)=bank_before+100;
 assert public.bank_book_balance(b2)=bank2_before+200;
 perform public.create_fund_transfer('bank',b2,'cash',a,50,'QA-WITHDRAW','Rollback test',gen_random_uuid());
 assert public.cash_account_balance(a)=cash_before-250;
 assert public.bank_book_balance(b2)=bank2_before+150;
 begin
   perform public.create_fund_transfer('cash',a,'bank',b.id,public.cash_account_balance(a)+1,'QA-INVALID','Rollback test',gen_random_uuid());
   raise exception 'Overspend unexpectedly succeeded';
 exception when others then
   if sqlerrm not like '%Insufficient source%' then raise; end if;
 end;
 begin
   perform public.create_fund_transfer('bank',b.id,'bank',b.id,1,'QA-INVALID','Rollback test',gen_random_uuid());
   raise exception 'Same-account transfer unexpectedly succeeded';
 exception when others then
   if sqlerrm not like '%Invalid fund transfer%' then raise; end if;
 end;
 assert not exists(select 1 from public.bank_book_entries e join public.bank_book_contra_entries cc on cc.bank_entry_id=e.id
 where e.source_id in (t,t2) and (cc.control_account<>'fund_transfer_control' or cc.amount<>e.amount or cc.direction=e.direction));
 execute 'reset role';
end $$;
rollback;
select 'PASS: cash deposit, withdrawal, bank-to-bank, balance conservation, retry, reversal, and validation' as result;
