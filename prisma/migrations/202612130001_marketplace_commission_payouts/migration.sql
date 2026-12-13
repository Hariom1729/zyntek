-- Additive-only migration for Hybrid Marketplace Commission, Escrow Hold & Seller Payout System
-- Preserves all existing tables and StorageAllocation_warehouse_position_daterange_excl intact.

-- 1. SellerProfile payout & bank fields (encrypted at rest for bankAccountNumber, bankIfsc, razorpayAccountId)
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "bankAccountHolder" TEXT;
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "bankAccountNumber" TEXT;
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "bankAccountLast4" TEXT;
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "bankIfsc" TEXT;
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "bankName" TEXT;
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "razorpayAccountId" TEXT;
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "commissionOverrideBps" INTEGER;
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "payoutsEnabled" BOOLEAN NOT NULL DEFAULT false;

-- 2. Order delivery timestamp (starts returnHoldDays escrow window once stamped)
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMP(3);

-- 3. OrderItem frozen split snapshot columns (integer paise + bps)
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "sellerUserId" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "commissionRateBps" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "commissionPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "commissionGstPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "tcsPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "sellerNetPaise" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "OrderItem_sellerUserId_idx" ON "OrderItem"("sellerUserId");

-- 4. SellerPayoutBatch table
CREATE TABLE IF NOT EXISTS "SellerPayoutBatch" (
  "id" TEXT NOT NULL,
  "batchNumber" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "sellerUserId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PROCESSING',
  "payoutRail" TEXT NOT NULL DEFAULT 'MANUAL_UTR',
  "grossPaise" INTEGER NOT NULL,
  "commissionPaise" INTEGER NOT NULL,
  "commissionGstPaise" INTEGER NOT NULL,
  "tcsPaise" INTEGER NOT NULL,
  "adjustmentsPaise" INTEGER NOT NULL DEFAULT 0,
  "netPayoutPaise" INTEGER NOT NULL,
  "utrNumber" TEXT,
  "razorpayTransferId" TEXT,
  "notes" TEXT,
  "initiatedByUserId" TEXT,
  "settledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerPayoutBatch_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SellerPayoutBatch_batchNumber_key" ON "SellerPayoutBatch"("batchNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "SellerPayoutBatch_idempotencyKey_key" ON "SellerPayoutBatch"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "SellerPayoutBatch_sellerUserId_createdAt_idx" ON "SellerPayoutBatch"("sellerUserId", "createdAt");
CREATE INDEX IF NOT EXISTS "SellerPayoutBatch_status_createdAt_idx" ON "SellerPayoutBatch"("status", "createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SellerPayoutBatch_sellerUserId_fkey') THEN
    ALTER TABLE "SellerPayoutBatch"
      ADD CONSTRAINT "SellerPayoutBatch_sellerUserId_fkey"
      FOREIGN KEY ("sellerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. SellerPayoutLedger table
CREATE TABLE IF NOT EXISTS "SellerPayoutLedger" (
  "id" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "entryType" TEXT NOT NULL DEFAULT 'ORDER_CREDIT',
  "sellerUserId" TEXT NOT NULL,
  "orderId" TEXT,
  "orderItemId" TEXT,
  "orderNumber" TEXT,
  "batchId" TEXT,
  "grossPaise" INTEGER NOT NULL,
  "commissionRateBps" INTEGER NOT NULL DEFAULT 0,
  "commissionPaise" INTEGER NOT NULL DEFAULT 0,
  "commissionGstPaise" INTEGER NOT NULL DEFAULT 0,
  "tcsPaise" INTEGER NOT NULL DEFAULT 0,
  "netPaise" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING_HOLD',
  "holdDays" INTEGER NOT NULL DEFAULT 7,
  "eligibleAt" TIMESTAMP(3),
  "settledAt" TIMESTAMP(3),
  "reversedAt" TIMESTAMP(3),
  "reversalReason" TEXT,
  "payoutRail" TEXT NOT NULL DEFAULT 'MANUAL_UTR',
  "utrNumber" TEXT,
  "razorpayTransferId" TEXT,
  "razorpayHoldReleasedAt" TIMESTAMP(3),
  "metadataJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerPayoutLedger_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SellerPayoutLedger_idempotencyKey_key" ON "SellerPayoutLedger"("idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "SellerPayoutLedger_razorpayTransferId_key" ON "SellerPayoutLedger"("razorpayTransferId");
CREATE INDEX IF NOT EXISTS "SellerPayoutLedger_sellerUserId_status_eligibleAt_idx" ON "SellerPayoutLedger"("sellerUserId", "status", "eligibleAt");
CREATE INDEX IF NOT EXISTS "SellerPayoutLedger_orderId_idx" ON "SellerPayoutLedger"("orderId");
CREATE INDEX IF NOT EXISTS "SellerPayoutLedger_orderItemId_idx" ON "SellerPayoutLedger"("orderItemId");
CREATE INDEX IF NOT EXISTS "SellerPayoutLedger_batchId_idx" ON "SellerPayoutLedger"("batchId");
CREATE INDEX IF NOT EXISTS "SellerPayoutLedger_status_eligibleAt_idx" ON "SellerPayoutLedger"("status", "eligibleAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SellerPayoutLedger_sellerUserId_fkey') THEN
    ALTER TABLE "SellerPayoutLedger"
      ADD CONSTRAINT "SellerPayoutLedger_sellerUserId_fkey"
      FOREIGN KEY ("sellerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SellerPayoutLedger_orderId_fkey') THEN
    ALTER TABLE "SellerPayoutLedger"
      ADD CONSTRAINT "SellerPayoutLedger_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SellerPayoutLedger_orderItemId_fkey') THEN
    ALTER TABLE "SellerPayoutLedger"
      ADD CONSTRAINT "SellerPayoutLedger_orderItemId_fkey"
      FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SellerPayoutLedger_batchId_fkey') THEN
    ALTER TABLE "SellerPayoutLedger"
      ADD CONSTRAINT "SellerPayoutLedger_batchId_fkey"
      FOREIGN KEY ("batchId") REFERENCES "SellerPayoutBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
