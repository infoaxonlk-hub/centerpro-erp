begin;

-- Manual allocation is opt-in. Existing clients and automatic FIFO are unchanged.
-- Keep a single transfer line per product/quality; the allocation ledger stores
-- the individual selected lots, including an explicit null (unassigned) lot.
do $migration$
declare definition text; marker text;
begin
  definition:=pg_get_functiondef('public.create_stock_transfer(uuid,uuid,uuid,uuid,uuid,jsonb,text)'::regprocedure);
  marker:='insert into public.stock_transfer_lines';
  if length(definition)-length(replace(definition,marker,''))<>length(marker) then
    raise exception 'Transfer selection marker missing or ambiguous';
  end if;
  definition:=replace(definition,marker,$patch$
    perform set_config('centerpro.transfer_selection',
      jsonb_build_object('transfer_id',v_transfer,'lines',p_lines)::text,true);
    insert into public.stock_transfer_lines
  $patch$);
  execute definition;

  definition:=pg_get_functiondef('public.allocate_stock_lots()'::regprocedure);
  marker:='incoming:=new.movement_type';
  if length(definition)-length(replace(definition,marker,''))<>length(marker) then
    raise exception 'Transfer allocation marker missing or ambiguous';
  end if;
  definition:=replace(definition,marker,$patch$
    if new.reference_type='stock_transfer' and new.movement_type='transfer_out' then
      if public.allocate_selected_transfer_lots(new.id) then return new; end if;
    end if;
    incoming:=new.movement_type
  $patch$);
  -- The helper is installed below before replacing the trigger function.
  perform set_config('centerpro.transfer_allocator_definition',definition,true);
end
$migration$;

create function public.allocate_selected_transfer_lots(p_movement uuid)
returns boolean language plpgsql security definer set search_path=public as $$
declare
  m public.stock_movements;
  context jsonb:=nullif(current_setting('centerpro.transfer_selection',true),'')::jsonb;
  choices jsonb; selected_line jsonb; choice jsonb; chosen_lot uuid;
  requested numeric; available numeric; total numeric:=0; matching_count integer;
  manual_count integer; seen uuid[]:=array[]::uuid[]; seen_legacy boolean:=false;
begin
  select * into m from public.stock_movements where id=p_movement;
  if not found or m.reference_type<>'stock_transfer' or m.movement_type<>'transfer_out'
     or context is null or context->>'transfer_id' is distinct from m.reference_id::text then
    return false;
  end if;
  select count(*),count(*) filter(where x ? 'lot_allocations')
    into matching_count,manual_count
    from jsonb_array_elements(context->'lines') x
    where (x->>'product_id')::uuid=m.product_id and (x->>'quality_id')::uuid=m.quality_id;
  if manual_count=0 then return false; end if;
  if matching_count<>1 or manual_count<>1 then
    raise exception 'Use one manual lot selection per product and quality';
  end if;
  select x into selected_line from jsonb_array_elements(context->'lines') x
    where (x->>'product_id')::uuid=m.product_id and (x->>'quality_id')::uuid=m.quality_id;
  choices:=selected_line->'lot_allocations';
  if jsonb_typeof(choices) is distinct from 'array' then raise exception 'Invalid manual lot selection';end if;
  if jsonb_array_length(choices) not between 1 and 100 then raise exception 'Choose between 1 and 100 lots';end if;
  -- The stock movement BEFORE trigger already holds the existing dimension lock.
  -- Validate and value each requested lot against the actual remaining stock.
  for choice in select x from jsonb_array_elements(choices) x loop
    if jsonb_typeof(choice) is distinct from 'object' or not (choice ? 'lot_id')
       or not (choice ? 'quantity') then raise exception 'Invalid selected lot';end if;
    if jsonb_typeof(choice->'lot_id') not in ('string','null') then raise exception 'Invalid lot ID';end if;
    chosen_lot:=(choice->>'lot_id')::uuid;
    requested:=(choice->>'quantity')::numeric;
    if requested is null or requested::text in ('NaN','Infinity','-Infinity')
       or requested<=0 or requested<>round(requested,3) then
      raise exception 'Selected lot quantity must be positive with at most 3 decimals';
    end if;
    if chosen_lot is null then
      if seen_legacy then raise exception 'Duplicate selected lot';end if;
      seen_legacy:=true;
    else
      if chosen_lot=any(seen) then raise exception 'Duplicate selected lot';end if;
      seen:=array_append(seen,chosen_lot);
    end if;
    select coalesce(sum(a.quantity),0) into available
      from public.stock_lot_allocations a join public.stock_movements s on s.id=a.movement_id
      where s.organization_id=m.organization_id and s.center_id=m.center_id
        and s.location_id=m.location_id and s.product_id=m.product_id and s.quality_id=m.quality_id
        and a.lot_id is not distinct from chosen_lot;
    if available<requested then raise exception 'Insufficient selected lot stock';end if;
    total:=total+requested;
    if total>m.quantity then raise exception 'Selected lot quantities must equal transfer quantity';end if;
    insert into public.stock_lot_allocations(movement_id,lot_id,quantity)
      values(m.id,chosen_lot,-requested);
  end loop;
  if total<>m.quantity then raise exception 'Selected lot quantities must equal transfer quantity';end if;
  return true;
end $$;
revoke all on function public.allocate_selected_transfer_lots(uuid) from public,anon,authenticated;

do $$ begin
  execute current_setting('centerpro.transfer_allocator_definition');
end $$;

-- The new endpoint prevents a newer UI from silently falling back to FIFO
-- against an older database that does not understand manual selections.
create function public.create_stock_transfer_with_lots(
  p_request uuid,p_from_center uuid,p_from_location uuid,
  p_to_center uuid,p_to_location uuid,p_lines jsonb,p_note text default null
) returns uuid language sql security invoker set search_path=public as $$
  select public.create_stock_transfer(p_request,p_from_center,p_from_location,
    p_to_center,p_to_location,p_lines,p_note);
$$;
revoke all on function public.create_stock_transfer_with_lots(uuid,uuid,uuid,uuid,uuid,jsonb,text) from public,anon;
grant execute on function public.create_stock_transfer_with_lots(uuid,uuid,uuid,uuid,uuid,jsonb,text) to authenticated;

notify pgrst,'reload schema';
commit;
