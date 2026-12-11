-- Option 1: Normalized Relational Commerce Tables + Session & Auth Hardening
-- Preserves existing Entry CMS records and StorageAllocation_warehouse_position_daterange_excl constraint.

-- 1. Enhance Session for device visibility and token revocation
ALTER TABLE "Session"
  ADD COLUMN IF NOT EXISTS "id" TEXT,
  ADD COLUMN IF NOT EXISTS "ipAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "userAgent" TEXT,
  ADD COLUMN IF NOT EXISTS "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "Session" SET "id" = gen_random_uuid()::text WHERE "id" IS NULL;
ALTER TABLE "Session" ALTER COLUMN "id" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "Session_id_key" ON "Session"("id");
CREATE INDEX IF NOT EXISTS "Session_userId_revokedAt_idx" ON "Session"("userId", "revokedAt");

-- 2. Normalized Order & OrderItem
CREATE TABLE "Order" (
  "id" TEXT NOT NULL,
  "orderNumber" TEXT NOT NULL,
  "userId" TEXT,
  "crmCustomerId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING_PAYMENT',
  "subtotalPaise" INTEGER NOT NULL,
  "discountPaise" INTEGER NOT NULL DEFAULT 0,
  "gstPaise" INTEGER NOT NULL DEFAULT 0,
  "shippingPaise" INTEGER NOT NULL DEFAULT 0,
  "totalPaise" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "couponCode" TEXT,
  "shippingAddressJson" JSONB,
  "billingGstin" TEXT,
  "customerEmail" TEXT,
  "customerPhone" TEXT,
  "receiptNumber" TEXT,
  "carrier" TEXT,
  "trackingCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Order_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Order_crmCustomerId_fkey" FOREIGN KEY ("crmCustomerId") REFERENCES "CrmCustomer"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt");
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");
CREATE INDEX "Order_orderNumber_idx" ON "Order"("orderNumber");

CREATE TABLE "OrderItem" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "productSlug" TEXT NOT NULL,
  "sku" TEXT,
  "title" TEXT NOT NULL,
  "variantLabel" TEXT,
  "quantity" INTEGER NOT NULL,
  "unitPricePaise" INTEGER NOT NULL,
  "gstRateBps" INTEGER NOT NULL DEFAULT 0,
  "lineTotalPaise" INTEGER NOT NULL,

  CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- 3. Normalized WarehouseBooking
CREATE TABLE "WarehouseBooking" (
  "id" TEXT NOT NULL,
  "bookingKey" TEXT NOT NULL,
  "userId" TEXT,
  "crmCustomerId" TEXT,
  "warehouseId" TEXT,
  "warehouseKey" TEXT NOT NULL,
  "facilityName" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING_PAYMENT',
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "baseRentPaise" INTEGER NOT NULL DEFAULT 0,
  "addonsPaise" INTEGER NOT NULL DEFAULT 0,
  "depositPaise" INTEGER NOT NULL DEFAULT 0,
  "gstPaise" INTEGER NOT NULL DEFAULT 0,
  "totalPaise" INTEGER NOT NULL,
  "addonsJson" JSONB,
  "positionCodes" JSONB,
  "customerName" TEXT,
  "customerEmail" TEXT,
  "customerPhone" TEXT,
  "companyName" TEXT,
  "gstin" TEXT,
  "receiptNumber" TEXT,
  "receivingAddress" TEXT,
  "appointmentDate" TEXT,
  "appointmentTime" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "WarehouseBooking_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WarehouseBooking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "WarehouseBooking_crmCustomerId_fkey" FOREIGN KEY ("crmCustomerId") REFERENCES "CrmCustomer"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "WarehouseBooking_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "WarehouseLayout"("warehouse") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "WarehouseBooking_bookingKey_key" ON "WarehouseBooking"("bookingKey");
CREATE INDEX "WarehouseBooking_userId_createdAt_idx" ON "WarehouseBooking"("userId", "createdAt");
CREATE INDEX "WarehouseBooking_warehouseId_startDate_endDate_idx" ON "WarehouseBooking"("warehouseId", "startDate", "endDate");
CREATE INDEX "WarehouseBooking_status_createdAt_idx" ON "WarehouseBooking"("status", "createdAt");
CREATE INDEX "WarehouseBooking_bookingKey_idx" ON "WarehouseBooking"("bookingKey");

-- 4. Link StorageAllocation to normalized WarehouseBooking
ALTER TABLE "StorageAllocation"
  ADD COLUMN IF NOT EXISTS "bookingId" TEXT;

ALTER TABLE "StorageAllocation"
  ADD CONSTRAINT "StorageAllocation_bookingId_fkey"
  FOREIGN KEY ("bookingId") REFERENCES "WarehouseBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "StorageAllocation_bookingId_idx" ON "StorageAllocation"("bookingId");

-- 5. Normalized PaymentTransaction ledger
CREATE TABLE "PaymentTransaction" (
  "id" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "orderId" TEXT,
  "bookingId" TEXT,
  "userId" TEXT,
  "provider" TEXT NOT NULL DEFAULT 'RAZORPAY',
  "razorpayOrderId" TEXT,
  "razorpayPaymentId" TEXT,
  "receiptNumber" TEXT,
  "amountPaise" INTEGER NOT NULL,
  "refundedPaise" INTEGER NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" TEXT NOT NULL DEFAULT 'CREATED',
  "signatureVerifiedAt" TIMESTAMP(3),
  "webhookVerifiedAt" TIMESTAMP(3),
  "method" TEXT,
  "failureReason" TEXT,
  "rawMetaJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentTransaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "PaymentTransaction_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "WarehouseBooking"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "PaymentTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PaymentTransaction_idempotencyKey_key" ON "PaymentTransaction"("idempotencyKey");
CREATE UNIQUE INDEX "PaymentTransaction_razorpayOrderId_key" ON "PaymentTransaction"("razorpayOrderId");
CREATE UNIQUE INDEX "PaymentTransaction_razorpayPaymentId_key" ON "PaymentTransaction"("razorpayPaymentId");
CREATE INDEX "PaymentTransaction_userId_createdAt_idx" ON "PaymentTransaction"("userId", "createdAt");
CREATE INDEX "PaymentTransaction_orderId_idx" ON "PaymentTransaction"("orderId");
CREATE INDEX "PaymentTransaction_bookingId_idx" ON "PaymentTransaction"("bookingId");
CREATE INDEX "PaymentTransaction_status_createdAt_idx" ON "PaymentTransaction"("status", "createdAt");
CREATE INDEX "PaymentTransaction_razorpayOrderId_idx" ON "PaymentTransaction"("razorpayOrderId");

-- 6. Normalized AuditLog
CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL,
  "actorUserId" TEXT,
  "actorEmail" TEXT,
  "actorRole" TEXT,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "beforeJson" JSONB,
  "afterJson" JSONB,
  "ipAddress" TEXT,
  "requestId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");
CREATE INDEX "AuditLog_actorUserId_createdAt_idx" ON "AuditLog"("actorUserId", "createdAt");

-- 7. Hardened AuthToken (hashed reset tokens & 6-digit OTPs)
CREATE TABLE "AuthToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "target" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");
CREATE INDEX "AuthToken_userId_purpose_consumedAt_idx" ON "AuthToken"("userId", "purpose", "consumedAt");
CREATE INDEX "AuthToken_expiresAt_idx" ON "AuthToken"("expiresAt");
