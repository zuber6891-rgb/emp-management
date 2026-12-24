import { describe, expect, it } from 'vitest';
import {
  buildMonthCalendar,
  computeAttendanceMetrics,
  computeEmployeeAccountBalance,
  computeSalesSummary,
  distanceMeters,
  formatMinutesAsHours,
} from '../calculations';
import {
  declineUpdateVersion,
  shouldPromptForRelease,
  snoozeUpdateFor5Days,
} from '../updatePolicy';
import type { AttendanceLog, EmpAccountEntry, SalesEntry } from '../../types/domain';

describe('calculations', () => {
  it('computes employee account balance with debits and jama payments', () => {
    const entries: EmpAccountEntry[] = [
      {
        id: '1',
        shop_id: 's1',
        employee_id: 'e1',
        entry_type: 'debit_advance',
        item_name: 'Joining Advance / Uchhal',
        quantity: 1,
        unit_amount: 11000,
        total_amount: 11000,
        entry_date: '2026-12-01',
        notes: null,
        created_by: null,
        created_at: '2026-12-01T10:00:00Z',
      },
      {
        id: '2',
        shop_id: 's1',
        employee_id: 'e1',
        entry_type: 'credit_jama',
        item_name: 'Payment Jama',
        quantity: 1,
        unit_amount: 3000,
        total_amount: 3000,
        entry_date: '2026-12-10',
        notes: null,
        created_by: null,
        created_at: '2026-12-10T10:00:00Z',
      },
    ];

    const res = computeEmployeeAccountBalance(entries);
    expect(res.totalDebits).toBe(11000);
    expect(res.totalJama).toBe(3000);
    expect(res.remainingBalance).toBe(8000);
  });

  it('computes attendance metrics by day, week, month, and year', () => {
    const refDate = new Date(2026, 11, 24); // Dec 24, 2026 (Thursday)
    const logs: AttendanceLog[] = [
      {
        id: 'a1',
        shop_id: 's1',
        employee_id: 'e1',
        work_date: '2026-12-24',
        check_in_at: '2026-12-24T09:00:00Z',
        check_out_at: '2026-12-24T17:30:00Z',
        worked_minutes: 510,
        check_in_lat: null,
        check_in_lng: null,
        distance_from_shop_m: null,
        check_out_lat: null,
        check_out_lng: null,
        selfie_path: null,
        note: null,
        status: 'approved',
        reviewed_by: null,
        reviewed_at: null,
        rejection_reason: null,
        created_at: '2026-12-24T09:00:00Z',
      },
      {
        id: 'a2',
        shop_id: 's1',
        employee_id: 'e1',
        work_date: '2026-12-22',
        check_in_at: '2026-12-22T09:00:00Z',
        check_out_at: '2026-12-22T18:00:00Z',
        worked_minutes: 540,
        check_in_lat: null,
        check_in_lng: null,
        distance_from_shop_m: null,
        check_out_lat: null,
        check_out_lng: null,
        selfie_path: null,
        note: null,
        status: 'approved',
        reviewed_by: null,
        reviewed_at: null,
        rejection_reason: null,
        created_at: '2026-12-22T09:00:00Z',
      },
      {
        id: 'a3',
        shop_id: 's1',
        employee_id: 'e1',
        work_date: '2026-11-15',
        check_in_at: '2026-11-15T09:00:00Z',
        check_out_at: '2026-11-15T15:00:00Z',
        worked_minutes: 360,
        check_in_lat: null,
        check_in_lng: null,
        distance_from_shop_m: null,
        check_out_lat: null,
        check_out_lng: null,
        selfie_path: null,
        note: null,
        status: 'approved',
        reviewed_by: null,
        reviewed_at: null,
        rejection_reason: null,
        created_at: '2026-11-15T09:00:00Z',
      },
    ];

    const metrics = computeAttendanceMetrics(logs, 'week', refDate);
    expect(metrics.weekDaysLoggedIn).toBe(2);
    expect(metrics.weekWorkedMinutes).toBe(1050);
    expect(metrics.monthDaysLoggedIn).toBe(2);
    expect(metrics.yearDaysLoggedIn).toBe(3);
    expect(formatMinutesAsHours(metrics.weekWorkedMinutes)).toBe('17h 30m');

    const cal = buildMonthCalendar(2026, 11, logs, [], refDate);
    expect(cal[23].status).toBe('present');
    expect(cal[23].workedMinutes).toBe(510);
    expect(cal[22].status).toBe('absent');
  });

  it('aggregates sales and commissions accurately', () => {
    const refDate = new Date(2026, 11, 24);
    const sales: SalesEntry[] = [
      {
        id: 's1',
        shop_id: 'sh1',
        employee_id: 'e1',
        sale_date: '2026-12-24',
        item_name: 'Shoes',
        quantity: 2,
        unit_amount: 1500,
        total_amount: 3000,
        commission_pct: 1,
        commission_amount: 30,
        approval_status: 'approved',
        approved_by: 'm1',
        approved_at: '2026-12-24T12:00:00Z',
        payout_status: 'unpaid',
        paid_at: null,
        paid_by: null,
        account_entry_id: null,
        notes: null,
        created_at: '2026-12-24T11:00:00Z',
      },
    ];
    const summary = computeSalesSummary(sales, 'day', refDate);
    expect(summary.approvedSales).toBe(3000);
    expect(summary.unpaidCommission).toBe(30);
  });

  it('calculates Haversine GPS distance in meters', () => {
    expect(distanceMeters(19.076, 72.8777, 19.076, 72.8777)).toBe(0);
    const dist = distanceMeters(19.076, 72.8777, 19.077, 72.8777);
    expect(dist).toBeGreaterThan(90);
    expect(dist).toBeLessThan(130);
  });
});

describe('appUpdater', () => {
  const createMemoryStorage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
  };

  it('respects 5-day snooze and decline decisions', () => {
    const store = createMemoryStorage();
    const release = { versionCode: 5, versionName: '1.0.5', apkUrl: 'https://example.com/app.apk' };
    const now = 1_700_000_000_000;

    expect(shouldPromptForRelease(release, 4, now, store)).toBe(true);
    expect(shouldPromptForRelease(release, 5, now, store)).toBe(false);

    snoozeUpdateFor5Days(now, store);
    expect(shouldPromptForRelease(release, 4, now + 2 * 86400_000, store)).toBe(false);
    expect(shouldPromptForRelease(release, 4, now + 5 * 86400_000 + 1, store)).toBe(true);

    declineUpdateVersion(5, store);
    expect(shouldPromptForRelease(release, 4, now + 6 * 86400_000, store)).toBe(false);
    expect(shouldPromptForRelease({ ...release, versionCode: 6 }, 4, now + 6 * 86400_000, store)).toBe(true);
  });
});
