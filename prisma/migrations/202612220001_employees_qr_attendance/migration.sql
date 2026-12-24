-- Additive-only migration for Employee Management & Camera QR Attendance (/admin/employees, /admin/attendance)
-- Preserves all existing tables and StorageAllocation_warehouse_position_daterange_excl intact.

CREATE TABLE IF NOT EXISTS "Employee" (
  "id" TEXT NOT NULL,
  "employeeCode" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "roleTitle" TEXT NOT NULL,
  "department" TEXT NOT NULL,
  "warehouseId" TEXT,
  "phone" TEXT NOT NULL,
  "phoneHash" TEXT,
  "email" TEXT,
  "emailHash" TEXT,
  "shiftStart" TEXT NOT NULL DEFAULT '09:00',
  "shiftEnd" TEXT NOT NULL DEFAULT '18:00',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "badgeVersion" INTEGER NOT NULL DEFAULT 1,
  "photoUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Employee_employeeCode_key" ON "Employee"("employeeCode");
CREATE UNIQUE INDEX IF NOT EXISTS "Employee_phoneHash_key" ON "Employee"("phoneHash");
CREATE INDEX IF NOT EXISTS "Employee_status_department_idx" ON "Employee"("status", "department");
CREATE INDEX IF NOT EXISTS "Employee_warehouseId_status_idx" ON "Employee"("warehouseId", "status");

CREATE TABLE IF NOT EXISTS "AttendanceRecord" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "workDate" TEXT NOT NULL,
  "checkInAt" TIMESTAMP(3) NOT NULL,
  "checkOutAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'PRESENT',
  "scanMethod" TEXT NOT NULL DEFAULT 'CAMERA_QR',
  "markedByUserId" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AttendanceRecord_employeeId_workDate_key" ON "AttendanceRecord"("employeeId", "workDate");
CREATE INDEX IF NOT EXISTS "AttendanceRecord_workDate_status_idx" ON "AttendanceRecord"("workDate", "status");
CREATE INDEX IF NOT EXISTS "AttendanceRecord_employeeId_createdAt_idx" ON "AttendanceRecord"("employeeId", "createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AttendanceRecord_employeeId_fkey') THEN
    ALTER TABLE "AttendanceRecord"
      ADD CONSTRAINT "AttendanceRecord_employeeId_fkey"
      FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AttendanceRecord_markedByUserId_fkey') THEN
    ALTER TABLE "AttendanceRecord"
      ADD CONSTRAINT "AttendanceRecord_markedByUserId_fkey"
      FOREIGN KEY ("markedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
