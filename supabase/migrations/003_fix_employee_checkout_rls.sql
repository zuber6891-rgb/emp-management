-- Migration 003: Allow employees to check out even after check-in was approved,
-- while preventing employees from self-approving or altering check-in fields.

create or replace function private.guard_attendance_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_super_admin() or private.is_shop_manager_of(old.shop_id) then
    return new;
  end if;

  -- Non-manager employee can ONLY set check-out fields on their own open shift
  new.shop_id := old.shop_id;
  new.employee_id := old.employee_id;
  new.work_date := old.work_date;
  new.check_in_at := old.check_in_at;
  new.check_in_lat := old.check_in_lat;
  new.check_in_lng := old.check_in_lng;
  new.distance_from_shop_m := old.distance_from_shop_m;
  new.selfie_path := old.selfie_path;
  new.status := old.status;
  new.reviewed_by := old.reviewed_by;
  new.reviewed_at := old.reviewed_at;
  new.rejection_reason := old.rejection_reason;

  return new;
end;
$$;

drop trigger if exists trg_guard_attendance_update on public.attendance_logs;
create trigger trg_guard_attendance_update
before update on public.attendance_logs
for each row execute function private.guard_attendance_update();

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
      and check_out_at is not null
    )
  );

notify pgrst, 'reload schema';
