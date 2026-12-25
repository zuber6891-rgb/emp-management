import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  MapPin,
  Phone,
  ShieldCheck,
  Store,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { callManageUsers, supabase } from '../lib/supabase';

interface LoginScreenProps {
  onLoginSuccess: () => void;
}

interface ShopDirectoryItem {
  id: string;
  name: string;
  code: string | null;
  status: string;
  expires_at: string;
}

type LoginModeRole = 'employee' | 'manager';

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login state: only Employee & Shop Manager visible; Super Admin logs in directly without Shop Name
  const [loginRole, setLoginRole] = useState<LoginModeRole>('employee');
  const [shopName, setShopName] = useState('');
  const [shopsList, setShopsList] = useState<ShopDirectoryItem[]>([]);
  const [showShopSuggestions, setShowShopSuggestions] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register New Shop state
  const [regShopName, setRegShopName] = useState('');
  const [regShopCode, setRegShopCode] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadShops = async () => {
      const { data } = await supabase.rpc('list_shops_for_login');
      if (Array.isArray(data)) {
        setShopsList(data as ShopDirectoryItem[]);
      }
    };
    void loadShops();
  }, []);

  const filteredShops = useMemo(() => {
    const q = shopName.trim().toLowerCase();
    if (!q) return shopsList.slice(0, 8);
    return shopsList
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.code || '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [shopsList, shopName]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setLoading(true);
    try {
      const { data: resolved, error: resolveErr } = await supabase.rpc('resolve_login_account', {
        p_role: loginRole,
        p_shop_name: shopName.trim(),
        p_username: username.trim(),
      });

      if (resolveErr) {
        throw new Error(resolveErr.message);
      }

      const account = Array.isArray(resolved) ? resolved[0] : resolved;
      if (!account || !account.auth_email) {
        throw new Error(
          account?.error_hint ||
            'Account not found. Check login type, shop name, and username.',
        );
      }

      if (!account.is_active) {
        throw new Error('This account has been deactivated. Contact your administrator.');
      }

      if (account.resolved_role !== 'super_admin') {
        const expired =
          account.shop_status !== 'active' ||
          new Date(account.shop_expires_at).getTime() <= Date.now();
        if (expired) {
          throw new Error('Shop access has expired. Please contact support to renew the licence.');
        }
      }

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: account.auth_email,
        password,
      });

      if (signInErr) {
        throw new Error('Invalid password. Please try again.');
      }

      onLoginSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!regShopName.trim() || !regFullName.trim() || !regUsername.trim()) {
      setError('Shop name, owner full name, and username are required.');
      return;
    }
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await callManageUsers<{ authEmail: string }>(
        'register_shop',
        {
          shopName: regShopName.trim(),
          shopCode: regShopCode.trim() || undefined,
          address: regAddress.trim() || undefined,
          adminFullName: regFullName.trim(),
          phone: regPhone.trim() || undefined,
          adminUsername: regUsername.trim(),
          adminPassword: regPassword,
        },
        false,
      );

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: res.authEmail,
        password: regPassword,
      });
      if (signInErr) throw signInErr;

      onLoginSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shop registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-gradient-to-b from-brand-700 via-brand-600 to-slate-100 px-4 py-8">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
            <ShieldCheck className="h-8 w-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">EmpManage</h1>
          <p className="mt-1 text-sm text-brand-100">
            Shop Attendance, Khata & Sales Commission
          </p>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200 space-y-5">
          {/* Mode Toggle: Login vs Register Shop */}
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition ${
                mode === 'login' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" /> Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition ${
                mode === 'register' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Store className="h-3.5 w-3.5" /> Register New Shop
            </button>
          </div>

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              {/* Only 2 Login Buttons: Employee & Shop Manager */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                  Login As
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginRole('employee');
                      setError(null);
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-3 text-left transition ${
                      loginRole === 'employee'
                        ? 'border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <UserCheck className="h-5 w-5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold leading-tight">Employee</div>
                      <div className="text-[11px] text-slate-500">Attendance & Sales</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setLoginRole('manager');
                      setError(null);
                    }}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-3 text-left transition ${
                      loginRole === 'manager'
                        ? 'border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Briefcase className="h-5 w-5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold leading-tight">Shop Manager</div>
                      <div className="text-[11px] text-slate-500">Owner / Admin</div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="relative">
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Shop Name / Code
                </label>
                <div className="relative">
                  <Building2 className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={shopName}
                    onFocus={() => setShowShopSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowShopSuggestions(false), 180)}
                    onChange={(e) => {
                      setShopName(e.target.value);
                      setShowShopSuggestions(true);
                    }}
                    placeholder="Select or type shop name"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                    autoCapitalize="words"
                  />
                </div>
                {showShopSuggestions && filteredShops.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg max-h-44 overflow-y-auto">
                    {filteredShops.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onMouseDown={() => {
                          setShopName(s.name);
                          setShowShopSuggestions(false);
                        }}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs hover:bg-brand-50"
                      >
                        <span className="font-semibold text-slate-800">{s.name}</span>
                        {s.code && <span className="text-[10px] text-slate-500">{s.code}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
                <div className="relative">
                  <User className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter username"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                    autoCapitalize="none"
                    autoCorrect="off"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-xl border border-slate-300 pl-10 pr-10 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                {loading ? 'Signing in...' : 'Login'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterShop} className="space-y-3">
              <div className="rounded-xl bg-brand-50 border border-brand-200 px-3 py-2 text-[11px] text-brand-800">
                Register your shop to automatically set up your Shop Manager account, employee khata, attendance & sales workspace (30-day starter access).
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative sm:col-span-2">
                  <Building2 className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    required
                    value={regShopName}
                    onChange={(e) => setRegShopName(e.target.value)}
                    placeholder="Shop Name *"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm"
                  />
                </div>
                <input
                  value={regShopCode}
                  onChange={(e) => setRegShopCode(e.target.value)}
                  placeholder="Short Code (optional)"
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
                <div className="relative">
                  <Phone className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="Owner Phone"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm"
                  />
                </div>
                <div className="relative sm:col-span-2">
                  <MapPin className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="Shop Address (optional)"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm"
                  />
                </div>
                <input
                  required
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  placeholder="Owner / Manager Full Name *"
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
                <input
                  required
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="Login Username *"
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  autoCapitalize="none"
                  autoCorrect="off"
                />
                <input
                  required
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Password (6+ chars) *"
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
                <input
                  required
                  type="password"
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder="Confirm Password *"
                  className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                />
              </div>

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                {loading ? 'Creating Shop Workspace...' : 'Create My Shop & Login'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
