begin;
create schema if not exists cheque_private;
revoke all on schema cheque_private from public, anon;
grant usage on schema cheque_private to authenticated;
-- Historical tenders have no proven clearance. Do not invent bank entries.
alter table public.sales_payments add column cheque_status text, add column cheque_notes text;
alter table public.expenses add column cheque_status text, add column cheque_notes text;
do $$ declare t text; begin
 foreach t in array array['sales_payments','payments','expenses'] loop
 execute format('alter table public.%I add column cheque_stage text, add column cheque_account uuid, add column cheque_action_date date, add column cheque_drawer text',t);
 execute format('alter table public.%I alter column cheque_stage set default ''pending''',t);
 end loop;
end $$;
-- One immutable ledger pair per source and event.
create or replace function public.bank_book_post_contra() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.bank_book_contra_entries(bank_entry_id,organization_id,control_account,direction,amount)
 values(new.id,new.organization_id,case when new.source_table='bank_fundings' then 'funding_control'
 when new.source_table='payments' or new.source_table like 'cheque:purchase:%' or new.source_table like 'cheque:expense:%' then 'purchase_payment_control'
 else 'sales_receipt_control' end,case when new.direction='debit' then 'credit' else 'debit' end,new.amount);
 return new;
end $$;
revoke execute on function public.update_cheque_status(uuid,text,text) from public,anon,authenticated;
create function cheque_private.move_cheque(src text, item uuid, expected text, next_stage text, account uuid, action_day date, memo text)
returns void language plpgsql security definer set search_path='' as $$
declare
 org uuid:=(public.current_profile()).organization_id; tbl text; r record; c uuid; bill uuid;
 so public.sales_orders%rowtype; po public.purchase_orders%rowtype; due numeric; state text; dest uuid;
 today date:=(now() at time zone 'Asia/Colombo')::date; old_stage text; incoming boolean:=src='sale';
begin
 perform public.assert_business_operation('cheques');
 perform public.assert_business_operation('payment_reports');
 if auth.uid() is null or not public.is_admin() or not public.has_permission('payment_reports') then raise exception 'Admin access required'; end if;
 tbl:=case src when 'sale' then 'sales_payments' when 'purchase' then 'payments' when 'expense' then 'expenses' end;
 if tbl is null then raise exception 'Invalid cheque source'; end if;
 perform public.assert_business_operation(case src when 'sale' then 'sales' when 'purchase' then 'purchases' else 'expenses' end);
 if incoming then
 select s.* into strict so from public.sales_orders s join public.sales_payments p on p.sales_order_id=s.id where p.id=item and s.organization_id=org and s.status='confirmed' and s.order_source is distinct from 'farm_services' for update of s;
 c:=so.center_id; bill:=so.id;
 elsif src='purchase' then
 select o.* into strict po from public.purchase_orders o join public.payments p on p.purchase_order_id=o.id where p.id=item and o.organization_id=org and p.organization_id=org and o.status='confirmed' for update of o;
 c:=po.center_id; bill:=po.id;
 else
 select center_id into strict c from public.expenses where id=item and organization_id=org for update;
 end if;
 if not public.can_access_center(c) then raise exception 'Invalid center'; end if;
 execute format('select * from public.%I where id=$1 and method=''cheque'' for update',tbl) into strict r using item;
 old_stage:=coalesce(r.cheque_stage,'unverified');
 if old_stage='unverified' and src='purchase' and r.cheque_status in ('cleared','cancelled','bounced') then raise exception 'Final historical status requires reconciliation'; end if;
 if expected is distinct from old_stage or next_stage is null or not (
 (old_stage='unverified' and next_stage='pending') or
 (old_stage='pending' and next_stage in ('deposited','cancelled')) or
 (old_stage='deposited' and next_stage in ('cleared','bounced')) or
 (old_stage='cleared' and next_stage='bounced')) then raise exception 'Invalid or stale cheque action. Refresh the register.'; end if;
 if action_day is null or action_day>today or action_day<coalesce(r.cheque_action_date,(r.created_at at time zone 'Asia/Colombo')::date)
 then raise exception 'Check action date'; end if;
 if nullif(trim(memo),'') is null then raise exception 'Provide statement reference or reason'; end if;
 dest:=r.cheque_account;
 if next_stage='deposited' then
 if r.cheque_date is null or action_day<r.cheque_date then raise exception 'Cheque is not yet due'; end if;
 dest:=case when incoming then account else r.bank_account_id end;
 if not exists(select from public.bank_accounts where id=dest and organization_id=org and is_active) then raise exception 'Active company bank account required'; end if;
 end if;
 if next_stage='cleared' or old_stage='cleared' then
 perform public.assert_business_operation('bank');
 if not exists(select from public.bank_accounts where id=dest and organization_id=org) then raise exception 'Check bank account'; end if;
 insert into public.bank_book_entries(organization_id,bank_account_id,center_id,direction,amount,source_table,source_id,description,reference,created_at,created_by)
 values(org,dest,c,case when incoming=(next_stage='cleared') then 'debit' else 'credit' end,r.amount,'cheque:'||src||':'||next_stage,item,
 concat('Cheque ',r.cheque_number,' · ',next_stage),memo,(action_day+(now() at time zone 'Asia/Colombo')::time) at time zone 'Asia/Colombo',auth.uid());
 end if;
 if next_stage in ('bounced','cancelled') then
 if exists(select from public.bill_returns where bill_id=bill and status in ('pending','approved')) then raise exception 'Review bill returns before reversing'; end if;
 if incoming then
 if so.customer_id is null then raise exception 'Named customer required for reversal'; end if;
 due:=so.credit_balance+r.amount; state:=case when so.paid_amount=r.amount then 'unpaid' else 'partially_paid' end;
 update public.sales_orders set paid_amount=paid_amount-r.amount,credit_balance=due,payment_status=state where id=bill;
 update public.sales_invoices set outstanding_amount=due,status=state where sales_order_id=bill and outstanding_amount=so.credit_balance and status<>'cancelled';
 if not found then raise exception 'Invoice balance mismatch'; end if;
 insert into public.customer_receivables(organization_id,center_id,sales_order_id,customer_id,original_amount,outstanding_amount)
 values(org,c,bill,so.customer_id,due,due) on conflict(sales_order_id) do update set outstanding_amount=due,original_amount=greatest(public.customer_receivables.original_amount,due)
 where not public.customer_receivables.is_void and public.customer_receivables.outstanding_amount=so.credit_balance;
 if not found then raise exception 'Receivable mismatch'; end if;
 elsif src='purchase' then
 if po.supplier_id is null then raise exception 'Named supplier required'; end if;
 due:=po.credit_balance+r.amount; state:=case when po.paid_amount=r.amount then 'unpaid' else 'partially_paid' end;
 update public.purchase_orders set paid_amount=paid_amount-r.amount,credit_balance=due,payment_status=state where id=bill;
 insert into public.supplier_payables(organization_id,center_id,purchase_order_id,supplier_id,original_amount,outstanding_amount,status,created_by)
 values(org,c,bill,po.supplier_id,due,due,case when state='unpaid' then 'open' else state end,auth.uid())
 on conflict(purchase_order_id) do update set outstanding_amount=due,original_amount=greatest(public.supplier_payables.original_amount,due),status=excluded.status,updated_at=now()
 where public.supplier_payables.status<>'void' and public.supplier_payables.outstanding_amount=po.credit_balance;
 if not found then raise exception 'Payable mismatch'; end if;
 else
 update public.expenses set payment_status='unpaid' where id=item;
 end if;
 end if;
 execute format('update public.%I set cheque_stage=$1,cheque_status=$1,cheque_account=$2,cheque_action_date=$3,cheque_notes=$4 where id=$5',tbl) using next_stage,dest,action_day,memo,item;
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,before_data,after_data)
 values(org,auth.uid(),'cheque_transition',tbl,item::text,jsonb_build_object('stage',old_stage,'legacy_status',r.cheque_status),
 jsonb_build_object('stage',next_stage,'account',dest,'date',action_day,'note',memo,'amount',r.amount));
end $$;
create function public.move_cheque(src text,item uuid,expected text,next_stage text,account uuid,action_day date,memo text) returns void language sql security invoker set search_path='' as $$
 select cheque_private.move_cheque(src,item,expected,next_stage,account,action_day,memo)
$$;
revoke all on function public.move_cheque,cheque_private.move_cheque from public,anon;
grant execute on function public.move_cheque,cheque_private.move_cheque to authenticated;
create table cheque_private.receipts(request_id uuid primary key,org uuid not null,actor uuid not null,payload jsonb not null);
revoke all on cheque_private.receipts from public,anon,authenticated;
create function cheque_private.settle_cheque(kind text,target uuid,amount_paid numeric,bank uuid,num text,dated date,drawer text,ref text,request_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare org uuid:=(public.current_profile()).organization_id; a public.bank_accounts%rowtype; b public.payment_banks%rowtype; i public.sales_invoices%rowtype; p public.supplier_payables%rowtype; pid uuid; payload jsonb:=jsonb_build_array(kind,target,amount_paid,bank,num,dated,drawer,ref);
begin
 if auth.uid() is null or kind is null or kind not in ('receivable','payable') or amount_paid is null or amount_paid<=0 or amount_paid<>round(amount_paid,2) or dated is null or nullif(trim(num),'') is null or (kind='receivable' and nullif(trim(drawer),'') is null) then raise exception 'Invalid cheque details'; end if;
 perform public.assert_business_operation('cheques');
 perform public.assert_business_operation(case when kind='receivable' then 'customer_receivables' else 'supplier_payables' end);
 insert into cheque_private.receipts values(request_id,org,auth.uid(),payload) on conflict do nothing;
 if not found then
 if exists(select from cheque_private.receipts x where x.request_id=$9 and x.actor=auth.uid() and x.org=(public.current_profile()).organization_id and x.payload=jsonb_build_array(kind,target,amount_paid,bank,num,dated,drawer,ref)) then return; end if;
 raise exception 'Payment request already used'; end if;
 select * into strict a from public.bank_accounts where id=bank and organization_id=org and is_active;
 select * into strict b from public.payment_banks where id=a.bank_id and organization_id=org and is_active;
 if kind='receivable' then
 perform 1 from public.sales_orders s join public.sales_invoices inv on s.id=inv.sales_order_id where inv.id=target and s.organization_id=org and s.status='confirmed' and s.order_source is distinct from 'farm_services' for update of s;
 if not found then raise exception 'Invalid sale'; end if;
 select * into strict i from public.sales_invoices where id=target and organization_id=org and status<>'cancelled' for update;
 if not public.sales_center_access(i.center_id) or amount_paid>i.outstanding_amount then raise exception 'Invalid invoice or amount'; end if;
 insert into public.sales_payments(sales_order_id,method,amount,bank_account_id,bank_name,account_number,branch_name,branch_code,reference,cheque_number,cheque_date,cheque_drawer)
 values(i.sales_order_id,'cheque',amount_paid,a.id,b.name,a.account_number,a.branch_name,a.branch_code,ref,trim(num),dated,drawer) returning id into pid;
 insert into public.sales_credit_settlements(invoice_id,amount,method,payment_id,created_by) values(i.id,amount_paid,'cheque',pid,auth.uid());
 update public.sales_invoices set outstanding_amount=outstanding_amount-amount_paid,status=case when outstanding_amount=amount_paid then 'paid' else 'partially_paid' end where id=i.id;
 update public.customer_receivables set outstanding_amount=outstanding_amount-amount_paid where sales_order_id=i.sales_order_id and not is_void and outstanding_amount=i.outstanding_amount;
 if not found then raise exception 'Receivable mismatch'; end if;
 update public.sales_orders set paid_amount=paid_amount+amount_paid,credit_balance=credit_balance-amount_paid,payment_status=case when credit_balance=amount_paid then 'paid' else 'partially_paid' end where id=i.sales_order_id and credit_balance=i.outstanding_amount;
 else
 select * into strict p from public.supplier_payables where id=target and organization_id=org and status<>'void' for update;
 if not public.has_permission('purchases') or not public.can_access_center(p.center_id) or amount_paid>p.outstanding_amount then raise exception 'Invalid payable or amount'; end if;
 insert into public.payments(organization_id,center_id,purchase_order_id,method,amount,reference,created_by,bank_id,bank_account_id,bank_code,branch_code,cheque_number,cheque_date)
 values(org,p.center_id,p.purchase_order_id,'cheque',amount_paid,ref,auth.uid(),b.id,a.id,b.code,a.branch_code,trim(num),dated) returning id into pid;
 insert into public.purchase_credit_settlements(payable_id,amount,method,payment_id,created_by) values(p.id,amount_paid,'cheque',pid,auth.uid());
 update public.supplier_payables set outstanding_amount=outstanding_amount-amount_paid,status=case when outstanding_amount=amount_paid then 'paid' else 'partially_paid' end,updated_at=now() where id=p.id;
 update public.purchase_orders set paid_amount=paid_amount+amount_paid,credit_balance=credit_balance-amount_paid,payment_status=case when credit_balance=amount_paid then 'paid' else 'partially_paid' end where id=p.purchase_order_id and status='confirmed' and credit_balance=p.outstanding_amount;
 end if;
 if not found then raise exception 'Credit balance mismatch'; end if;
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,after_data) values(org,auth.uid(),'cheque_settlement',kind,target::text,jsonb_build_object('payment',pid,'amount',amount_paid));
end $$;
create function public.settle_cheque(kind text,target uuid,amount_paid numeric,bank uuid,num text,dated date,drawer text,ref text,request_id uuid) returns void language sql security invoker set search_path='' as $$
 select cheque_private.settle_cheque(kind,target,amount_paid,bank,num,dated,drawer,ref,request_id)
$$;
revoke all on function public.settle_cheque,cheque_private.settle_cheque from public,anon;
grant execute on function public.settle_cheque,cheque_private.settle_cheque to authenticated;
notify pgrst,'reload schema';
commit;
