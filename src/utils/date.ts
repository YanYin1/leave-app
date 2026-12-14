const WEEKDAY_LABELS = ['週一', '週二', '週三', '週四', '週五', '週六', '週日'];

export function formatYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTaiwanNow(): { ymd: string; hm: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  let hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  if (hh === '24') hh = '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return { ymd: `${y}-${m}-${d}`, hm: `${hh}:${mm}` };
}

export function getTaiwanTodayYMD(): string {
  return getTaiwanNow().ymd;
}

export function parseYMD(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Returns Monday (YYYY-MM-DD) of the week containing `date`.
 */
export function getWeekStart(date: Date = parseYMD(getTaiwanTodayYMD())): string {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diffToMon);
  return formatYMD(copy);
}

export function getNextWeekStart(): string {
  return addDaysYMD(getWeekStart(), 7);
}

export function getWeekStartFromYMD(ymd: string): string {
  return getWeekStart(parseYMD(ymd));
}

export function addDaysYMD(ymd: string, days: number): string {
  const d = parseYMD(ymd);
  d.setDate(d.getDate() + days);
  return formatYMD(d);
}

export function getWeekDays(weekStartYMD: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysYMD(weekStartYMD, i));
}

/**
 * Preceding week's `lockWeekday` (1 = Mon ... 7 = Sun; default 3 = Wednesday -> Monday - 5 days).
 */
export function getWeekLockCutoffYMD(weekStartYMD: string, lockWeekday = 3): string {
  const clamped = Math.max(1, Math.min(7, Math.floor(lockWeekday || 3)));
  return addDaysYMD(weekStartYMD, clamped - 8);
}

export function formatLockWeekdayLabel(lockWeekday = 3): string {
  const clamped = Math.max(1, Math.min(7, Math.floor(lockWeekday || 3)));
  return WEEKDAY_LABELS[clamped - 1] ?? '週三';
}

export function isWeekLockedAt(
  weekStartYMD: string,
  lockWeekday = 3,
  lockTime = '21:30',
  nowYMD: string = getTaiwanNow().ymd,
  nowHM: string = getTaiwanNow().hm,
): boolean {
  const cutoffYMD = getWeekLockCutoffYMD(weekStartYMD, lockWeekday);
  return `${nowYMD} ${nowHM}` >= `${cutoffYMD} ${lockTime}`;
}

export function formatShortDate(ymd: string): string {
  const [, m, d] = ymd.split('-');
  return `${Number(m)}/${Number(d)}`;
}

export function formatWeekdayLabel(index: number): string {
  return WEEKDAY_LABELS[index] ?? '';
}

export function isTodayYMD(ymd: string): boolean {
  return ymd === getTaiwanTodayYMD();
}

export function formatWeekRangeLabel(weekStartYMD: string): string {
  const weekEndYMD = addDaysYMD(weekStartYMD, 6);
  const s = parseYMD(weekStartYMD);
  const e = parseYMD(weekEndYMD);
  const sStr = `${s.getFullYear()}/${String(s.getMonth() + 1).padStart(2, '0')}/${String(s.getDate()).padStart(2, '0')}`;
  const eStr = `${String(e.getMonth() + 1).padStart(2, '0')}/${String(e.getDate()).padStart(2, '0')}`;
  return `${sStr} – ${eStr}`;
}

export function isWeekendYMD(ymd: string): boolean {
  const day = parseYMD(ymd).getDay(); // 0 = Sun, 6 = Sat
  return day === 0 || day === 6;
}

export function getDailyLimitForDate(
  ymd: string,
  weekdayLimit = 2,
  weekendLimit = 1,
): number {
  return isWeekendYMD(ymd) ? weekendLimit : weekdayLimit;
}

export function getTaiwanYearMonth(): string {
  return getTaiwanTodayYMD().slice(0, 7);
}

export function addMonthsYM(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getMonthLastDayYMD(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export function getMonthDays(ym: string): string[] {
  const [y, m] = ym.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, idx) => `${ym}-${String(idx + 1).padStart(2, '0')}`);
}

export function getMonthWeeks(ym: string): string[] {
  const firstDay = `${ym}-01`;
  const lastDay = getMonthLastDayYMD(ym);
  const weeks: string[] = [];
  let cursor = getWeekStartFromYMD(firstDay);
  while (cursor <= lastDay) {
    weeks.push(cursor);
    cursor = addDaysYMD(cursor, 7);
  }
  return weeks;
}

export function getSecondLastWeekMondayOfMonth(ym: string): string {
  const lastDay = getMonthLastDayYMD(ym);
  const lastWeekMon = getWeekStartFromYMD(lastDay);
  return addDaysYMD(lastWeekMon, -7);
}

export function getMonthLockCutoffYMD(ym: string, lockWeekday = 3): string {
  const secondLastMon = getSecondLastWeekMondayOfMonth(ym);
  return getWeekLockCutoffYMD(secondLastMon, lockWeekday);
}

export function getDateScheduleState(
  ymd: string,
  lockWeekday = 3,
  lockTime = '21:30',
  enableLock = true,
  nowYMD: string = getTaiwanNow().ymd,
  nowHM: string = getTaiwanNow().hm,
): {
  status: 'locked' | 'open' | 'not_open';
  openDate: string;
  lockDate: string;
} {
  const ym = ymd.slice(0, 7);
  const openDate = getMonthLockCutoffYMD(addMonthsYM(ym, -1), lockWeekday);
  const lockDate = getWeekLockCutoffYMD(getWeekStartFromYMD(ymd), lockWeekday);
  if (!enableLock) {
    return { status: 'open', openDate, lockDate };
  }
  const nowStr = `${nowYMD} ${nowHM}`;
  if (nowStr < `${openDate} ${lockTime}`) {
    return { status: 'not_open', openDate, lockDate };
  }
  if (nowStr >= `${lockDate} ${lockTime}`) {
    return { status: 'locked', openDate, lockDate };
  }
  return { status: 'open', openDate, lockDate };
}

export function getMonthScheduleState(
  ym: string,
  lockWeekday = 3,
  lockTime = '21:30',
  enableLock = true,
  nowYMD: string = getTaiwanNow().ymd,
  nowHM: string = getTaiwanNow().hm,
): {
  status: 'locked' | 'open' | 'not_open';
  openDate: string;
  openTime: string;
  lockDate: string;
  lockTime: string;
} {
  const lockDate = getMonthLockCutoffYMD(ym, lockWeekday);
  const openDate = getMonthLockCutoffYMD(addMonthsYM(ym, -1), lockWeekday);
  const lastWeekLockDate = getWeekLockCutoffYMD(
    getWeekStartFromYMD(getMonthLastDayYMD(ym)),
    lockWeekday,
  );
  if (!enableLock) {
    return { status: 'open', openDate, openTime: lockTime, lockDate, lockTime };
  }
  const nowStr = `${nowYMD} ${nowHM}`;
  if (nowStr < `${openDate} ${lockTime}`) {
    return { status: 'not_open', openDate, openTime: lockTime, lockDate, lockTime };
  }
  if (nowStr >= `${lastWeekLockDate} ${lockTime}`) {
    return { status: 'locked', openDate, openTime: lockTime, lockDate, lockTime };
  }
  return { status: 'open', openDate, openTime: lockTime, lockDate, lockTime };
}

export function getActiveOpenMonthYM(
  lockWeekday = 3,
  lockTime = '21:30',
  enableLock = true,
  nowYMD: string = getTaiwanNow().ymd,
  nowHM: string = getTaiwanNow().hm,
): string {
  const currentYM = nowYMD.slice(0, 7);
  if (!enableLock) return currentYM;
  const currentCutoff = getMonthLockCutoffYMD(currentYM, lockWeekday);
  return `${nowYMD} ${nowHM}` >= `${currentCutoff} ${lockTime}`
    ? addMonthsYM(currentYM, 1)
    : currentYM;
}

export function getDefaultWeekForMonth(ym: string, todayYMD: string = getTaiwanTodayYMD()): string {
  if (ym === todayYMD.slice(0, 7)) {
    const nextWeek = addDaysYMD(getWeekStartFromYMD(todayYMD), 7);
    if (nextWeek.slice(0, 7) === ym) {
      return nextWeek;
    }
    return getWeekStartFromYMD(todayYMD);
  }
  return getWeekStartFromYMD(`${ym}-01`);
}

export function formatYearMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${y} 年 ${m} 月`;
}

export function formatShortMonthLabel(ym: string): string {
  const [, m] = ym.split('-').map(Number);
  return `${m} 月`;
}
