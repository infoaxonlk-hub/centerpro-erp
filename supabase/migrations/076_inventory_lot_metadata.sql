begin;

-- Inventory users may identify only lots with posted movements at a center they
-- can access. Include exhausted lots; never grant unrestricted purchase access.
create function public.inventory_lot_metadata()
returns table(lot_id uuid,lot_number text,source_type text,created_at timestamptz)
language plpgsql stable security definer set search_path=public as $$
begin
  perform public.assert_business_operation('inventory');
  if not public.has_permission('stock') then raise exception 'Stock access required';end if;
  return query
    select l.id,l.lot_number,l.source_type::text,l.created_at
    from public.purchase_lots l
    where l.organization_id=(public.current_profile()).organization_id
      and exists(
        select 1 from public.stock_lot_allocations a
        join public.stock_movements m on m.id=a.movement_id
        where a.lot_id=l.id and m.organization_id=l.organization_id
          and public.can_access_center(m.center_id)
      )
    order by l.id;
end $$;
revoke all on function public.inventory_lot_metadata() from public,anon;
grant execute on function public.inventory_lot_metadata() to authenticated;

notify pgrst,'reload schema';
commit;
