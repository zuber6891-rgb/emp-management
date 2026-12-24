export type UserRole = 'super_admin' | 'shop_owner' | 'shop_admin' | 'employee';

export type ShopStatus = 'active' | 'expired' | 'suspended';

export interface Shop {
  id: string;
  name: string;
  code: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  default_commission_pct: number;
  status: ShopStatus;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface StaffAccount {
  id: string;
  auth_user_id: string;
  auth_email: string;
  shop_id: string | null;
  role: UserRole;
  username: string;
  full_name: string;
  phone: string | null;
  commission_pct: number | null;
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
  updated_at: string;
}

export type AttendanceStatus = 'pending' | 'approved' | 'rejected';

export interface AttendanceLog {
  id: string;
  shop_id: string;
  employee_id: string;
  work_date: string; // YYYY-MM-DD
  check_in_at: string;
  check_out_at: string | null;
  worked_minutes: number;
  check_in_lat: number | null;
  check_in_lng: number | null;
  distance_from_shop_m: number | null;
  check_out_lat: number | null;
  check_out_lng: number | null;
  selfie_path: string | null;
  note: string | null;
  status: AttendanceStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export type AccountEntryType =
  | 'debit_item'
  | 'debit_advance'
  | 'credit_jama'
  | 'commission_payout';

export interface EmpAccountEntry {
  id: string;
  shop_id: string;
  employee_id: string;
  entry_type: AccountEntryType;
  item_name: string;
  quantity: number;
  unit_amount: number;
  total_amount: number;
  entry_date: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export type SalesApprovalStatus = 'pending' | 'approved' | 'rejected';
export type SalesPayoutStatus = 'unpaid' | 'paid';

export interface SalesEntry {
  id: string;
  shop_id: string;
  employee_id: string;
  sale_date: string;
  item_name: string;
  quantity: number;
  unit_amount: number;
  total_amount: number;
  commission_pct: number;
  commission_amount: number;
  approval_status: SalesApprovalStatus;
  approved_by: string | null;
  approved_at: string | null;
  payout_status: SalesPayoutStatus;
  paid_at: string | null;
  paid_by: string | null;
  account_entry_id: string | null;
  notes: string | null;
  created_at: string;
}

export type LeaveStatus = 'pending' | 'approved' | 'rejected';

export interface LeaveRequest {
  id: string;
  shop_id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: LeaveStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
}

export interface AppReleaseInfo {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  releaseNotes?: string | null;
}

export interface SessionContext {
  staff: StaffAccount;
  shop: Shop | null;
}
