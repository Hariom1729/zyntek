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
  scanAttendanceSchema,
  type AttendanceDashboardData,
  type AttendanceRecordDto,
  type AttendanceScanMethod,
  type AttendanceStatus,
  type AttendanceSummaryDto,
} from '@shared/employee-attendance-shared';

if (typeof window !== 'undefined') {
  throw new Error('backend/admin/attendance.ts is strictly server-only and must never be imported in client code.');
}

const CAMERA_COOLDOWN_MS = 4000;

type AdminActor = { id: string; email: string; role: string };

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
  action: 'CHECK_IN' | 'CHECK_OUT' | 'ALREADY_CHECKED_IN' | 'ALREADY_CHECKED_OUT';
  duplicateIgnored: boolean;
  message: string;
  record: AttendanceRecordDto;
};

export async function markEmployeeAttendance(actor: AdminActor, rawInput: unknown): Promise<ScanAttendanceOutcome> {
  const input = scanAttendanceSchema.parse(rawInput);

  let employee: Employee;
  let scanMethod: AttendanceScanMethod;

  if (input.qrToken) {
    const verification = await verifyEmployeeBadgeToken(input.qrToken);
    if (!verification.ok) {
      throw new Problem(verification.reason, verification.statusCode);
    }
    employee = verification.employee;
    scanMethod = input.method ?? 'CAMERA_QR';
  } else {
    const code = input.employeeCode!.trim().toUpperCase();
    const found = await db.employee.findUnique({ where: { employeeCode: code } });
    if (!found) {
      throw new Problem(`Employee ID ${code} not found.`, 404);
    }
    if (found.status !== 'ACTIVE') {
      throw new Problem(`${found.fullName} (${found.employeeCode}) is marked INACTIVE.`, 403);
    }
    employee = found;
    scanMethod = input.method ?? 'MANUAL';
  }

  const scanTime = input.scanAtIso ? new Date(input.scanAtIso) : new Date();
  const workDate = getIstWorkDate(scanTime);

  return transaction(async (tx) => {
    const existing = await tx.attendanceRecord.findUnique({
      where: { employeeId_workDate: { employeeId: employee.id, workDate } },
      include: { employee: true },
    });

    if (!existing) {
      const nextStatus = classifyIstCheckInStatus(scanTime, employee.shiftStart);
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

    if (!existing.checkOutAt) {
      if (
        scanMethod === 'CAMERA_QR' &&
        !input.scanAtIso &&
        Math.abs(scanTime.getTime() - existing.checkInAt.getTime()) < CAMERA_COOLDOWN_MS
      ) {
        return {
          action: 'ALREADY_CHECKED_IN',
          duplicateIgnored: true,
          message: `Duplicate scan ignored for ${employee.fullName} (4s cooldown).`,
          record: serializeAttendance(existing),
        };
      }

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

    return {
      action: 'ALREADY_CHECKED_OUT',
      duplicateIgnored: true,
      message: `${employee.fullName} (${employee.employeeCode}) already checked out on ${workDate}.`,
      record: serializeAttendance(existing),
    };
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

  const [rawRecords, activeEmployeeCount, dayRecords, warehouses] = await Promise.all([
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
    db.employee.count({
      where: {
        status: 'ACTIVE',
        ...(filters?.warehouseId && filters.warehouseId !== 'ALL'
          ? { warehouseId: filters.warehouseId }
          : {}),
      },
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
    listActiveWarehouseOptions(),
  ]);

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

  return { workDate, summary, records, warehouses };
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
