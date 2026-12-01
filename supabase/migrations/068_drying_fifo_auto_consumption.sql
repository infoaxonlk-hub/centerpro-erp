begin;

-- Permit FIFO auto-allocation for tracked raw materials in Drying as well as
-- Milling. Packing intentionally keeps its explicit-lot / Legacy requirement.
do $$
declare
  definition text;
  old_guard text := 'if o.process_type<>''milling'' and exists(';
  new_guard text := 'if o.process_type=''packing'' and exists(';
begin
  definition := pg_get_functiondef('public.prepare_bom_completion(uuid)'::regprocedure);

  if position(old_guard in definition) = 0 then
    if position(new_guard in definition) > 0 then
      raise notice 'Drying FIFO auto-allocation guard is already installed';
      return;
    end if;
    raise exception 'Expected tracked-lot auto-allocation guard was not found; refusing to alter function';
  end if;

  if length(definition) - length(replace(definition, old_guard, '')) <> length(old_guard) then
    raise exception 'Expected exactly one tracked-lot auto-allocation guard';
  end if;

  definition := replace(definition, old_guard, new_guard);
  execute definition;
end
$$;

notify pgrst, 'reload schema';
commit;
