import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Building2,
  Check,
  IndianRupee,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { callManageUsers, supabase } from '../lib/supabase';
import {
  computeAttendanceMetrics,
  computeEmployeeAccountBalance,
  computeSalesSummary,
  formatCurrency,
  formatMinutesAsHours,
  isDateInPeriod,
  toLocalDateKey,
  type ReportPeriod,
} from '../lib/calculations';
import { getCurrentCoords } from '../lib/geolocation';
import type {
  AttendanceLog,
  EmpAccountEntry,
  LeaveRequest,
  SalesEntry,
  Shop,
  StaffAccount,
} from '../types/domain';
import { CalendarAttendanceView } from './CalendarAttendanceView';

interface ShopManagerDashboardProps {
  staff: StaffAccount;
  shop: Shop;
  onLogout: () => void;
  onShopUpdated: (shop: Shop) => void;
}

type ManagerTab = 'approvals' | 'staff' | 'accounts' | 'sales';

export const ShopManagerDashboard: React.FC<ShopManagerDashboardProps> = ({
  staff,
  shop,
  onLogout,
  onShopUpdated,
}) => {
  const [tab, setTab] = useState<ManagerTab>('approvals');
  const [staffList, setStaffList] = useState<StaffAccount[]>([]);
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [entries, setEntries] = useState<EmpAccountEntry[]>([]);
  const [sales, setSales] = useState<SalesEntry[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [selfieUrls, setSelfieUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Approval popup modal
  const [showApprovalPopup, setShowApprovalPopup] = useState(false);
  const [popupDismissedOnce, setPopupDismissedOnce] = useState(false);

  // Staff create modal
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newRole, setNewRole] = useState<'employee' | 'shop_owner'>('employee');
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newCommissionPct, setNewCommissionPct] = useState('');

  // Selected employee drilldown
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');

  // Khata / Account entry form
  const [acctMode, setAcctMode] = useState<'debit' | 'jama'>('debit');
  const [acctType, setAcctType] = useState<'debit_item' | 'debit_advance'>('debit_item');
  const [acctItem, setAcctItem] = useState('');
  const [acctQty, setAcctQty] = useState('1');
  const [acctUnitAmt, setAcctUnitAmt] = useState('');
  const [acctTotal, setAcctTotal] = useState('');
  const [acctDate, setAcctDate] = useState(() => toLocalDateKey(new Date()));
  const [acctNotes, setAcctNotes] = useState('');

  // Shop Settings
  const [shopCommPct, setShopCommPct] = useState(String(shop.default_commission_pct));
  const [geofenceM, setGeofenceM] = useState(String(shop.geofence_radius_m));

  // Sales period
  const [salesPeriod, setSalesPeriod] = useState<ReportPeriod>('day');

  // Password reset modal
  const [resetTarget, setResetTarget] = useState<StaffAccount | null>(null);
  const [resetPw, setResetPw] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [stRes, attRes, acctRes, salesRes, lvRes] = await Promise.all([
        supabase
          .from('staff_accounts')
          .select('*')
          .eq('shop_id', shop.id)
          .order('role')
          .order('full_name'),
        supabase
          .from('attendance_logs')
          .select('*')
          .eq('shop_id', shop.id)
          .order('check_in_at', { ascending: false }),
        supabase
          .from('emp_account_entries')
          .select('*')
          .eq('shop_id', shop.id)
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('sales_entries')
          .select('*')
          .eq('shop_id', shop.id)
          .order('sale_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('leave_requests')
          .select('*')
          .eq('shop_id', shop.id)
          .order('created_at', { ascending: false }),
      ]);

      if (stRes.error) throw stRes.error;
      if (attRes.error) throw attRes.error;
      if (acctRes.error) throw acctRes.error;
      if (salesRes.error) throw salesRes.error;
      if (lvRes.error) throw lvRes.error;

      const list = (stRes.data as StaffAccount[]) || [];
      const attList = (attRes.data as AttendanceLog[]) || [];

      setStaffList(list);
      setLogs(attList);
      setEntries((acctRes.data as EmpAccountEntry[]) || []);
      setSales((salesRes.data as SalesEntry[]) || []);
      setLeaves((lvRes.data as LeaveRequest[]) || []);

      const employees = list.filter((s) => s.role === 'employee');
      if (!selectedStaffId && employees.length > 0) {
        setSelectedStaffId(employees[0].id);
      }

      // Generate signed URLs for pending selfies
      const pendingSelfies = attList.filter((l) => l.status === 'pending' && l.selfie_path);
      if (pendingSelfies.length > 0) {
        const urlMap: Record<string, string> = {};
        await Promise.all(
          pendingSelfies.map(async (l) => {
            if (!l.selfie_path) return;
            const { data } = await supabase.storage
              .from('attendance-selfies')
              .createSignedUrl(l.selfie_path, 3600);
            if (data?.signedUrl) urlMap[l.id] = data.signedUrl;
          }),
        );
        setSelfieUrls(urlMap);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load shop data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();

    const channel = supabase
      .channel(`shop-approvals-${shop.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'attendance_logs', filter: `shop_id=eq.${shop.id}` },
        () => {
          setPopupDismissedOnce(false);
          void loadData();
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'sales_entries', filter: `shop_id=eq.${shop.id}` },
        () => {
          setPopupDismissedOnce(false);
          void loadData();
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'leave_requests', filter: `shop_id=eq.${shop.id}` },
        () => {
          setPopupDismissedOnce(false);
          void loadData();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [shop.id]);

  const staffMap = useMemo(() => {
    const m: Record<string, StaffAccount> = {};
    for (const s of staffList) m[s.id] = s;
    return m;
  }, [staffList]);

  const employeesOnly = useMemo(
    () => staffList.filter((s) => s.role === 'employee'),
    [staffList],
  );

  const pendingAttendance = useMemo(
    () => logs.filter((l) => l.status === 'pending'),
    [logs],
  );
  const pendingSales = useMemo(
    () => sales.filter((s) => s.approval_status === 'pending'),
    [sales],
  );
  const pendingLeaves = useMemo(
    () => leaves.filter((l) => l.status === 'pending'),
    [leaves],
  );
  const totalPendingCount =
    pendingAttendance.length + pendingSales.length + pendingLeaves.length;

  useEffect(() => {
    if (totalPendingCount > 0 && !popupDismissedOnce) {
      setShowApprovalPopup(true);
    }
  }, [totalPendingCount, popupDismissedOnce]);

  const selectedEmployee = staffMap[selectedStaffId] || employeesOnly[0] || null;

  const selectedEmpEntries = useMemo(
    () => (selectedEmployee ? entries.filter((e) => e.employee_id === selectedEmployee.id) : []),
    [entries, selectedEmployee],
  );
  const selectedEmpBalance = useMemo(
    () => computeEmployeeAccountBalance(selectedEmpEntries),
    [selectedEmpEntries],
  );
  const selectedEmpLogs = useMemo(
    () => (selectedEmployee ? logs.filter((l) => l.employee_id === selectedEmployee.id) : []),
    [logs, selectedEmployee],
  );
  const selectedEmpLeaves = useMemo(
    () => (selectedEmployee ? leaves.filter((l) => l.employee_id === selectedEmployee.id) : []),
    [leaves, selectedEmployee],
  );

  const shopSalesSummary = useMemo(
    () => computeSalesSummary(sales, salesPeriod),
    [sales, salesPeriod],
  );

  const handleReviewAttendance = async (id: string, status: 'approved' | 'rejected') => {
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from('attendance_logs')
        .update({
          status,
          reviewed_by: staff.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (updErr) throw updErr;
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review attendance.');
    }
  };

  const handleForceCheckout = async (id: string) => {
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from('attendance_logs')
        .update({ check_out_at: new Date().toISOString() })
        .eq('id', id);
      if (updErr) throw updErr;
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to check out employee.');
    }
  };

  const handleReviewSale = async (id: string, approval_status: 'approved' | 'rejected') => {
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from('sales_entries')
        .update({
          approval_status,
          approved_by: staff.id,
          approved_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (updErr) throw updErr;
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update sale.');
    }
  };

  const handlePayCommission = async (sale: SalesEntry, mode: 'cash' | 'jama') => {
    setError(null);
    setNotice(null);
    try {
      const empName = staffMap[sale.employee_id]?.full_name || 'Employee';
      const { data: acctEntry, error: acctErr } = await supabase
        .from('emp_account_entries')
        .insert({
          shop_id: shop.id,
          employee_id: sale.employee_id,
          entry_type: mode === 'jama' ? 'credit_jama' : 'commission_payout',
          item_name:
            mode === 'jama'
              ? `Commission Jama (${sale.item_name})`
              : `Commission Paid Cash (${sale.item_name})`,
          quantity: 1,
          unit_amount: sale.commission_amount,
          total_amount: sale.commission_amount,
          entry_date: toLocalDateKey(new Date()),
          notes: `${sale.commission_pct}% on sale ₹${sale.total_amount} (${sale.sale_date})`,
          created_by: staff.id,
        })
        .select('id')
        .single();

      if (acctErr) throw acctErr;

      const { error: updErr } = await supabase
        .from('sales_entries')
        .update({
          payout_status: 'paid',
          paid_at: new Date().toISOString(),
          paid_by: staff.id,
          account_entry_id: acctEntry.id,
        })
        .eq('id', sale.id);

      if (updErr) throw updErr;
      setNotice(
        `Commission ${formatCurrency(sale.commission_amount)} marked paid for ${empName}!`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to pay commission.');
    }
  };

  const handleReviewLeave = async (id: string, status: 'approved' | 'rejected') => {
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from('leave_requests')
        .update({
          status,
          reviewed_by: staff.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', id);
      if (updErr) throw updErr;
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to review leave.');
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const createdUsername = newUsername.trim();
      await callManageUsers('create_staff', {
        shopId: shop.id,
        role: newRole,
        username: createdUsername,
        fullName: newFullName.trim() || createdUsername,
        phone: newPhone.trim() || undefined,
        password: newPassword,
        commissionPct: newCommissionPct || undefined,
      });
      setShowAddStaff(false);
      setNewUsername('');
      setNewFullName('');
      setNewPhone('');
      setNewPassword('');
      setNewCommissionPct('');
      setNotice(
        `Created ${newRole === 'shop_owner' ? 'Shop Manager (Owner)' : 'Employee'}! Login with Shop: "${shop.name}", Username: "${createdUsername}".`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create staff.');
    }
  };

  const handleDeleteStaff = async (target: StaffAccount) => {
    if (!window.confirm(`Delete ${target.full_name} (${target.username})?`)) return;
    setError(null);
    try {
      await callManageUsers('delete_staff', { staffId: target.id });
      setNotice('Staff member deleted.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete staff.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    try {
      await callManageUsers('reset_staff_password', {
        staffId: resetTarget.id,
        newPassword: resetPw,
      });
      setResetTarget(null);
      setResetPw('');
      setNotice('Password updated!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password.');
    }
  };

  const handleAcctQtyOrAmtChange = (nextQty: string, nextAmt: string) => {
    setAcctQty(nextQty);
    setAcctUnitAmt(nextAmt);
    const q = Number(nextQty);
    const a = Number(nextAmt);
    if (!Number.isNaN(q) && !Number.isNaN(a) && nextAmt !== '') {
      setAcctTotal(String(Math.round(q * a * 100) / 100));
    }
  };

  const handleSubmitAccountEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee) return;
    setError(null);
    setNotice(null);

    const total = Number(acctTotal);
    if (total <= 0) {
      setError('Enter a valid amount greater than 0.');
      return;
    }

    const entryType = acctMode === 'jama' ? 'credit_jama' : acctType;
    const itemName =
      acctItem.trim() ||
      (acctMode === 'jama' ? 'Payment Jama' : acctType === 'debit_advance' ? 'Cash Advance / Uchhal' : 'Shop Item');

    try {
      const { error: insErr } = await supabase.from('emp_account_entries').insert({
        shop_id: shop.id,
        employee_id: selectedEmployee.id,
        entry_type: entryType,
        item_name: itemName,
        quantity: acctMode === 'jama' ? 1 : Math.max(0.01, Number(acctQty) || 1),
        unit_amount: acctMode === 'jama' ? total : Number(acctUnitAmt) || total,
        total_amount: total,
        entry_date: acctDate,
        notes: acctNotes.trim() || null,
        created_by: staff.id,
      });
      if (insErr) throw insErr;

      setAcctItem('');
      setAcctQty('1');
      setAcctUnitAmt('');
      setAcctTotal('');
      setAcctNotes('');
      setNotice(
        acctMode === 'jama'
          ? `Jama payment of ${formatCurrency(total)} recorded!`
          : `Debit entry of ${formatCurrency(total)} added!`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save account entry.');
    }
  };

  const handleSaveShopSettings = async (captureLocation: boolean) => {
    setError(null);
    setNotice(null);
    try {
      const updates: Record<string, unknown> = {
        default_commission_pct: Number(shopCommPct) || 1,
        geofence_radius_m: Math.max(10, Number(geofenceM) || 200),
      };
      if (captureLocation) {
        const c = await getCurrentCoords();
        updates.latitude = c.lat;
        updates.longitude = c.lng;
      }
      const { data, error: updErr } = await supabase
        .from('shops')
        .update(updates)
        .eq('id', shop.id)
        .select('*')
        .single();
      if (updErr) throw updErr;
      if (data) onShopUpdated(data as Shop);
      setNotice(captureLocation ? 'Shop GPS location & settings saved!' : 'Shop settings saved!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save shop settings.');
    }
  };

  const previewJamaAmount = acctMode === 'jama' ? Number(acctTotal) || 0 : 0;
  const previewNewBalance = selectedEmpBalance.remainingBalance - previewJamaAmount;

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="sticky top-0 z-20 bg-brand-700 text-white px-4 py-3 shadow">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div>
            <h1 className="text-base font-bold">{shop.name}</h1>
            <p className="text-xs text-brand-100">
              {staff.full_name} • {staff.role === 'shop_owner' ? 'Shop Owner' : 'Shop Admin'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {totalPendingCount > 0 && (
              <button
                type="button"
                onClick={() => setShowApprovalPopup(true)}
                className="relative rounded-xl bg-amber-400 px-2.5 py-2 text-xs font-bold text-slate-900"
              >
                <BellRing className="inline h-3.5 w-3.5 mr-1" />
                {totalPendingCount}
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-xl bg-white/15 p-2 hover:bg-white/25"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/25"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl p-4 space-y-4">
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs text-emerald-700">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">
            Loading shop workspace...
          </div>
        ) : (
          <>
            {/* TAB 1: APPROVALS & SHOP SETTINGS */}
            {tab === 'approvals' && (
              <div className="space-y-4">
                {/* Pending Attendance */}
                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">
                      Pending Login Approvals ({pendingAttendance.length})
                    </h2>
                  </div>
                  {pendingAttendance.length === 0 ? (
                    <p className="text-xs text-slate-500">No pending attendance requests.</p>
                  ) : (
                    pendingAttendance.map((att) => (
                      <div
                        key={att.id}
                        className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          {selfieUrls[att.id] && (
                            <img
                              src={selfieUrls[att.id]}
                              alt="Selfie"
                              className="h-14 w-14 rounded-xl object-cover ring-1 ring-slate-300"
                            />
                          )}
                          <div className="text-xs">
                            <div className="font-bold text-slate-900">
                              {staffMap[att.employee_id]?.full_name || 'Employee'}
                            </div>
                            <div className="text-slate-600">
                              {att.work_date} at{' '}
                              {new Date(att.check_in_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                            {att.distance_from_shop_m !== null && (
                              <div className="text-[11px] font-semibold text-brand-700">
                                {att.distance_from_shop_m}m from shop
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleReviewAttendance(att.id, 'approved')}
                            className="rounded-xl bg-emerald-600 p-2 text-white hover:bg-emerald-700"
                            title="Approve"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewAttendance(att.id, 'rejected')}
                            className="rounded-xl bg-red-600 p-2 text-white hover:bg-red-700"
                            title="Reject"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Currently Active Shifts (Admin can also clock out) */}
                {logs.some((l) => l.check_out_at === null && l.status === 'approved') && (
                  <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2">
                    <h2 className="text-sm font-bold text-slate-900">Currently Logged In Staff</h2>
                    {logs
                      .filter((l) => l.check_out_at === null && l.status === 'approved')
                      .map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-bold">
                              {staffMap[att.employee_id]?.full_name || 'Employee'}
                            </span>
                            <span className="ml-2 text-slate-500">
                              since{' '}
                              {new Date(att.check_in_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleForceCheckout(att.id)}
                            className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Mark Logout
                          </button>
                        </div>
                      ))}
                  </div>
                )}

                {/* Pending Leave Requests */}
                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">
                    Pending Leave Requests ({pendingLeaves.length})
                  </h2>
                  {pendingLeaves.length === 0 ? (
                    <p className="text-xs text-slate-500">No pending leave requests.</p>
                  ) : (
                    pendingLeaves.map((lv) => (
                      <div
                        key={lv.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-900">
                            {staffMap[lv.employee_id]?.full_name || 'Employee'}
                          </div>
                          <div className="text-slate-600">
                            {lv.start_date} → {lv.end_date}
                          </div>
                          <div className="text-slate-500">{lv.reason}</div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleReviewLeave(lv.id, 'approved')}
                            className="rounded-xl bg-emerald-600 p-2 text-white"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReviewLeave(lv.id, 'rejected')}
                            className="rounded-xl bg-red-600 p-2 text-white"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Shop Settings (GPS + Default Commission %) */}
                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Building2 className="h-4 w-4 text-brand-600" />
                    Shop Settings & GPS Geofence
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Default Commission (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        value={shopCommPct}
                        onChange={(e) => setShopCommPct(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Shop Radius (meters)
                      </label>
                      <input
                        type="number"
                        min="10"
                        value={geofenceM}
                        onChange={(e) => setGeofenceM(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="text-xs text-slate-500">
                    Saved Shop GPS:{' '}
                    {shop.latitude != null && shop.longitude != null
                      ? `${shop.latitude.toFixed(5)}, ${shop.longitude.toFixed(5)}`
                      : 'Not set yet'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveShopSettings(false)}
                      className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                    >
                      Save Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveShopSettings(true)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      <MapPin className="h-3.5 w-3.5 text-brand-600" />
                      Set Shop GPS to Current Location
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: STAFF & ATTENDANCE */}
            {tab === 'staff' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    Shop Staff ({staffList.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowAddStaff((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    <Plus className="h-4 w-4" /> Add Emp / Owner
                  </button>
                </div>

                {showAddStaff && (
                  <form
                    onSubmit={handleCreateStaff}
                    className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setNewRole('employee')}
                        className={`rounded-xl border py-2 text-xs font-semibold ${
                          newRole === 'employee'
                            ? 'border-brand-600 bg-brand-50 text-brand-700'
                            : 'border-slate-200'
                        }`}
                      >
                        Employee
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewRole('shop_owner')}
                        className={`rounded-xl border py-2 text-xs font-semibold ${
                          newRole === 'shop_owner'
                            ? 'border-brand-600 bg-brand-50 text-brand-700'
                            : 'border-slate-200'
                        }`}
                      >
                        Shop Owner (Co-Owner)
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        required
                        value={newFullName}
                        onChange={(e) => setNewFullName(e.target.value)}
                        placeholder="Full Name *"
                        className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        required
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        placeholder="Login Username *"
                        className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        required
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Password (min 6 chars) *"
                        className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                      <input
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder="Phone (optional)"
                        className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                      {newRole === 'employee' && (
                        <input
                          type="number"
                          step="0.1"
                          value={newCommissionPct}
                          onChange={(e) => setNewCommissionPct(e.target.value)}
                          placeholder={`Commission % (default ${shop.default_commission_pct}%)`}
                          className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                        />
                      )}
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddStaff(false)}
                        className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                      >
                        Create Account
                      </button>
                    </div>
                  </form>
                )}

                {/* All Employees Summary Table */}
                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    All Staff Summary (Tap an employee to inspect Calendar & Balance)
                  </div>
                  {staffList.map((member) => {
                    const mEntries = entries.filter((e) => e.employee_id === member.id);
                    const bal = computeEmployeeAccountBalance(mEntries).remainingBalance;
                    const mLogs = logs.filter((l) => l.employee_id === member.id);
                    const metrics = computeAttendanceMetrics(mLogs, 'month', new Date());
                    const isSelected = selectedEmployee?.id === member.id;

                    return (
                      <div
                        key={member.id}
                        onClick={() => setSelectedStaffId(member.id)}
                        className={`cursor-pointer rounded-xl border p-3 transition ${
                          isSelected
                            ? 'border-brand-600 bg-brand-50/50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {member.full_name}{' '}
                              <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                                {member.role.replace('_', ' ')}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500">
                              @{member.username} • Month: {metrics.monthDaysLoggedIn}d (
                              {formatMinutesAsHours(metrics.monthWorkedMinutes)}) • Year:{' '}
                              {metrics.yearDaysLoggedIn}d
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {member.role === 'employee' && (
                              <div className="text-right">
                                <div className="text-[10px] text-slate-500">Balance</div>
                                <div className="text-xs font-bold text-slate-900">
                                  {formatCurrency(bal)}
                                </div>
                              </div>
                            )}
                            {member.role !== 'shop_admin' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteStaff(member);
                                }}
                                className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setResetTarget(member);
                              setResetPw('');
                            }}
                            className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                          >
                            Reset Password
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {selectedEmployee && (
                  <CalendarAttendanceView
                    logs={selectedEmpLogs}
                    leaves={selectedEmpLeaves}
                    title={`${selectedEmployee.full_name}'s Attendance Calendar`}
                  />
                )}
              </div>
            )}

            {/* TAB 3: EMP ACCOUNT / KHATA (DEBITS & JAMA) */}
            {tab === 'accounts' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3">
                  <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
                    Select Employee
                  </label>
                  <select
                    value={selectedEmployee?.id || ''}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold"
                  >
                    {employeesOnly.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name} (@{emp.username})
                      </option>
                    ))}
                  </select>

                  {selectedEmployee && (
                    <div className="grid grid-cols-3 gap-2 text-center pt-1">
                      <div className="rounded-xl bg-red-50 p-2.5">
                        <div className="text-[11px] text-red-700">Total Debits</div>
                        <div className="text-sm font-bold text-red-800">
                          {formatCurrency(selectedEmpBalance.totalDebits)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-emerald-50 p-2.5">
                        <div className="text-[11px] text-emerald-700">Total Jama</div>
                        <div className="text-sm font-bold text-emerald-800">
                          {formatCurrency(selectedEmpBalance.totalJama)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-brand-50 p-2.5">
                        <div className="text-[11px] text-brand-700">Current Balance</div>
                        <div className="text-sm font-bold text-brand-900">
                          {formatCurrency(selectedEmpBalance.remainingBalance)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {selectedEmployee ? (
                  <>
                    <form
                      onSubmit={handleSubmitAccountEntry}
                      className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3"
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setAcctMode('debit')}
                          className={`rounded-xl border py-2.5 text-xs font-bold ${
                            acctMode === 'debit'
                              ? 'border-red-600 bg-red-50 text-red-700'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          Add Advance / Item / Uchhal
                        </button>
                        <button
                          type="button"
                          onClick={() => setAcctMode('jama')}
                          className={`rounded-xl border py-2.5 text-xs font-bold ${
                            acctMode === 'jama'
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          Payment Jama (Deposit)
                        </button>
                      </div>

                      {acctMode === 'debit' ? (
                        <>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setAcctType('debit_item')}
                              className={`flex-1 rounded-xl border py-1.5 text-xs font-semibold ${
                                acctType === 'debit_item'
                                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                                  : 'border-slate-200'
                              }`}
                            >
                              Item Taken
                            </button>
                            <button
                              type="button"
                              onClick={() => setAcctType('debit_advance')}
                              className={`flex-1 rounded-xl border py-1.5 text-xs font-semibold ${
                                acctType === 'debit_advance'
                                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                                  : 'border-slate-200'
                              }`}
                            >
                              Advance / Uchhal Cash
                            </button>
                          </div>
                          <input
                            value={acctItem}
                            onChange={(e) => setAcctItem(e.target.value)}
                            placeholder="Item / Reason (e.g. Joining Advance, Mobile, Uchhal)"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                          />
                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={acctQty}
                              onChange={(e) => handleAcctQtyOrAmtChange(e.target.value, acctUnitAmt)}
                              placeholder="Qty"
                              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                            />
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={acctUnitAmt}
                              onChange={(e) => handleAcctQtyOrAmtChange(acctQty, e.target.value)}
                              placeholder="Amount"
                              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                            />
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              required
                              value={acctTotal}
                              onChange={(e) => setAcctTotal(e.target.value)}
                              placeholder="Total *"
                              className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                            />
                          </div>
                        </>
                      ) : (
                        <div className="space-y-3">
                          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs space-y-1">
                            <div className="flex justify-between">
                              <span>Current Balance:</span>
                              <span className="font-bold">
                                {formatCurrency(selectedEmpBalance.remainingBalance)}
                              </span>
                            </div>
                            <div className="flex justify-between text-emerald-700">
                              <span>Jama Amount:</span>
                              <span className="font-bold">- {formatCurrency(previewJamaAmount)}</span>
                            </div>
                            <div className="border-t border-emerald-200 pt-1 flex justify-between text-sm font-bold text-slate-900">
                              <span>New Remaining Balance:</span>
                              <span>{formatCurrency(previewNewBalance)}</span>
                            </div>
                          </div>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={acctTotal}
                            onChange={(e) => setAcctTotal(e.target.value)}
                            placeholder="Jama Amount (Paise Jama) *"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-bold"
                          />
                          <input
                            value={acctItem}
                            onChange={(e) => setAcctItem(e.target.value)}
                            placeholder="Payment description (e.g. Payment Day Jama)"
                            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={acctDate}
                          onChange={(e) => setAcctDate(e.target.value)}
                          className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                        <input
                          value={acctNotes}
                          onChange={(e) => setAcctNotes(e.target.value)}
                          placeholder="Notes (optional)"
                          className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>

                      <button
                        type="submit"
                        className={`w-full rounded-xl py-2.5 text-sm font-semibold text-white ${
                          acctMode === 'jama'
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-brand-600 hover:bg-brand-700'
                        }`}
                      >
                        {acctMode === 'jama' ? 'Submit Jama Payment' : 'Submit Account Entry'}
                      </button>
                    </form>

                    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2">
                      <div className="text-sm font-bold text-slate-900">
                        {selectedEmployee.full_name} — Passbook History
                      </div>
                      {selectedEmpEntries.length === 0 ? (
                        <p className="text-xs text-slate-500">No entries yet.</p>
                      ) : (
                        selectedEmpEntries.map((e) => {
                          const isJama = e.entry_type === 'credit_jama';
                          const isComm = e.entry_type === 'commission_payout';
                          return (
                            <div
                              key={e.id}
                              className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                            >
                              <div>
                                <div className="font-semibold text-slate-900">{e.item_name}</div>
                                <div className="text-slate-500">
                                  {e.entry_date} • Qty {e.quantity} × {formatCurrency(e.unit_amount)}
                                </div>
                              </div>
                              <div className="text-right">
                                <div
                                  className={`font-bold ${
                                    isJama
                                      ? 'text-emerald-600'
                                      : isComm
                                        ? 'text-brand-600'
                                        : 'text-red-600'
                                  }`}
                                >
                                  {isJama ? '-' : isComm ? '' : '+'}
                                  {formatCurrency(e.total_amount)}
                                </div>
                                <div className="text-[10px] uppercase font-semibold text-slate-500">
                                  {isJama ? 'Jama' : isComm ? 'Comm Paid' : 'Debit'}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                ) : (
                  <div className="rounded-2xl bg-white p-6 text-center text-xs text-slate-500">
                    Add an employee first from the Staff tab to manage accounts.
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: SALES & COMMISSION */}
            {tab === 'sales' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">
                      Shop Sales & Commission ({shop.default_commission_pct}%)
                    </h2>
                    <div className="inline-flex rounded-xl bg-slate-100 p-1">
                      {(['day', 'week', 'month', 'year'] as ReportPeriod[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setSalesPeriod(p)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize ${
                            salesPeriod === p ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <div className="text-[11px] text-slate-500">Approved Sales</div>
                      <div className="text-sm font-bold">
                        {formatCurrency(shopSalesSummary.approvedSales)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-2.5">
                      <div className="text-[11px] text-amber-700">Unpaid Comm</div>
                      <div className="text-sm font-bold text-amber-800">
                        {formatCurrency(shopSalesSummary.unpaidCommission)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-2.5">
                      <div className="text-[11px] text-emerald-700">Paid Comm</div>
                      <div className="text-sm font-bold text-emerald-800">
                        {formatCurrency(shopSalesSummary.paidCommission)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2.5">
                  <div className="text-sm font-bold text-slate-900 capitalize">
                    Sales Entries ({salesPeriod})
                  </div>
                  {sales.filter((s) => isDateInPeriod(s.sale_date, salesPeriod, new Date())).length ===
                  0 ? (
                    <p className="text-xs text-slate-500">No sales entries in this {salesPeriod}.</p>
                  ) : (
                    sales
                      .filter((s) => isDateInPeriod(s.sale_date, salesPeriod, new Date()))
                      .map((s) => (
                        <div
                          key={s.id}
                          className="rounded-xl border border-slate-200 p-3 text-xs space-y-2"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="font-bold text-slate-900">
                                {staffMap[s.employee_id]?.full_name || 'Employee'} — {s.item_name}
                              </div>
                              <div className="text-slate-500">
                                {s.sale_date} • Qty {s.quantity} • Sale{' '}
                                <span className="font-semibold text-slate-800">
                                  {formatCurrency(s.total_amount)}
                                </span>
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-bold text-brand-700">
                                Comm: {formatCurrency(s.commission_amount)} ({s.commission_pct}%)
                              </div>
                              <div className="text-[10px] font-semibold capitalize text-slate-500">
                                {s.approval_status} • {s.payout_status}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {s.approval_status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleReviewSale(s.id, 'approved')}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                                >
                                  Approve Sale
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleReviewSale(s.id, 'rejected')}
                                  className="rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {s.approval_status === 'approved' && s.payout_status === 'unpaid' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handlePayCommission(s, 'cash')}
                                  className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                                >
                                  <IndianRupee className="h-3 w-3" /> Pay Cash (Mark Paid)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handlePayCommission(s, 'jama')}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white"
                                >
                                  Adjust in Emp Balance (Jama)
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Pending Approvals Popup Modal */}
      {showApprovalPopup && totalPendingCount > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BellRing className="h-5 w-5 text-amber-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Pending Approvals ({totalPendingCount})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPopupDismissedOnce(true);
                  setShowApprovalPopup(false);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pendingAttendance.map((att) => (
              <div key={att.id} className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
                <div className="flex items-center gap-3">
                  {selfieUrls[att.id] && (
                    <img
                      src={selfieUrls[att.id]}
                      alt="Selfie"
                      className="h-14 w-14 rounded-lg object-cover"
                    />
                  )}
                  <div>
                    <div className="font-bold text-slate-900">
                      Login Request: {staffMap[att.employee_id]?.full_name}
                    </div>
                    <div className="text-slate-600">
                      {att.work_date} at{' '}
                      {new Date(att.check_in_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReviewAttendance(att.id, 'approved')}
                    className="flex-1 rounded-lg bg-emerald-600 py-1.5 font-semibold text-white"
                  >
                    Approve Login
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewAttendance(att.id, 'rejected')}
                    className="flex-1 rounded-lg bg-red-600 py-1.5 font-semibold text-white"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}

            {pendingSales.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
                <div className="font-bold text-slate-900">
                  Sale Entry: {staffMap[s.employee_id]?.full_name} — {s.item_name} (
                  {formatCurrency(s.total_amount)})
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReviewSale(s.id, 'approved')}
                    className="flex-1 rounded-lg bg-emerald-600 py-1.5 font-semibold text-white"
                  >
                    Approve Sale
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewSale(s.id, 'rejected')}
                    className="flex-1 rounded-lg bg-red-600 py-1.5 font-semibold text-white"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}

            {pendingLeaves.map((lv) => (
              <div key={lv.id} className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
                <div className="font-bold text-slate-900">
                  Leave Request: {staffMap[lv.employee_id]?.full_name}
                </div>
                <div className="text-slate-600">
                  {lv.start_date} → {lv.end_date}: {lv.reason}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleReviewLeave(lv.id, 'approved')}
                    className="flex-1 rounded-lg bg-emerald-600 py-1.5 font-semibold text-white"
                  >
                    Approve Leave
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewLeave(lv.id, 'rejected')}
                    className="flex-1 rounded-lg bg-red-600 py-1.5 font-semibold text-white"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleResetPassword} className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-3">
            <h3 className="text-base font-bold">Reset Password: {resetTarget.full_name}</h3>
            <input
              type="password"
              required
              minLength={6}
              value={resetPw}
              onChange={(e) => setResetPw(e.target.value)}
              placeholder="New Password (min 6 chars)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Update Password
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white safe-bottom">
        <div className="mx-auto grid max-w-4xl grid-cols-4">
          {[
            { id: 'approvals', label: 'Approvals', icon: BellRing, badge: totalPendingCount },
            { id: 'staff', label: 'Staff', icon: Users, badge: 0 },
            { id: 'accounts', label: 'Khata/Jama', icon: Wallet, badge: 0 },
            { id: 'sales', label: 'Sales', icon: ShoppingBag, badge: pendingSales.length },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as ManagerTab)}
                className={`relative flex flex-col items-center justify-center py-2.5 text-[11px] font-semibold ${
                  active ? 'text-brand-600' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5 mb-0.5" />
                {item.label}
                {item.badge > 0 && (
                  <span className="absolute top-1.5 right-5 rounded-full bg-amber-500 px-1.5 text-[9px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
