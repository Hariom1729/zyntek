import type { AttendanceRecord, Employee } from '@prisma/client';
import { Problem } from '@backend/auth/auth';
import { db, transaction } from '@backend/db/db';
import { writeAuditLog } from '@backend/commerce/normalized-commerce';
import { listActiveWarehouseOptions, verifyEmployeeBadgeToken } from './employees';
import { sanitizeCsvCell } from '@shared/csv-safe';
import {
  classifyIstCheckInStatus,
  formatIstTimeDisplay,
  getIstWorkDate,
  istDateAndHmToDate,
  overrideAttendanceSchema,
  previewAttendanceSchema,
  scanAttendanceSchema,
  type AttendanceDashboardData,
  type AttendancePreviewDto,
  type AttendanceProposedAction,
  type AttendanceRecordDto,
  type AttendanceRequestedAction,
  type AttendanceRosterOption,
  type AttendanceScanMethod,
  type AttendanceStatus,
  type AttendanceSummaryDto,
  type AttendanceTodayStatus,
} from '@shared/employee-attendance-shared';

if (typeof window !== 'undefined') {
  throw new Error('backend/admin/attendance.ts is strictly server-only and must never be imported in client code.');
}

type AdminActor = { id: string; email: string; role: string };

async function resolveAttendanceEmployee(input: {
  qrToken?: string;
  employeeId?: string;
  employeeCode?: string;
  method?: AttendanceScanMethod;
}): Promise<{ employee: Employee; scanMethod: AttendanceScanMethod }> {
  if (input.qrToken) {
    const verification = await verifyEmployeeBadgeToken(input.qrToken);
    if (!verification.ok) {
      throw new Problem(verification.reason, verification.statusCode);
    }
    return {
      employee: verification.employee,
      scanMethod: input.method ?? 'CAMERA_QR',
    };
  }

  let found: Employee | null = null;
  if (input.employeeId) {
    found = await db.employee.findUnique({ where: { id: input.employeeId } });
    if (!found) throw new Problem('Selected employee record not found.', 404);
  } else if (input.employeeCode) {
    const code = input.employeeCode.trim().toUpperCase();
    found = await db.employee.findUnique({ where: { employeeCode: code } });
    if (!found) throw new Problem(`Employee ID ${code} not found.`, 404);
  } else {
    throw new Problem('Select an employee, enter an Employee Code, or scan a QR ID badge.', 400);
  }

  if (found.status !== 'ACTIVE') {
    throw new Problem(`${found.fullName} (${found.employeeCode}) is marked INACTIVE and cannot mark attendance.`, 403);
  }
  return {
    employee: found,
    scanMethod: input.method ?? 'MANUAL',
  };
}

function evaluateAttendanceTransition(params: {
  employee: Employee;
  existing: AttendanceRecord | null;
  scanTime: Date;
  workDate: string;
  requestedAction: AttendanceRequestedAction;
}): {
  proposedAction: AttendanceProposedAction;
  proposedStatus: 'PRESENT' | 'LATE' | 'CHECKED_OUT';
  canConfirm: boolean;
  warningMessage: string | null;
} {
  const { employee, existing, scanTime, workDate, requestedAction } = params;

  if (!existing) {
    if (requestedAction === 'CHECK_OUT') {
      throw new Problem(
        `${employee.fullName} (${employee.employeeCode}) has not checked in yet today (${workDate}). Record Check-In first.`,
        400,
      );
    }
    const checkInStatus = classifyIstCheckInStatus(scanTime, employee.shiftStart);
    return {
      proposedAction: 'CHECK_IN',
      proposedStatus: checkInStatus,
      canConfirm: true,
      warningMessage: null,
    };
  }

  if (!existing.checkOutAt) {
    if (requestedAction === 'CHECK_IN') {
      throw new Problem(
        `${employee.fullName} (${employee.employeeCode}) is already checked in on ${workDate} (${existing.status}). Select Check-Out to end their shift.`,
        400,
      );
    }
    return {
      proposedAction: 'CHECK_OUT',
      proposedStatus: 'CHECKED_OUT',
      canConfirm: true,
      warningMessage: null,
    };
  }

  return {
    proposedAction: 'ALREADY_COMPLETED',
    proposedStatus: 'CHECKED_OUT',
    canConfirm: false,
    warningMessage: `${employee.fullName} (${employee.employeeCode}) has already checked out on ${workDate}. Use Override in the attendance log if an edit is needed.`,
  };
}

function serializeAttendance(row: AttendanceRecord & { employee: Employee }): AttendanceRecordDto {
  return {
    id: row.id,
    employeeId: row.employeeId,
    employeeCode: row.employee.employeeCode,
    fullName: row.employee.fullName,
    roleTitle: row.employee.roleTitle,
    department: row.employee.department,
    warehouseId: row.employee.warehouseId ?? null,
    shiftStart: row.employee.shiftStart,
    shiftEnd: row.employee.shiftEnd,
    workDate: row.workDate,
    checkInAt: row.checkInAt.toISOString(),
    checkOutAt: row.checkOutAt ? row.checkOutAt.toISOString() : null,
    status: row.status as AttendanceStatus,
    scanMethod: (row.scanMethod === 'MANUAL' ? 'MANUAL' : 'CAMERA_QR') as AttendanceScanMethod,
    markedByUserId: row.markedByUserId ?? null,
    notes: row.notes ?? null,
  };
}

export type ScanAttendanceOutcome = {
  action: 'CHECK_IN' | 'CHECK_OUT';
  duplicateIgnored: boolean;
  message: string;
  record: AttendanceRecordDto;
};

/** Read-only verification & preview before saving any attendance row to PostgreSQL. */
export async function previewEmployeeAttendance(rawInput: unknown): Promise<AttendancePreviewDto> {
  const input = previewAttendanceSchema.parse(rawInput);
  const { employee, scanMethod } = await resolveAttendanceEmployee(input);
  const scanTime = input.scanAtIso ? new Date(input.scanAtIso) : new Date();
  const workDate = getIstWorkDate(scanTime);

  const existing = await db.attendanceRecord.findUnique({
    where: { employeeId_workDate: { employeeId: employee.id, workDate } },
  });

  const transition = evaluateAttendanceTransition({
    employee,
    existing,
    scanTime,
    workDate,
    requestedAction: input.requestedAction,
  });

  if (transition.proposedAction === 'ALREADY_COMPLETED' && input.requestedAction !== 'AUTO') {
    throw new Problem(transition.warningMessage!, 400);
  }

  return {
    employee: {
      id: employee.id,
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      roleTitle: employee.roleTitle,
      department: employee.department,
      warehouseId: employee.warehouseId ?? null,
      photoUrl: employee.photoUrl ?? null,
      shiftStart: employee.shiftStart,
      shiftEnd: employee.shiftEnd,
    },
    method: scanMethod,
    requestedAction: input.requestedAction,
    workDate,
    istTimestamp: scanTime.toISOString(),
    istTimeDisplay: formatIstTimeDisplay(scanTime.toISOString()),
    todayStatus: (existing?.status ?? 'NOT_CHECKED_IN') as AttendanceTodayStatus,
    todayCheckInAt: existing?.checkInAt ? existing.checkInAt.toISOString() : null,
    todayCheckOutAt: existing?.checkOutAt ? existing.checkOutAt.toISOString() : null,
    proposedAction: transition.proposedAction,
    proposedStatus: transition.proposedStatus,
    canConfirm: transition.canConfirm,
    warningMessage: transition.warningMessage,
  };
}

export async function markEmployeeAttendance(
  actor: AdminActor,
  rawInput: unknown,
  opts?: { requireConfirmed?: boolean },
): Promise<ScanAttendanceOutcome> {
  const input = scanAttendanceSchema.parse(rawInput);
  if (opts?.requireConfirmed && input.confirmed !== true) {
    throw new Problem('Explicit admin confirmation (confirmed: true) is required to record attendance.', 400);
  }

  const { employee, scanMethod } = await resolveAttendanceEmployee(input);
  const scanTime = input.scanAtIso ? new Date(input.scanAtIso) : new Date();
  const workDate = getIstWorkDate(scanTime);

  return transaction(async (tx) => {
    const existing = await tx.attendanceRecord.findUnique({
      where: { employeeId_workDate: { employeeId: employee.id, workDate } },
      include: { employee: true },
    });

    const transition = evaluateAttendanceTransition({
      employee,
      existing,
      scanTime,
      workDate,
      requestedAction: input.requestedAction,
    });

    if (transition.proposedAction === 'CHECK_IN') {
      const nextStatus = transition.proposedStatus === 'LATE' ? 'LATE' : 'PRESENT';
      const created = await tx.attendanceRecord.create({
        data: {
          employeeId: employee.id,
          workDate,
          checkInAt: scanTime,
          status: nextStatus,
          scanMethod,
          markedByUserId: actor.id,
          notes: input.notes ?? null,
        },
        include: { employee: true },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'ATTENDANCE_CHECK_IN',
        entityType: 'attendance_record',
        entityId: created.id,
        afterJson: {
          employeeCode: employee.employeeCode,
          workDate,
          status: created.status,
          scanMethod,
        },
      });

      return {
        action: 'CHECK_IN',
        duplicateIgnored: false,
        message: `${employee.fullName} (${employee.employeeCode}) checked in (${nextStatus}).`,
        record: serializeAttendance(created),
      };
    }

    if (transition.proposedAction === 'CHECK_OUT' && existing) {
      const updated = await tx.attendanceRecord.update({
        where: { id: existing.id },
        data: {
          checkOutAt: scanTime,
          status: 'CHECKED_OUT',
          scanMethod,
          markedByUserId: actor.id,
          ...(input.notes ? { notes: input.notes } : {}),
        },
        include: { employee: true },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'ATTENDANCE_CHECK_OUT',
        entityType: 'attendance_record',
        entityId: updated.id,
        beforeJson: { status: existing.status, checkOutAt: null },
        afterJson: {
          employeeCode: employee.employeeCode,
          workDate,
          status: updated.status,
          scanMethod,
          checkOutAt: updated.checkOutAt?.toISOString() ?? null,
        },
      });

      return {
        action: 'CHECK_OUT',
        duplicateIgnored: false,
        message: `${employee.fullName} (${employee.employeeCode}) checked out for ${workDate}.`,
        record: serializeAttendance(updated),
      };
    }

    throw new Problem(
      transition.warningMessage ||
        `${employee.fullName} (${employee.employeeCode}) has already checked out on ${workDate}.`,
      400,
    );
  });
}

export async function overrideAttendanceRecord(
  actor: AdminActor,
  id: string,
  rawInput: unknown,
): Promise<AttendanceRecordDto> {
  const input = overrideAttendanceSchema.parse(rawInput);

  return transaction(async (tx) => {
    const existing = await tx.attendanceRecord.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!existing) throw new Problem('Attendance record not found.', 404);

    const nextCheckIn = input.checkInTimeIst
      ? istDateAndHmToDate(existing.workDate, input.checkInTimeIst)
      : existing.checkInAt;
    const nextCheckOut =
      input.checkOutTimeIst === ''
        ? null
        : input.checkOutTimeIst
          ? istDateAndHmToDate(existing.workDate, input.checkOutTimeIst)
          : existing.checkOutAt;

    const updated = await tx.attendanceRecord.update({
      where: { id },
      data: {
        status: input.status,
        scanMethod: 'MANUAL',
        markedByUserId: actor.id,
        checkInAt: nextCheckIn,
        checkOutAt: nextCheckOut,
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
      },
      include: { employee: true },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ATTENDANCE_OVERRIDE',
      entityType: 'attendance_record',
      entityId: id,
      beforeJson: {
        status: existing.status,
        checkInAt: existing.checkInAt.toISOString(),
        checkOutAt: existing.checkOutAt?.toISOString() ?? null,
      },
      afterJson: {
        status: updated.status,
        checkInAt: updated.checkInAt.toISOString(),
        checkOutAt: updated.checkOutAt?.toISOString() ?? null,
        notes: updated.notes,
      },
    });

    return serializeAttendance(updated);
  });
}

export async function listAttendanceDashboard(filters?: {
  workDate?: string;
  month?: string;
  warehouseId?: string;
  status?: string;
  search?: string;
}): Promise<AttendanceDashboardData> {
  const workDate =
    filters?.workDate && /^\d{4}-\d{2}-\d{2}$/.test(filters.workDate)
      ? filters.workDate
      : getIstWorkDate();
  const monthFilter = filters?.month && /^\d{4}-\d{2}$/.test(filters.month) ? filters.month : undefined;

  const todayIst = getIstWorkDate();
  const [rawRecords, activeRosterEmployees, dayRecords, todayStatusRows, warehouses] = await Promise.all([
    db.attendanceRecord.findMany({
      where: {
        ...(monthFilter ? { workDate: { startsWith: monthFilter } } : { workDate }),
        ...(filters?.warehouseId && filters.warehouseId !== 'ALL'
          ? { employee: { warehouseId: filters.warehouseId } }
          : {}),
        ...(filters?.status && filters.status !== 'ALL' ? { status: filters.status } : {}),
      },
      include: { employee: true },
      orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }],
    }),
    db.employee.findMany({
      where: {
        status: 'ACTIVE',
        ...(filters?.warehouseId && filters.warehouseId !== 'ALL'
          ? { warehouseId: filters.warehouseId }
          : {}),
      },
      orderBy: [{ employeeCode: 'asc' }],
    }),
    db.attendanceRecord.findMany({
      where: {
        workDate,
        ...(filters?.warehouseId && filters.warehouseId !== 'ALL'
          ? { employee: { warehouseId: filters.warehouseId } }
          : {}),
      },
      select: { status: true, employeeId: true },
    }),
    db.attendanceRecord.findMany({
      where: { workDate: todayIst },
      select: { employeeId: true, status: true, checkInAt: true, checkOutAt: true },
    }),
    listActiveWarehouseOptions(),
  ]);

  const activeEmployeeCount = activeRosterEmployees.length;
  const todayStatusByEmployee = new Map(todayStatusRows.map((r) => [r.employeeId, r]));
  const roster: AttendanceRosterOption[] = activeRosterEmployees.map((emp) => {
    const todayRec = todayStatusByEmployee.get(emp.id);
    return {
      id: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      roleTitle: emp.roleTitle,
      department: emp.department,
      warehouseId: emp.warehouseId ?? null,
      shiftStart: emp.shiftStart,
      shiftEnd: emp.shiftEnd,
      photoUrl: emp.photoUrl ?? null,
      todayStatus: (todayRec?.status ?? 'NOT_CHECKED_IN') as AttendanceTodayStatus,
      checkInAt: todayRec?.checkInAt ? todayRec.checkInAt.toISOString() : null,
      checkOutAt: todayRec?.checkOutAt ? todayRec.checkOutAt.toISOString() : null,
    };
  });

  let records = rawRecords.map(serializeAttendance);
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    records = records.filter((r) =>
      [r.employeeCode, r.fullName, r.roleTitle, r.department].some((v) => v.toLowerCase().includes(q)),
    );
  }

  let presentCount = 0;
  let lateCount = 0;
  let checkedOutCount = 0;
  for (const r of dayRecords) {
    if (r.status === 'PRESENT') presentCount++;
    else if (r.status === 'LATE') lateCount++;
    else if (r.status === 'CHECKED_OUT') checkedOutCount++;
  }

  const summary: AttendanceSummaryDto = {
    workDate,
    activeEmployees: activeEmployeeCount,
    presentCount,
    lateCount,
    checkedOutCount,
    absentCount: Math.max(0, activeEmployeeCount - dayRecords.length),
  };

  return { workDate, summary, records, warehouses, roster };
}

export async function exportAttendanceCsv(filters?: {
  workDate?: string;
  month?: string;
  warehouseId?: string;
  status?: string;
  search?: string;
}): Promise<string> {
  const { records } = await listAttendanceDashboard(filters);
  const header = [
    'Employee Code',
    'Full Name',
    'Role',
    'Department',
    'Hub / Warehouse',
    'Work Date (IST)',
    'Status',
    'Check-In (IST)',
    'Check-Out (IST)',
    'Scan Method',
    'Notes',
  ];
  const rows = records.map((r) =>
    [
      r.employeeCode,
      r.fullName,
      r.roleTitle,
      r.department,
      r.warehouseId ?? 'HQ / Any Hub',
      r.workDate,
      r.status,
      formatIstTimeDisplay(r.checkInAt),
      formatIstTimeDisplay(r.checkOutAt),
      r.scanMethod,
      r.notes ?? '',
    ]
      .map(sanitizeCsvCell)
      .join(','),
  );
  return [header.map(sanitizeCsvCell).join(','), ...rows].join('\n');
}
