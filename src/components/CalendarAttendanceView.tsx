import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { AttendanceLog, LeaveRequest } from '../types/domain';
import {
  buildMonthCalendar,
  computeAttendanceMetrics,
  formatMinutesAsHours,
  isDateInPeriod,
  type ReportPeriod,
} from '../lib/calculations';

interface CalendarAttendanceViewProps {
  logs: AttendanceLog[];
  leaves: LeaveRequest[];
  title?: string;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const CalendarAttendanceView: React.FC<CalendarAttendanceViewProps> = ({
  logs,
  leaves,
  title = 'Attendance & Work Hours',
}) => {
  const [period, setPeriod] = useState<ReportPeriod>('month');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const year = cursorDate.getFullYear();
  const monthIndex = cursorDate.getMonth();

  const calendarDays = useMemo(
    () => buildMonthCalendar(year, monthIndex, logs, leaves),
    [year, monthIndex, logs, leaves],
  );

  // Monday-first leading blanks
  const firstDayOffset = useMemo(() => {
    const jsDay = new Date(year, monthIndex, 1).getDay(); // 0=Sun..6=Sat
    return jsDay === 0 ? 6 : jsDay - 1;
  }, [year, monthIndex]);

  const metrics = useMemo(
    () => computeAttendanceMetrics(logs, period, cursorDate),
    [logs, period, cursorDate],
  );

  const periodLogs = useMemo(
    () =>
      logs
        .filter((l) => isDateInPeriod(l.work_date, period, cursorDate))
        .sort((a, b) => b.check_in_at.localeCompare(a.check_in_at)),
    [logs, period, cursorDate],
  );

  const selectedDayLogs = useMemo(
    () => (selectedDayKey ? logs.filter((l) => l.work_date === selectedDayKey) : []),
    [logs, selectedDayKey],
  );

  const shiftMonth = (delta: number) => {
    setCursorDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
    setSelectedDayKey(null);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {(['day', 'week', 'month', 'year'] as ReportPeriod[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition ${
                  period === p ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Month Header */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="text-sm font-bold text-slate-800">
            {MONTHS[monthIndex]} {year}
          </div>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-emerald-500" /> Present (Green)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-red-500" /> Absent (Red)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-amber-400" /> Pending
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-sky-400" /> Leave
          </span>
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="py-1 text-[11px] font-semibold text-slate-500">
              {wd}
            </div>
          ))}

          {Array.from({ length: firstDayOffset }).map((_, idx) => (
            <div key={`blank-${idx}`} className="h-14 rounded-xl bg-slate-50/50" />
          ))}

          {calendarDays.map((day) => {
            const colorClass =
              day.status === 'present'
                ? 'bg-emerald-500 text-white border-emerald-600'
                : day.status === 'absent'
                  ? 'bg-red-500 text-white border-red-600'
                  : day.status === 'pending'
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : day.status === 'leave'
                      ? 'bg-sky-100 text-sky-900 border-sky-300'
                      : 'bg-slate-100 text-slate-400 border-slate-200';

            const isSelected = selectedDayKey === day.dateKey;

            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => setSelectedDayKey(day.dateKey)}
                className={`flex h-14 flex-col items-center justify-between rounded-xl border p-1 transition ${colorClass} ${
                  isSelected ? 'ring-2 ring-brand-600 ring-offset-1' : ''
                }`}
              >
                <span className="text-xs font-bold leading-none">{day.dayNumber}</span>
                <span className="text-[10px] font-semibold leading-tight">
                  {day.status === 'present'
                    ? formatMinutesAsHours(day.workedMinutes)
                    : day.status === 'absent'
                      ? '0h'
                      : day.status === 'pending'
                        ? 'Wait'
                        : day.status === 'leave'
                          ? 'Leave'
                          : '-'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Day Drilldown */}
        {selectedDayKey && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
            <div className="text-xs font-bold text-slate-800">Details for {selectedDayKey}</div>
            {selectedDayLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No login/logout logs on this date.</p>
            ) : (
              selectedDayLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between rounded-lg bg-white px-2.5 py-2 text-xs ring-1 ring-slate-200"
                >
                  <div>
                    <span className="font-semibold">
                      {new Date(log.check_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {' → '}
                    <span className="font-semibold">
                      {log.check_out_at
                        ? new Date(log.check_out_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'Active'}
                    </span>
                    <span className="ml-2 text-slate-500">
                      ({formatMinutesAsHours(log.worked_minutes)})
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                      log.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-700'
                        : log.status === 'rejected'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {/* Line-by-line Summary Requested */}
        <div className="rounded-xl bg-slate-900 text-slate-100 p-4 space-y-1.5 text-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            Summary ({period.toUpperCase()} VIEW)
          </div>
          <div className="flex justify-between">
            <span>Total days logged in ({period})</span>
            <span className="font-bold text-emerald-400">{metrics.periodDaysLoggedIn} days</span>
          </div>
          <div className="flex justify-between">
            <span>Total work time ({period})</span>
            <span className="font-bold text-emerald-400">
              {formatMinutesAsHours(metrics.periodWorkedMinutes)}
            </span>
          </div>
          <div className="border-t border-slate-700 my-1.5" />
          <div className="flex justify-between">
            <span>Total worked hours in week</span>
            <span className="font-semibold">{formatMinutesAsHours(metrics.weekWorkedMinutes)}</span>
          </div>
          <div className="flex justify-between">
            <span>Total worked days in week</span>
            <span className="font-semibold">{metrics.weekDaysLoggedIn} days</span>
          </div>
          <div className="flex justify-between">
            <span>Total worked days in month</span>
            <span className="font-semibold">{metrics.monthDaysLoggedIn} days</span>
          </div>
          <div className="flex justify-between">
            <span>Total worked days in year</span>
            <span className="font-semibold">{metrics.yearDaysLoggedIn} days</span>
          </div>
        </div>
      </div>

      {/* Period Login / Logout History */}
      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 space-y-2.5">
        <div className="text-sm font-bold text-slate-900 capitalize">
          Login / Logout Logs ({period})
        </div>
        {periodLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No entries found for this {period}.</p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {periodLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-800">{log.work_date}</div>
                  <div className="text-slate-500">
                    In: {new Date(log.check_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {' • '}
                    Out:{' '}
                    {log.check_out_at
                      ? new Date(log.check_out_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : 'Still in'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-slate-800">
                    {formatMinutesAsHours(log.worked_minutes)}
                  </div>
                  <div
                    className={`text-[10px] font-semibold capitalize ${
                      log.status === 'approved'
                        ? 'text-emerald-600'
                        : log.status === 'rejected'
                          ? 'text-red-600'
                          : 'text-amber-600'
                    }`}
                  >
                    {log.status}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
