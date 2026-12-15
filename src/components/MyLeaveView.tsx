import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Lock, Plus, Users } from 'lucide-react';
import type { Employee, LeaveEntry, MonthLockStatus, ScheduleResponse } from '../types.ts';
import {
  addDaysYMD,
  addMonthsYM,
  formatLockWeekdayLabel,
  formatShortDate,
  formatShortMonthLabel,
  formatWeekdayLabel,
  formatWeekRangeLabel,
  getActiveOpenMonthYM,
  getDailyLimitForDate,
  getDateScheduleState,
  getDefaultWeekForMonth,
  getMonthLockCutoffYMD,
  getMonthWeeks,
  getTaiwanNow,
  getTaiwanYearMonth,
  getWeekDays,
  getWeekLockCutoffYMD,
  getWeekStart,
  isTodayYMD,
  isWeekLockedAt,
} from '../utils/date.ts';
import { toggleLeave } from '../api/client.ts';

interface MyLeaveViewProps {
  currentUser: Employee;
  weekStart: string;
  schedule: ScheduleResponse | null;
  loading: boolean;
  onChangeWeek: (nextWeekStart: string) => void;
  onRefresh: () => Promise<void>;
  onGoToOverview: () => void;
}

export function MyLeaveView({
  currentUser,
  weekStart,
  schedule,
  loading,
  onChangeWeek,
  onRefresh,
  onGoToOverview,
}: MyLeaveViewProps) {
  const [browsingMonth, setBrowsingMonth] = useState<string>(() =>
    addDaysYMD(weekStart, 3).slice(0, 7),
  );
  const [busyDate, setBusyDate] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const weeksInBrowsing = getMonthWeeks(browsingMonth);
    if (!weeksInBrowsing.includes(weekStart)) {
      setBrowsingMonth(addDaysYMD(weekStart, 3).slice(0, 7));
    }
  }, [weekStart, browsingMonth]);

  const activeSchedule =
    schedule && schedule.days.length === 7 && schedule.weekStart === weekStart ? schedule : null;

  const days = useMemo(
    () => activeSchedule?.days ?? getWeekDays(weekStart),
    [activeSchedule, weekStart],
  );
  const leaves = useMemo(() => activeSchedule?.leaves ?? [], [activeSchedule]);
  const employees = useMemo(
    () => activeSchedule?.employees ?? schedule?.employees ?? [],
    [activeSchedule, schedule],
  );
  const settings = activeSchedule?.settings ?? schedule?.settings;

  const employeeMap = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of employees) {
      map.set(emp.id, emp);
    }
    return map;
  }, [employees]);

  const myLeavesByDate = useMemo(() => {
    const map = new Map<string, LeaveEntry>();
    for (const l of leaves) {
      if (l.employeeId === currentUser.id) {
        map.set(l.date, l);
      }
    }
    return map;
  }, [leaves, currentUser.id]);

  const leavesByDate = useMemo(() => {
    const map = new Map<string, LeaveEntry[]>();
    for (const l of leaves) {
      const list = map.get(l.date) ?? [];
      list.push(l);
      map.set(l.date, list);
    }
    return map;
  }, [leaves]);

  const myWeekCount = myLeavesByDate.size;
  const limit = currentUser.weeklyLeaveLimit;
  const lockWeekday = settings?.lockWeekday ?? 3;
  const lockTime = activeSchedule?.lockCutoffTime ?? settings?.lockTime ?? '21:30';
  const enableLock = settings?.enableWeeklyLock ?? true;
  const lockWeekdayLabel = formatLockWeekdayLabel(lockWeekday);

  const taiwanNow = getTaiwanNow();
  const serverToday = activeSchedule?.serverToday ?? schedule?.serverToday ?? taiwanNow.ymd;
  const serverNowTime = activeSchedule?.serverNowTime ?? schedule?.serverNowTime ?? taiwanNow.hm;

  const weekdayMaxLeave = settings?.dailyMaxLeave ?? 2;
  const weekendMaxLeave = settings?.weekendMaxLeave ?? 1;
  const hasDailyQuotaRule = weekdayMaxLeave >= 0 || weekendMaxLeave >= 0;

  const thisWeekStart = getWeekStart();
  const nextWeekStart = addDaysYMD(thisWeekStart, 7);
  const nextNextWeekStart = addDaysYMD(thisWeekStart, 14);
  const suggestedOpenWeekStart = isWeekLockedAt(
    nextWeekStart,
    lockWeekday,
    lockTime,
    serverToday,
    serverNowTime,
  )
    ? nextNextWeekStart
    : nextWeekStart;

  const currentYM = getTaiwanYearMonth();
  const nextYM = addMonthsYM(currentYM, 1);
  const activeOpenMonth =
    activeSchedule?.activeOpenMonth ??
    schedule?.activeOpenMonth ??
    getActiveOpenMonthYM(lockWeekday, lockTime, enableLock, serverToday, serverNowTime);
  const monthWeeks = useMemo(() => getMonthWeeks(browsingMonth), [browsingMonth]);

  function getDateStatus(date: string): MonthLockStatus {
    if (!enableLock) return 'open';
    const mapped = activeSchedule?.dateStatuses?.[date];
    if (mapped) return mapped;
    return getDateScheduleState(date, lockWeekday, lockTime, true, serverToday, serverNowTime)
      .status;
  }

  const weekBanner = useMemo(() => {
    if (!enableLock || days.length === 0) return null;
    const statuses = days.map((d) => {
      const mapped = activeSchedule?.dateStatuses?.[d];
      if (mapped) return mapped;
      return getDateScheduleState(d, lockWeekday, lockTime, true, serverToday, serverNowTime)
        .status;
    });
    const weekCutoff = getWeekLockCutoffYMD(weekStart, lockWeekday);
    const months = Array.from(new Set(days.map((d) => d.slice(0, 7))));

    if (statuses.every((s) => s === 'locked')) {
      return { tone: 'locked' as const, weekCutoff, months };
    }
    if (statuses.every((s) => s === 'open')) {
      return { tone: 'open' as const, weekCutoff, months };
    }
    if (statuses.every((s) => s === 'not_open')) {
      const openDate = getMonthLockCutoffYMD(addMonthsYM(months[months.length - 1], -1), lockWeekday);
      return { tone: 'not_open' as const, weekCutoff, openDate, months };
    }
    const nextReleaseDate = getMonthLockCutoffYMD(months[0], lockWeekday);
    return { tone: 'mixed' as const, weekCutoff, nextReleaseDate, months };
  }, [enableLock, days, weekStart, activeSchedule, lockWeekday, lockTime, serverToday, serverNowTime]);

  async function handleQuickToggle(date: string) {
    if (!currentUser.isAdmin && getDateStatus(date) !== 'open') return;
    setBusyDate(date);
    setErrorMsg(null);
    try {
      await toggleLeave({ date });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '操作失敗');
    } finally {
      setBusyDate(null);
    }
  }

  function handleSelectMonth(ym: string) {
    setBrowsingMonth(ym);
    onChangeWeek(getDefaultWeekForMonth(ym));
  }

  function handleStepWeek(deltaDays: number) {
    const nextW = addDaysYMD(weekStart, deltaDays);
    setBrowsingMonth(addDaysYMD(nextW, 3).slice(0, 7));
    onChangeWeek(nextW);
  }

  function scrollToDayCard(date: string) {
    const el = document.getElementById(`my-day-card-${date}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Action & Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            {(currentUser.isAdmin || hasDailyQuotaRule) && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500">
                {currentUser.isAdmin && (
                  <>
                    <span className="font-mono tabular-nums">{currentUser.id}</span>
                    {hasDailyQuotaRule && <span aria-hidden="true">·</span>}
                  </>
                )}
                {hasDailyQuotaRule && (
                  <span className="text-slate-600 tabular-nums">
                    平日限額{' '}
                    {weekdayMaxLeave < 0
                      ? '不限'
                      : weekdayMaxLeave === 0
                        ? '0 位（不開放）'
                        : `${weekdayMaxLeave} 位`}{' '}
                    ／ 六日限額{' '}
                    {weekendMaxLeave < 0
                      ? '不限'
                      : weekendMaxLeave === 0
                        ? '0 位（不開放）'
                        : `${weekendMaxLeave} 位`}
                    （固休不佔名額）
                  </span>
                )}
                {currentUser.isAdmin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-teal-700 font-semibold">管理員</span>
                  </>
                )}
              </div>
            )}
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-1">
              {currentUser.name} 的週排休劃假
            </h2>
            <p className="text-sm text-slate-600 mt-1 tabular-nums">
              本週已劃休 <span className="font-semibold text-slate-900">{myWeekCount}</span> 天
              {limit > 0 ? (
                <span className={myWeekCount > limit ? 'text-amber-700 font-medium' : 'text-slate-500'}>
                  {' '}
                  / 建議每週上限 {limit} 天{myWeekCount > limit ? '（已超過建議天數）' : ''}
                </span>
              ) : (
                <span className="text-slate-500">（無固定天數上限）</span>
              )}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
            <div className="inline-flex items-center justify-between bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => handleStepWeek(-7)}
                className="min-w-[40px] min-h-[38px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
                aria-label="上一週"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1 flex-1 justify-center">
                <button
                  type="button"
                  onClick={() => onChangeWeek(nextWeekStart)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    weekStart === nextWeekStart
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  下週
                </button>
                <button
                  type="button"
                  onClick={() => onChangeWeek(nextNextWeekStart)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    weekStart === nextNextWeekStart
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  下下週
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleStepWeek(7)}
                className="min-w-[40px] min-h-[38px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
                aria-label="下一週"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onGoToOverview}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              <span>查看該週劃假總覽</span>
            </button>
          </div>
        </div>

        {/* Month Quick Switch + Week-of-Month Selector Strip */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => handleSelectMonth(currentYM)}
              className={`min-h-[30px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                browsingMonth === currentYM
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>本月（{formatShortMonthLabel(currentYM)}）</span>
              {activeOpenMonth === currentYM && (
                <span className="w-1.5 h-1.5 rounded-full bg-teal-600" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleSelectMonth(nextYM)}
              className={`min-h-[30px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                browsingMonth === nextYM
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>下個月（{formatShortMonthLabel(nextYM)}）</span>
              {activeOpenMonth === nextYM && (
                <span className="w-1.5 h-1.5 rounded-full bg-teal-600" aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {monthWeeks.map((w) => {
              const wEnd = addDaysYMD(w, 6);
              const active = w === weekStart;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangeWeek(w)}
                  className={`min-h-[32px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-teal-700 border-teal-700 text-white font-semibold'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {formatShortDate(w)}–{formatShortDate(wEnd)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Weekly + Monthly Lock Status Banner */}
      {weekBanner && (
        <div
          className={`rounded-2xl px-4 py-3 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm ${
            weekBanner.tone === 'locked'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : weekBanner.tone === 'not_open'
                ? 'bg-slate-100 border-slate-200 text-slate-800'
                : 'bg-teal-50/70 border-teal-200 text-teal-900'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {weekBanner.tone === 'locked' || weekBanner.tone === 'not_open' ? (
              <Lock
                className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                  weekBanner.tone === 'locked' ? 'text-amber-700' : 'text-slate-600'
                }`}
              />
            ) : (
              <CalendarDays className="w-4 h-4 text-teal-700 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <span className="leading-relaxed">
              {weekBanner.tone === 'locked' ? (
                currentUser.isAdmin ? (
                  <>
                    該週排休已於{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatShortDate(weekBanner.weekCutoff)}
                    </span>
                    （{lockWeekdayLabel} {lockTime}）鎖定
                  </>
                ) : (
                  <>
                    該週排休已於{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatShortDate(weekBanner.weekCutoff)}
                    </span>
                    （{lockWeekdayLabel} {lockTime}）鎖定，無法再自行修改，如需異動請洽管理員
                  </>
                )
              ) : weekBanner.tone === 'not_open' ? (
                currentUser.isAdmin ? (
                  <>
                    {formatShortMonthLabel(weekBanner.months[weekBanner.months.length - 1])}
                    尚未到一般員工開放時間（將於{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatShortDate(weekBanner.openDate)}
                    </span>
                    （{lockWeekdayLabel} {lockTime}）上個月倒數第二週鎖定後開放）
                  </>
                ) : (
                  <>
                    {formatShortMonthLabel(weekBanner.months[weekBanner.months.length - 1])}
                    排休尚未開放，將於{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatShortDate(weekBanner.openDate)}
                    </span>
                    （{lockWeekdayLabel} {lockTime}）上個月倒數第二週鎖定後開放整個月
                  </>
                )
              ) : weekBanner.tone === 'mixed' ? (
                <>
                  {formatShortMonthLabel(weekBanner.months[0])}日期開放至{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatShortDate(weekBanner.weekCutoff)}
                  </span>
                  （{lockWeekdayLabel} {lockTime}）前；
                  {formatShortMonthLabel(weekBanner.months[weekBanner.months.length - 1])}日期將於{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatShortDate(weekBanner.nextReleaseDate)}
                  </span>
                  （{lockWeekdayLabel} {lockTime}）開放整個月
                </>
              ) : (
                <>
                  該週開放排休中，將於{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatShortDate(weekBanner.weekCutoff)}
                  </span>
                  （{lockWeekdayLabel} {lockTime}）自動鎖定
                </>
              )}
            </span>
          </div>

          {(weekBanner.tone === 'locked' || weekBanner.tone === 'not_open') &&
            weekStart !== suggestedOpenWeekStart && (
              <button
                type="button"
                onClick={() => onChangeWeek(suggestedOpenWeekStart)}
                className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
              >
                前往開放排休週（{formatShortDate(suggestedOpenWeekStart)} 起）
              </button>
            )}
        </div>
      )}

      {/* Mobile 7-Day Quick Jump Strip */}
      {days.length > 0 && (
        <div className="grid grid-cols-7 gap-1 md:hidden">
          {days.map((date, idx) => {
            const myEntry = myLeavesByDate.get(date);
            const dayLeavesList = leavesByDate.get(date) ?? [];
            const quotaCount = dayLeavesList.filter((l) => !l.isFixed).length;
            const dayLimit = getDailyLimitForDate(date, weekdayMaxLeave, weekendMaxLeave);
            const isClosed = dayLimit === 0;
            const isFull = dayLimit > 0 && quotaCount >= dayLimit;
            const dateStatus = getDateStatus(date);
            const shortDay = formatWeekdayLabel(idx).replace('週', '');
            return (
              <button
                key={date}
                type="button"
                onClick={() => scrollToDayCard(date)}
                className={`min-h-[54px] rounded-xl border px-1 py-1.5 flex flex-col items-center justify-center gap-0.5 text-center transition-colors cursor-pointer ${
                  myEntry
                    ? 'bg-teal-700 border-teal-700 text-white'
                    : dateStatus !== 'open' || isClosed
                      ? 'bg-slate-100/80 border-slate-200 text-slate-400'
                      : isFull
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <span className="text-[10px] font-medium opacity-80">{shortDay}</span>
                <span className="text-xs font-mono font-bold tabular-nums">
                  {formatShortDate(date).split('/')[1]}
                </span>
                <span className="text-[10px] font-mono tabular-nums">
                  {myEntry
                    ? '休'
                    : isClosed
                      ? '禁劃'
                      : dayLimit > 0
                        ? `${quotaCount}/${dayLimit}`
                        : `${dayLeavesList.length}人`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Date Range Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 tabular-nums">
          <CalendarDays className="w-4 h-4 text-teal-700" />
          <span>{formatWeekRangeLabel(weekStart)}</span>
        </div>
        <p className="text-xs text-slate-500">
          {weekBanner?.tone === 'locked' && !currentUser.isAdmin
            ? '此週已鎖定，僅供檢視排休結果'
            : weekBanner?.tone === 'not_open' && !currentUser.isAdmin
              ? '此月份尚未開放，將於上個月倒數第二週鎖定後開放'
              : hasDailyQuotaRule
                ? `平日最多 ${weekdayMaxLeave < 0 ? '不限' : weekdayMaxLeave === 0 ? '0 人（不開放）' : `${weekdayMaxLeave} 人`} · 六日最多 ${weekendMaxLeave < 0 ? '不限' : weekendMaxLeave === 0 ? '0 人（不開放）' : `${weekendMaxLeave} 人`}（固定休假不佔名額）`
                : '點擊日期按鈕即可一鍵劃定排休或取消'}
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {errorMsg}
        </div>
      )}

      {/* 7-Day Grid */}
      {loading && !activeSchedule ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-52 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {days.map((date, idx) => {
            const myEntry = myLeavesByDate.get(date) ?? null;
            const dayLeaves = leavesByDate.get(date) ?? [];
            const quotaCount = dayLeaves.filter((l) => !l.isFixed).length;
            const dayLimit = getDailyLimitForDate(date, weekdayMaxLeave, weekendMaxLeave);
            const otherLeaves = dayLeaves.filter((l) => l.employeeId !== currentUser.id);
            const isToday = isTodayYMD(date);
            const isBusy = busyDate === date;
            const warningThreshold = settings?.maxDailyLeaveWarning ?? 3;
            const isCrowded = dayLeaves.length > warningThreshold;

            const isDayClosed = dayLimit === 0;
            const isDayFull = dayLimit > 0 && quotaCount >= dayLimit;
            const isDayUnavailable = dayLimit >= 0 && quotaCount >= dayLimit;
            const isOverCap = dayLimit >= 0 && quotaCount > dayLimit;
            const dateStatus = getDateStatus(date);
            const canModifyDate = currentUser.isAdmin || dateStatus === 'open';
            const blockedByQuota = !currentUser.isAdmin && isDayUnavailable && !myEntry;

            return (
              <div
                id={`my-day-card-${date}`}
                key={date}
                className={`border rounded-2xl p-4 flex flex-col justify-between transition-colors ${
                  myEntry
                    ? 'border-teal-600 ring-1 ring-teal-600/20 bg-teal-50/20'
                    : dateStatus !== 'open'
                      ? 'bg-slate-50/70 border-slate-200'
                      : 'bg-white border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900">
                          {formatWeekdayLabel(idx)}
                        </span>
                        {isToday && (
                          <span className="text-[11px] font-semibold text-teal-700">今天</span>
                        )}
                      </div>
                      <div className="text-lg font-bold font-mono tabular-nums text-slate-800 mt-0.5">
                        {formatShortDate(date)}
                      </div>
                    </div>

                    {myEntry ? (
                      <span className="text-xs font-semibold text-teal-800 bg-teal-100/80 px-2.5 py-0.5 rounded-md">
                        排休
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">出勤日</span>
                    )}
                  </div>

                  {/* Combined Store Daily Quota Indicator (excluding fixed off-days) */}
                  {dayLimit >= 0 && (
                    <div
                      className={`mt-2.5 text-xs font-medium tabular-nums flex items-center justify-between ${
                        isOverCap
                          ? 'text-red-700 font-semibold'
                          : isDayClosed || isDayFull
                            ? 'text-amber-700 font-semibold'
                            : 'text-slate-600'
                      }`}
                    >
                      <span>當日排休名額</span>
                      <span className="font-mono">
                        {isDayClosed
                          ? isOverCap
                            ? `${quotaCount} / 0 位 (管理員加開)`
                            : '0 位（不開放）'
                          : `${quotaCount} / ${dayLimit} 位${isOverCap ? ' (管理員加開)' : isDayFull ? ' (已滿)' : ''}`}
                      </span>
                    </div>
                  )}

                  {/* Peer Leaves on Same Day */}
                  {(settings?.allowEmployeesViewAll || currentUser.isAdmin) && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100">
                      <div className="flex items-center justify-between text-[11px] mb-1.5">
                        <span className="text-slate-500">當日已排休同事</span>
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            isCrowded ? 'text-amber-700' : 'text-slate-500'
                          }`}
                        >
                          共 {dayLeaves.length} 人
                        </span>
                      </div>
                      {otherLeaves.length > 0 ? (
                        <ul className="space-y-1">
                          {otherLeaves.map((l) => {
                            const emp = employeeMap.get(l.employeeId);
                            return (
                              <li key={l.id} className="text-xs text-slate-700 truncate">
                                <span className="font-medium">{emp?.name ?? '同事'}</span>
                                {currentUser.isAdmin && emp?.id && (
                                  <span className="text-slate-400 font-mono"> · {emp.id}</span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-400">尚無其他同事排休</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Single 1-click Toggle Action */}
                <div className="mt-4 pt-3 border-t border-slate-100">
                  {myEntry?.isFixed ? (
                    <div className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium rounded-xl bg-slate-100 text-slate-500">
                      <Lock className="w-3.5 h-3.5" />
                      <span>已排休</span>
                    </div>
                  ) : !canModifyDate ? (
                    <div className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium rounded-xl bg-slate-100 text-slate-500">
                      <Lock className="w-3.5 h-3.5" />
                      <span>
                        {myEntry
                          ? dateStatus === 'locked'
                            ? '已排休（已鎖定）'
                            : '已排休（未開放）'
                          : dateStatus === 'locked'
                            ? '已鎖定'
                            : '尚未開放'}
                      </span>
                    </div>
                  ) : blockedByQuota ? (
                    <div className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-center">
                      <span>
                        {isDayClosed
                          ? '當日不開放劃休（0 位）· 請洽管理員'
                          : `名額已滿 (${quotaCount}/${dayLimit}) · 請洽管理員`}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleQuickToggle(date)}
                      className={`w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                        myEntry
                          ? 'bg-teal-700 hover:bg-teal-800 text-white'
                          : isDayUnavailable && currentUser.isAdmin
                            ? 'bg-amber-700 hover:bg-amber-800 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {myEntry ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      <span>
                        {isBusy
                          ? '處理中...'
                          : myEntry
                            ? '已排休（點選取消）'
                            : isDayUnavailable && currentUser.isAdmin
                              ? `管理員加劃（第 ${quotaCount + 1} 位名額）`
                              : '一鍵排休'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
