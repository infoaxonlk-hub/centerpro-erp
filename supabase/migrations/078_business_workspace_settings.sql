begin;
alter table public.organizations add column if not exists workspace_settings jsonb;
alter table public.organizations add constraint organizations_workspace_settings_valid check (workspace_settings is null or coalesce(
 jsonb_typeof(workspace_settings)='object'
 and (workspace_settings - array['businessType','interfaceMode','navigation','theme','background','stockView','allowCustomization'])='{}'::jsonb
 and workspace_settings->>'businessType' in ('general','rice_mill','retail','agro_services','water_treatment')
 and workspace_settings->>'interfaceMode' in ('simple','standard')
 and workspace_settings->>'navigation' in ('cards','apps','list')
 and workspace_settings->>'theme' in ('light','dark','system')
 and workspace_settings->>'background' in ('default','violet','ocean','sunset')
 and workspace_settings->>'stockView' in ('cards','table','chart','fsn')
 and jsonb_typeof(workspace_settings->'allowCustomization')='boolean',false));
-- Only a verified platform RPC/service operation can change business-wide defaults.
create function public.guard_workspace_settings() returns trigger language plpgsql set search_path=public as $$
begin
 if current_user in ('anon','authenticated') then
  if tg_op='INSERT' then
   if new.workspace_settings is not null then raise exception 'Platform workspace configuration required' using errcode='42501'; end if;
  elsif new.workspace_settings is distinct from old.workspace_settings then
   raise exception 'Platform workspace configuration required' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
revoke all on function public.guard_workspace_settings() from public,anon,authenticated;
create trigger guard_workspace_settings before insert or update of workspace_settings on public.organizations for each row execute function public.guard_workspace_settings();
do $$ declare d text; marker text; begin
 d:=pg_get_functiondef('public.platform_save_business(uuid,uuid,jsonb,jsonb,text[])'::regprocedure);
 marker:='select to_jsonb(s)-''updated_at'' into after_sub from public.business_subscriptions s where organization_id=p_org;';
 if position(marker in d)=0 then raise exception 'Platform workspace save marker missing'; end if;
 d:=replace(d,marker,$patch$
 if p_details ? 'workspaceSettings' then
  update public.organizations set workspace_settings=nullif(p_details->'workspaceSettings','null'::jsonb) where id=p_org;
 end if;
 $patch$||marker);
 execute d;
 d:=pg_get_functiondef('public.current_business_access()'::regprocedure);
 marker:='''enabledModules'',modules';
 if position(marker in d)=0 then raise exception 'Workspace access marker missing'; end if;
 d:=replace(d,marker,marker||$patch$,'workspaceSettings',o.workspace_settings$patch$);
 execute d;
end $$;
notify pgrst,'reload schema';
commit;
