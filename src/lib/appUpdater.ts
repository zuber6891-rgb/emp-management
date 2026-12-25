import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { supabase } from './supabase';
import type { AppReleaseInfo } from '../types/domain';
export {
  declineUpdateVersion,
  shouldPromptForRelease,
  snoozeUpdateFor5Days,
} from './updatePolicy';

interface InAppUpdaterPluginInterface {
  downloadAndInstall(options: { url: string }): Promise<{ status: 'installing' | 'needs_permission' }>;
  installCachedApk(): Promise<{ status: 'installing' | 'needs_permission' }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: { progress: number }) => void,
  ): Promise<PluginListenerHandle>;
}

const InAppUpdater = registerPlugin<InAppUpdaterPluginInterface>('InAppUpdater');

export function getCurrentAppVersion(): { versionCode: number; versionName: string } {
  return {
    versionCode: typeof __APP_VERSION_CODE__ !== 'undefined' ? __APP_VERSION_CODE__ : 1,
    versionName: typeof __APP_VERSION_NAME__ !== 'undefined' ? __APP_VERSION_NAME__ : '1.0.0',
  };
}

export async function fetchLatestAppRelease(): Promise<AppReleaseInfo | null> {
  const candidates: AppReleaseInfo[] = [];

  // 1. Check Supabase app_releases table
  try {
    const { data } = await supabase
      .from('app_releases')
      .select('version_code, version_name, apk_url, release_notes')
      .eq('is_active', true)
      .order('version_code', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (data && data.apk_url) {
      candidates.push({
        versionCode: data.version_code,
        versionName: data.version_name,
        apkUrl: data.apk_url,
        releaseNotes: data.release_notes,
      });
    }
  } catch {
    // Ignore offline errors
  }

  // 2. Check remote version.json hosted on GitHub Pages
  const repo = typeof __GITHUB_REPO__ !== 'undefined' ? __GITHUB_REPO__.trim() : '';
  const remoteVersionUrls: string[] = [];
  if (repo.includes('/')) {
    const [owner, repoName] = repo.split('/');
    if (owner && repoName) {
      remoteVersionUrls.push(`https://${owner}.github.io/${repoName}/version.json?t=${Date.now()}`);
    }
  }
  if (!Capacitor.isNativePlatform()) {
    remoteVersionUrls.push(`./version.json?t=${Date.now()}`);
  }

  for (const url of remoteVersionUrls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.versionCode && json?.apkUrl) {
          candidates.push({
            versionCode: Number(json.versionCode),
            versionName: String(json.versionName || json.versionCode),
            apkUrl: String(json.apkUrl),
            releaseNotes: json.releaseNotes ?? null,
          });
        }
      }
    } catch {
      // Ignore network errors when offline
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.versionCode - a.versionCode);
  return candidates[0];
}

export async function startInAppApkUpdate(
  url: string,
  onProgress?: (pct: number) => void,
): Promise<'installing' | 'needs_permission' | 'opened_browser'> {
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    let listener: PluginListenerHandle | null = null;
    try {
      if (onProgress) {
        listener = await InAppUpdater.addListener('downloadProgress', (d) => {
          onProgress(d.progress);
        });
      }
      const res = await InAppUpdater.downloadAndInstall({ url });
      return res.status;
    } finally {
      await listener?.remove();
    }
  }

  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return 'opened_browser';
}

export async function retryInstallCachedApk(): Promise<'installing' | 'needs_permission'> {
  const res = await InAppUpdater.installCachedApk();
  return res.status;
}
