import { useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Lock, Plus, Users } from 'lucide-react';
import type { Employee, LeaveEntry, MonthLockStatus, ScheduleResponse } from '../types.ts';
import {
  addMonthsYM,
  formatLockWeekdayLabel,
  formatShortDate,
  formatShortMonthLabel,
  formatWeekdayLabel,
  formatYearMonthLabel,
  getActiveOpenMonthYM,
  getDailyLimitForDate,
  getMonthDays,
  getMonthScheduleState,
  getTaiwanNow,
  getTaiwanYearMonth,
  isTodayYMD,
  parseYMD,
} from '../utils/date.ts';
import { toggleLeave } from '../api/client.ts';

interface MyLeaveViewProps {
  currentUser: Employee;
  selectedMonth: string;
  schedule: ScheduleResponse | null;
  loading: boolean;
  onChangeMonth: (nextMonth: string) => void;
  onRefresh: () => Promise<void>;
  onGoToOverview: () => void;
}

const WEEKDAY_COLUMNS = [0, 1, 2, 3, 4, 5, 6];

export function MyLeaveView({
  currentUser,
  selectedMonth,
  schedule,
  loading,
  onChangeMonth,
  onRefresh,
  onGoToOverview,
}: MyLeaveViewProps) {
  const [busyDate, setBusyDate] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeSchedule =
    schedule && schedule.month === selectedMonth && schedule.days.length >= 28 ? schedule : null;

  const days = useMemo(
    () => activeSchedule?.days ?? getMonthDays(selectedMonth),
    [activeSchedule, selectedMonth],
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

  const myMonthCount = myLeavesByDate.size;
  const limit = currentUser.weeklyLeaveLimit;
  const lockWeekday = settings?.lockWeekday ?? 3;
  const lockTime = activeSchedule?.lockCutoffTime ?? settings?.lockTime ?? '21:30';
  const enableLock = settings?.enableWeeklyLock ?? true;
  const lockWeekdayLabel = formatLockWeekdayLabel(lockWeekday);

  const taiwanNow = getTaiwanNow();
  const serverToday = activeSchedule?.serverToday ?? schedule?.serverToday ?? taiwanNow.ymd;
  const serverNowTime = activeSchedule?.serverNowTime ?? schedule?.serverNowTime ?? taiwanNow.hm;

  const fallbackMonthState = getMonthScheduleState(
    selectedMonth,
    lockWeekday,
    lockTime,
    enableLock,
    serverToday,
    serverNowTime,
  );

  const monthStatus: MonthLockStatus = activeSchedule?.monthStatus ?? fallbackMonthState.status;
  const monthOpenDate = activeSchedule?.monthOpenDate ?? fallbackMonthState.openDate;
  const monthLockDate = activeSchedule?.monthLockDate ?? fallbackMonthState.lockDate;
  const activeOpenMonth =
    activeSchedule?.activeOpenMonth ??
    schedule?.activeOpenMonth ??
    getActiveOpenMonthYM(lockWeekday, lockTime, enableLock, serverToday, serverNowTime);

  const canModifyThisMonth = currentUser.isAdmin || monthStatus === 'open';

  const weekdayMaxLeave = settings?.dailyMaxLeave ?? 2;
  const weekendMaxLeave = settings?.weekendMaxLeave ?? 1;
  const hasDailyQuotaRule = weekdayMaxLeave > 0 || weekendMaxLeave > 0;

  const currentYM = getTaiwanYearMonth();
  const nextYM = addMonthsYM(currentYM, 1);

  const leadingEmptyCount = useMemo(() => {
    const dayOfWeek = parseYMD(`${selectedMonth}-01`).getDay(); // 0=Sun, 1=Mon...6=Sat
    return dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  }, [selectedMonth]);

  async function handleQuickToggle(date: string) {
    if (!canModifyThisMonth) return;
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

  function scrollToDayCard(date: string) {
    const el = document.getElementById(`my-day-card-${date}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Action & Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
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
                  平日限額 {weekdayMaxLeave > 0 ? `${weekdayMaxLeave} 位` : '不限'} ／ 六日限額{' '}
                  {weekendMaxLeave > 0 ? `${weekendMaxLeave} 位` : '不限'}（固休不佔名額）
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
            {currentUser.name} 的整月排休劃假
          </h2>
          <p className="text-sm text-slate-600 mt-1 tabular-nums">
            {formatShortMonthLabel(selectedMonth)}已劃休{' '}
            <span className="font-semibold text-slate-900">{myMonthCount}</span> 天
            {limit > 0 ? (
              <span className="text-slate-500">（建議每週上限 {limit} 天）</span>
            ) : (
              <span className="text-slate-500">（無固定天數上限）</span>
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
          {/* Month Switcher */}
          <div className="inline-flex items-center justify-between bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => onChangeMonth(addMonthsYM(selectedMonth, -1))}
              className="min-w-[40px] min-h-[38px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
              aria-label="上個月"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1 flex-1 justify-center px-1">
              <button
                type="button"
                onClick={() => onChangeMonth(currentYM)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  selectedMonth === currentYM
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
                onClick={() => onChangeMonth(nextYM)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  selectedMonth === nextYM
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
            <button
              type="button"
              onClick={() => onChangeMonth(addMonthsYM(selectedMonth, 1))}
              className="min-w-[40px] min-h-[38px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
              aria-label="下個月"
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
            <span>查看週劃假總覽</span>
          </button>
        </div>
      </div>

      {/* Monthly Lock / Open Status Banner */}
      {enableLock && (
        <div
          className={`rounded-2xl px-4 py-3 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm ${
            monthStatus === 'open'
              ? 'bg-teal-50/70 border-teal-200 text-teal-900'
              : monthStatus === 'locked'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-slate-100 border-slate-200 text-slate-800'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {monthStatus === 'open' ? (
              <CalendarDays className="w-4 h-4 text-teal-700 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <Lock
                className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                  monthStatus === 'locked' ? 'text-amber-700' : 'text-slate-600'
                }`}
              />
            )}
            <span className="leading-relaxed">
              {monthStatus === 'open' ? (
                <>
                  {formatShortMonthLabel(selectedMonth)}開放排休中，將於{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatShortDate(monthLockDate)}
                  </span>
                  （{lockWeekdayLabel} {lockTime}）自動鎖定，鎖定後將開放{' '}
                  {formatShortMonthLabel(addMonthsYM(selectedMonth, 1))} 整個月
                </>
              ) : monthStatus === 'locked' ? (
                currentUser.isAdmin ? (
                  <>
                    {formatShortMonthLabel(selectedMonth)}排休已於{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatShortDate(monthLockDate)}
                    </span>
                    （{lockWeekdayLabel} {lockTime}）鎖定
                  </>
                ) : (
                  <>
                    {formatShortMonthLabel(selectedMonth)}排休已於{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatShortDate(monthLockDate)}
                    </span>
                    （{lockWeekdayLabel} {lockTime}）鎖定，無法再自行修改，如需異動請洽管理員
                  </>
                )
              ) : currentUser.isAdmin ? (
                <>
                  {formatShortMonthLabel(selectedMonth)}尚未到一般員工開放時間（將於{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatShortDate(monthOpenDate)}
                  </span>
                  （{lockWeekdayLabel} {lockTime}）上個月鎖定後開放）
                </>
              ) : (
                <>
                  {formatShortMonthLabel(selectedMonth)}排休尚未開放，將於{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatShortDate(monthOpenDate)}
                  </span>
                  （{lockWeekdayLabel} {lockTime}）上個月鎖定後開放整個月
                </>
              )}
            </span>
          </div>

          {monthStatus !== 'open' && selectedMonth !== activeOpenMonth && (
            <button
              type="button"
              onClick={() => onChangeMonth(activeOpenMonth)}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              前往目前開放月份（{formatShortMonthLabel(activeOpenMonth)}）
            </button>
          )}
        </div>
      )}

      {/* Selected Month Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-base font-bold text-slate-900 tabular-nums">
          <CalendarDays className="w-4 h-4 text-teal-700" />
          <span>{formatYearMonthLabel(selectedMonth)}</span>
        </div>
        <p className="text-xs text-slate-500">
          {canModifyThisMonth
            ? hasDailyQuotaRule
              ? `平日最多 ${weekdayMaxLeave > 0 ? `${weekdayMaxLeave} 人` : '不限'} · 六日最多 ${weekendMaxLeave > 0 ? `${weekendMaxLeave} 人` : '不限'}（固休不佔名額）`
              : '點擊日期按鈕即可一鍵劃定排休或取消'
            : monthStatus === 'locked'
              ? '此月份已鎖定，僅供檢視排休結果'
              : '此月份尚未開放，將於上個月鎖定後開放整個月'}
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {errorMsg}
        </div>
      )}

      {/* Mobile Compact Monthly Mini-Calendar Quick Jump */}
      {!loading && activeSchedule && days.length > 0 && (
        <div className="md:hidden bg-white border border-slate-200 rounded-2xl p-3 space-y-2">
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_COLUMNS.map((idx) => (
              <div
                key={idx}
                className={`text-[10px] font-semibold py-0.5 ${
                  idx >= 5 ? 'text-teal-700' : 'text-slate-500'
                }`}
              >
                {formatWeekdayLabel(idx).replace('週', '')}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: leadingEmptyCount }).map((_, idx) => (
              <div key={`blank-mobile-${idx}`} className="min-h-[44px]" aria-hidden="true" />
            ))}
            {days.map((date) => {
              const myEntry = myLeavesByDate.get(date);
              const dayLeavesList = leavesByDate.get(date) ?? [];
              const quotaCount = dayLeavesList.filter((l) => !l.isFixed).length;
              const dayLimit = getDailyLimitForDate(date, weekdayMaxLeave, weekendMaxLeave);
              const isFull = dayLimit > 0 && quotaCount >= dayLimit;
              const isToday = isTodayYMD(date);
              const dayNum = Number(date.slice(8, 10));

              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => scrollToDayCard(date)}
                  className={`min-h-[46px] rounded-xl border px-0.5 py-1 flex flex-col items-center justify-center gap-0.5 text-center transition-colors cursor-pointer ${
                    myEntry
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : isFull
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : isToday
                          ? 'bg-teal-50/70 border-teal-400 text-slate-900'
                          : 'bg-slate-50/60 border-slate-200 text-slate-700'
                  }`}
                >
                  <span className="text-xs font-mono font-bold tabular-nums">{dayNum}</span>
                  <span className="text-[10px] font-mono tabular-nums leading-none">
                    {myEntry ? '休' : dayLimit > 0 ? `${quotaCount}/${dayLimit}` : `${dayLeavesList.length}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Calendar Content */}
      {loading && !activeSchedule ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {Array.from({ length: 14 }).map((_, i) => (
            <div key={i} className="h-44 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Desktop 7-Column Full-Month Calendar Grid */}
          <div className="hidden md:block space-y-2.5">
            <div className="grid grid-cols-7 gap-2.5 px-1">
              {WEEKDAY_COLUMNS.map((idx) => (
                <div
                  key={idx}
                  className={`text-xs font-bold text-center py-1 ${
                    idx >= 5 ? 'text-teal-800' : 'text-slate-600'
                  }`}
                >
                  {formatWeekdayLabel(idx)}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2.5">
              {Array.from({ length: leadingEmptyCount }).map((_, idx) => (
                <div
                  key={`blank-desktop-${idx}`}
                  className="min-h-[175px] rounded-2xl border border-dashed border-slate-200/80 bg-slate-100/40"
                  aria-hidden="true"
                />
              ))}

              {days.map((date) => {
                const myEntry = myLeavesByDate.get(date) ?? null;
                const dayLeaves = leavesByDate.get(date) ?? [];
                const quotaCount = dayLeaves.filter((l) => !l.isFixed).length;
                const dayLimit = getDailyLimitForDate(date, weekdayMaxLeave, weekendMaxLeave);
                const otherLeaves = dayLeaves.filter((l) => l.employeeId !== currentUser.id);
                const isToday = isTodayYMD(date);
                const isBusy = busyDate === date;
                const isDayFull = dayLimit > 0 && quotaCount >= dayLimit;
                const isOverCap = dayLimit > 0 && quotaCount > dayLimit;
                const blockedByQuota = !currentUser.isAdmin && isDayFull && !myEntry;

                return (
                  <div
                    key={date}
                    className={`bg-white border rounded-2xl p-3 flex flex-col justify-between min-h-[175px] transition-colors ${
                      myEntry
                        ? 'border-teal-600 ring-1 ring-teal-600/20 bg-teal-50/20'
                        : isToday
                          ? 'border-teal-400'
                          : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 pb-2 border-b border-slate-100">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-base font-bold font-mono tabular-nums text-slate-900">
                            {formatShortDate(date)}
                          </span>
                          {isToday && (
                            <span className="text-[10px] font-semibold text-teal-700">今天</span>
                          )}
                        </div>
                        {myEntry ? (
                          <span className="text-[11px] font-semibold text-teal-800 bg-teal-100/80 px-2 py-0.5 rounded-md">
                            排休
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">出勤</span>
                        )}
                      </div>

                      {dayLimit > 0 && (
                        <div
                          className={`mt-2 text-[11px] font-mono tabular-nums flex items-center justify-between ${
                            isOverCap
                              ? 'text-red-700 font-semibold'
                              : isDayFull
                                ? 'text-amber-700 font-semibold'
                                : 'text-slate-600'
                          }`}
                        >
                          <span className="font-sans">名額</span>
                          <span>
                            {quotaCount}/{dayLimit}
                            {isOverCap ? ' 加開' : isDayFull ? ' 滿' : ''}
                          </span>
                        </div>
                      )}

                      {(settings?.allowEmployeesViewAll || currentUser.isAdmin) && (
                        <div className="mt-2 pt-1.5 border-t border-slate-100">
                          {otherLeaves.length > 0 ? (
                            <ul className="space-y-0.5">
                              {otherLeaves.map((l) => {
                                const emp = employeeMap.get(l.employeeId);
                                return (
                                  <li key={l.id} className="text-[11px] text-slate-700 truncate">
                                    <span className="font-medium">{emp?.name ?? '同事'}</span>
                                    {currentUser.isAdmin && emp?.id && (
                                      <span className="text-slate-400 font-mono"> · {emp.id}</span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          ) : (
                            <p className="text-[11px] text-slate-400">無其他排休</p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100">
                      {myEntry?.isFixed ? (
                        <div className="w-full min-h-[36px] inline-flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-medium rounded-xl bg-slate-100 text-slate-500">
                          <Lock className="w-3 h-3" />
                          <span>已排休</span>
                        </div>
                      ) : !canModifyThisMonth ? (
                        <div className="w-full min-h-[36px] inline-flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-medium rounded-xl bg-slate-100 text-slate-500">
                          <Lock className="w-3 h-3" />
                          <span>
                            {myEntry
                              ? monthStatus === 'locked'
                                ? '已排休（已鎖定）'
                                : '已排休（未開放）'
                              : monthStatus === 'locked'
                                ? '已鎖定'
                                : '尚未開放'}
                          </span>
                        </div>
                      ) : blockedByQuota ? (
                        <div className="w-full min-h-[36px] inline-flex items-center justify-center py-1.5 px-2 text-[11px] font-medium rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-center">
                          <span>已滿 ({quotaCount}/{dayLimit})</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickToggle(date)}
                          className={`w-full min-h-[36px] inline-flex items-center justify-center gap-1 py-1.5 px-2 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                            myEntry
                              ? 'bg-teal-700 hover:bg-teal-800 text-white'
                              : isDayFull && currentUser.isAdmin
                                ? 'bg-amber-700 hover:bg-amber-800 text-white'
                                : 'bg-slate-900 hover:bg-slate-800 text-white'
                          }`}
                        >
                          {myEntry ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>
                            {isBusy
                              ? '處理中...'
                              : myEntry
                                ? '取消排休'
                                : isDayFull && currentUser.isAdmin
                                  ? `加劃 (${quotaCount + 1})`
                                  : '一鍵排休'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile Stacked Daily Cards */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {days.map((date) => {
              const myEntry = myLeavesByDate.get(date) ?? null;
              const dayLeaves = leavesByDate.get(date) ?? [];
              const quotaCount = dayLeaves.filter((l) => !l.isFixed).length;
              const dayLimit = getDailyLimitForDate(date, weekdayMaxLeave, weekendMaxLeave);
              const otherLeaves = dayLeaves.filter((l) => l.employeeId !== currentUser.id);
              const isToday = isTodayYMD(date);
              const isBusy = busyDate === date;
              const warningThreshold = settings?.maxDailyLeaveWarning ?? 3;
              const isCrowded = dayLeaves.length > warningThreshold;

              const dayOfWeek = parseYMD(date).getDay();
              const weekdayIdx = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

              const isDayFull = dayLimit > 0 && quotaCount >= dayLimit;
              const isOverCap = dayLimit > 0 && quotaCount > dayLimit;
              const blockedByQuota = !currentUser.isAdmin && isDayFull && !myEntry;

              return (
                <div
                  id={`my-day-card-${date}`}
                  key={date}
                  className={`bg-white border rounded-2xl p-4 flex flex-col justify-between transition-colors ${
                    myEntry
                      ? 'border-teal-600 ring-1 ring-teal-600/20 bg-teal-50/20'
                      : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-slate-900">
                            {formatWeekdayLabel(weekdayIdx)}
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

                    {dayLimit > 0 && (
                      <div
                        className={`mt-2.5 text-xs font-medium tabular-nums flex items-center justify-between ${
                          isOverCap
                            ? 'text-red-700 font-semibold'
                            : isDayFull
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-600'
                        }`}
                      >
                        <span>當日排休名額</span>
                        <span className="font-mono">
                          {quotaCount} / {dayLimit} 位
                          {isOverCap ? ' (管理員加開)' : isDayFull ? ' (已滿)' : ''}
                        </span>
                      </div>
                    )}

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

                  <div className="mt-4 pt-3 border-t border-slate-100">
                    {myEntry?.isFixed ? (
                      <div className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium rounded-xl bg-slate-100 text-slate-500">
                        <Lock className="w-3.5 h-3.5" />
                        <span>已排休</span>
                      </div>
                    ) : !canModifyThisMonth ? (
                      <div className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium rounded-xl bg-slate-100 text-slate-500">
                        <Lock className="w-3.5 h-3.5" />
                        <span>
                          {myEntry
                            ? monthStatus === 'locked'
                              ? '已排休（已鎖定）'
                              : '已排休（未開放）'
                            : monthStatus === 'locked'
                              ? '已鎖定'
                              : '尚未開放'}
                        </span>
                      </div>
                    ) : blockedByQuota ? (
                      <div className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-medium rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-center">
                        <span>
                          名額已滿 ({quotaCount}/{dayLimit}) · 請洽管理員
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
                            : isDayFull && currentUser.isAdmin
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
                              : isDayFull && currentUser.isAdmin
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
        </>
      )}
    </div>
  );
}
