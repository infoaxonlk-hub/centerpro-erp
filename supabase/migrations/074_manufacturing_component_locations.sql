-- Per-component source locations within the BoM production center.
-- Existing recipes and immutable order snapshots retain the old source as fallback.
alter table public.manufacturing_bom_components add column source_location_id uuid references public.locations(id);
alter table public.manufacturing_order_inputs add column source_location_id uuid references public.locations(id);

-- Patch the established functions, preserving their permissions and all other validation.
-- Abort rather than silently accepting an unexpected prior definition.
do $migration$
declare definition text;
begin
 definition:=replace(pg_get_functiondef('public.save_manufacturing_bom(uuid,jsonb)'::regprocedure),chr(13),'');
 if (length(definition)-length(replace(definition,$patch$  seq:=seq+1;insert into public.manufacturing_bom_components(organization_id,recipe_id,product_id,quality_id,quantity,unit,input_kind,sequence) values(org,rid,p.id,(row->>'quality_id')::uuid,(row->>'quantity')::numeric,p.unit_of_measure,row->>'input_kind',seq);$patch$,'')))/length($patch$  seq:=seq+1;insert into public.manufacturing_bom_components(organization_id,recipe_id,product_id,quality_id,quantity,unit,input_kind,sequence) values(org,rid,p.id,(row->>'quality_id')::uuid,(row->>'quantity')::numeric,p.unit_of_measure,row->>'input_kind',seq);$patch$)<>1 then raise exception 'Unexpected prior definition: public.save_manufacturing_bom(uuid,jsonb)';end if;
 definition:=replace(definition,$patch$  seq:=seq+1;insert into public.manufacturing_bom_components(organization_id,recipe_id,product_id,quality_id,quantity,unit,input_kind,sequence) values(org,rid,p.id,(row->>'quality_id')::uuid,(row->>'quantity')::numeric,p.unit_of_measure,row->>'input_kind',seq);$patch$,$patch$  perform public.assert_manufacturing_location(center,coalesce(nullif(row->>'source_location_id','')::uuid,source));
  seq:=seq+1;insert into public.manufacturing_bom_components(organization_id,recipe_id,product_id,quality_id,quantity,unit,input_kind,sequence,source_location_id) values(org,rid,p.id,(row->>'quality_id')::uuid,(row->>'quantity')::numeric,p.unit_of_measure,row->>'input_kind',seq,coalesce(nullif(row->>'source_location_id','')::uuid,source));$patch$);
 execute definition;
 definition:=replace(pg_get_functiondef('public.guard_bom_relationships()'::regprocedure),chr(13),'');
 if (length(definition)-length(replace(definition,$patch$  if tg_table_name='manufacturing_bom_byproducts' then$patch$,'')))/length($patch$  if tg_table_name='manufacturing_bom_byproducts' then$patch$)<>1 then raise exception 'Unexpected prior definition: public.guard_bom_relationships()';end if;
 definition:=replace(definition,$patch$  if tg_table_name='manufacturing_bom_byproducts' then$patch$,$patch$  if tg_table_name='manufacturing_bom_components' then
   if new.source_location_id is not null and not exists(select 1 from public.centers c join public.locations l on l.center_id=c.id where c.id=r.production_center_id and l.id=new.source_location_id and c.organization_id=new.organization_id) then raise exception 'Component source location ownership mismatch';end if;
  end if;
  if tg_table_name='manufacturing_bom_byproducts' then$patch$);
 execute definition;
 definition:=replace(pg_get_functiondef('public.save_bom_manufacturing_order(uuid,jsonb)'::regprocedure),chr(13),'');
 if (length(definition)-length(replace(definition,$patch$  actual_qty:=(actual->>'quantity')::numeric;if actual_qty is null or actual_qty<0 or actual_qty<>round(actual_qty,3) then raise exception 'Actual component consumption must be nonnegative with three decimals';end if;$patch$,'')))/length($patch$  actual_qty:=(actual->>'quantity')::numeric;if actual_qty is null or actual_qty<0 or actual_qty<>round(actual_qty,3) then raise exception 'Actual component consumption must be nonnegative with three decimals';end if;$patch$)<>1 then raise exception 'Unexpected prior definition: public.save_bom_manufacturing_order(uuid,jsonb)';end if;
 definition:=replace(definition,$patch$  actual_qty:=(actual->>'quantity')::numeric;if actual_qty is null or actual_qty<0 or actual_qty<>round(actual_qty,3) then raise exception 'Actual component consumption must be nonnegative with three decimals';end if;$patch$,$patch$  perform public.assert_manufacturing_location((doc->>'production_center_id')::uuid,coalesce((item->>'source_location_id')::uuid,(doc->>'source_location_id')::uuid));
  if actual ? 'source_location_id' and nullif(actual->>'source_location_id','')::uuid is distinct from coalesce((item->>'source_location_id')::uuid,(doc->>'source_location_id')::uuid) then raise exception 'Component location is fixed by the BoM snapshot';end if;
  actual_qty:=(actual->>'quantity')::numeric;if actual_qty is null or actual_qty<0 or actual_qty<>round(actual_qty,3) then raise exception 'Actual component consumption must be nonnegative with three decimals';end if;$patch$);
 if (length(definition)-length(replace(definition,$patch$sack_count,bom_component_key,planned_quantity,source_selection)
   values(org,result$patch$,'')))/length($patch$sack_count,bom_component_key,planned_quantity,source_selection)
   values(org,result$patch$)<>1 then raise exception 'Unexpected prior definition: public.save_bom_manufacturing_order(uuid,jsonb)';end if;
 definition:=replace(definition,$patch$sack_count,bom_component_key,planned_quantity,source_selection)
   values(org,result$patch$,$patch$sack_count,bom_component_key,planned_quantity,source_selection,source_location_id)
   values(org,result$patch$);
 if (length(definition)-length(replace(definition,$patch$round((item->>'quantity')::numeric*factor,3),mode);$patch$,'')))/length($patch$round((item->>'quantity')::numeric*factor,3),mode);$patch$)<>1 then raise exception 'Unexpected prior definition: public.save_bom_manufacturing_order(uuid,jsonb)';end if;
 definition:=replace(definition,$patch$round((item->>'quantity')::numeric*factor,3),mode);$patch$,$patch$round((item->>'quantity')::numeric*factor,3),mode,coalesce((item->>'source_location_id')::uuid,(doc->>'source_location_id')::uuid));$patch$);
 execute definition;
 definition:=replace(pg_get_functiondef('public.prepare_bom_completion(uuid)'::regprocedure),chr(13),'');
 if (length(definition)-length(replace(definition,$patch$ for op in select * from public.manufacturing_order_outputs where order_id=o.id loop$patch$,'')))/length($patch$ for op in select * from public.manufacturing_order_outputs where order_id=o.id loop$patch$)<>1 then raise exception 'Unexpected prior definition: public.prepare_bom_completion(uuid)';end if;
 definition:=replace(definition,$patch$ for op in select * from public.manufacturing_order_outputs where order_id=o.id loop$patch$,$patch$ for op in select i.*, (select coalesce((c->>'source_location_id')::uuid,(o.bom_snapshot->>'source_location_id')::uuid) from jsonb_array_elements(o.bom_snapshot->'manufacturing_bom_components') c where c->>'id'=i.bom_component_key::text) as expected_location from public.manufacturing_order_inputs i where i.order_id=o.id loop
  if op.expected_location is null or coalesce(op.source_location_id,o.location_id) is distinct from op.expected_location then raise exception 'Component source differs from its BoM snapshot';end if;
  perform public.assert_manufacturing_location(o.center_id,op.expected_location);
 end loop;
 for op in select * from public.manufacturing_order_outputs where order_id=o.id loop$patch$);
 execute definition;
 definition:=replace(pg_get_functiondef('public.complete_manufacturing_order(uuid)'::regprocedure),chr(13),'');
 if (length(definition)-length(replace(definition,$patch$for item in select distinct i.product_id,i.quality_id from public.manufacturing_order_inputs i where i.order_id=v_order.id order by i.product_id,i.quality_id loop$patch$,'')))/length($patch$for item in select distinct i.product_id,i.quality_id from public.manufacturing_order_inputs i where i.order_id=v_order.id order by i.product_id,i.quality_id loop$patch$)<>1 then raise exception 'Unexpected prior definition: public.complete_manufacturing_order(uuid)';end if;
 definition:=replace(definition,$patch$for item in select distinct i.product_id,i.quality_id from public.manufacturing_order_inputs i where i.order_id=v_order.id order by i.product_id,i.quality_id loop$patch$,$patch$for item in select distinct i.product_id,i.quality_id,coalesce(i.source_location_id,v_order.location_id) as source_location_id from public.manufacturing_order_inputs i where i.order_id=v_order.id order by i.product_id,i.quality_id,3 loop$patch$);
 if (length(definition)-length(replace(definition,$patch$item.quality_id::text||v_order.location_id::text,51$patch$,'')))/length($patch$item.quality_id::text||v_order.location_id::text,51$patch$)<>1 then raise exception 'Unexpected prior definition: public.complete_manufacturing_order(uuid)';end if;
 definition:=replace(definition,$patch$item.quality_id::text||v_order.location_id::text,51$patch$,$patch$item.quality_id::text||item.source_location_id::text,51$patch$);
 if (length(definition)-length(replace(definition,$patch$m.location_id=v_order.location_id and m.product_id=item.product_id$patch$,'')))/length($patch$m.location_id=v_order.location_id and m.product_id=item.product_id$patch$)<>2 then raise exception 'Unexpected prior definition: public.complete_manufacturing_order(uuid)';end if;
 definition:=replace(definition,$patch$m.location_id=v_order.location_id and m.product_id=item.product_id$patch$,$patch$m.location_id=coalesce(item.source_location_id,v_order.location_id) and m.product_id=item.product_id$patch$);
 if (length(definition)-length(replace(definition,$patch$v_order.organization_id,v_order.center_id,v_order.location_id,item.product_id$patch$,'')))/length($patch$v_order.organization_id,v_order.center_id,v_order.location_id,item.product_id$patch$)<>2 then raise exception 'Unexpected prior definition: public.complete_manufacturing_order(uuid)';end if;
 definition:=replace(definition,$patch$v_order.organization_id,v_order.center_id,v_order.location_id,item.product_id$patch$,$patch$v_order.organization_id,v_order.center_id,coalesce(item.source_location_id,v_order.location_id),item.product_id$patch$);
 if (length(definition)-length(replace(definition,$patch$  -- Allocations are already signed.$patch$,'')))/length($patch$  -- Allocations are already signed.$patch$)<>1 then raise exception 'Unexpected prior definition: public.complete_manufacturing_order(uuid)';end if;
 definition:=replace(definition,$patch$  -- Allocations are already signed.$patch$,$patch$  perform public.assert_manufacturing_location(v_order.center_id,coalesce(item.source_location_id,v_order.location_id));
  -- Allocations are already signed.$patch$);
 execute definition;
 definition:=replace(pg_get_functiondef('public.manufacturing_bom_document(uuid)'::regprocedure),chr(13),'');
 if (length(definition)-length(replace(definition,$patch$'product_name',p.name,'quality_name',q.name) order by c.sequence,c.id)$patch$,'')))/length($patch$'product_name',p.name,'quality_name',q.name) order by c.sequence,c.id)$patch$)<>1 then raise exception 'Unexpected prior BoM document definition';end if;
 definition:=replace(definition,$patch$'product_name',p.name,'quality_name',q.name) order by c.sequence,c.id)$patch$,$patch$'product_name',p.name,'quality_name',q.name,'source_name',(select l.name from public.locations l where l.id=coalesce(c.source_location_id,r.source_location_id))) order by c.sequence,c.id)$patch$);
 execute definition;
end $migration$;
