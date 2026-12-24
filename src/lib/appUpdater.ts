import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { supabase } from './supabase';
import type { AppReleaseInfo } from '../types/domain';

const SNOOZE_KEY = 'emp_update_snooze_until';
const DECLINE_KEY = 'emp_update_declined_version';
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

export function getCurrentAppVersion(): { versionCode: number; versionName: string } {
  return {
    versionCode: typeof __APP_VERSION_CODE__ !== 'undefined' ? __APP_VERSION_CODE__ : 1,
    versionName: typeof __APP_VERSION_NAME__ !== 'undefined' ? __APP_VERSION_NAME__ : '1.0.0',
  };
}

export function shouldPromptForRelease(
  release: AppReleaseInfo,
  currentVersionCode: number,
  nowMs: number = Date.now(),
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): boolean {
  if (release.versionCode <= currentVersionCode) return false;

  const declined = Number(storage.getItem(DECLINE_KEY) || '0');
  if (declined >= release.versionCode) return false;

  const snoozeUntil = Number(storage.getItem(SNOOZE_KEY) || '0');
  if (snoozeUntil > nowMs) return false;

  return true;
}

export function snoozeUpdateFor5Days(
  nowMs: number = Date.now(),
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  storage.setItem(SNOOZE_KEY, String(nowMs + FIVE_DAYS_MS));
}

export function declineUpdateVersion(
  versionCode: number,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  storage.setItem(DECLINE_KEY, String(versionCode));
}

export async function fetchLatestAppRelease(): Promise<AppReleaseInfo | null> {
  // 1. Check Supabase app_releases table first
  const { data } = await supabase
    .from('app_releases')
    .select('version_code, version_name, apk_url, release_notes')
    .eq('is_active', true)
    .order('version_code', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (data && data.apk_url) {
    return {
      versionCode: data.version_code,
      versionName: data.version_name,
      apkUrl: data.apk_url,
      releaseNotes: data.release_notes,
    };
  }

  // 2. Fallback: check remote version.json hosted on GitHub Pages (for installed APKs + web)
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
          return {
            versionCode: Number(json.versionCode),
            versionName: String(json.versionName || json.versionCode),
            apkUrl: String(json.apkUrl),
            releaseNotes: json.releaseNotes ?? null,
          };
        }
      }
    } catch {
      // Ignore network errors when offline
    }
  }

  return null;
}

export async function openApkDownload(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
