import { z } from 'zod';
import { isSafeNavigationHref } from './url-safety';

export const EMPLOYEE_DEPARTMENTS = [
  'Warehouse Operations',
  'Fulfillment & Packing',
  'Inventory & QC',
  'Marketplace Growth',
  'Quick Commerce',
  'Fleet & Dispatch',
  'Admin & Security',
] as const;

export const EMPLOYEE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const ATTENDANCE_STATUSES = ['PRESENT', 'LATE', 'HALF_DAY', 'CHECKED_OUT'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_SCAN_METHODS = ['CAMERA_QR', 'MANUAL'] as const;
export type AttendanceScanMethod = (typeof ATTENDANCE_SCAN_METHODS)[number];

export const ATTENDANCE_REQUESTED_ACTIONS = ['AUTO', 'CHECK_IN', 'CHECK_OUT'] as const;
export type AttendanceRequestedAction = (typeof ATTENDANCE_REQUESTED_ACTIONS)[number];

export type AttendanceProposedAction = 'CHECK_IN' | 'CHECK_OUT' | 'ALREADY_COMPLETED';
export type AttendanceTodayStatus = 'NOT_CHECKED_IN' | AttendanceStatus;

export const EMPLOYEE_CODE_REGEX = /^ZYN-EMP-\d{3,6}$/i;
export const SHIFT_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
export const EMPLOYEE_PHONE_REGEX = /^\+?[0-9\-\s()]{7,18}$/;
export const LATE_GRACE_MINUTES = 15;
export const DOUBLE_SCAN_MIN_MINUTES = 1;

export function isValidEmployeePhotoUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return false;
  if (/^\/(?:api\/media-file\/|images\/|photography\/|editorial\/)[^\\\s]*$/i.test(clean)) {
    return !clean.startsWith('//') && isSafeNavigationHref(clean, { allowHttp: false, allowMailTel: false });
  }
  return /^https:\/\//i.test(clean) && isSafeNavigationHref(clean, { allowHttp: false, allowMailTel: false });
}

export const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the employee full name.').max(120),
  roleTitle: z.string().trim().min(2, 'Enter the role title.').max(100),
  department: z.string().trim().min(2, 'Select a department.').max(80),
  warehouseId: z
    .string()
    .trim()
    .max(100)
    .optional()
    .nullable()
    .transform((v) => v || null),
  phone: z
    .string()
    .trim()
    .regex(EMPLOYEE_PHONE_REGEX, 'Enter a valid 10–15 digit contact number.'),
  email: z
    .union([z.literal(''), z.email()])
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : null)),
  shiftStart: z.string().trim().regex(SHIFT_TIME_REGEX, 'Shift start must use HH:MM format.').default('09:00'),
  shiftEnd: z.string().trim().regex(SHIFT_TIME_REGEX, 'Shift end must use HH:MM format.').default('18:00'),
  status: z.enum(EMPLOYEE_STATUSES).default('ACTIVE'),
  photoUrl: z
    .union([z.literal(''), z.string().trim().max(400)])
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null))
    .refine((v) => !v || isValidEmployeePhotoUrl(v), 'Photo URL must be a site media path or clean HTTPS URL.'),
});

export const updateEmployeeSchema = createEmployeeSchema.partial().refine(
  (obj) => Object.keys(obj).length > 0,
  'Provide at least one field to update.',
);

const optionalTrimmedCode = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() ? v.trim().toUpperCase() : undefined),
  z.string().regex(EMPLOYEE_CODE_REGEX, 'Enter an employee ID like ZYN-EMP-001.').optional(),
);

const optionalUuid = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined),
  z.uuid('Invalid employee ID.').optional(),
);

export const previewAttendanceSchema = z
  .object({
    qrToken: z.string().trim().min(10).max(512).optional(),
    employeeId: optionalUuid,
    employeeCode: optionalTrimmedCode,
    method: z.enum(ATTENDANCE_SCAN_METHODS).optional(),
    requestedAction: z.enum(ATTENDANCE_REQUESTED_ACTIONS).default('AUTO'),
    notes: z.string().trim().max(300).optional(),
    scanAtIso: z.iso.datetime({ offset: true }).optional(),
  })
  .refine((v) => Boolean(v.qrToken || v.employeeId || v.employeeCode), {
    message: 'Select an employee, enter an Employee Code (ZYN-EMP-001), or scan a QR ID badge.',
  });

export const scanAttendanceSchema = z
  .object({
    qrToken: z.string().trim().min(10).max(512).optional(),
    employeeId: optionalUuid,
    employeeCode: optionalTrimmedCode,
    method: z.enum(ATTENDANCE_SCAN_METHODS).optional(),
    requestedAction: z.enum(ATTENDANCE_REQUESTED_ACTIONS).default('AUTO'),
    confirmed: z.boolean().optional(),
    notes: z.string().trim().max(300).optional(),
    scanAtIso: z.iso.datetime({ offset: true }).optional(),
  })
  .refine((v) => Boolean(v.qrToken || v.employeeId || v.employeeCode), {
    message: 'Select an employee, enter an Employee Code (ZYN-EMP-001), or scan a QR ID badge.',
  });

export const overrideAttendanceSchema = z.object({
  status: z.enum(ATTENDANCE_STATUSES),
  notes: z.string().trim().max(300).optional(),
  checkInTimeIst: z.string().trim().regex(SHIFT_TIME_REGEX).optional(),
  checkOutTimeIst: z.union([z.literal(''), z.string().trim().regex(SHIFT_TIME_REGEX)]).optional(),
});

export type EmployeeBadgePayload = {
  empId: string;
  code: string;
  ver: number;
};

export type EmployeeDto = {
  id: string;
  employeeCode: string;
  fullName: string;
  roleTitle: string;
  department: string;
  warehouseId: string | null;
  phone: string;
  email: string | null;
  shiftStart: string;
  shiftEnd: string;
  status: EmployeeStatus;
  badgeVersion: number;
  badgeToken: string;
  photoUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AttendanceRecordDto = {
  id: string;
  employeeId: string;
  employeeCode: string;
  fullName: string;
  roleTitle: string;
  department: string;
  warehouseId: string | null;
  shiftStart: string;
  shiftEnd: string;
  workDate: string;
  checkInAt: string;
  checkOutAt: string | null;
  status: AttendanceStatus;
  scanMethod: AttendanceScanMethod;
  markedByUserId: string | null;
  notes: string | null;
};

export type AttendanceSummaryDto = {
  workDate: string;
  activeEmployees: number;
  presentCount: number;
  lateCount: number;
  checkedOutCount: number;
  absentCount: number;
};

export type AttendanceRosterOption = {
  id: string;
  employeeCode: string;
  fullName: string;
  roleTitle: string;
  department: string;
  warehouseId: string | null;
  shiftStart: string;
  shiftEnd: string;
  photoUrl: string | null;
  todayStatus: AttendanceTodayStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
};

export type AttendancePreviewDto = {
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    roleTitle: string;
    department: string;
    warehouseId: string | null;
    photoUrl: string | null;
    shiftStart: string;
    shiftEnd: string;
  };
  method: AttendanceScanMethod;
  requestedAction: AttendanceRequestedAction;
  workDate: string;
  istTimestamp: string;
  istTimeDisplay: string;
  todayStatus: AttendanceTodayStatus;
  todayCheckInAt: string | null;
  todayCheckOutAt: string | null;
  proposedAction: AttendanceProposedAction;
  proposedStatus: 'PRESENT' | 'LATE' | 'CHECKED_OUT';
  canConfirm: boolean;
  warningMessage: string | null;
};

export type AttendanceDashboardData = {
  workDate: string;
  summary: AttendanceSummaryDto;
  records: AttendanceRecordDto[];
  warehouses: Array<{ key: string; title: string }>;
  roster: AttendanceRosterOption[];
};

export type EmployeesDashboardData = {
  employees: EmployeeDto[];
  warehouses: Array<{ key: string; title: string }>;
};

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const istTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour12: false,
  hour: '2-digit',
  minute: '2-digit',
});

export function getIstWorkDate(date: Date = new Date()): string {
  return istDateFormatter.format(date);
}

export function getIstClockHm(date: Date = new Date()): string {
  const raw = istTimeFormatter.format(date);
  return raw.startsWith('24:') ? `00:${raw.slice(3)}` : raw;
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
}

export function classifyIstCheckInStatus(checkInAt: Date, shiftStart: string, graceMinutes = LATE_GRACE_MINUTES): 'PRESENT' | 'LATE' {
  const arrivalMinutes = hhmmToMinutes(getIstClockHm(checkInAt));
  const shiftMinutes = hhmmToMinutes(shiftStart);
  return arrivalMinutes > shiftMinutes + graceMinutes ? 'LATE' : 'PRESENT';
}

export function istDateAndHmToDate(workDate: string, hhmm: string): Date {
  return new Date(`${workDate}T${hhmm}:00+05:30`);
}

export function formatIstTimeDisplay(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}
