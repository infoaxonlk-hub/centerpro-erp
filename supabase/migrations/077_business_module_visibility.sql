begin;
-- Visibility is independent of authorization. Existing blocked modules stay visible.
alter table public.business_module_entitlements add column if not exists hidden boolean not null default false;
create or replace function public.clear_enabled_module_hidden() returns trigger
language plpgsql set search_path=public as $$
begin
 if new.enabled then new.hidden:=false; end if;
 return new;
end $$;
revoke all on function public.clear_enabled_module_hidden() from public,anon,authenticated;
drop trigger if exists clear_enabled_module_hidden on public.business_module_entitlements;
create trigger clear_enabled_module_hidden before insert or update on public.business_module_entitlements
for each row execute function public.clear_enabled_module_hidden();
do $$ declare d text; marker text; begin
 d:=pg_get_functiondef('public.platform_save_business(uuid,uuid,jsonb,jsonb,text[])'::regprocedure);
 marker:='select to_jsonb(s)-''updated_at'' into after_sub from public.business_subscriptions s where organization_id=p_org;';
 if position(marker in d)=0 then raise exception 'Platform visibility save marker missing'; end if;
 if position('p_details ? ''hiddenModules''' in d)=0 then
 d:=replace(d,marker,$patch$
 if p_details ? 'hiddenModules' then
   if jsonb_typeof(p_details->'hiddenModules') <> 'array' then raise exception 'Invalid hidden modules' using errcode='22023'; end if;
   if exists(select 1 from jsonb_array_elements_text(p_details->'hiddenModules') h(key) where not exists(select 1 from public.business_module_catalog c where c.key=h.key)) then
     raise exception 'Invalid hidden module' using errcode='22023';
   end if;
   update public.business_module_entitlements e set hidden=(not e.enabled and e.module_key<>'dashboard' and (p_details->'hiddenModules') ? e.module_key)
   where e.organization_id=p_org and e.hidden is distinct from (not e.enabled and e.module_key<>'dashboard' and (p_details->'hiddenModules') ? e.module_key);
 end if;
 $patch$||marker);
 execute d;
 end if;
 d:=pg_get_functiondef('public.current_business_access()'::regprocedure);
 marker:='''enabledModules'',modules';
 if position(marker in d)=0 then raise exception 'Business access visibility marker missing'; end if;
 if position('''hiddenModules''' in d)=0 then
 d:=replace(d,marker,marker||$patch$,'hiddenModules',(select coalesce(jsonb_agg(e.module_key order by e.module_key),'[]'::jsonb) from public.business_module_entitlements e where e.organization_id=p.organization_id and not e.enabled and e.hidden)$patch$);
 execute d;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
