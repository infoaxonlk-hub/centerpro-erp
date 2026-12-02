begin;

-- Fail before attempting any stock reversal. The existing status trigger remains
-- a final integrity guard, but it runs after the stock movement statements in
-- the cancellation RPC and is therefore too late to provide the intended error.
create or replace function public.review_bill_cancellation(
 p_request uuid,
 p_approve boolean,
 p_note text default null
) returns void
language plpgsql
security definer
set search_path=public
as $$
declare
 r public.bill_cancel_requests%rowtype;
 so public.sales_orders%rowtype;
 po public.purchase_orders%rowtype;
 ln record;
 cash_amount numeric;
 available numeric;
begin
 perform public.assert_business_operation((select case when bill_type='sale' then case when exists(select 1 from public.sales_orders s where s.id=bill_id and s.order_source='farm_services') then 'farm_services' else 'sales' end else 'purchases' end from public.bill_cancel_requests where id=p_request));
 if not public.is_admin() then
  raise exception 'Administrator access required';
 end if;

 select * into r
 from public.bill_cancel_requests
 where id=p_request
 for update;

 if not found or r.status<>'pending'
    or r.organization_id<>(public.current_profile()).organization_id then
  raise exception 'Pending request not found';
 end if;

 if p_approve then
  if r.bill_type='sale' then
   select * into so
   from public.sales_orders
   where id=r.bill_id and status='confirmed'
   for update;

   if not found then
    raise exception 'Sale is no longer active';
   end if;

   if exists(
    select 1 from public.bill_returns
    where bill_type='sale' and bill_id=so.id
      and status in ('pending','approved')
   ) then
    raise exception 'Resolve pending or approved return requests before cancelling this bill';
   end if;

   if exists(
    select 1 from public.sales_credit_settlements x
    join public.sales_invoices i on i.id=x.invoice_id
    where i.sales_order_id=so.id
   ) then
    raise exception 'Credit payments exist. Reconcile them before cancellation';
   end if;

   if exists(
    select 1 from public.sales_payments
    where sales_order_id=so.id and method<>'cash'
   ) then
    raise exception 'Non-cash payment needs manual refund review before cancellation';
   end if;

   select coalesce(sum(amount),0) into cash_amount
   from public.sales_payments
   where sales_order_id=so.id and method='cash';

   if cash_amount>public.center_cash_balance(so.center_id) then
    raise exception 'Insufficient center cash to reverse sale';
   end if;

   insert into public.stock_movements(
    organization_id,center_id,location_id,product_id,quality_id,
    movement_type,quantity,unit_cost,reference_type,reference_id,created_by
   )
   select so.organization_id,so.center_id,location_id,product_id,quality_id,
    'adjustment_in',quantity,unit_cost,'sale_cancellation',r.id,auth.uid()
   from public.sales_order_lines
   where sales_order_id=so.id and location_id is not null;

   if cash_amount>0 then
    insert into public.cash_ledger(
     organization_id,center_id,movement_type,amount,reference_type,
     reference_id,note,created_by
    ) values(
     so.organization_id,so.center_id,'purchase',cash_amount,
     'sale_cancellation',r.id,'Cash reversal for '||so.sale_number,auth.uid()
    );
   end if;

   update public.sales_orders set status='cancelled' where id=so.id;
   update public.sales_invoices set status='cancelled',outstanding_amount=0
    where sales_order_id=so.id;
   update public.customer_receivables set is_void=true,outstanding_amount=0
    where sales_order_id=so.id;

  else
   select * into po
   from public.purchase_orders
   where id=r.bill_id and status='confirmed'
   for update;

   if not found then
    raise exception 'Purchase is no longer active';
   end if;

   if exists(
    select 1 from public.bill_returns
    where bill_type='purchase' and bill_id=po.id
      and status in ('pending','approved')
   ) then
    raise exception 'Resolve pending or approved return requests before cancelling this bill';
   end if;

   if exists(
    select 1 from public.purchase_credit_settlements x
    join public.supplier_payables p on p.id=x.payable_id
    where p.purchase_order_id=po.id
   ) then
    raise exception 'Credit payments exist. Reconcile them before cancellation';
   end if;

   if exists(
    select 1 from public.payments
    where purchase_order_id=po.id and method<>'cash'
   ) then
    raise exception 'Non-cash payment needs manual refund review before cancellation';
   end if;

   for ln in
    select location_id,product_id,quality_id,sum(quantity) quantity
    from public.purchase_order_lines
    where purchase_order_id=po.id
    group by location_id,product_id,quality_id
   loop
    if exists(
     select 1 from public.stock_movements
     where center_id=po.center_id and location_id=ln.location_id
       and product_id=ln.product_id and quality_id=ln.quality_id
       and created_at>po.confirmed_at
       and movement_type in ('sale_out','transfer_out','adjustment_out','reversal')
    ) then
     raise exception 'Stock has moved since this purchase; cancellation needs manual reconciliation';
    end if;

    select coalesce(sum(
     case when movement_type in ('purchase_in','transfer_in','adjustment_in')
      then quantity else -quantity end
    ),0) into available
    from public.stock_movements
    where center_id=po.center_id and location_id=ln.location_id
      and product_id=ln.product_id and quality_id=ln.quality_id;

    if available<ln.quantity then
     raise exception 'Stock has already been used; cannot cancel purchase';
    end if;
   end loop;

   insert into public.stock_movements(
    organization_id,center_id,location_id,product_id,quality_id,
    movement_type,quantity,unit_cost,reference_type,reference_id,created_by
   )
   select po.organization_id,po.center_id,location_id,product_id,quality_id,
    'reversal',quantity,actual_price,'purchase_cancellation',r.id,auth.uid()
   from public.purchase_order_lines
   where purchase_order_id=po.id;

   select coalesce(sum(amount),0) into cash_amount
   from public.payments
   where purchase_order_id=po.id and method='cash';

   if cash_amount>0 then
    insert into public.cash_ledger(
     organization_id,center_id,movement_type,amount,reference_type,
     reference_id,note,created_by
    ) values(
     po.organization_id,po.center_id,'refund',cash_amount,
     'purchase_cancellation',r.id,'Cash reversal for '||po.po_number,auth.uid()
    );
   end if;

   update public.purchase_orders
    set status='cancelled',updated_at=now()
    where id=po.id;

   update public.supplier_payables
    set status='void',outstanding_amount=0,updated_at=now()
    where purchase_order_id=po.id;
  end if;
 end if;

 update public.bill_cancel_requests
 set status=case when p_approve then 'approved' else 'rejected' end,
  reviewed_by=auth.uid(),reviewed_at=now(),
  review_note=nullif(trim(p_note),'')
 where id=r.id;

 insert into public.notifications(
  organization_id,type,title,message,center_id,reference_id,audience
 ) values(
  r.organization_id,'bill_cancel_review',
  'Cancellation '||case when p_approve then 'approved' else 'rejected' end,
  upper(r.bill_type)||' cancellation request has been reviewed.',
  r.center_id,r.id,'center'
 );

 insert into public.audit_logs(
  organization_id,actor_id,action,entity_type,entity_id,after_data
 ) values(
  r.organization_id,auth.uid(),
  'bill_cancellation_'||case when p_approve then 'approved' else 'rejected' end,
  'bill_cancel_request',r.id::text,
  jsonb_build_object('type',r.bill_type,'bill_id',r.bill_id,'note',p_note)
 );
end $$;

commit;
