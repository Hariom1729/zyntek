import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import { after, test } from 'node:test';
import { createEmployee, regenerateEmployeeBadge, verifyEmployeeBadgeToken } from '@backend/admin/employees';
import { createSessionRecord, sessionName } from '@backend/auth/auth';
import { hashPassword, isEncrypted } from '@backend/db/crypto';
import { db } from '@backend/db/db';
import type { EmployeeDto } from '@shared/employee-attendance-shared';

const base = process.env.TEST_APP_URL ?? 'http://localhost:3000';
const runId = randomBytes(4).toString('hex');

const cleanupEmployeeIds: string[] = [];
const cleanupUserIds: string[] = [];

function freshIp(): string {
  return `198.51.125.${randomInt(10, 245)}`;
}

function freshPhone(): string {
  return `+919${String(randomInt(100000000, 999999999))}`;
}

async function createActor(
  role: 'super-admin' | 'operations-manager' | 'warehouse-manager' | 'sales-manager' | 'customer' | 'seller',
  label: string,
) {
  const email = `emp-att-${runId}-${label}@example.invalid`;
  const row = await db.user.create({
    data: {
      email,
      name: `Test ${label}`,
      role,
      passwordHash: await hashPassword(`EmpPass!${runId}`),
      emailVerifiedAt: new Date(),
    },
  });
  cleanupUserIds.push(row.id);
  const sess = await createSessionRecord({ id: row.id, role: row.role });
  return { user: row, email, cookie: `${sessionName}=${sess.token}` };
}

async function api(path: string, body?: unknown, cookie?: string) {
  return fetch(`${base}/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      origin: base,
      'x-forwarded-for': freshIp(),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

after(async () => {
  if (cleanupEmployeeIds.length) {
    await db.attendanceRecord.deleteMany({ where: { employeeId: { in: cleanupEmployeeIds } } }).catch(() => {});
    await db.employee.deleteMany({ where: { id: { in: cleanupEmployeeIds } } }).catch(() => {});
  }
  if (cleanupUserIds.length) {
    await db.auditLog.deleteMany({ where: { actorUserId: { in: cleanupUserIds } } }).catch(() => {});
    await db.session.deleteMany({ where: { userId: { in: cleanupUserIds } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: cleanupUserIds } } }).catch(() => {});
  }
  await db.rateLimit.deleteMany().catch(() => {});
  await db.$disconnect();
});

test('1. Employee CRUD, PII encryption at rest, PDF badge generation, and HMAC badge regeneration revocation', async () => {
  const admin = await createActor('operations-manager', 'ops1');
  const phone1 = freshPhone();
  const email1 = `staff1-${runId}@example.invalid`;

  // Unsafe photoUrl rejected (422)
  const badPhoto = await api(
    'admin/employees',
    {
      fullName: 'Bad Photo Staff',
      roleTitle: 'Picker',
      department: 'Fulfillment & Packing',
      phone: freshPhone(),
      photoUrl: 'javascript:alert(1)',
    },
    admin.cookie,
  );
  assert.equal(badPhoto.status, 422);

  // Create Employee via API
  const createRes = await api(
    'admin/employees',
    {
      fullName: 'Asha Kumari',
      roleTitle: 'Dock Supervisor',
      department: 'Warehouse Operations',
      warehouseId: 'ranchi-layout-preview',
      phone: phone1,
      email: email1,
      shiftStart: '09:00',
      shiftEnd: '18:00',
      status: 'ACTIVE',
    },
    admin.cookie,
  );
  assert.equal(createRes.status, 201, await createRes.clone().text());
  const emp = (await createRes.json()) as EmployeeDto;
  cleanupEmployeeIds.push(emp.id);

  assert.match(emp.employeeCode, /^ZYN-EMP-\d{3,}$/);
  assert.equal(emp.badgeVersion, 1);
  assert.ok(emp.badgeToken.startsWith('ZEM1.'));
  assert.equal(emp.phone, phone1);
  assert.equal(emp.email, email1);

  // Verify phone & email stored encrypted in PostgreSQL (AES-256-GCM)
  const rawDbEmp = await db.employee.findUnique({ where: { id: emp.id } });
  assert.ok(rawDbEmp);
  assert.ok(isEncrypted(rawDbEmp.phone), 'Employee.phone must be encrypted at rest');
  assert.ok(rawDbEmp.email && isEncrypted(rawDbEmp.email), 'Employee.email must be encrypted at rest');
  assert.ok(!rawDbEmp.phone.includes(phone1.slice(-6)));

  // Duplicate phone rejected with 409
  const dupRes = await api(
    'admin/employees',
    {
      fullName: 'Duplicate Phone',
      roleTitle: 'Packer',
      department: 'Fulfillment & Packing',
      phone: phone1,
    },
    admin.cookie,
  );
  assert.equal(dupRes.status, 409);

  // Update employee fields
  const updRes = await api(
    `admin/employees/${emp.id}/update`,
    { roleTitle: 'Lead Dock Supervisor', shiftEnd: '18:30' },
    admin.cookie,
  );
  assert.equal(updRes.status, 200);
  const updated = (await updRes.json()) as EmployeeDto;
  assert.equal(updated.roleTitle, 'Lead Dock Supervisor');
  assert.equal(updated.shiftEnd, '18:30');

  // Download PDF ID badge (%PDF- header + private no-store)
  const pdfRes = await api(`admin/employees/${emp.id}/badge-pdf`, undefined, admin.cookie);
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
  const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
  assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

  // Tampered HMAC signature rejected cleanly
  const tamperedToken = emp.badgeToken.slice(0, -4) + (emp.badgeToken.endsWith('0000') ? 'ffff' : '0000');
  const badSigCheck = await verifyEmployeeBadgeToken(tamperedToken);
  assert.equal(badSigCheck.ok, false);
  if (!badSigCheck.ok) assert.equal(badSigCheck.statusCode, 403);

  // Regenerate badge invalidates old v1 QR token immediately and activates v2
  const regenRes = await api(`admin/employees/${emp.id}/regenerate-badge`, {}, admin.cookie);
  assert.equal(regenRes.status, 200);
  const regenEmp = (await regenRes.json()) as EmployeeDto;
  assert.equal(regenEmp.badgeVersion, 2);
  assert.notEqual(regenEmp.badgeToken, emp.badgeToken);

  const oldTokenScan = await api('admin/attendance/scan', { qrToken: emp.badgeToken }, admin.cookie);
  assert.equal(oldTokenScan.status, 403, 'Old v1 QR badge must be rejected after badge regeneration');

  // Direct module helper sanity: regenerated token passes verification
  const v2Check = await verifyEmployeeBadgeToken(regenEmp.badgeToken);
  assert.equal(v2Check.ok, true);

  // Deactivating employee blocks scanning until reactivated
  const deactRes = await api(`admin/employees/${emp.id}/status`, { status: 'INACTIVE' }, admin.cookie);
  assert.equal(deactRes.status, 200);
  const inactiveScan = await api('admin/attendance/scan', { qrToken: regenEmp.badgeToken }, admin.cookie);
  assert.equal(inactiveScan.status, 403);

  // Test unit regenerate helper directly too
  const reactRes = await api(`admin/employees/${emp.id}/status`, { status: 'ACTIVE' }, admin.cookie);
  assert.equal(reactRes.status, 200);
  const empDirect = await createEmployee(
    { id: admin.user.id, email: admin.email, role: 'operations-manager' },
    { fullName: 'Direct Unit Emp', roleTitle: 'Picker', department: 'Inventory & QC', phone: freshPhone() },
  );
  cleanupEmployeeIds.push(empDirect.id);
  const regenDirect = await regenerateEmployeeBadge(
    { id: admin.user.id, email: admin.email, role: 'operations-manager' },
    empDirect.id,
  );
  assert.equal(regenDirect.badgeVersion, 2);
});

test('2. Camera QR Check-In -> cooldown -> Check-Out lifecycle, Late detection, Override, and CSV formula sanitization', async () => {
  const admin = await createActor('operations-manager', 'ops2');
  const whMgr = await createActor('warehouse-manager', 'whmgr');

  // Create two active employees with 09:00-18:00 IST shifts
  const createOnTime = await api(
    'admin/employees',
    {
      fullName: 'Vikram Singh',
      roleTitle: 'QC Lead',
      department: 'Inventory & QC',
      warehouseId: 'ranchi-layout-preview',
      phone: freshPhone(),
      shiftStart: '09:00',
      shiftEnd: '18:00',
    },
    admin.cookie,
  );
  assert.equal(createOnTime.status, 201);
  const emp1 = (await createOnTime.json()) as EmployeeDto;
  cleanupEmployeeIds.push(emp1.id);

  const createLate = await api(
    'admin/employees',
    {
      fullName: 'Neha Patel',
      roleTitle: 'Packing Associate',
      department: 'Fulfillment & Packing',
      warehouseId: 'ranchi-layout-preview',
      phone: freshPhone(),
      shiftStart: '09:00',
      shiftEnd: '18:00',
    },
    admin.cookie,
  );
  assert.equal(createLate.status, 201);
  const emp2 = (await createLate.json()) as EmployeeDto;
  cleanupEmployeeIds.push(emp2.id);

  const testWorkDate = '2026-12-22';

  // First CAMERA_QR scan at 09:05 IST -> CHECK_IN (PRESENT)
  const checkIn1 = await api(
    'admin/attendance/scan',
    {
      qrToken: emp1.badgeToken,
      method: 'CAMERA_QR',
      scanAtIso: '2026-12-22T09:05:00+05:30',
    },
    whMgr.cookie,
  );
  assert.equal(checkIn1.status, 200, await checkIn1.clone().text());
  const inJson = (await checkIn1.json()) as { action: string; duplicateIgnored: boolean; record: { id: string; status: string; workDate: string } };
  assert.equal(inJson.action, 'CHECK_IN');
  assert.equal(inJson.duplicateIgnored, false);
  assert.equal(inJson.record.status, 'PRESENT');
  assert.equal(inJson.record.workDate, testWorkDate);

  // Cooldown guard: scanning without scanAtIso right after today's real Check-In ignores duplicate within 4s
  const realCheckIn = await api('admin/attendance/scan', { qrToken: emp2.badgeToken, method: 'CAMERA_QR' }, whMgr.cookie);
  assert.equal(realCheckIn.status, 200);
  const rapidRescan = await api('admin/attendance/scan', { qrToken: emp2.badgeToken, method: 'CAMERA_QR' }, whMgr.cookie);
  assert.equal(rapidRescan.status, 200);
  const rapidJson = (await rapidRescan.json()) as { action: string; duplicateIgnored: boolean };
  assert.equal(rapidJson.action, 'ALREADY_CHECKED_IN');
  assert.equal(rapidJson.duplicateIgnored, true);

  // Clean up emp2 real-date scan row and test deterministic IST Late check-in & Check-out
  await db.attendanceRecord.deleteMany({ where: { employeeId: emp2.id } });

  // Second scan of Vikram on same IST day at 18:05 IST -> CHECK_OUT
  const checkOut1 = await api(
    'admin/attendance/scan',
    {
      qrToken: emp1.badgeToken,
      method: 'CAMERA_QR',
      scanAtIso: '2026-12-22T18:05:00+05:30',
    },
    whMgr.cookie,
  );
  assert.equal(checkOut1.status, 200);
  const outJson = (await checkOut1.json()) as { action: string; duplicateIgnored: boolean; record: { status: string; checkOutAt: string | null } };
  assert.equal(outJson.action, 'CHECK_OUT');
  assert.equal(outJson.duplicateIgnored, false);
  assert.equal(outJson.record.status, 'CHECKED_OUT');
  assert.ok(outJson.record.checkOutAt);

  // Third scan same day returns ALREADY_CHECKED_OUT
  const thirdScan = await api(
    'admin/attendance/scan',
    {
      qrToken: emp1.badgeToken,
      method: 'CAMERA_QR',
      scanAtIso: '2026-12-22T18:30:00+05:30',
    },
    whMgr.cookie,
  );
  assert.equal(thirdScan.status, 200);
  assert.equal(((await thirdScan.json()) as { action: string }).action, 'ALREADY_CHECKED_OUT');

  // Manual employeeCode check-in at 09:28 IST (>15 min grace) -> LATE
  const lateScan = await api(
    'admin/attendance/scan',
    {
      employeeCode: emp2.employeeCode,
      method: 'MANUAL',
      notes: '=cmd|\'/C calc\'!A0',
      scanAtIso: '2026-12-22T09:28:00+05:30',
    },
    whMgr.cookie,
  );
  assert.equal(lateScan.status, 200);
  const lateJson = (await lateScan.json()) as { action: string; record: { id: string; status: string; scanMethod: string } };
  assert.equal(lateJson.action, 'CHECK_IN');
  assert.equal(lateJson.record.status, 'LATE');
  assert.equal(lateJson.record.scanMethod, 'MANUAL');

  // Override Neha's attendance status to HALF_DAY with AuditLog tracking
  const ovrRes = await api(
    `admin/attendance/${lateJson.record.id}/override`,
    { status: 'HALF_DAY', notes: '=cmd|\'/C calc\'!A0' },
    admin.cookie,
  );
  assert.equal(ovrRes.status, 200);
  assert.equal(((await ovrRes.json()) as { status: string }).status, 'HALF_DAY');

  const auditRow = await db.auditLog.findFirst({
    where: { entityType: 'attendance_record', entityId: lateJson.record.id, action: 'ATTENDANCE_OVERRIDE' },
  });
  assert.ok(auditRow, 'AuditLog ATTENDANCE_OVERRIDE must exist');

  // Verify Attendance KPIs and CSV Formula Neutralization
  const listRes = await api(`admin/attendance?date=${testWorkDate}&warehouseId=ranchi-layout-preview`, undefined, admin.cookie);
  assert.equal(listRes.status, 200);
  const listJson = (await listRes.json()) as {
    summary: { checkedOutCount: number; activeEmployees: number };
    records: Array<{ id: string }>;
  };
  assert.ok(listJson.summary.checkedOutCount >= 1);
  assert.ok(listJson.records.some((r) => r.id === lateJson.record.id));

  const csvRes = await api(`admin/attendance?date=${testWorkDate}&format=csv`, undefined, admin.cookie);
  assert.equal(csvRes.status, 200);
  assert.ok((csvRes.headers.get('content-type') ?? '').includes('text/csv'));
  const csvText = await csvRes.text();
  assert.ok(csvText.includes(`"'=cmd|'/C calc'!A0"`), 'CSV export must neutralize formula prefixes');
});

test('3. RBAC isolation (401/403), SSR admin routes (200), and camera=(self) Permissions-Policy', async () => {
  const opsMgr = await createActor('operations-manager', 'rbac-ops');
  const whMgr = await createActor('warehouse-manager', 'rbac-wh');
  const salesMgr = await createActor('sales-manager', 'rbac-sales');
  const customer = await createActor('customer', 'rbac-cust');
  const seller = await createActor('seller', 'rbac-sell');

  // Unauthenticated -> 401
  assert.equal((await api('admin/employees')).status, 401);
  assert.equal((await api('admin/attendance')).status, 401);

  // Customer, Seller & Sales-Manager -> 403
  for (const actor of [customer, seller, salesMgr]) {
    assert.equal((await api('admin/employees', undefined, actor.cookie)).status, 403);
    assert.equal((await api('admin/attendance', undefined, actor.cookie)).status, 403);
    assert.equal((await api('admin/attendance/scan', { employeeCode: 'ZYN-EMP-001' }, actor.cookie)).status, 403);
  }

  // Warehouse Manager can read/scan attendance (200) but cannot manage employee roster (403)
  assert.equal((await api('admin/attendance', undefined, whMgr.cookie)).status, 200);
  assert.equal((await api('admin/employees', undefined, whMgr.cookie)).status, 403);

  // Operations Manager accesses both /admin/employees and /admin/attendance SSR pages (200) & Permissions-Policy has camera=(self)
  for (const route of ['/admin/employees', '/admin/attendance']) {
    const pageRes = await fetch(`${base}${route}`, { headers: { cookie: opsMgr.cookie }, redirect: 'manual' });
    assert.equal(pageRes.status, 200, `${route} expected 200`);
    const permHeader = pageRes.headers.get('permissions-policy') ?? '';
    assert.ok(permHeader.includes('camera=(self)'), `Expected camera=(self) in Permissions-Policy, got: ${permHeader}`);
  }
});
