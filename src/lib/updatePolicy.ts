import type { AppReleaseInfo } from '../types/domain';

const SNOOZE_KEY = 'emp_update_snooze_until';
const DECLINE_KEY = 'emp_update_declined_version';
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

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
