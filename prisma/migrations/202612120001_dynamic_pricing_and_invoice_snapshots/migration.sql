-- Additive, backward-compatible invoice immutability & pricing snapshot columns
-- Preserves StorageAllocation_warehouse_position_daterange_excl and all existing constraints intact.

ALTER TABLE "WorkspaceInvoice"
  ADD COLUMN IF NOT EXISTS "gstRateBps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "invoiceSnapshotJson" JSONB;

ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "effectiveGstRateBps" INTEGER,
  ADD COLUMN IF NOT EXISTS "invoiceSnapshotJson" JSONB,
  ADD COLUMN IF NOT EXISTS "pricingLockedAt" TIMESTAMP(3);

ALTER TABLE "WarehouseBooking"
  ADD COLUMN IF NOT EXISTS "handlingPaise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "discountPaise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "effectiveGstRateBps" INTEGER,
  ADD COLUMN IF NOT EXISTS "invoiceSnapshotJson" JSONB,
  ADD COLUMN IF NOT EXISTS "pricingLockedAt" TIMESTAMP(3);
