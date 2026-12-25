-- Incremental migration: improved login resolution, shop picker RPC, and whitespace-normalized matching.

create or replace function public.list_shops_for_login()
returns table (
  id uuid,
  name text,
  code text,
  status text,
  expires_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.name, s.code, s.status, s.expires_at
  from public.shops s
  order by s.name asc;
$$;

revoke all on function public.list_shops_for_login() from public;
grant execute on function public.list_shops_for_login() to anon, authenticated;

drop function if exists public.resolve_login_account(text, text, text);

create or replace function public.resolve_login_account(
  p_role text,
  p_shop_name text,
  p_username text
)
returns table (
  auth_email text,
  resolved_role text,
  is_active boolean,
  shop_status text,
  shop_expires_at timestamptz,
  error_hint text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_norm_user text := regexp_replace(lower(trim(coalesce(p_username, ''))), '\s+', ' ', 'g');
  v_norm_shop text := regexp_replace(lower(trim(coalesce(p_shop_name, ''))), '\s+', ' ', 'g');
  v_shop_id uuid;
  v_shop_status text;
  v_shop_expires timestamptz;
  v_other_role text;
begin
  if p_role = 'super_admin' then
    return query
    select sa.auth_email, sa.role, sa.is_active, 'active'::text, (now() + interval '100 years'), null::text
    from public.staff_accounts sa
    where sa.role = 'super_admin'
      and regexp_replace(lower(trim(sa.username)), '\s+', ' ', 'g') = v_norm_user
    limit 1;

    if not found then
      return query select null::text, null::text, false, null::text, null::timestamptz,
        'Super Admin username not found.'::text;
    end if;
    return;
  end if;

  select s.id, s.status, s.expires_at
  into v_shop_id, v_shop_status, v_shop_expires
  from public.shops s
  where regexp_replace(lower(trim(s.name)), '\s+', ' ', 'g') = v_norm_shop
     or regexp_replace(lower(trim(coalesce(s.code, ''))), '\s+', ' ', 'g') = v_norm_shop
  limit 1;

  if v_shop_id is null then
    return query select null::text, null::text, false, null::text, null::timestamptz,
      format('Shop "%s" not found. Select your shop from the list or check spelling.', trim(coalesce(p_shop_name, '')))::text;
    return;
  end if;

  return query
  select sa.auth_email, sa.role, sa.is_active, v_shop_status, v_shop_expires, null::text
  from public.staff_accounts sa
  where sa.shop_id = v_shop_id
    and sa.role = p_role
    and regexp_replace(lower(trim(sa.username)), '\s+', ' ', 'g') = v_norm_user
  limit 1;

  if not found then
    select sa.role into v_other_role
    from public.staff_accounts sa
    where sa.shop_id = v_shop_id
      and regexp_replace(lower(trim(sa.username)), '\s+', ' ', 'g') = v_norm_user
    limit 1;

    if v_other_role is not null then
      return query select null::text, v_other_role, false, v_shop_status, v_shop_expires,
        format('Username "%s" is registered as "%s". Please select that User Type.', trim(coalesce(p_username, '')), replace(v_other_role, '_', ' '))::text;
    else
      return query select null::text, null::text, false, v_shop_status, v_shop_expires,
        format('Username "%s" not found in this shop.', trim(coalesce(p_username, '')))::text;
    end if;
  end if;
end;
$$;

revoke all on function public.resolve_login_account(text, text, text) from public;
grant execute on function public.resolve_login_account(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
