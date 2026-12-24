import React from 'react';
import { Clock, Download, Sparkles, X } from 'lucide-react';
import type { AppReleaseInfo } from '../types/domain';
import {
  declineUpdateVersion,
  getCurrentAppVersion,
  openApkDownload,
  snoozeUpdateFor5Days,
} from '../lib/appUpdater';

interface AppUpdateModalProps {
  release: AppReleaseInfo;
  onClose: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({ release, onClose }) => {
  const current = getCurrentAppVersion();

  const handleDownload = async () => {
    await openApkDownload(release.apkUrl);
    onClose();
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
                v{current.versionName} → <span className="font-semibold text-brand-700">v{release.versionName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLater}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {release.releaseNotes && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 whitespace-pre-line">
            {release.releaseNotes}
          </div>
        )}

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handleDownload}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            <Download className="h-4 w-4" />
            Download Update Now
          </button>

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
        </div>
      </div>
    </div>
  );
};
