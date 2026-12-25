import React, { useEffect, useState } from 'react';
import {
  Building2,
  CalendarPlus,
  Eye,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { callManageUsers, supabase } from '../lib/supabase';
import type { AppReleaseInfo, Shop, ShopStatus, StaffAccount } from '../types/domain';

interface SuperAdminDashboardProps {
  currentStaff: StaffAccount;
  onLogout: () => void;
}

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({
  currentStaff,
  onLogout,
}) => {
  const [tab, setTab] = useState<'shops' | 'releases'>('shops');
  const [shops, setShops] = useState<Shop[]>([]);
  const [staffByShop, setStaffByShop] = useState<Record<string, StaffAccount[]>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Shop Form
  const [showAddShop, setShowAddShop] = useState(false);
  const [shopName, setShopName] = useState('');
  const [shopCode, setShopCode] = useState('');
  const [address, setAddress] = useState('');
  const [defaultCommission, setDefaultCommission] = useState('1');
  const [licenceDays, setLicenceDays] = useState('30');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminFullName, setAdminFullName] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [mustChangePw, setMustChangePw] = useState(false);

  // View & Edit Full Shop Details Modal
  const [viewShop, setViewShop] = useState<Shop | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCommission, setEditCommission] = useState('1');
  const [editGeofence, setEditGeofence] = useState('200');
  const [editStatus, setEditStatus] = useState<ShopStatus>('active');
  const [editExpiryDate, setEditExpiryDate] = useState('');
  const [editAdminId, setEditAdminId] = useState<string | null>(null);
  const [editAdminUsername, setEditAdminUsername] = useState('');
  const [editAdminPassword, setEditAdminPassword] = useState('');
  const [editForcePopup, setEditForcePopup] = useState(false);

  // Custom extend days modal
  const [extendTarget, setExtendTarget] = useState<Shop | null>(null);
  const [extendDays, setExtendDays] = useState('30');

  // App Releases
  const [releases, setReleases] = useState<(AppReleaseInfo & { id: string; created_at: string })[]>([]);
  const [relVersionCode, setRelVersionCode] = useState('');
  const [relVersionName, setRelVersionName] = useState('');
  const [relApkUrl, setRelApkUrl] = useState('');
  const [relNotes, setRelNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ data: shopsData, error: sErr }, { data: staffData, error: stErr }, { data: relData }] =
        await Promise.all([
          supabase.from('shops').select('*').order('created_at', { ascending: false }),
          supabase.from('staff_accounts').select('*').not('shop_id', 'is', null).order('role'),
          supabase.from('app_releases').select('*').order('version_code', { ascending: false }),
        ]);

      if (sErr) throw sErr;
      if (stErr) throw stErr;

      setShops((shopsData as Shop[]) || []);
      const grouped: Record<string, StaffAccount[]> = {};
      for (const st of (staffData as StaffAccount[]) || []) {
        if (!st.shop_id) continue;
        grouped[st.shop_id] = grouped[st.shop_id] || [];
        grouped[st.shop_id].push(st);
      }
      setStaffByShop(grouped);
      setReleases(
        ((relData as Array<{
          id: string;
          version_code: number;
          version_name: string;
          apk_url: string;
          release_notes: string | null;
          created_at: string;
        }>) || []).map((r) => ({
          id: r.id,
          versionCode: r.version_code,
          versionName: r.version_name,
          apkUrl: r.apk_url,
          releaseNotes: r.release_notes,
          created_at: r.created_at,
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load shops.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const openShopDetails = (shop: Shop) => {
    const primaryAdmin = (staffByShop[shop.id] || []).find((a) => a.role === 'shop_admin') || null;
    setModalError(null);
    setViewShop(shop);
    setEditName(shop.name);
    setEditCode(shop.code || '');
    setEditAddress(shop.address || '');
    setEditCommission(String(shop.default_commission_pct));
    setEditGeofence(String(shop.geofence_radius_m));
    setEditStatus(shop.status);
    setEditExpiryDate(shop.expires_at.slice(0, 10));
    setEditAdminId(primaryAdmin?.id || null);
    setEditAdminUsername(primaryAdmin?.username || '');
    setEditAdminPassword('');
    setEditForcePopup(primaryAdmin?.must_change_password ?? false);
  };

  const handleSaveShopDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewShop) return;
    setBusyMsg('Saving shop details...');
    setError(null);
    setModalError(null);
    setNotice(null);
    try {
      const expiresIso = new Date(`${editExpiryDate}T23:59:59Z`).toISOString();
      await callManageUsers('update_shop_details', {
        shopId: viewShop.id,
        name: editName.trim(),
        code: editCode.trim() || null,
        address: editAddress.trim() || null,
        defaultCommissionPct: Number(editCommission) || 1,
        geofenceRadiusM: Math.max(10, Number(editGeofence) || 200),
        status: editStatus,
        expiresAt: expiresIso,
        adminStaffId: editAdminId,
        adminUsername: editAdminUsername.trim() || undefined,
        newPassword: editAdminPassword || undefined,
        mustChangePassword: editForcePopup,
      });

      setViewShop(null);
      setNotice(`Updated "${editName.trim()}" successfully.`);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update shop details.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleCreateShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyMsg('Creating shop & admin account...');
    try {
      await callManageUsers('create_shop', {
        shopName,
        shopCode,
        address,
        defaultCommissionPct: Number(defaultCommission || 1),
        licenceDays: Number(licenceDays || 30),
        adminUsername,
        adminFullName: adminFullName || adminUsername,
        adminPassword,
        mustChangePassword: mustChangePw,
      });
      setShowAddShop(false);
      setShopName('');
      setShopCode('');
      setAddress('');
      setAdminUsername('');
      setAdminFullName('');
      setAdminPassword('');
      setMustChangePw(false);
      setNotice('Shop and Shop Admin created successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create shop.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDeleteShop = async (shop: Shop) => {
    const confirmed = window.confirm(
      `Delete "${shop.name}" permanently?\nThis deletes the shop, all employees, attendance, khata, sales, and leave records.`,
    );
    if (!confirmed) return;

    setBusyMsg(`Deleting ${shop.name}...`);
    setError(null);
    setNotice(null);
    try {
      await callManageUsers('delete_shop', { shopId: shop.id });
      if (viewShop?.id === shop.id) setViewShop(null);
      setNotice(`Shop "${shop.name}" deleted.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete shop.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleExtendShop = async (shop: Shop, days: number) => {
    setBusyMsg(`Extending ${shop.name} by ${days} days...`);
    setError(null);
    try {
      const baseMs = Math.max(Date.now(), new Date(shop.expires_at).getTime());
      const newExpiry = new Date(baseMs + days * 86400 * 1000).toISOString();
      const { error: updErr } = await supabase
        .from('shops')
        .update({ status: 'active', expires_at: newExpiry })
        .eq('id', shop.id);
      if (updErr) throw updErr;
      setExtendTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extend licence.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleExpireShop = async (shop: Shop) => {
    setBusyMsg(`Expiring ${shop.name}...`);
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from('shops')
        .update({ status: 'expired', expires_at: new Date().toISOString() })
        .eq('id', shop.id);
      if (updErr) throw updErr;
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to expire shop.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handlePublishRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyMsg('Publishing app update...');
    setError(null);
    try {
      const { error: relErr } = await supabase.from('app_releases').insert({
        version_code: Number(relVersionCode),
        version_name: relVersionName.trim(),
        apk_url: relApkUrl.trim(),
        release_notes: relNotes.trim() || null,
        is_active: true,
      });
      if (relErr) throw relErr;
      setRelVersionCode('');
      setRelVersionName('');
      setRelApkUrl('');
      setRelNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish release.');
    } finally {
      setBusyMsg(null);
    }
  };

  const filteredShops = shops.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      (s.code || '').toLowerCase().includes(search.toLowerCase()),
  );

  const activeCount = shops.filter(
    (s) => s.status === 'active' && new Date(s.expires_at).getTime() > Date.now(),
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <header className="sticky top-0 z-20 bg-brand-700 text-white px-4 py-3 shadow">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div>
            <h1 className="text-base font-bold">Super Admin Panel</h1>
            <p className="text-xs text-brand-100">Logged in as {currentStaff.username}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              className="rounded-xl bg-white/15 p-2 hover:bg-white/25"
              title="Refresh"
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
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('shops')}
            className={`flex-1 rounded-xl py-2.5 text-xs font-bold transition ${
              tab === 'shops'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-white text-slate-700 ring-1 ring-slate-200'
            }`}
          >
            Shops & Licences ({shops.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('releases')}
            className={`flex-1 rounded-xl py-2.5 text-xs font-bold transition ${
              tab === 'releases'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-white text-slate-700 ring-1 ring-slate-200'
            }`}
          >
            APK App Updates
          </button>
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
        {busyMsg && (
          <div className="rounded-xl bg-brand-50 border border-brand-200 px-3 py-2 text-xs text-brand-700">
            {busyMsg}
          </div>
        )}

        {tab === 'shops' ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200">
                <div className="text-[11px] text-slate-500">Total Shops</div>
                <div className="text-lg font-bold text-slate-900">{shops.length}</div>
              </div>
              <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200">
                <div className="text-[11px] text-slate-500">Active</div>
                <div className="text-lg font-bold text-emerald-600">{activeCount}</div>
              </div>
              <div className="rounded-2xl bg-white p-3 ring-1 ring-slate-200">
                <div className="text-[11px] text-slate-500">Expired</div>
                <div className="text-lg font-bold text-red-600">{shops.length - activeCount}</div>
              </div>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search shops by name or code..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowAddShop((v) => !v)}
                className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-700"
              >
                <Plus className="h-4 w-4" /> New Shop
              </button>
            </div>

            {showAddShop && (
              <form
                onSubmit={handleCreateShop}
                className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3"
              >
                <h2 className="text-sm font-bold text-slate-900">Create New Shop & Shop Admin</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Shop Name *"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    value={shopCode}
                    onChange={(e) => setShopCode(e.target.value)}
                    placeholder="Shop Code (optional, e.g. SHOP01)"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop Address"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                  />
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Licence Validity (Days)
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={licenceDays}
                      onChange={(e) => setLicenceDays(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Default Sales Commission (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      required
                      value={defaultCommission}
                      onChange={(e) => setDefaultCommission(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <input
                    required
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    placeholder="Shop Admin Username *"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    placeholder="Shop Admin Full Name"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Initial Password (min 6 chars) *"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={mustChangePw}
                    onChange={(e) => setMustChangePw(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Show popup asking Shop Admin to update password on next login
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddShop(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Create Shop
                  </button>
                </div>
              </form>
            )}

            {loading ? (
              <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">
                Loading shops...
              </div>
            ) : filteredShops.length === 0 ? (
              <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">
                No shops found. Click "New Shop" to onboard your first shop.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredShops.map((shop) => {
                  const isActive =
                    shop.status === 'active' && new Date(shop.expires_at).getTime() > Date.now();
                  const daysLeft = Math.max(
                    0,
                    Math.ceil((new Date(shop.expires_at).getTime() - Date.now()) / 86400000),
                  );
                  const allShopStaff = staffByShop[shop.id] || [];
                  const primaryAdmin = allShopStaff.find((a) => a.role === 'shop_admin');
                  const empCount = allShopStaff.filter((a) => a.role === 'employee').length;
                  const ownerCount = allShopStaff.filter((a) => a.role === 'shop_owner').length;

                  return (
                    <div
                      key={shop.id}
                      className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Building2 className="h-4 w-4 text-brand-600" />
                            <span className="text-sm font-bold text-slate-900">{shop.name}</span>
                            {shop.code && (
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {shop.code}
                              </span>
                            )}
                          </div>
                          {shop.address && (
                            <p className="mt-0.5 text-xs text-slate-500">{shop.address}</p>
                          )}
                          <p className="mt-1 text-xs text-slate-500">
                            Expires: {new Date(shop.expires_at).toLocaleDateString()} ({daysLeft} days
                            left) • Comm: {shop.default_commission_pct}% • {empCount} Emps,{' '}
                            {ownerCount} Owners
                          </p>
                          {primaryAdmin && (
                            <p className="text-xs text-slate-600 mt-0.5">
                              Admin username:{' '}
                              <span className="font-semibold">{primaryAdmin.username}</span>
                              {primaryAdmin.must_change_password && (
                                <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                  Cred update popup pending
                                </span>
                              )}
                            </p>
                          )}
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            isActive
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {isActive ? 'Active' : shop.status === 'suspended' ? 'Suspended' : 'Expired'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openShopDetails(shop)}
                          className="inline-flex items-center gap-1 rounded-xl bg-brand-50 border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                        >
                          <Eye className="h-3.5 w-3.5" /> View / Edit Shop
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setExtendTarget(shop);
                            setExtendDays('30');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <CalendarPlus className="h-3.5 w-3.5" /> Extend Access
                        </button>

                        {isActive && (
                          <button
                            type="button"
                            onClick={() => void handleExpireShop(shop)}
                            className="inline-flex items-center gap-1 rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" /> Expire
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleDeleteShop(shop)}
                          className="inline-flex items-center gap-1 rounded-xl bg-red-50 border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={handlePublishRelease}
              className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <UploadCloud className="h-4 w-4 text-brand-600" />
                Publish New APK Update Notification
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  required
                  value={relVersionCode}
                  onChange={(e) => setRelVersionCode(e.target.value)}
                  placeholder="Version Code (e.g. 2)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  value={relVersionName}
                  onChange={(e) => setRelVersionName(e.target.value)}
                  placeholder="Version Name (e.g. 1.0.2)"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <input
                required
                type="url"
                value={relApkUrl}
                onChange={(e) => setRelApkUrl(e.target.value)}
                placeholder="Direct APK Download URL (GitHub Release / Actions)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <textarea
                value={relNotes}
                onChange={(e) => setRelNotes(e.target.value)}
                placeholder="Release notes shown in user update popup..."
                rows={2}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Publish Update
              </button>
            </form>

            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Sparkles className="h-4 w-4 text-brand-600" /> Published Releases
              </div>
              {releases.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No manual releases published yet (the app also checks version.json from GitHub Pages automatically).
                </p>
              ) : (
                releases.map((r) => (
                  <div key={r.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                    <div className="font-bold">
                      v{r.versionName} (code {r.versionCode})
                    </div>
                    <div className="text-slate-500 break-all">{r.apkUrl}</div>
                    {r.releaseNotes && <div className="mt-1 text-slate-700">{r.releaseNotes}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {/* Extend Licence Modal */}
      {extendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Extend Access: {extendTarget.name}
            </h3>
            <div className="flex gap-2">
              {[30, 90, 180, 365].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setExtendDays(String(d))}
                  className={`flex-1 rounded-xl border py-2 text-xs font-semibold ${
                    extendDays === String(d)
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-slate-200'
                  }`}
                >
                  +{d}d
                </button>
              ))}
            </div>
            <input
              type="number"
              min="1"
              value={extendDays}
              onChange={(e) => setExtendDays(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              placeholder="Custom days"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExtendTarget(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleExtendShop(extendTarget, Math.max(1, Number(extendDays)))}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Activate / Extend
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View & Edit All Shop Details Modal */}
      {viewShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveShopDetails}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Shop Details: {viewShop.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Created {new Date(viewShop.created_at).toLocaleDateString()} • ID: {viewShop.id.slice(0, 8)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewShop(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Shop Name *
                </label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Shop Code
                </label>
                <input
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Address
                </label>
                <input
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ShopStatus)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="active">Active</option>
                  <option value="expired">Expired</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Expiry Date
                </label>
                <input
                  type="date"
                  required
                  value={editExpiryDate}
                  onChange={(e) => setEditExpiryDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Default Commission (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={editCommission}
                  onChange={(e) => setEditCommission(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Geofence Radius (m)
                </label>
                <input
                  type="number"
                  min="10"
                  value={editGeofence}
                  onChange={(e) => setEditGeofence(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div className="font-semibold text-slate-700">GPS Location</div>
              <div className="text-slate-600">
                {viewShop.latitude != null && viewShop.longitude != null
                  ? `${viewShop.latitude.toFixed(5)}, ${viewShop.longitude.toFixed(5)}`
                  : 'Not configured by Shop Admin yet'}
              </div>
            </div>

            {editAdminId && (
              <div className="rounded-xl border border-slate-200 p-3 space-y-2.5">
                <div className="text-xs font-bold text-slate-800">
                  Shop Admin Credentials
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={editAdminUsername}
                    onChange={(e) => setEditAdminUsername(e.target.value)}
                    placeholder="Admin Username"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    value={editAdminPassword}
                    onChange={(e) => setEditAdminPassword(e.target.value)}
                    placeholder="New Password (optional)"
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={editForcePopup}
                    onChange={(e) => setEditForcePopup(e.target.checked)}
                  />
                  Show popup asking Shop Admin to update credentials on next login
                </label>
              </div>
            )}

            {/* Staff Directory inside Shop */}
            <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
              <div className="text-xs font-bold text-slate-800">
                Registered Staff ({(staffByShop[viewShop.id] || []).length})
              </div>
              {(staffByShop[viewShop.id] || []).length === 0 ? (
                <p className="text-xs text-slate-500">No staff records found.</p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {(staffByShop[viewShop.id] || []).map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <span>
                        <span className="font-semibold text-slate-800">{st.full_name}</span>{' '}
                        <span className="text-slate-500">(@{st.username})</span>
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 ring-1 ring-slate-200">
                        {st.role.replace('_', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {modalError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {modalError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleDeleteShop(viewShop)}
                className="inline-flex items-center gap-1 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Shop
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setViewShop(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Save All Changes
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
