import { createHmac, randomUUID } from 'node:crypto';
import type { Employee } from '@prisma/client';
import { Problem } from '@backend/auth/auth';
import { getEmployeeBadgeSecret, safeEqual } from '@backend/db/crypto';
import { active, db, list, transaction } from '@backend/db/db';
import { decryptEmployeePii, encryptEmployeeFields } from '@backend/db/pii';
import { writeAuditLog } from '@backend/commerce/normalized-commerce';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  type EmployeeBadgePayload,
  type EmployeeDto,
  type EmployeesDashboardData,
  type EmployeeStatus,
} from '@shared/employee-attendance-shared';

if (typeof window !== 'undefined') {
  throw new Error('backend/admin/employees.ts is strictly server-only and must never be imported in client code.');
}

type AdminActor = { id: string; email: string; role: string };

const computeBadgeHmac = (encoded: string): string =>
  createHmac('sha256', getEmployeeBadgeSecret()).update(encoded, 'utf8').digest('hex');

export function signEmployeeBadge(payload: EmployeeBadgePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = computeBadgeHmac(encoded);
  return `ZEM1.${encoded}.${sig}`;
}

export function serializeEmployee(rawRow: Employee): EmployeeDto {
  const row = decryptEmployeePii(rawRow);
  const badgeToken = signEmployeeBadge({
    empId: row.id,
    code: row.employeeCode,
    ver: row.badgeVersion,
  });
  return {
    id: row.id,
    employeeCode: row.employeeCode,
    fullName: row.fullName,
    roleTitle: row.roleTitle,
    department: row.department,
    warehouseId: row.warehouseId ?? null,
    phone: row.phone,
    email: row.email ?? null,
    shiftStart: row.shiftStart,
    shiftEnd: row.shiftEnd,
    status: (row.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE') as EmployeeStatus,
    badgeVersion: row.badgeVersion,
    badgeToken,
    photoUrl: row.photoUrl ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type VerifiedBadgeOutcome =
  | { ok: true; employee: Employee; payload: EmployeeBadgePayload }
  | { ok: false; reason: string; statusCode: number };

export async function verifyEmployeeBadgeToken(rawToken: string): Promise<VerifiedBadgeOutcome> {
  const trimmed = (rawToken ?? '').trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'ZEM1' || !parts[1] || !/^[0-9a-f]{64}$/i.test(parts[2])) {
    return { ok: false, reason: 'Invalid employee QR badge format.', statusCode: 400 };
  }
  const [, encoded, providedHex] = parts;
  const expectedHex = computeBadgeHmac(encoded);
  if (!safeEqual(providedHex.toLowerCase(), expectedHex.toLowerCase())) {
    return { ok: false, reason: 'Employee QR badge signature mismatch. Badge may be forged.', statusCode: 403 };
  }

  let payload: EmployeeBadgePayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as EmployeeBadgePayload;
  } catch {
    return { ok: false, reason: 'Corrupted employee QR badge payload.', statusCode: 400 };
  }

  if (!payload?.empId || !payload?.code || typeof payload.ver !== 'number') {
    return { ok: false, reason: 'Incomplete employee QR badge fields.', statusCode: 400 };
  }

  const employee = await db.employee.findUnique({ where: { id: payload.empId } });
  if (!employee || employee.employeeCode !== payload.code) {
    return { ok: false, reason: 'Employee record not found for this QR badge.', statusCode: 404 };
  }
  if (employee.status !== 'ACTIVE') {
    return { ok: false, reason: `${employee.fullName} (${employee.employeeCode}) is marked INACTIVE.`, statusCode: 403 };
  }
  if (employee.badgeVersion !== payload.ver) {
    return {
      ok: false,
      reason: `QR badge revoked (card version v${payload.ver}; active version is v${employee.badgeVersion}). Print or download the latest ID tag.`,
      statusCode: 403,
    };
  }
  return { ok: true, employee, payload };
}

function isUniqueError(err: unknown): { isP2002: boolean; target: string } {
  if (!err || typeof err !== 'object' || !('code' in err) || (err as { code?: unknown }).code !== 'P2002') {
    return { isP2002: false, target: '' };
  }
  const meta = (err as { meta?: { target?: unknown } }).meta;
  const t = Array.isArray(meta?.target) ? meta.target.join(',') : String(meta?.target ?? '');
  return { isP2002: true, target: t };
}

export async function listActiveWarehouseOptions(): Promise<Array<{ key: string; title: string }>> {
  const facilities = await list('warehouse');
  return facilities
    .filter((f) => active(f))
    .map((f) => ({ key: f.key, title: String(f.title ?? f.key) }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export async function listEmployeesDashboard(filters?: {
  search?: string;
  department?: string;
  warehouseId?: string;
  status?: string;
}): Promise<EmployeesDashboardData> {
  const [rows, warehouses] = await Promise.all([
    db.employee.findMany({ orderBy: [{ createdAt: 'desc' }] }),
    listActiveWarehouseOptions(),
  ]);

  let listOut = rows.map(serializeEmployee);
  if (filters?.department && filters.department !== 'ALL') {
    listOut = listOut.filter((e) => e.department === filters.department);
  }
  if (filters?.warehouseId && filters.warehouseId !== 'ALL') {
    listOut = listOut.filter((e) => e.warehouseId === filters.warehouseId);
  }
  if (filters?.status && filters.status !== 'ALL') {
    listOut = listOut.filter((e) => e.status === filters.status);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    listOut = listOut.filter((e) =>
      [e.employeeCode, e.fullName, e.roleTitle, e.department, e.phone, e.email ?? ''].some((v) =>
        v.toLowerCase().includes(q),
      ),
    );
  }

  return { employees: listOut, warehouses };
}

async function generateNextEmployeeCode(tx: Parameters<Parameters<typeof transaction>[0]>[0]): Promise<string> {
  const existing = await tx.employee.findMany({ select: { employeeCode: true } });
  let maxNum = 0;
  for (const row of existing) {
    const m = /^ZYN-EMP-(\d+)$/i.exec(row.employeeCode);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > maxNum) maxNum = val;
    }
  }
  return `ZYN-EMP-${String(maxNum + 1).padStart(3, '0')}`;
}

export async function createEmployee(actor: AdminActor, rawInput: unknown): Promise<EmployeeDto> {
  const input = createEmployeeSchema.parse(rawInput);

  try {
    return await transaction(async (tx) => {
      const id = randomUUID();
      const employeeCode = await generateNextEmployeeCode(tx);
      const enc = encryptEmployeeFields(id, { phone: input.phone, email: input.email });

      if (enc.phoneHash) {
        const dup = await tx.employee.findUnique({ where: { phoneHash: enc.phoneHash }, select: { id: true } });
        if (dup) throw new Problem('An employee with this phone number already exists.', 409);
      }

      const created = await tx.employee.create({
        data: {
          id,
          employeeCode,
          fullName: input.fullName,
          roleTitle: input.roleTitle,
          department: input.department,
          warehouseId: input.warehouseId ?? null,
          phone: enc.phone ?? input.phone,
          phoneHash: enc.phoneHash ?? null,
          email: enc.email ?? null,
          emailHash: enc.emailHash ?? null,
          shiftStart: input.shiftStart,
          shiftEnd: input.shiftEnd,
          status: input.status,
          badgeVersion: 1,
          photoUrl: input.photoUrl ?? null,
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'EMPLOYEE_CREATED',
        entityType: 'employee',
        entityId: created.id,
        afterJson: {
          employeeCode: created.employeeCode,
          fullName: created.fullName,
          roleTitle: created.roleTitle,
          department: created.department,
          warehouseId: created.warehouseId,
          status: created.status,
        },
      });

      return serializeEmployee(created);
    });
  } catch (err) {
    const uniq = isUniqueError(err);
    if (uniq.isP2002 && uniq.target.includes('phone')) {
      throw new Problem('An employee with this phone number already exists.', 409);
    }
    throw err;
  }
}

export async function updateEmployee(actor: AdminActor, id: string, rawInput: unknown): Promise<EmployeeDto> {
  const input = updateEmployeeSchema.parse(rawInput);

  try {
    return await transaction(async (tx) => {
      const existing = await tx.employee.findUnique({ where: { id } });
      if (!existing) throw new Problem('Employee not found.', 404);

      const enc = encryptEmployeeFields(id, {
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
      });

      if (enc.phoneHash && enc.phoneHash !== existing.phoneHash) {
        const dup = await tx.employee.findUnique({ where: { phoneHash: enc.phoneHash }, select: { id: true } });
        if (dup && dup.id !== id) {
          throw new Problem('Another employee already uses this phone number.', 409);
        }
      }

      const updated = await tx.employee.update({
        where: { id },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.roleTitle !== undefined ? { roleTitle: input.roleTitle } : {}),
          ...(input.department !== undefined ? { department: input.department } : {}),
          ...(input.warehouseId !== undefined ? { warehouseId: input.warehouseId } : {}),
          ...(enc.phone !== undefined ? { phone: enc.phone, phoneHash: enc.phoneHash ?? null } : {}),
          ...(input.email !== undefined ? { email: enc.email ?? null, emailHash: enc.emailHash ?? null } : {}),
          ...(input.shiftStart !== undefined ? { shiftStart: input.shiftStart } : {}),
          ...(input.shiftEnd !== undefined ? { shiftEnd: input.shiftEnd } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
        },
      });

      await writeAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'EMPLOYEE_UPDATED',
        entityType: 'employee',
        entityId: id,
        beforeJson: {
          fullName: existing.fullName,
          roleTitle: existing.roleTitle,
          department: existing.department,
          warehouseId: existing.warehouseId,
          shiftStart: existing.shiftStart,
          shiftEnd: existing.shiftEnd,
          status: existing.status,
        },
        afterJson: {
          fullName: updated.fullName,
          roleTitle: updated.roleTitle,
          department: updated.department,
          warehouseId: updated.warehouseId,
          shiftStart: updated.shiftStart,
          shiftEnd: updated.shiftEnd,
          status: updated.status,
        },
      });

      return serializeEmployee(updated);
    });
  } catch (err) {
    const uniq = isUniqueError(err);
    if (uniq.isP2002 && uniq.target.includes('phone')) {
      throw new Problem('Another employee already uses this phone number.', 409);
    }
    throw err;
  }
}

export async function toggleEmployeeStatus(
  actor: AdminActor,
  id: string,
  status: EmployeeStatus,
): Promise<EmployeeDto> {
  return transaction(async (tx) => {
    const existing = await tx.employee.findUnique({ where: { id } });
    if (!existing) throw new Problem('Employee not found.', 404);

    const updated = await tx.employee.update({
      where: { id },
      data: { status },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'EMPLOYEE_STATUS_UPDATED',
      entityType: 'employee',
      entityId: id,
      beforeJson: { status: existing.status },
      afterJson: { status: updated.status, employeeCode: updated.employeeCode },
    });

    return serializeEmployee(updated);
  });
}

export async function regenerateEmployeeBadge(actor: AdminActor, id: string): Promise<EmployeeDto> {
  return transaction(async (tx) => {
    const existing = await tx.employee.findUnique({ where: { id } });
    if (!existing) throw new Problem('Employee not found.', 404);

    const updated = await tx.employee.update({
      where: { id },
      data: { badgeVersion: { increment: 1 } },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'EMPLOYEE_BADGE_REGENERATED',
      entityType: 'employee',
      entityId: id,
      beforeJson: { badgeVersion: existing.badgeVersion },
      afterJson: { badgeVersion: updated.badgeVersion, employeeCode: updated.employeeCode },
    });

    return serializeEmployee(updated);
  });
}

export async function getEmployeeById(id: string): Promise<EmployeeDto> {
  const row = await db.employee.findUnique({ where: { id } });
  if (!row) throw new Problem('Employee not found.', 404);
  return serializeEmployee(row);
}
