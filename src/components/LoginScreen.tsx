import React, { useState } from 'react';
import { Building2, Eye, EyeOff, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { UserRole } from '../types/domain';

interface LoginScreenProps {
  onLoginSuccess: () => void;
}

const ROLE_OPTIONS: { value: UserRole; label: string; hint: string }[] = [
  { value: 'employee', label: 'Employee', hint: 'Check-in, sales, leave & account' },
  { value: 'shop_admin', label: 'Shop Admin', hint: 'Manage staff, approvals & accounts' },
  { value: 'shop_owner', label: 'Shop Owner', hint: 'Full shop management access' },
  { value: 'super_admin', label: 'Super Admin', hint: 'Manage all shops & licences' },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [role, setRole] = useState<UserRole>('employee');
  const [shopName, setShopName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (role !== 'super_admin' && !shopName.trim()) {
      setError('Please enter your Shop Name or Shop Code.');
      return;
    }
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setLoading(true);
    try {
      const { data: resolved, error: resolveErr } = await supabase.rpc('resolve_login_account', {
        p_role: role,
        p_shop_name: role === 'super_admin' ? '' : shopName.trim(),
        p_username: username.trim(),
      });

      if (resolveErr) {
        throw new Error(resolveErr.message);
      }

      const account = Array.isArray(resolved) ? resolved[0] : resolved;
      if (!account || !account.auth_email) {
        throw new Error('Account not found. Check user type, shop name, and username.');
      }

      if (!account.is_active) {
        throw new Error('This account has been deactivated. Contact your administrator.');
      }

      if (role !== 'super_admin') {
        const expired =
          account.shop_status !== 'active' ||
          new Date(account.shop_expires_at).getTime() <= Date.now();
        if (expired) {
          throw new Error('Shop access has expired. Please contact Super Admin to renew the licence.');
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

  return (
    <div className="min-h-screen flex flex-col justify-center bg-gradient-to-b from-brand-700 via-brand-600 to-slate-100 px-4 py-8">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center text-white">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
            <ShieldCheck className="h-8 w-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">EmpManage</h1>
          <p className="mt-1 text-sm text-brand-100">
            Multi-Shop Attendance, Khata & Sales Commission
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200 space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">
              User Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              {ROLE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setRole(opt.value);
                    setError(null);
                  }}
                  className={`rounded-xl border px-3 py-2.5 text-left transition ${
                    role === opt.value
                      ? 'border-brand-600 bg-brand-50 text-brand-700 ring-1 ring-brand-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-semibold">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 leading-tight mt-0.5">{opt.hint}</div>
                </button>
              ))}
            </div>
          </div>

          {role !== 'super_admin' && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Shop Name / Code
              </label>
              <div className="relative">
                <Building2 className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="Enter your shop name"
                  className="w-full rounded-xl border border-slate-300 pl-10 pr-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  autoCapitalize="words"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
            <div className="relative">
              <User className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={role === 'super_admin' ? 'sadmin' : 'Enter username'}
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
      </div>
    </div>
  );
};
