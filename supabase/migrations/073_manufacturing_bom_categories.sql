begin;
create table public.manufacturing_bom_categories(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 name text not null check(length(trim(name)) between 2 and 80),
 is_active boolean not null default true,
 created_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index manufacturing_bom_categories_org_name on public.manufacturing_bom_categories(organization_id,lower(trim(name)));
alter table public.manufacturing_recipes add column category_id uuid references public.manufacturing_bom_categories(id) on delete set null;
create index manufacturing_recipes_category on public.manufacturing_recipes(organization_id,category_id);

-- Category data is accessed only through tenant- and permission-checked RPCs.
alter table public.manufacturing_bom_categories enable row level security;
revoke all on public.manufacturing_bom_categories from public,anon,authenticated;

create function public.list_manufacturing_bom_categories()
returns table(id uuid,organization_id uuid,name text,is_active boolean,created_at timestamptz,updated_at timestamptz)
language plpgsql stable security definer set search_path=public as $$
declare org uuid:=(public.current_profile()).organization_id;
begin
 perform public.assert_business_operation('manufacturing');
 if not public.has_permission('manufacturing') and not public.has_permission('stock') then raise exception 'Manufacturing access required';end if;
 return query select c.id,c.organization_id,c.name,c.is_active,c.created_at,c.updated_at from public.manufacturing_bom_categories c where c.organization_id=org order by c.is_active desc,lower(c.name),c.id;
end $$;
revoke all on function public.list_manufacturing_bom_categories() from public,anon;
grant execute on function public.list_manufacturing_bom_categories() to authenticated;

create function public.save_manufacturing_bom_category(p_category_id uuid,p_name text,p_is_active boolean default true)
returns table(id uuid,organization_id uuid,name text,is_active boolean,created_at timestamptz,updated_at timestamptz)
language plpgsql security definer set search_path=public as $$
declare org uuid:=(public.current_profile()).organization_id;clean_name text;v_category_id uuid;
begin
 perform public.assert_business_operation('manufacturing');
 if not public.has_permission('manufacturing') and not public.has_permission('stock') then raise exception 'Manufacturing access required';end if;
 clean_name:=btrim(coalesce(p_name,''));
 if length(clean_name) not between 2 and 80 then raise exception 'BoM category name must contain 2 to 80 characters';end if;
 if exists(select 1 from public.manufacturing_bom_categories c where c.organization_id=org and lower(trim(c.name))=lower(clean_name) and c.id is distinct from p_category_id) then raise exception 'A BoM category with this name already exists';end if;
 if p_category_id is null then
  insert into public.manufacturing_bom_categories(organization_id,name,is_active,created_by) values(org,clean_name,coalesce(p_is_active,true),auth.uid()) returning manufacturing_bom_categories.id into v_category_id;
 else
  update public.manufacturing_bom_categories c set name=clean_name,is_active=coalesce(p_is_active,true),updated_at=now() where c.id=p_category_id and c.organization_id=org returning c.id into v_category_id;
  if v_category_id is null then raise exception 'BoM category not found in this business';end if;
 end if;
 return query select c.id,c.organization_id,c.name,c.is_active,c.created_at,c.updated_at from public.manufacturing_bom_categories c where c.id=v_category_id and c.organization_id=org;
end $$;
revoke all on function public.save_manufacturing_bom_category(uuid,text,boolean) from public,anon;
grant execute on function public.save_manufacturing_bom_category(uuid,text,boolean) to authenticated;

create function public.set_manufacturing_bom_category(p_recipe_id uuid,p_category_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare org uuid:=(public.current_profile()).organization_id;
begin
 perform public.assert_business_operation('manufacturing');
 if not public.has_permission('manufacturing') and not public.has_permission('stock') then raise exception 'Manufacturing access required';end if;
 if p_recipe_id is null then raise exception 'BoM is required';end if;
 perform 1 from public.manufacturing_recipes r where r.id=p_recipe_id and r.organization_id=org for update;
 if not found or not public.manufacturing_bom_access(p_recipe_id) then raise exception 'BoM not found or center access denied';end if;
 if p_category_id is not null and not exists(select 1 from public.manufacturing_bom_categories c where c.id=p_category_id and c.organization_id=org and c.is_active) then raise exception 'Choose an active BoM category from this business';end if;
 update public.manufacturing_recipes set category_id=p_category_id,updated_at=now() where id=p_recipe_id and organization_id=org;
end $$;
revoke all on function public.set_manufacturing_bom_category(uuid,uuid) from public,anon;
grant execute on function public.set_manufacturing_bom_category(uuid,uuid) to authenticated;

notify pgrst,'reload schema';
commit;