import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  ImageDown,
  LayoutGrid,
  Lock,
  Plus,
  Share2,
  Table2,
  X,
} from 'lucide-react';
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
  getNextWeekStart,
  getTaiwanNow,
  getTaiwanYearMonth,
  getWeekDays,
  getWeekLockCutoffYMD,
  isTodayYMD,
} from '../utils/date.ts';
import {
  generateScheduleImage,
  type ExportedScheduleImage,
} from '../utils/exportScheduleImage.ts';
import { toggleLeave } from '../api/client.ts';

interface WeeklyOverviewViewProps {
  currentUser: Employee;
  weekStart: string;
  schedule: ScheduleResponse | null;
  loading: boolean;
  onChangeWeek: (nextWeekStart: string) => void;
  onRefresh: () => Promise<void>;
}

type OverviewMode = 'daily-board' | 'matrix';

export function WeeklyOverviewView({
  currentUser,
  weekStart,
  schedule,
  loading,
  onChangeWeek,
  onRefresh,
}: WeeklyOverviewViewProps) {
  const [viewMode, setViewMode] = useState<OverviewMode>('daily-board');
  const [browsingMonth, setBrowsingMonth] = useState<string>(() =>
    addDaysYMD(weekStart, 3).slice(0, 7),
  );
  const [exportingImage, setExportingImage] = useState(false);
  const [exportedImage, setExportedImage] = useState<ExportedScheduleImage | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [adminAddDay, setAdminAddDay] = useState<string | null>(null);
  const [adminSelectedEmpId, setAdminSelectedEmpId] = useState<string>('');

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
  const allEmployees = useMemo(
    () => activeSchedule?.employees ?? schedule?.employees ?? [],
    [activeSchedule, schedule],
  );
  const leaves = useMemo(() => activeSchedule?.leaves ?? [], [activeSchedule]);
  const settings = activeSchedule?.settings ?? schedule?.settings;

  const lockWeekday = settings?.lockWeekday ?? 3;
  const lockTime = activeSchedule?.lockCutoffTime ?? settings?.lockTime ?? '21:30';
  const enableLock = settings?.enableWeeklyLock ?? true;
  const lockWeekdayLabel = formatLockWeekdayLabel(lockWeekday);

  const taiwanNow = getTaiwanNow();
  const serverToday = activeSchedule?.serverToday ?? schedule?.serverToday ?? taiwanNow.ymd;
  const serverNowTime = activeSchedule?.serverNowTime ?? schedule?.serverNowTime ?? taiwanNow.hm;

  const dailyMaxLeave = settings?.dailyMaxLeave ?? 2;
  const weekendMaxLeave = settings?.weekendMaxLeave ?? 1;
  const hasDailyQuotaRule = dailyMaxLeave >= 0 || weekendMaxLeave >= 0;

  const currentYM = getTaiwanYearMonth();
  const nextYM = addMonthsYM(currentYM, 1);
  const nextWeekStart = getNextWeekStart();
  const nextNextWeekStart = addDaysYMD(nextWeekStart, 7);
  const activeOpenMonth =
    activeSchedule?.activeOpenMonth ??
    schedule?.activeOpenMonth ??
    getActiveOpenMonthYM(lockWeekday, lockTime, enableLock, serverToday, serverNowTime);

  const monthWeeks = useMemo(() => getMonthWeeks(browsingMonth), [browsingMonth]);

  function getDateStatus(date: string): MonthLockStatus {
    if (!enableLock) return 'open';
    const fromServer = activeSchedule?.dateStatuses?.[date];
    if (fromServer) return fromServer;
    return getDateScheduleState(date, lockWeekday, lockTime, true, serverToday, serverNowTime)
      .status;
  }

  const weekLockSummary = useMemo(() => {
    if (!enableLock || days.length === 0) return null;
    const statuses = days.map((d) => {
      const fromServer = activeSchedule?.dateStatuses?.[d];
      if (fromServer) return fromServer;
      return getDateScheduleState(d, lockWeekday, lockTime, true, serverToday, serverNowTime)
        .status;
    });
    const weekCutoff = getWeekLockCutoffYMD(weekStart, lockWeekday);
    const months = Array.from(new Set(days.map((d) => d.slice(0, 7))));

    if (statuses.every((s) => s === 'locked')) {
      return {
        tone: 'locked' as const,
        text: `已於 ${formatShortDate(weekCutoff)} ${lockWeekdayLabel} ${lockTime} 鎖定`,
        allNonOpen: true,
      };
    }
    if (statuses.every((s) => s === 'open')) {
      return {
        tone: 'open' as const,
        text: `開放至 ${formatShortDate(weekCutoff)} ${lockWeekdayLabel} ${lockTime} 前`,
        allNonOpen: false,
      };
    }
    if (statuses.every((s) => s === 'not_open')) {
      const openDate = getMonthLockCutoffYMD(addMonthsYM(months[months.length - 1], -1), lockWeekday);
      return {
        tone: 'not_open' as const,
        text: `尚未開放（${formatShortDate(openDate)} ${lockWeekdayLabel} ${lockTime} 開放）`,
        allNonOpen: true,
      };
    }

    const firstYM = months[0];
    const lastYM = months[months.length - 1];
    const nextReleaseDate = getMonthLockCutoffYMD(firstYM, lockWeekday);
    return {
      tone: 'mixed' as const,
      text: `${Number(firstYM.slice(5))}月開放至 ${formatShortDate(weekCutoff)} · ${Number(lastYM.slice(5))}月 ${formatShortDate(nextReleaseDate)} ${lockTime} 開放`,
      allNonOpen: false,
    };
  }, [enableLock, days, weekStart, activeSchedule, lockWeekday, lockTime, lockWeekdayLabel, serverToday, serverNowTime]);

  const employeeMap = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of allEmployees) {
      map.set(emp.id, emp);
    }
    return map;
  }, [allEmployees]);

  const leaveLookup = useMemo(() => {
    const map = new Map<string, LeaveEntry>();
    for (const l of leaves) {
      map.set(`${l.employeeId}_${l.date}`, l);
    }
    return map;
  }, [leaves]);

  const leavesByDate = useMemo(() => {
    const map = new Map<string, Array<{ entry: LeaveEntry; employee: Employee }>>();
    for (const day of days) {
      map.set(day, []);
    }
    for (const l of leaves) {
      const emp = employeeMap.get(l.employeeId);
      if (!emp) continue;
      const arr = map.get(l.date) ?? [];
      arr.push({ entry: l, employee: emp });
      map.set(l.date, arr);
    }
    return map;
  }, [days, leaves, employeeMap]);

  // Total active leaves per day (all off-days) and quota-consuming leaves (excluding fixed off-days)
  const { totalLeavesCountByDate, quotaLeavesCountByDate } = useMemo(() => {
    const totalMap = new Map<string, number>();
    const quotaMap = new Map<string, number>();
    for (const day of days) {
      totalMap.set(day, 0);
      quotaMap.set(day, 0);
    }
    for (const l of leaves) {
      if (!employeeMap.has(l.employeeId)) continue;
      totalMap.set(l.date, (totalMap.get(l.date) ?? 0) + 1);
      if (!l.isFixed) {
        quotaMap.set(l.date, (quotaMap.get(l.date) ?? 0) + 1);
      }
    }
    return { totalLeavesCountByDate: totalMap, quotaLeavesCountByDate: quotaMap };
  }, [days, leaves, employeeMap]);

  const totalLeavesThisWeek = useMemo(() => {
    let count = 0;
    for (const list of leavesByDate.values()) {
      count += list.length;
    }
    return count;
  }, [leavesByDate]);

  const warningThreshold = settings?.maxDailyLeaveWarning ?? 3;

  function triggerImageDownload(dataUrl: string, filename: string) {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async function handleExportImage() {
    if (!days.length || exportingImage) return;
    setExportingImage(true);
    setErrorMsg(null);
    try {
      const result = await generateScheduleImage({
        storeName: settings?.storeName ?? '門市',
        weekStart,
        days,
        employees: allEmployees,
        leavesByDate,
        totalLeavesThisWeek,
        dailyMaxLeave,
        weekendMaxLeave,
        isWeekLocked: weekLockSummary?.allNonOpen ?? false,
        lockStatusText: weekLockSummary?.text,
      });

      setExportedImage(result);
      triggerImageDownload(result.dataUrl, result.filename);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '匯出當週休假圖片失敗，請稍後再試');
    } finally {
      setExportingImage(false);
    }
  }

  async function handleShareExportedImage() {
    if (!exportedImage) return;
    try {
      const file = new File([exportedImage.blob], exportedImage.filename, {
        type: 'image/png',
      });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: `${settings?.storeName ?? '門市'} 週排休表（${formatWeekRangeLabel(weekStart)}）`,
        });
        return;
      }
      triggerImageDownload(exportedImage.dataUrl, exportedImage.filename);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      triggerImageDownload(exportedImage.dataUrl, exportedImage.filename);
    }
  }

  async function handleToggleCell(employeeId: string, date: string, mode?: 'toggle' | 'upsert' | 'remove') {
    const key = `${employeeId}_${date}`;
    setBusyKey(key);
    setErrorMsg(null);
    try {
      await toggleLeave({ employeeId, date, mode: mode ?? 'toggle' });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '操作失敗');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAdminAddLeave(date: string, employeeId: string) {
    if (!employeeId) return;
    await handleToggleCell(employeeId, date, 'upsert');
    setAdminAddDay(null);
    setAdminSelectedEmpId('');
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

  const canSeeOthers = currentUser.isAdmin || (settings?.allowEmployeesViewAll ?? true);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header Control Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">該週劃假總覽</h2>
              {weekLockSummary && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md ${
                    weekLockSummary.tone === 'locked'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : weekLockSummary.tone === 'open'
                        ? 'bg-teal-50 text-teal-800 border border-teal-200'
                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  {(weekLockSummary.tone === 'locked' || weekLockSummary.tone === 'not_open') && (
                    <Lock className="w-3 h-3" />
                  )}
                  {weekLockSummary.text}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1.5 tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <CalendarDays className="w-3.5 h-3.5 text-teal-700" />
                {formatWeekRangeLabel(weekStart)}
              </span>
              <span aria-hidden="true">·</span>
              <span>顯示人數：{allEmployees.length} 人</span>
              <span aria-hidden="true">·</span>
              <span>本週排休總計：{totalLeavesThisWeek} 人次</span>
              {hasDailyQuotaRule && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    平日上限：{dailyMaxLeave < 0 ? '不限' : dailyMaxLeave === 0 ? '0 位（不開放）' : `${dailyMaxLeave} 位`} ／ 六日上限：
                    {weekendMaxLeave < 0 ? '不限' : weekendMaxLeave === 0 ? '0 位（不開放）' : `${weekendMaxLeave} 位`}（固休不佔名額）
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
            {/* Week Quick Navigation (Default: 下週 / 下下週) */}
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

            <div className="flex items-center gap-2">
              {/* View Switcher */}
              <div className="flex-1 sm:flex-initial inline-flex items-center bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setViewMode('daily-board')}
                  className={`flex-1 sm:flex-initial min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'daily-board'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>每日名單</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('matrix')}
                  className={`flex-1 sm:flex-initial min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'matrix'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>矩陣表</span>
                </button>
              </div>

              {/* One-Click Export Weekly Leave Image */}
              <button
                type="button"
                disabled={exportingImage || !days.length}
                onClick={handleExportImage}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <ImageDown className="w-3.5 h-3.5 text-teal-700" />
                <span>{exportingImage ? '產生中...' : '匯出休假圖片'}</span>
              </button>
            </div>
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

        {/* Notice Strip */}
        {(currentUser.isAdmin || !canSeeOthers) && (
          <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            {!canSeeOthers && (
              <span className="text-xs text-amber-700">
                目前門市設定僅顯示您個人的排休紀錄
              </span>
            )}
            {currentUser.isAdmin && (
              <span className="text-xs text-slate-500">
                {enableLock
                  ? `管理員權限：可不受每${lockWeekdayLabel} ${lockTime} 鎖定與平日 ${dailyMaxLeave < 0 ? '不限' : `${dailyMaxLeave} 位`}／六日 ${weekendMaxLeave < 0 ? '不限' : `${weekendMaxLeave} 位`}上限限制，手動加劃排休人員`
                  : `管理員權限：可不受平日 ${dailyMaxLeave < 0 ? '不限' : `${dailyMaxLeave} 位`}／六日 ${weekendMaxLeave < 0 ? '不限' : `${weekendMaxLeave} 位`}上限限制，手動加劃排休人員`}
              </span>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          {errorMsg}
        </div>
      )}

      {/* Main Content */}
      {loading && !activeSchedule ? (
        <div className="h-72 bg-white border border-slate-200 rounded-2xl animate-pulse" />
      ) : viewMode === 'daily-board' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {days.map((date, idx) => {
            const items = leavesByDate.get(date) ?? [];
            const allDayCount = totalLeavesCountByDate.get(date) ?? 0;
            const quotaCount = quotaLeavesCountByDate.get(date) ?? 0;
            const dayLimit = getDailyLimitForDate(date, dailyMaxLeave, weekendMaxLeave);
            const isToday = isTodayYMD(date);
            const isCrowded = allDayCount > warningThreshold;
            const onDutyCount = Math.max(0, allEmployees.length - items.length);
            const notOffEmployees = allEmployees.filter(
              (emp) => !leaveLookup.has(`${emp.id}_${date}`),
            );
            const dateStatus = getDateStatus(date);

            const isClosed = dayLimit === 0;
            const isFull = dayLimit > 0 && quotaCount >= dayLimit;
            const isUnavailable = dayLimit >= 0 && quotaCount >= dayLimit;
            const isOverCap = dayLimit >= 0 && quotaCount > dayLimit;

            return (
              <div
                key={date}
                className={`bg-white border rounded-2xl p-4 flex flex-col justify-between ${
                  isToday ? 'border-teal-600 ring-1 ring-teal-600/15' : 'border-slate-200'
                }`}
              >
                <div>
                  {/* Day Header */}
                  <div className="pb-3 border-b border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-900">
                        {formatWeekdayLabel(idx)}
                      </span>
                      {isToday && (
                        <span className="text-[11px] font-semibold text-teal-700">今天</span>
                      )}
                    </div>
                    <div className="flex items-baseline justify-between mt-1">
                      <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                        {formatShortDate(date)}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        休 {items.length} / 班 {onDutyCount}
                      </span>
                    </div>

                    {/* Combined Store Daily Quota (excluding fixed off-days) */}
                    {canSeeOthers && dayLimit >= 0 && (
                      <div
                        className={`mt-2 flex items-center justify-between text-xs font-mono tabular-nums px-2 py-1 rounded-lg ${
                          isOverCap
                            ? 'bg-red-50 text-red-700 font-semibold'
                            : isClosed || isFull
                              ? 'bg-amber-50 text-amber-800 font-semibold'
                              : 'bg-slate-50 text-slate-600'
                        }`}
                      >
                        <span className="font-sans">名額</span>
                        <span>
                          {quotaCount}/{dayLimit}
                          {isOverCap ? ' 管理員加開' : isClosed ? ' 不開放' : isFull ? ' 已滿' : ''}
                        </span>
                      </div>
                    )}

                    {isCrowded && (
                      <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/80 rounded-lg px-2 py-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>排休較多（人力留意）</span>
                      </div>
                    )}
                  </div>

                  {/* Names List */}
                  <div className="mt-3 space-y-2">
                    {items.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">無人排休（全員出勤）</p>
                    ) : (
                      items.map(({ employee, entry }) => {
                        const canEdit =
                          !entry.isFixed &&
                          (currentUser.isAdmin ||
                            (dateStatus === 'open' && employee.id === currentUser.id));
                        const key = `${employee.id}_${date}`;
                        return (
                          <div
                            key={entry.id}
                            className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold text-slate-900 truncate">
                                  {employee.name}
                                </span>
                                {employee.id === currentUser.id && (
                                  <span className="text-[11px] font-medium text-teal-700 shrink-0">
                                    (我)
                                  </span>
                                )}
                              </div>
                              {currentUser.isAdmin && (
                                <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 truncate">
                                  {employee.id}
                                </div>
                              )}
                            </div>

                            {canEdit && (
                              <button
                                type="button"
                                disabled={busyKey === key}
                                onClick={() => handleToggleCell(employee.id, date, 'remove')}
                                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer shrink-0"
                                title="取消此排休"
                                aria-label={`取消 ${employee.name} 的排休`}
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Admin Quick Add for This Day */}
                {currentUser.isAdmin && notOffEmployees.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100">
                    {adminAddDay === date ? (
                      <div className="space-y-2">
                        <select
                          value={adminSelectedEmpId}
                          onChange={(e) => setAdminSelectedEmpId(e.target.value)}
                          className="w-full min-h-[40px] px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-teal-700"
                        >
                          <option value="">選擇員工...</option>
                          {notOffEmployees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.name}（{emp.id}）
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!adminSelectedEmpId || busyKey !== null}
                            onClick={() => handleAdminAddLeave(date, adminSelectedEmpId)}
                            className="flex-1 min-h-[38px] py-1.5 px-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 text-white rounded-lg cursor-pointer"
                          >
                            確定新增
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAdminAddDay(null);
                              setAdminSelectedEmpId('');
                            }}
                            className="min-h-[38px] py-1.5 px-2.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAdminAddDay(date);
                          setAdminSelectedEmpId(notOffEmployees[0]?.id ?? '');
                        }}
                        className={`w-full min-h-[40px] py-1.5 px-2 text-xs font-medium rounded-xl border border-dashed flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                          isUnavailable
                            ? 'text-amber-800 border-amber-300 bg-amber-50/50 hover:bg-amber-50'
                            : 'text-slate-600 border-slate-200 hover:text-teal-800 hover:bg-teal-50/70'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {isUnavailable ? `加劃第 ${quotaCount + 1} 位名額` : '代劃排休'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Matrix Table View */
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  <th className="py-3 px-4 text-xs font-semibold text-slate-600 whitespace-nowrap min-w-[140px] sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                    {currentUser.isAdmin ? '員工姓名 · 編號' : '員工姓名'}
                  </th>
                  {days.map((date, idx) => {
                    const isToday = isTodayYMD(date);
                    const allDayCount = totalLeavesCountByDate.get(date) ?? 0;
                    const quotaCount = quotaLeavesCountByDate.get(date) ?? 0;
                    const dayLimit = getDailyLimitForDate(date, dailyMaxLeave, weekendMaxLeave);
                    const isClosed = dayLimit === 0;
                    const isFull = dayLimit > 0 && quotaCount >= dayLimit;
                    const isOverCap = dayLimit >= 0 && quotaCount > dayLimit;
                    return (
                      <th
                        key={date}
                        className={`py-3 px-3 text-center min-w-[96px] border-r border-slate-100 last:border-r-0 ${
                          isToday ? 'bg-teal-50/60' : ''
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-800">
                          {formatWeekdayLabel(idx)}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                          {formatShortDate(date)}
                        </div>
                        <div
                          className={`text-[11px] font-mono tabular-nums mt-1 ${
                            isOverCap
                              ? 'text-red-700 font-semibold'
                              : isClosed || isFull
                                ? 'text-amber-700 font-semibold'
                                : 'text-slate-500'
                          }`}
                        >
                          {dayLimit >= 0
                            ? `${quotaCount}/${dayLimit}${isOverCap ? ' 加開' : isClosed ? ' 禁' : isFull ? ' 滿' : ''}`
                            : `共休 ${allDayCount} 人`}
                        </div>
                      </th>
                    );
                  })}
                  <th className="py-3 px-4 text-right text-xs font-semibold text-slate-600 whitespace-nowrap">
                    週休天數
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                      目前沒有在職員工
                    </td>
                  </tr>
                ) : (
                  allEmployees.map((emp) => {
                    let weekCount = 0;
                    for (const d of days) {
                      if (leaveLookup.has(`${emp.id}_${d}`)) weekCount += 1;
                    }
                    const overLimit = emp.weeklyLeaveLimit > 0 && weekCount > emp.weeklyLeaveLimit;

                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4 sticky left-0 bg-white z-10 border-r border-slate-200">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
                              {emp.name}
                            </span>
                            {emp.id === currentUser.id && (
                              <span className="text-[11px] font-medium text-teal-700">我</span>
                            )}
                          </div>
                          {currentUser.isAdmin && (
                            <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5 whitespace-nowrap">
                              {emp.id}
                            </div>
                          )}
                        </td>

                        {days.map((date) => {
                          const entry = leaveLookup.get(`${emp.id}_${date}`) ?? null;
                          const cellKey = `${emp.id}_${date}`;
                          const isBusy = busyKey === cellKey;
                          const quotaCount = quotaLeavesCountByDate.get(date) ?? 0;
                          const dayLimit = getDailyLimitForDate(date, dailyMaxLeave, weekendMaxLeave);
                          const dateStatus = getDateStatus(date);
                          const canEditCell =
                            currentUser.isAdmin ||
                            (dateStatus === 'open' && emp.id === currentUser.id);
                          const blockedByFull =
                            !currentUser.isAdmin &&
                            !entry &&
                            dayLimit >= 0 &&
                            quotaCount >= dayLimit;
                          const cellEnabled = canEditCell && !blockedByFull && !entry?.isFixed;

                          return (
                            <td
                              key={date}
                              className="p-1.5 text-center border-r border-slate-100 last:border-r-0 align-middle"
                            >
                              <button
                                type="button"
                                disabled={!cellEnabled || isBusy}
                                onClick={() => {
                                  if (cellEnabled) {
                                    void handleToggleCell(emp.id, date);
                                  }
                                }}
                                title={
                                  blockedByFull
                                    ? dayLimit === 0
                                      ? '當日上限設為 0 位，不開放一般員工劃休，請洽管理員'
                                      : `當日排休名額已滿（${quotaCount}/${dayLimit}），請洽管理員`
                                    : cellEnabled
                                      ? entry
                                        ? `點擊取消 ${emp.name} 排休`
                                        : `點擊為 ${emp.name} 劃定排休`
                                      : entry
                                        ? '排休'
                                        : dateStatus === 'not_open'
                                          ? '該月份尚未開放劃假'
                                          : '出勤'
                                }
                                className={`w-full min-h-[44px] px-2 py-1.5 rounded-xl text-xs transition-colors flex items-center justify-center ${
                                  entry
                                    ? cellEnabled
                                      ? 'bg-teal-700 text-white font-semibold hover:bg-teal-800'
                                      : 'bg-teal-700/90 text-white font-semibold'
                                    : cellEnabled
                                      ? 'text-slate-300 hover:text-slate-700 hover:bg-slate-100'
                                      : 'text-slate-300'
                                } ${cellEnabled ? 'cursor-pointer' : 'cursor-default'}`}
                              >
                                {isBusy ? '...' : entry ? '排休' : blockedByFull ? (dayLimit === 0 ? '禁' : '滿') : '—'}
                              </button>
                            </td>
                          );
                        })}

                        <td className="py-3 px-4 text-right font-mono tabular-nums text-sm whitespace-nowrap">
                          <span className={overLimit ? 'font-bold text-amber-700' : 'font-semibold text-slate-800'}>
                            {weekCount}
                          </span>
                          {emp.weeklyLeaveLimit > 0 && (
                            <span className="text-xs text-slate-400"> / {emp.weeklyLeaveLimit}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Exported Weekly Schedule Image Preview & Download Modal */}
      {exportedImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="當週休假圖片預覽"
        >
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-xl pb-[env(safe-area-inset-bottom)]">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-900">當週休假圖片</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  已產生高解析度 PNG 圖片，手機可長按圖片儲存或點選下方下載／分享
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportedImage(null)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
                aria-label="關閉預覽"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto bg-slate-100/80 flex-1 flex justify-center">
              <img
                src={exportedImage.dataUrl}
                alt={`${settings?.storeName ?? '門市'} ${formatWeekRangeLabel(weekStart)} 週排休表`}
                className="w-full max-w-lg h-auto rounded-xl border border-slate-200 shadow-xs object-contain bg-white"
              />
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2 bg-white shrink-0">
              <button
                type="button"
                onClick={() => setExportedImage(null)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl cursor-pointer"
              >
                關閉
              </button>
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={handleShareExportedImage}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>分享圖片</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => triggerImageDownload(exportedImage.dataUrl, exportedImage.filename)}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>下載圖片 (PNG)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
