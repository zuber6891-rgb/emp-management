import React, { useState } from 'react';
import { Clock, Download, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { AppReleaseInfo } from '../types/domain';
import {
  declineUpdateVersion,
  getCurrentAppVersion,
  retryInstallCachedApk,
  snoozeUpdateFor5Days,
  startInAppApkUpdate,
} from '../lib/appUpdater';

interface AppUpdateModalProps {
  release: AppReleaseInfo;
  onClose: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({ release, onClose }) => {
  const current = getCurrentAppVersion();
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async () => {
    setError(null);
    setDownloading(true);
    setProgress(0);
    try {
      const result = await startInAppApkUpdate(release.apkUrl, (pct) => setProgress(pct));
      if (result === 'needs_permission') {
        setNeedsPermission(true);
      } else if (result === 'installing' || result === 'opened_browser') {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download update.');
    } finally {
      setDownloading(false);
    }
  };

  const handleRetryInstall = async () => {
    setError(null);
    try {
      const result = await retryInstallCachedApk();
      if (result === 'installing') {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Install failed.');
    }
  };

  const handleLater = () => {
    snoozeUpdateFor5Days();
    onClose();
  };

  const handleDecline = () => {
    declineUpdateVersion(release.versionCode);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">New Update Available</h2>
              <p className="text-xs text-slate-500">
                v{current.versionName} →{' '}
                <span className="font-semibold text-brand-700">v{release.versionName}</span>
              </p>
            </div>
          </div>
          {!downloading && (
            <button
              type="button"
              onClick={handleLater}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {release.releaseNotes && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 whitespace-pre-line">
            {release.releaseNotes}
          </div>
        )}

        {downloading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-semibold text-brand-700">
              <span>Downloading update inside app...</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-brand-600 transition-all duration-200"
                style={{ width: `${Math.max(5, progress)}%` }}
              />
            </div>
          </div>
        )}

        {needsPermission && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-2">
            <div className="font-bold flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4" /> Allow "Install Unknown Apps"
            </div>
            <p>
              Enable permission for <strong>EmpManage</strong> in Android settings, then tap below to finish updating in-place.
            </p>
            <button
              type="button"
              onClick={() => void handleRetryInstall()}
              className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white"
            >
              Install Downloaded Update Now
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="space-y-2 pt-1">
          {!needsPermission && (
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownload()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              <Download className="h-4 w-4" />
              {downloading ? `Downloading (${progress}%)...` : 'Update App Now'}
            </button>
          )}

          {!downloading && (
            <>
              <button
                type="button"
                onClick={handleLater}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Clock className="h-3.5 w-3.5" />
                Remind Me After 5 Days
              </button>

              <button
                type="button"
                onClick={handleDecline}
                className="w-full rounded-xl py-2 text-xs font-medium text-slate-500 hover:text-slate-700"
              >
                Decline This Update
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
