export interface Employee {
  id: string;
  name: string;
  role: string;
  isAdmin: boolean;
  weeklyLeaveLimit: number;
  fixedOffWeekdays?: number[]; // 1 = Mon ... 7 = Sun (recurring weekly fixed off-days occupying daily quota)
  active: boolean;
  createdAt: string;
}

export interface LeaveEntry {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  updatedAt: string;
  updatedBy: string;
  isFixed?: boolean;
}

export interface StoreSettings {
  storeName: string;
  roles: string[];
  dailyMaxLeave: number; // Weekday (Mon-Fri) daily cap across all roles (default 2; 0 = closed; -1 = unlimited; admin can override)
  weekendMaxLeave: number; // Weekend (Sat-Sun) daily cap across all roles (default 1; 0 = closed; -1 = unlimited; admin can override)
  maxDailyLeaveWarning: number;
  allowEmployeesViewAll: boolean;
  showLoginHint: boolean;
  enableWeeklyLock: boolean;
  lockWeekday: number; // 1 = Mon ... 7 = Sun of preceding week (default 3 = Wednesday)
  lockTime: string; // "HH:mm" 24h Taiwan time (default "21:30")
}

export interface StoreDatabase {
  settings: StoreSettings;
  employees: Employee[];
  leaves: LeaveEntry[];
}

export type MonthLockStatus = 'locked' | 'open' | 'not_open';

export interface ScheduleResponse {
  weekStart: string;
  weekEnd: string;
  month: string; // YYYY-MM
  days: string[];
  serverToday: string;
  serverNowTime: string;
  activeOpenMonth: string; // YYYY-MM currently open for employee self-booking
  monthStatus: MonthLockStatus;
  monthOpenDate: string;
  monthLockDate: string;
  lockCutoffDate: string;
  lockCutoffTime: string;
  isWeekLocked: boolean;
  dateStatuses: Record<string, MonthLockStatus>;
  employees: Employee[];
  leaves: LeaveEntry[];
  settings: StoreSettings;
}

export interface PublicConfigResponse {
  storeName: string;
  showLoginHint: boolean;
  needsBootstrap?: boolean;
  isLocalFallback?: boolean;
  kvNeedsBinding?: boolean;
  hintAccounts: Array<{ id: string; name: string; role: string; isAdmin: boolean }>;
}
