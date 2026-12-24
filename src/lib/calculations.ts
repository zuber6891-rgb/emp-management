import type { AttendanceLog, EmpAccountEntry, LeaveRequest, SalesEntry } from '../types/domain';

export type ReportPeriod = 'day' | 'week' | 'month' | 'year';

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMinutesAsHours(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hrs}h ${mins}m`;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function startOfWeekMonday(referenceDate: Date): Date {
  const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function isDateInPeriod(dateStr: string, period: ReportPeriod, referenceDate: Date): boolean {
  const refKey = toLocalDateKey(referenceDate);
  if (period === 'day') {
    return dateStr === refKey;
  }
  if (period === 'week') {
    const start = startOfWeekMonday(referenceDate);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return dateStr >= toLocalDateKey(start) && dateStr <= toLocalDateKey(end);
  }
  if (period === 'month') {
    return dateStr.slice(0, 7) === refKey.slice(0, 7);
  }
  return dateStr.slice(0, 4) === refKey.slice(0, 4);
}

export interface DayCalendarSummary {
  dateKey: string;
  dayNumber: number;
  status: 'present' | 'absent' | 'pending' | 'leave' | 'future';
  workedMinutes: number;
  logs: AttendanceLog[];
}

export interface AttendanceSummaryMetrics {
  periodDaysLoggedIn: number;
  periodWorkedMinutes: number;
  weekDaysLoggedIn: number;
  weekWorkedMinutes: number;
  monthDaysLoggedIn: number;
  monthWorkedMinutes: number;
  yearDaysLoggedIn: number;
  yearWorkedMinutes: number;
}

export function computeAttendanceMetrics(
  logs: AttendanceLog[],
  period: ReportPeriod,
  referenceDate: Date,
): AttendanceSummaryMetrics {
  const approved = logs.filter((l) => l.status === 'approved');

  const countUniqueDaysAndMinutes = (targetPeriod: ReportPeriod) => {
    const matching = approved.filter((l) => isDateInPeriod(l.work_date, targetPeriod, referenceDate));
    const days = new Set(matching.map((l) => l.work_date)).size;
    const minutes = matching.reduce((acc, l) => acc + (l.worked_minutes || 0), 0);
    return { days, minutes };
  };

  const p = countUniqueDaysAndMinutes(period);
  const w = countUniqueDaysAndMinutes('week');
  const m = countUniqueDaysAndMinutes('month');
  const y = countUniqueDaysAndMinutes('year');

  return {
    periodDaysLoggedIn: p.days,
    periodWorkedMinutes: p.minutes,
    weekDaysLoggedIn: w.days,
    weekWorkedMinutes: w.minutes,
    monthDaysLoggedIn: m.days,
    monthWorkedMinutes: m.minutes,
    yearDaysLoggedIn: y.days,
    yearWorkedMinutes: y.minutes,
  };
}

export function buildMonthCalendar(
  year: number,
  monthIndex: number, // 0-11
  logs: AttendanceLog[],
  leaves: LeaveRequest[],
  today: Date = new Date(),
): DayCalendarSummary[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const todayKey = toLocalDateKey(today);
  const result: DayCalendarSummary[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayLogs = logs.filter((l) => l.work_date === dateKey);
    const approvedLogs = dayLogs.filter((l) => l.status === 'approved');
    const pendingLogs = dayLogs.filter((l) => l.status === 'pending');
    const onLeave = leaves.some(
      (lv) => lv.status === 'approved' && dateKey >= lv.start_date && dateKey <= lv.end_date,
    );

    const workedMinutes = approvedLogs.reduce((sum, l) => sum + (l.worked_minutes || 0), 0);

    let status: DayCalendarSummary['status'] = 'absent';
    if (approvedLogs.length > 0) {
      status = 'present';
    } else if (pendingLogs.length > 0) {
      status = 'pending';
    } else if (onLeave) {
      status = 'leave';
    } else if (dateKey > todayKey) {
      status = 'future';
    }

    result.push({
      dateKey,
      dayNumber: day,
      status,
      workedMinutes,
      logs: dayLogs,
    });
  }

  return result;
}

/**
 * Positive balance = amount owed by employee (advance / item / uchhal minus jama payments).
 */
export function computeEmployeeAccountBalance(entries: EmpAccountEntry[]): {
  totalDebits: number;
  totalJama: number;
  totalCommissionPaid: number;
  remainingBalance: number;
} {
  let totalDebits = 0;
  let totalJama = 0;
  let totalCommissionPaid = 0;

  for (const entry of entries) {
    const amt = Number(entry.total_amount) || 0;
    if (entry.entry_type === 'debit_item' || entry.entry_type === 'debit_advance') {
      totalDebits += amt;
    } else if (entry.entry_type === 'credit_jama') {
      totalJama += amt;
    } else if (entry.entry_type === 'commission_payout') {
      totalCommissionPaid += amt;
    }
  }

  return {
    totalDebits: round2(totalDebits),
    totalJama: round2(totalJama),
    totalCommissionPaid: round2(totalCommissionPaid),
    remainingBalance: round2(totalDebits - totalJama),
  };
}

export function computeSalesSummary(
  sales: SalesEntry[],
  period: ReportPeriod,
  referenceDate: Date = new Date(),
): {
  totalSales: number;
  approvedSales: number;
  approvedCommission: number;
  unpaidCommission: number;
  paidCommission: number;
  entryCount: number;
} {
  const filtered = sales.filter((s) => isDateInPeriod(s.sale_date, period, referenceDate));
  let totalSales = 0;
  let approvedSales = 0;
  let approvedCommission = 0;
  let unpaidCommission = 0;
  let paidCommission = 0;

  for (const s of filtered) {
    const amt = Number(s.total_amount) || 0;
    const comm = Number(s.commission_amount) || 0;
    if (s.approval_status !== 'rejected') {
      totalSales += amt;
    }
    if (s.approval_status === 'approved') {
      approvedSales += amt;
      approvedCommission += comm;
      if (s.payout_status === 'paid') {
        paidCommission += comm;
      } else {
        unpaidCommission += comm;
      }
    }
  }

  return {
    totalSales: round2(totalSales),
    approvedSales: round2(approvedSales),
    approvedCommission: round2(approvedCommission),
    unpaidCommission: round2(unpaidCommission),
    paidCommission: round2(paidCommission),
    entryCount: filtered.length,
  };
}

export function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
