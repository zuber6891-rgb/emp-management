-- EmpManage: Multi-Shop Employee Management Schema
-- Supports unlimited shops, Super Admin, multiple Shop Owners, Shop Admins, and Employees.

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Core Tables
-- ---------------------------------------------------------------------------

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text generated always as (lower(trim(name))) stored,
  code text unique,
  address text,
  latitude double precision,
  longitude double precision,
  geofence_radius_m integer not null default 200 check (geofence_radius_m >= 10),
  default_commission_pct numeric(5,2) not null default 1.00 check (default_commission_pct >= 0 and default_commission_pct <= 100),
  status text not null default 'active' check (status in ('active', 'expired', 'suspended')),
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shops_name_normalized_unique unique (name_normalized)
);

create table if not exists public.staff_accounts (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique not null references auth.users(id) on delete cascade,
  auth_email text unique not null,
  shop_id uuid references public.shops(id) on delete cascade,
  role text not null check (role in ('super_admin', 'shop_owner', 'shop_admin', 'employee')),
  username text not null,
  username_normalized text generated always as (lower(trim(username))) stored,
  full_name text not null,
  phone text,
  commission_pct numeric(5,2) check (commission_pct is null or (commission_pct >= 0 and commission_pct <= 100)),
  is_active boolean not null default true,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_shop_required check (
    (role = 'super_admin' and shop_id is null) or
    (role <> 'super_admin' and shop_id is not null)
  )
);

create unique index if not exists idx_staff_shop_username_unique
  on public.staff_accounts (shop_id, username_normalized)
  where shop_id is not null;

create unique index if not exists idx_staff_super_admin_username_unique
  on public.staff_accounts (username_normalized)
  where shop_id is null;

create index if not exists idx_staff_shop_role on public.staff_accounts (shop_id, role);
create index if not exists idx_staff_auth_user on public.staff_accounts (auth_user_id);

create table if not exists public.attendance_logs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  employee_id uuid not null references public.staff_accounts(id) on delete cascade,
  work_date date not null default current_date,
  check_in_at timestamptz not null default now(),
  check_out_at timestamptz,
  worked_minutes integer generated always as (
    case
      when check_out_at is not null and check_out_at > check_in_at
        then floor(extract(epoch from (check_out_at - check_in_at)) / 60)::integer
      else 0
    end
  ) stored,
  check_in_lat double precision,
  check_in_lng double precision,
  distance_from_shop_m integer,
  check_out_lat double precision,
  check_out_lng double precision,
  selfie_path text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.staff_accounts(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_attendance_shop_date on public.attendance_logs (shop_id, work_date desc);
create index if not exists idx_attendance_emp_date on public.attendance_logs (employee_id, work_date desc);
create index if not exists idx_attendance_shop_status on public.attendance_logs (shop_id, status);

create table if not exists public.emp_account_entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  employee_id uuid not null references public.staff_accounts(id) on delete cascade,
  entry_type text not null check (entry_type in ('debit_item', 'debit_advance', 'credit_jama', 'commission_payout')),
  item_name text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit_amount numeric(12,2) not null default 0 check (unit_amount >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  entry_date date not null default current_date,
  notes text,
  created_by uuid references public.staff_accounts(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_emp_acct_shop_emp_date on public.emp_account_entries (shop_id, employee_id, entry_date desc);
create index if not exists idx_emp_acct_emp on public.emp_account_entries (employee_id, created_at desc);

create table if not exists public.sales_entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  employee_id uuid not null references public.staff_accounts(id) on delete cascade,
  sale_date date not null default current_date,
  item_name text not null,
  quantity numeric(12,2) not null default 1 check (quantity > 0),
  unit_amount numeric(12,2) not null default 0 check (unit_amount >= 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  commission_pct numeric(5,2) not null default 1.00 check (commission_pct >= 0 and commission_pct <= 100),
  commission_amount numeric(12,2) generated always as (round((total_amount * commission_pct) / 100.0, 2)) stored,
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
  approved_by uuid references public.staff_accounts(id) on delete set null,
  approved_at timestamptz,
  payout_status text not null default 'unpaid' check (payout_status in ('unpaid', 'paid')),
  paid_at timestamptz,
  paid_by uuid references public.staff_accounts(id) on delete set null,
  account_entry_id uuid references public.emp_account_entries(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_shop_date on public.sales_entries (shop_id, sale_date desc);
create index if not exists idx_sales_emp_date on public.sales_entries (employee_id, sale_date desc);
create index if not exists idx_sales_shop_approval on public.sales_entries (shop_id, approval_status, payout_status);

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  employee_id uuid not null references public.staff_accounts(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.staff_accounts(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  constraint leave_date_order check (end_date >= start_date)
);

create index if not exists idx_leave_shop_status on public.leave_requests (shop_id, status, start_date desc);
create index if not exists idx_leave_emp on public.leave_requests (employee_id, start_date desc);

create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  version_code integer not null unique,
  version_name text not null,
  apk_url text not null,
  release_notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Private Security Helper Functions (non-exposed schema)
-- ---------------------------------------------------------------------------

create or replace function private.current_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.staff_accounts
  where auth_user_id = (select auth.uid()) and is_active = true
  limit 1;
$$;

create or replace function private.current_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.staff_accounts
  where auth_user_id = (select auth.uid()) and is_active = true
  limit 1;
$$;

create or replace function private.current_shop_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select shop_id from public.staff_accounts
  where auth_user_id = (select auth.uid()) and is_active = true
  limit 1;
$$;

create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_accounts
    where auth_user_id = (select auth.uid())
      and role = 'super_admin'
      and is_active = true
  );
$$;

create or replace function private.is_shop_active(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shops
    where id = p_shop_id
      and status = 'active'
      and expires_at > now()
  );
$$;

create or replace function private.is_shop_manager_of(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_accounts sa
    join public.shops s on s.id = sa.shop_id
    where sa.auth_user_id = (select auth.uid())
      and sa.shop_id = p_shop_id
      and sa.role in ('shop_admin', 'shop_owner')
      and sa.is_active = true
      and s.status = 'active'
      and s.expires_at > now()
  );
$$;

create or replace function private.is_active_member_of(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_accounts sa
    join public.shops s on s.id = sa.shop_id
    where sa.auth_user_id = (select auth.uid())
      and sa.shop_id = p_shop_id
      and sa.is_active = true
      and s.status = 'active'
      and s.expires_at > now()
  );
$$;

revoke all on function private.current_staff_id() from public;
revoke all on function private.current_staff_role() from public;
revoke all on function private.current_shop_id() from public;
revoke all on function private.is_super_admin() from public;
revoke all on function private.is_shop_active(uuid) from public;
revoke all on function private.is_shop_manager_of(uuid) from public;
revoke all on function private.is_active_member_of(uuid) from public;

grant execute on function private.current_staff_id() to authenticated;
grant execute on function private.current_staff_role() to authenticated;
grant execute on function private.current_shop_id() to authenticated;
grant execute on function private.is_super_admin() to authenticated;
grant execute on function private.is_shop_active(uuid) to authenticated;
grant execute on function private.is_shop_manager_of(uuid) to authenticated;
grant execute on function private.is_active_member_of(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Public Login Resolver & Triggers
-- ---------------------------------------------------------------------------

create or replace function public.resolve_login_account(
  p_role text,
  p_shop_name text,
  p_username text
)
returns table (
  auth_email text,
  is_active boolean,
  shop_status text,
  shop_expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_role = 'super_admin' then
    return query
    select sa.auth_email, sa.is_active, 'active'::text, (now() + interval '100 years')
    from public.staff_accounts sa
    where sa.role = 'super_admin'
      and sa.username_normalized = lower(trim(coalesce(p_username, '')))
    limit 1;
    return;
  end if;

  return query
  select sa.auth_email, sa.is_active, s.status, s.expires_at
  from public.staff_accounts sa
  join public.shops s on s.id = sa.shop_id
  where sa.role = p_role
    and (
      s.name_normalized = lower(trim(coalesce(p_shop_name, '')))
      or lower(trim(coalesce(s.code, ''))) = lower(trim(coalesce(p_shop_name, '')))
    )
    and sa.username_normalized = lower(trim(coalesce(p_username, '')))
  limit 1;
end;
$$;

revoke all on function public.resolve_login_account(text, text, text) from public;
grant execute on function public.resolve_login_account(text, text, text) to anon, authenticated;

-- Prevent non-super-admins from tampering with shop licence/status or escalating roles
create or replace function private.guard_shop_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if not private.is_super_admin() then
    new.status := old.status;
    new.expires_at := old.expires_at;
    new.name := old.name;
    new.code := old.code;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_shop_update on public.shops;
create trigger trg_guard_shop_update
before update on public.shops
for each row execute function private.guard_shop_update();

create or replace function private.guard_staff_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if private.is_super_admin() then
    return new;
  end if;

  -- Self-update by non-manager: only allow clearing must_change_password
  if not private.is_shop_manager_of(old.shop_id) then
    new.shop_id := old.shop_id;
    new.role := old.role;
    new.username := old.username;
    new.is_active := old.is_active;
    new.commission_pct := old.commission_pct;
  else
    -- Shop managers cannot escalate role to super_admin or move shops
    new.shop_id := old.shop_id;
    if new.role = 'super_admin' then
      new.role := old.role;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_staff_update on public.staff_accounts;
create trigger trg_guard_staff_update
before update on public.staff_accounts
for each row execute function private.guard_staff_update();

-- Automatically link sadmin@internal.empmanage.app in auth.users to super_admin profile
create or replace function private.handle_sadmin_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if lower(new.email) = 'sadmin@internal.empmanage.app' then
    insert into public.staff_accounts (
      auth_user_id, auth_email, shop_id, role, username, full_name, is_active
    ) values (
      new.id, lower(new.email), null, 'super_admin', 'sadmin', 'Super Admin', true
    )
    on conflict (auth_user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_link_sadmin_auth_user on auth.users;
create trigger trg_link_sadmin_auth_user
after insert on auth.users
for each row execute function private.handle_sadmin_auth_user();

-- Backfill sadmin if the auth user was created before running this migration
insert into public.staff_accounts (
  auth_user_id, auth_email, shop_id, role, username, full_name, is_active
)
select id, lower(email), null, 'super_admin', 'sadmin', 'Super Admin', true
from auth.users
where lower(email) = 'sadmin@internal.empmanage.app'
on conflict (auth_user_id) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Grants & Row-Level Security (RLS)
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.shops to authenticated;
grant select, insert, update, delete on public.staff_accounts to authenticated;
grant select, insert, update, delete on public.attendance_logs to authenticated;
grant select, insert, update, delete on public.emp_account_entries to authenticated;
grant select, insert, update, delete on public.sales_entries to authenticated;
grant select, insert, update, delete on public.leave_requests to authenticated;
grant select on public.app_releases to anon, authenticated;
grant insert, update, delete on public.app_releases to authenticated;

alter table public.shops enable row level security;
alter table public.staff_accounts enable row level security;
alter table public.attendance_logs enable row level security;
alter table public.emp_account_entries enable row level security;
alter table public.sales_entries enable row level security;
alter table public.leave_requests enable row level security;
alter table public.app_releases enable row level security;

-- SHOPS
drop policy if exists "shops_select" on public.shops;
create policy "shops_select" on public.shops
  for select to authenticated
  using (
    private.is_super_admin()
    or id = private.current_shop_id()
  );

drop policy if exists "shops_insert" on public.shops;
create policy "shops_insert" on public.shops
  for insert to authenticated
  with check (private.is_super_admin());

drop policy if exists "shops_update" on public.shops;
create policy "shops_update" on public.shops
  for update to authenticated
  using (private.is_super_admin() or private.is_shop_manager_of(id))
  with check (private.is_super_admin() or private.is_shop_manager_of(id));

drop policy if exists "shops_delete" on public.shops;
create policy "shops_delete" on public.shops
  for delete to authenticated
  using (private.is_super_admin());

-- STAFF ACCOUNTS
drop policy if exists "staff_select" on public.staff_accounts;
create policy "staff_select" on public.staff_accounts
  for select to authenticated
  using (
    private.is_super_admin()
    or auth_user_id = (select auth.uid())
    or private.is_shop_manager_of(shop_id)
  );

drop policy if exists "staff_insert" on public.staff_accounts;
create policy "staff_insert" on public.staff_accounts
  for insert to authenticated
  with check (
    private.is_super_admin()
    or (private.is_shop_manager_of(shop_id) and role in ('shop_owner', 'employee'))
  );

drop policy if exists "staff_update" on public.staff_accounts;
create policy "staff_update" on public.staff_accounts
  for update to authenticated
  using (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or auth_user_id = (select auth.uid())
  )
  with check (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or auth_user_id = (select auth.uid())
  );

drop policy if exists "staff_delete" on public.staff_accounts;
create policy "staff_delete" on public.staff_accounts
  for delete to authenticated
  using (
    private.is_super_admin()
    or (private.is_shop_manager_of(shop_id) and role in ('shop_owner', 'employee'))
  );

-- ATTENDANCE LOGS
drop policy if exists "attendance_select" on public.attendance_logs;
create policy "attendance_select" on public.attendance_logs
  for select to authenticated
  using (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (employee_id = private.current_staff_id() and private.is_active_member_of(shop_id))
  );

drop policy if exists "attendance_insert" on public.attendance_logs;
create policy "attendance_insert" on public.attendance_logs
  for insert to authenticated
  with check (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (
      employee_id = private.current_staff_id()
      and shop_id = private.current_shop_id()
      and private.is_shop_active(shop_id)
      and status = 'pending'
    )
  );

drop policy if exists "attendance_update" on public.attendance_logs;
create policy "attendance_update" on public.attendance_logs
  for update to authenticated
  using (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (
      employee_id = private.current_staff_id()
      and private.is_active_member_of(shop_id)
      and check_out_at is null
    )
  )
  with check (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (
      employee_id = private.current_staff_id()
      and private.is_active_member_of(shop_id)
      and status <> 'approved'
    )
  );

drop policy if exists "attendance_delete" on public.attendance_logs;
create policy "attendance_delete" on public.attendance_logs
  for delete to authenticated
  using (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
  );

-- EMP ACCOUNT ENTRIES (KHATA / ADVANCE / ITEM / JAMA / COMMISSION PAYOUT)
drop policy if exists "emp_acct_select" on public.emp_account_entries;
create policy "emp_acct_select" on public.emp_account_entries
  for select to authenticated
  using (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (employee_id = private.current_staff_id() and private.is_active_member_of(shop_id))
  );

drop policy if exists "emp_acct_insert" on public.emp_account_entries;
create policy "emp_acct_insert" on public.emp_account_entries
  for insert to authenticated
  with check (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
  );

drop policy if exists "emp_acct_update" on public.emp_account_entries;
create policy "emp_acct_update" on public.emp_account_entries
  for update to authenticated
  using (private.is_super_admin() or private.is_shop_manager_of(shop_id))
  with check (private.is_super_admin() or private.is_shop_manager_of(shop_id));

drop policy if exists "emp_acct_delete" on public.emp_account_entries;
create policy "emp_acct_delete" on public.emp_account_entries
  for delete to authenticated
  using (private.is_super_admin() or private.is_shop_manager_of(shop_id));

-- SALES ENTRIES
drop policy if exists "sales_select" on public.sales_entries;
create policy "sales_select" on public.sales_entries
  for select to authenticated
  using (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (employee_id = private.current_staff_id() and private.is_active_member_of(shop_id))
  );

drop policy if exists "sales_insert" on public.sales_entries;
create policy "sales_insert" on public.sales_entries
  for insert to authenticated
  with check (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (
      employee_id = private.current_staff_id()
      and shop_id = private.current_shop_id()
      and private.is_shop_active(shop_id)
      and approval_status = 'pending'
      and payout_status = 'unpaid'
    )
  );

drop policy if exists "sales_update" on public.sales_entries;
create policy "sales_update" on public.sales_entries
  for update to authenticated
  using (private.is_super_admin() or private.is_shop_manager_of(shop_id))
  with check (private.is_super_admin() or private.is_shop_manager_of(shop_id));

drop policy if exists "sales_delete" on public.sales_entries;
create policy "sales_delete" on public.sales_entries
  for delete to authenticated
  using (private.is_super_admin() or private.is_shop_manager_of(shop_id));

-- LEAVE REQUESTS
drop policy if exists "leave_select" on public.leave_requests;
create policy "leave_select" on public.leave_requests
  for select to authenticated
  using (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (employee_id = private.current_staff_id() and private.is_active_member_of(shop_id))
  );

drop policy if exists "leave_insert" on public.leave_requests;
create policy "leave_insert" on public.leave_requests
  for insert to authenticated
  with check (
    private.is_super_admin()
    or private.is_shop_manager_of(shop_id)
    or (
      employee_id = private.current_staff_id()
      and shop_id = private.current_shop_id()
      and private.is_shop_active(shop_id)
      and status = 'pending'
    )
  );

drop policy if exists "leave_update" on public.leave_requests;
create policy "leave_update" on public.leave_requests
  for update to authenticated
  using (private.is_super_admin() or private.is_shop_manager_of(shop_id))
  with check (private.is_super_admin() or private.is_shop_manager_of(shop_id));

drop policy if exists "leave_delete" on public.leave_requests;
create policy "leave_delete" on public.leave_requests
  for delete to authenticated
  using (private.is_super_admin() or private.is_shop_manager_of(shop_id));

-- APP RELEASES
drop policy if exists "releases_select" on public.app_releases;
create policy "releases_select" on public.app_releases
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "releases_manage" on public.app_releases;
create policy "releases_manage" on public.app_releases
  for all to authenticated
  using (private.is_super_admin())
  with check (private.is_super_admin());

-- ---------------------------------------------------------------------------
-- 5. Storage Bucket & RLS Policies for Attendance Selfies (<= 150 KB server cap)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'attendance-selfies',
  'attendance-selfies',
  false,
  153600,
  array['image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "selfies_insert" on storage.objects;
create policy "selfies_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attendance-selfies'
    and (
      private.is_super_admin()
      or (
        (storage.foldername(name))[1] = private.current_shop_id()::text
        and (storage.foldername(name))[2] = private.current_staff_id()::text
        and private.is_active_member_of(private.current_shop_id())
      )
    )
  );

drop policy if exists "selfies_select" on storage.objects;
create policy "selfies_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attendance-selfies'
    and (
      private.is_super_admin()
      or (
        (storage.foldername(name))[1] = private.current_shop_id()::text
        and (
          private.is_shop_manager_of(private.current_shop_id())
          or (storage.foldername(name))[2] = private.current_staff_id()::text
        )
      )
    )
  );

drop policy if exists "selfies_update" on storage.objects;
create policy "selfies_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'attendance-selfies'
    and (storage.foldername(name))[1] = private.current_shop_id()::text
    and (storage.foldername(name))[2] = private.current_staff_id()::text
  )
  with check (
    bucket_id = 'attendance-selfies'
    and (storage.foldername(name))[1] = private.current_shop_id()::text
    and (storage.foldername(name))[2] = private.current_staff_id()::text
  );
