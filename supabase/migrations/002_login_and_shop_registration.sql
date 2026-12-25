-- Migration 002: Shop picker RPC, Employee / Shop Manager login mode + silent Super Admin login,
-- whitespace-normalized matching, and clear diagnostic hints.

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
  v_found_username text;
begin
  -- Silent Super Admin login when Shop Name is blank (or p_role = 'super_admin')
  if v_norm_shop = '' or p_role = 'super_admin' then
    return query
    select sa.auth_email, sa.role, sa.is_active, 'active'::text, (now() + interval '100 years'), null::text
    from public.staff_accounts sa
    where sa.role = 'super_admin'
      and regexp_replace(lower(trim(sa.username)), '\s+', ' ', 'g') = v_norm_user
    limit 1;

    if found then
      return;
    end if;

    if p_role = 'super_admin' then
      return query select null::text, null::text, false, null::text, null::timestamptz,
        'Super Admin username not found.'::text;
      return;
    end if;

    return query select null::text, null::text, false, null::text, null::timestamptz,
      'Please select or enter your Shop Name / Code.'::text;
    return;
  end if;

  -- Locate shop by normalized name or non-empty code
  select s.id, s.status, s.expires_at
  into v_shop_id, v_shop_status, v_shop_expires
  from public.shops s
  where regexp_replace(lower(trim(s.name)), '\s+', ' ', 'g') = v_norm_shop
     or (s.code is not null and trim(s.code) <> '' and regexp_replace(lower(trim(s.code)), '\s+', ' ', 'g') = v_norm_shop)
  limit 1;

  if v_shop_id is null then
    return query select null::text, null::text, false, null::text, null::timestamptz,
      format('Shop "%s" not found. Tap your shop from the dropdown or check spelling.', trim(coalesce(p_shop_name, '')))::text;
    return;
  end if;

  -- Match by username within target role group ('manager' covers shop_admin + shop_owner)
  return query
  select sa.auth_email, sa.role, sa.is_active, v_shop_status, v_shop_expires, null::text
  from public.staff_accounts sa
  where sa.shop_id = v_shop_id
    and (
      (p_role = 'manager' and sa.role in ('shop_admin', 'shop_owner'))
      or sa.role = p_role
    )
    and regexp_replace(lower(trim(sa.username)), '\s+', ' ', 'g') = v_norm_user
  limit 1;

  if found then
    return;
  end if;

  -- Fallback: check if user typed their Full Name instead of Username (unique match in that role)
  if (
    select count(*)
    from public.staff_accounts sa
    where sa.shop_id = v_shop_id
      and ((p_role = 'manager' and sa.role in ('shop_admin', 'shop_owner')) or sa.role = p_role)
      and regexp_replace(lower(trim(sa.full_name)), '\s+', ' ', 'g') = v_norm_user
  ) = 1 then
    return query
    select sa.auth_email, sa.role, sa.is_active, v_shop_status, v_shop_expires, null::text
    from public.staff_accounts sa
    where sa.shop_id = v_shop_id
      and ((p_role = 'manager' and sa.role in ('shop_admin', 'shop_owner')) or sa.role = p_role)
      and regexp_replace(lower(trim(sa.full_name)), '\s+', ' ', 'g') = v_norm_user
    limit 1;
    return;
  end if;

  -- Diagnostic hint if username exists under a different role in the same shop
  select sa.role, sa.username into v_other_role, v_found_username
  from public.staff_accounts sa
  where sa.shop_id = v_shop_id
    and (
      regexp_replace(lower(trim(sa.username)), '\s+', ' ', 'g') = v_norm_user
      or regexp_replace(lower(trim(sa.full_name)), '\s+', ' ', 'g') = v_norm_user
    )
  limit 1;

  if v_other_role is not null then
    return query select null::text, v_other_role, false, v_shop_status, v_shop_expires,
      format('"%s" is a %s account. Switch login type to "%s".',
        v_found_username,
        case when v_other_role in ('shop_admin', 'shop_owner') then 'Shop Manager' else 'Employee' end,
        case when v_other_role in ('shop_admin', 'shop_owner') then 'Shop Manager' else 'Employee' end
      )::text;
  else
    return query select null::text, null::text, false, v_shop_status, v_shop_expires,
      format('Username "%s" not found in this shop.', trim(coalesce(p_username, '')))::text;
  end if;
end;
$$;

revoke all on function public.resolve_login_account(text, text, text) from public;
grant execute on function public.resolve_login_account(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
