import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import {
  fetchLatestAppRelease,
  getCurrentAppVersion,
  shouldPromptForRelease,
} from './lib/appUpdater';
import type { AppReleaseInfo, SessionContext, Shop, StaffAccount } from './types/domain';
import { LoginScreen } from './components/LoginScreen';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';
import { ShopManagerDashboard } from './components/ShopManagerDashboard';
import { EmployeeDashboard } from './components/EmployeeDashboard';
import { ForcePasswordModal } from './components/ForcePasswordModal';
import { AppUpdateModal } from './components/AppUpdateModal';

export const App: React.FC = () => {
  const [sessionCtx, setSessionCtx] = useState<SessionContext | null>(null);
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<AppReleaseInfo | null>(null);

  const loadSessionProfile = useCallback(async () => {
    setBooting(true);
    setAuthError(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        setSessionCtx(null);
        return;
      }

      const { data: staffData, error: staffErr } = await supabase
        .from('staff_accounts')
        .select('*')
        .eq('auth_user_id', user.id)
        .maybeSingle();

      if (staffErr || !staffData) {
        throw new Error(staffErr?.message || 'Staff profile not found for this account.');
      }

      const staff = staffData as StaffAccount;
      if (!staff.is_active) {
        await supabase.auth.signOut();
        throw new Error('Your account is deactivated.');
      }

      let shop: Shop | null = null;
      if (staff.role !== 'super_admin' && staff.shop_id) {
        const { data: shopData, error: shopErr } = await supabase
          .from('shops')
          .select('*')
          .eq('id', staff.shop_id)
          .single();

        if (shopErr || !shopData) {
          throw new Error('Associated shop not found.');
        }
        shop = shopData as Shop;
        const expired =
          shop.status !== 'active' || new Date(shop.expires_at).getTime() <= Date.now();
        if (expired) {
          await supabase.auth.signOut();
          throw new Error('Shop licence has expired. Contact Super Admin to extend access.');
        }
      }

      setSessionCtx({ staff, shop });
    } catch (err) {
      setSessionCtx(null);
      setAuthError(err instanceof Error ? err.message : 'Session error.');
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    void loadSessionProfile();
  }, [loadSessionProfile]);

  useEffect(() => {
    const checkUpdates = async () => {
      const latest = await fetchLatestAppRelease();
      if (!latest) return;
      const current = getCurrentAppVersion();
      if (shouldPromptForRelease(latest, current.versionCode)) {
        setPendingUpdate(latest);
      }
    };
    void checkUpdates();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkUpdates();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSessionCtx(null);
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
        Loading EmpManage...
      </div>
    );
  }

  return (
    <>
      {pendingUpdate && (
        <AppUpdateModal release={pendingUpdate} onClose={() => setPendingUpdate(null)} />
      )}

      {!sessionCtx ? (
        <div>
          {authError && (
            <div className="bg-red-600 text-white text-center text-xs px-4 py-2 font-medium">
              {authError}
            </div>
          )}
          <LoginScreen onLoginSuccess={() => void loadSessionProfile()} />
        </div>
      ) : (
        <>
          {sessionCtx.staff.must_change_password && (
            <ForcePasswordModal
              staffId={sessionCtx.staff.id}
              onUpdated={() =>
                setSessionCtx((prev) =>
                  prev ? { ...prev, staff: { ...prev.staff, must_change_password: false } } : prev,
                )
              }
            />
          )}

          {sessionCtx.staff.role === 'super_admin' && (
            <SuperAdminDashboard
              currentStaff={sessionCtx.staff}
              onLogout={() => void handleLogout()}
            />
          )}

          {(sessionCtx.staff.role === 'shop_admin' || sessionCtx.staff.role === 'shop_owner') &&
            sessionCtx.shop && (
              <ShopManagerDashboard
                staff={sessionCtx.staff}
                shop={sessionCtx.shop}
                onLogout={() => void handleLogout()}
                onShopUpdated={(updated) =>
                  setSessionCtx((prev) => (prev ? { ...prev, shop: updated } : prev))
                }
              />
            )}

          {sessionCtx.staff.role === 'employee' && sessionCtx.shop && (
            <EmployeeDashboard
              staff={sessionCtx.staff}
              shop={sessionCtx.shop}
              onLogout={() => void handleLogout()}
            />
          )}
        </>
      )}
    </>
  );
};

export default App;
