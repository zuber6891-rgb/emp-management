import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  PlaneTakeoff,
  RefreshCw,
  ShoppingBag,
  Wallet,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  computeEmployeeAccountBalance,
  computeSalesSummary,
  distanceMeters,
  formatCurrency,
  toLocalDateKey,
  type ReportPeriod,
} from '../lib/calculations';
import { compressSelfieToUnder100KB } from '../lib/imageCompress';
import { captureNativeSelfieDataUrl, getCurrentCoords } from '../lib/geolocation';
import type {
  AttendanceLog,
  EmpAccountEntry,
  LeaveRequest,
  SalesEntry,
  Shop,
  StaffAccount,
} from '../types/domain';
import { CalendarAttendanceView } from './CalendarAttendanceView';

interface EmployeeDashboardProps {
  staff: StaffAccount;
  shop: Shop;
  onLogout: () => void;
}

type EmpTab = 'attendance' | 'account' | 'sales' | 'leave';

export const EmployeeDashboard: React.FC<EmployeeDashboardProps> = ({
  staff,
  shop,
  onLogout,
}) => {
  const [tab, setTab] = useState<EmpTab>('attendance');
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [entries, setEntries] = useState<EmpAccountEntry[]>([]);
  const [sales, setSales] = useState<SalesEntry[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Check-in selfie + GPS state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selfieBlob, setSelfieBlob] = useState<Blob | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [selfieSizeKb, setSelfieSizeKb] = useState<number | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number; distM: number | null } | null>(
    null,
  );
  const [checkInNote, setCheckInNote] = useState('');
  const [customCheckInTime, setCustomCheckInTime] = useState('');
  const [submittingCheckIn, setSubmittingCheckIn] = useState(false);

  // Sales entry state
  const [saleItem, setSaleItem] = useState('');
  const [saleQty, setSaleQty] = useState('1');
  const [saleUnitAmt, setSaleUnitAmt] = useState('');
  const [saleTotal, setSaleTotal] = useState('');
  const [saleNotes, setSaleNotes] = useState('');
  const [salesPeriod, setSalesPeriod] = useState<ReportPeriod>('day');

  // Leave request state
  const [leaveStart, setLeaveStart] = useState(() => toLocalDateKey(new Date()));
  const [leaveEnd, setLeaveEnd] = useState(() => toLocalDateKey(new Date()));
  const [leaveReason, setLeaveReason] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [attRes, acctRes, salesRes, leaveRes] = await Promise.all([
        supabase
          .from('attendance_logs')
          .select('*')
          .eq('employee_id', staff.id)
          .order('check_in_at', { ascending: false }),
        supabase
          .from('emp_account_entries')
          .select('*')
          .eq('employee_id', staff.id)
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('sales_entries')
          .select('*')
          .eq('employee_id', staff.id)
          .order('sale_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('leave_requests')
          .select('*')
          .eq('employee_id', staff.id)
          .order('created_at', { ascending: false }),
      ]);

      if (attRes.error) throw attRes.error;
      if (acctRes.error) throw acctRes.error;
      if (salesRes.error) throw salesRes.error;
      if (leaveRes.error) throw leaveRes.error;

      setLogs((attRes.data as AttendanceLog[]) || []);
      setEntries((acctRes.data as EmpAccountEntry[]) || []);
      setSales((salesRes.data as SalesEntry[]) || []);
      setLeaves((leaveRes.data as LeaveRequest[]) || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [staff.id]);

  const activeShift = useMemo(
    () => logs.find((l) => l.check_out_at === null && l.status !== 'rejected') || null,
    [logs],
  );

  const accountSummary = useMemo(() => computeEmployeeAccountBalance(entries), [entries]);
  const salesSummary = useMemo(() => computeSalesSummary(sales, salesPeriod), [sales, salesPeriod]);
  const effectiveCommissionPct = staff.commission_pct ?? shop.default_commission_pct;

  const handleCaptureLocation = async () => {
    setError(null);
    try {
      const c = await getCurrentCoords();
      const distM =
        shop.latitude != null && shop.longitude != null
          ? distanceMeters(c.lat, c.lng, shop.latitude, shop.longitude)
          : null;
      setCoords({ ...c, distM });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fetch GPS location.');
    }
  };

  const handleTakeSelfie = async () => {
    setError(null);
    try {
      const nativeDataUrl = await captureNativeSelfieDataUrl();
      if (nativeDataUrl) {
        const compressed = await compressSelfieToUnder100KB(nativeDataUrl);
        setSelfieBlob(compressed.blob);
        setSelfiePreview(compressed.previewUrl);
        setSelfieSizeKb(Math.round(compressed.sizeBytes / 1024));
      } else {
        fileInputRef.current?.click();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Camera capture failed.');
    }
  };

  const handleWebFileSelfie = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressSelfieToUnder100KB(file);
      setSelfieBlob(compressed.blob);
      setSelfiePreview(compressed.previewUrl);
      setSelfieSizeKb(Math.round(compressed.sizeBytes / 1024));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress selfie.');
    }
  };

  const handleCheckInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!selfieBlob) {
      setError('Selfie photo is required before logging in at the shop.');
      return;
    }

    setSubmittingCheckIn(true);
    try {
      let currentCoords = coords;
      if (!currentCoords) {
        try {
          const c = await getCurrentCoords();
          const distM =
            shop.latitude != null && shop.longitude != null
              ? distanceMeters(c.lat, c.lng, shop.latitude, shop.longitude)
              : null;
          currentCoords = { ...c, distM };
          setCoords(currentCoords);
        } catch {
          // Proceed even if GPS unavailable unless user prefers strict geofence
        }
      }

      const todayKey = toLocalDateKey(new Date());
      const checkInIso = customCheckInTime
        ? new Date(`${todayKey}T${customCheckInTime}:00`).toISOString()
        : new Date().toISOString();

      const selfiePath = `${shop.id}/${staff.id}/${todayKey}_${Date.now()}.jpg`;
      const { error: uploadErr } = await supabase.storage
        .from('attendance-selfies')
        .upload(selfiePath, selfieBlob, {
          contentType: 'image/jpeg',
          upsert: true,
        });

      if (uploadErr) throw uploadErr;

      const { error: insErr } = await supabase.from('attendance_logs').insert({
        shop_id: shop.id,
        employee_id: staff.id,
        work_date: todayKey,
        check_in_at: checkInIso,
        check_in_lat: currentCoords?.lat ?? null,
        check_in_lng: currentCoords?.lng ?? null,
        distance_from_shop_m: currentCoords?.distM ?? null,
        selfie_path: selfiePath,
        note: checkInNote.trim() || null,
        status: 'pending',
      });

      if (insErr) throw insErr;

      setSelfieBlob(null);
      setSelfiePreview(null);
      setSelfieSizeKb(null);
      setCheckInNote('');
      setCustomCheckInTime('');
      setNotice('Login time + selfie sent to Shop Manager for approval!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setSubmittingCheckIn(false);
    }
  };

  const handleCheckOut = async () => {
    if (!activeShift) return;
    setError(null);
    try {
      let c: { lat: number; lng: number } | null = null;
      try {
        c = await getCurrentCoords();
      } catch {
        // optional on check-out
      }
      const { error: updErr } = await supabase
        .from('attendance_logs')
        .update({
          check_out_at: new Date().toISOString(),
          check_out_lat: c?.lat ?? null,
          check_out_lng: c?.lng ?? null,
        })
        .eq('id', activeShift.id);

      if (updErr) throw updErr;
      setNotice('Logout time recorded!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-out failed.');
    }
  };

  const handleSaleQtyOrAmtChange = (nextQty: string, nextAmt: string) => {
    setSaleQty(nextQty);
    setSaleUnitAmt(nextAmt);
    const q = Number(nextQty);
    const a = Number(nextAmt);
    if (!Number.isNaN(q) && !Number.isNaN(a) && nextAmt !== '') {
      setSaleTotal(String(Math.round(q * a * 100) / 100));
    }
  };

  const handleSubmitSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const total = Number(saleTotal);
    if (!saleItem.trim() || total <= 0) {
      setError('Enter item name and a valid total amount.');
      return;
    }
    try {
      const { error: insErr } = await supabase.from('sales_entries').insert({
        shop_id: shop.id,
        employee_id: staff.id,
        sale_date: toLocalDateKey(new Date()),
        item_name: saleItem.trim(),
        quantity: Math.max(0.01, Number(saleQty) || 1),
        unit_amount: Number(saleUnitAmt) || total,
        total_amount: total,
        commission_pct: effectiveCommissionPct,
        notes: saleNotes.trim() || null,
      });
      if (insErr) throw insErr;
      setSaleItem('');
      setSaleQty('1');
      setSaleUnitAmt('');
      setSaleTotal('');
      setSaleNotes('');
      setNotice('Sales entry submitted for admin approval!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit sale.');
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!leaveReason.trim()) {
      setError('Please enter a reason for leave.');
      return;
    }
    try {
      const { error: insErr } = await supabase.from('leave_requests').insert({
        shop_id: shop.id,
        employee_id: staff.id,
        start_date: leaveStart,
        end_date: leaveEnd,
        reason: leaveReason.trim(),
      });
      if (insErr) throw insErr;
      setLeaveReason('');
      setNotice('Leave request sent to Shop Manager/Owner for approval!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request leave.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      <header className="sticky top-0 z-20 bg-brand-700 text-white px-4 py-3 shadow">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <div>
            <h1 className="text-base font-bold">{staff.full_name}</h1>
            <p className="text-xs text-brand-100">
              {shop.name} • Employee ({staff.username})
            </p>
          </div>
          <div className="flex items-center gap-2">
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

      <main className="mx-auto max-w-2xl p-4 space-y-4">
        {/* Top Balance & Commission Summary */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200">
            <div className="text-[11px] font-medium text-slate-500">Remaining Balance on Me</div>
            <div className="mt-0.5 text-lg font-bold text-slate-900">
              {formatCurrency(accountSummary.remainingBalance)}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200">
            <div className="text-[11px] font-medium text-slate-500">
              Commission ({effectiveCommissionPct}%)
            </div>
            <div className="mt-0.5 text-lg font-bold text-emerald-600">
              {formatCurrency(salesSummary.unpaidCommission)}
              <span className="ml-1 text-[10px] font-normal text-slate-500">unpaid</span>
            </div>
          </div>
        </div>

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
            Loading your dashboard...
          </div>
        ) : (
          <>
            {tab === 'attendance' && (
              <div className="space-y-4">
                {activeShift ? (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-bold text-emerald-900">
                          Currently Checked In
                        </div>
                        <div className="text-xs text-emerald-700">
                          Since{' '}
                          {new Date(activeShift.check_in_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          • Approval: <span className="font-semibold capitalize">{activeShift.status}</span>
                        </div>
                      </div>
                      <Clock className="h-6 w-6 text-emerald-600" />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCheckOut()}
                      className="w-full rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
                    >
                      Logout / Check Out Now
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleCheckInSubmit}
                    className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3"
                  >
                    <h2 className="text-sm font-bold text-slate-900">
                      Shop Login / Check-In (GPS + Selfie ≤ 100 KB)
                    </h2>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCaptureLocation()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                      >
                        <MapPin className="h-3.5 w-3.5 text-brand-600" />
                        {coords ? 'Location Captured' : 'Capture GPS Location'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleTakeSelfie()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-50 border border-brand-200 px-3 py-2 text-xs font-semibold text-brand-700"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        {selfieBlob ? 'Retake Selfie' : 'Take Selfie (Required)'}
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        capture="user"
                        onChange={handleWebFileSelfie}
                        className="hidden"
                      />
                    </div>

                    {coords && (
                      <div className="text-xs text-slate-600">
                        GPS: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                        {coords.distM !== null && (
                          <span className="ml-2 font-semibold text-brand-700">
                            ({coords.distM}m from shop)
                          </span>
                        )}
                      </div>
                    )}

                    {selfiePreview && (
                      <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-2 border border-slate-200">
                        <img
                          src={selfiePreview}
                          alt="Selfie preview"
                          className="h-16 w-16 rounded-lg object-cover"
                        />
                        <div className="text-xs">
                          <div className="font-semibold text-emerald-700 flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Ready to upload
                          </div>
                          <div className="text-slate-500">
                            Compressed size: <span className="font-bold">{selfieSizeKb} KB</span>{' '}
                            (≤ 100 KB)
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Login Time (optional)
                        </label>
                        <input
                          type="time"
                          value={customCheckInTime}
                          onChange={(e) => setCustomCheckInTime(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Note (optional)
                        </label>
                        <input
                          type="text"
                          value={checkInNote}
                          onChange={(e) => setCheckInNote(e.target.value)}
                          placeholder="Arrived at shop"
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submittingCheckIn}
                      className="w-full rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
                    >
                      {submittingCheckIn ? 'Uploading Selfie & Submitting...' : 'Submit Login Time'}
                    </button>
                  </form>
                )}

                <CalendarAttendanceView
                  logs={logs}
                  leaves={leaves}
                  title="My Attendance Calendar"
                />
              </div>
            )}

            {tab === 'account' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2">
                  <h2 className="text-sm font-bold text-slate-900">My Account Summary (Khata)</h2>
                  <div className="grid grid-cols-3 gap-2 text-center pt-1">
                    <div className="rounded-xl bg-red-50 p-2.5">
                      <div className="text-[11px] text-red-700">Total Debits</div>
                      <div className="text-sm font-bold text-red-800">
                        {formatCurrency(accountSummary.totalDebits)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-2.5">
                      <div className="text-[11px] text-emerald-700">Total Jama</div>
                      <div className="text-sm font-bold text-emerald-800">
                        {formatCurrency(accountSummary.totalJama)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-brand-50 p-2.5">
                      <div className="text-[11px] text-brand-700">Balance</div>
                      <div className="text-sm font-bold text-brand-900">
                        {formatCurrency(accountSummary.remainingBalance)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2.5">
                  <div className="text-sm font-bold text-slate-900">Passbook Entries</div>
                  {entries.length === 0 ? (
                    <p className="text-xs text-slate-500">No account entries yet.</p>
                  ) : (
                    entries.map((e) => {
                      const isJama = e.entry_type === 'credit_jama';
                      const isComm = e.entry_type === 'commission_payout';
                      return (
                        <div
                          key={e.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{e.item_name}</div>
                            <div className="text-slate-500">
                              {e.entry_date} • Qty: {e.quantity} × {formatCurrency(e.unit_amount)}
                            </div>
                            {e.notes && <div className="text-[11px] text-slate-400">{e.notes}</div>}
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
                              {isJama ? 'Jama' : isComm ? 'Commission Paid' : 'Debit'}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tab === 'sales' && (
              <div className="space-y-4">
                <form
                  onSubmit={handleSubmitSale}
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">Add Daily Sale</h2>
                    <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
                      Commission: {effectiveCommissionPct}%
                    </span>
                  </div>
                  <input
                    required
                    value={saleItem}
                    onChange={(e) => setSaleItem(e.target.value)}
                    placeholder="Item name *"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={saleQty}
                      onChange={(e) => handleSaleQtyOrAmtChange(e.target.value, saleUnitAmt)}
                      placeholder="Qty"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={saleUnitAmt}
                      onChange={(e) => handleSaleQtyOrAmtChange(saleQty, e.target.value)}
                      placeholder="Amount"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={saleTotal}
                      onChange={(e) => setSaleTotal(e.target.value)}
                      placeholder="Total *"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                    />
                  </div>
                  <input
                    value={saleNotes}
                    onChange={(e) => setSaleNotes(e.target.value)}
                    placeholder="Notes (optional)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white"
                  >
                    Submit Sale for Approval
                  </button>
                </form>

                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">My Sales & Commission</span>
                    <div className="inline-flex rounded-xl bg-slate-100 p-1">
                      {(['day', 'week', 'month', 'year'] as ReportPeriod[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setSalesPeriod(p)}
                          className={`rounded-lg px-2 py-1 text-[11px] font-semibold capitalize ${
                            salesPeriod === p ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-slate-50 p-2">
                      <div className="text-[10px] text-slate-500">Approved Sales</div>
                      <div className="text-xs font-bold">{formatCurrency(salesSummary.approvedSales)}</div>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-2">
                      <div className="text-[10px] text-amber-700">Unpaid Comm</div>
                      <div className="text-xs font-bold text-amber-800">
                        {formatCurrency(salesSummary.unpaidCommission)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-2">
                      <div className="text-[10px] text-emerald-700">Paid Comm</div>
                      <div className="text-xs font-bold text-emerald-800">
                        {formatCurrency(salesSummary.paidCommission)}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {sales.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">{s.item_name}</div>
                          <div className="text-slate-500">
                            {s.sale_date} • Qty {s.quantity} • Total {formatCurrency(s.total_amount)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-brand-700">
                            +{formatCurrency(s.commission_amount)} ({s.commission_pct}%)
                          </div>
                          <div className="text-[10px] font-semibold capitalize text-slate-500">
                            {s.approval_status} • {s.payout_status}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'leave' && (
              <div className="space-y-4">
                <form
                  onSubmit={handleSubmitLeave}
                  className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3"
                >
                  <h2 className="text-sm font-bold text-slate-900">Request Advance Leave</h2>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">From Date</label>
                      <input
                        type="date"
                        required
                        value={leaveStart}
                        onChange={(e) => setLeaveStart(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">To Date</label>
                      <input
                        type="date"
                        required
                        value={leaveEnd}
                        onChange={(e) => setLeaveEnd(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={leaveReason}
                    onChange={(e) => setLeaveReason(e.target.value)}
                    placeholder="Reason for leave..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-brand-600 py-2.5 text-sm font-semibold text-white"
                  >
                    Send Leave Request
                  </button>
                </form>

                <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2">
                  <div className="text-sm font-bold text-slate-900">My Leave History</div>
                  {leaves.length === 0 ? (
                    <p className="text-xs text-slate-500">No leave requests submitted.</p>
                  ) : (
                    leaves.map((lv) => (
                      <div
                        key={lv.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">
                            {lv.start_date} → {lv.end_date}
                          </div>
                          <div className="text-slate-600">{lv.reason}</div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                            lv.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : lv.status === 'rejected'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {lv.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white safe-bottom">
        <div className="mx-auto grid max-w-2xl grid-cols-4">
          {[
            { id: 'attendance', label: 'Attendance', icon: CalendarDays },
            { id: 'account', label: 'Account', icon: Wallet },
            { id: 'sales', label: 'Sales', icon: ShoppingBag },
            { id: 'leave', label: 'Leave', icon: PlaneTakeoff },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as EmpTab)}
                className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-semibold ${
                  active ? 'text-brand-600' : 'text-slate-500'
                }`}
              >
                <Icon className="h-5 w-5 mb-0.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
