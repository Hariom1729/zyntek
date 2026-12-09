-- Multi-tenant 3PL & Warehouse SaaS Upgrade

ALTER TABLE "Session" ADD COLUMN "activeWorkspaceId" TEXT;

ALTER TABLE "WarehouseSpaceHold"
  ADD COLUMN "workspaceId" TEXT,
  ADD COLUMN "reconciliationRequired" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "WarehouseSpaceHold_workspaceId_warehouse_state_idx"
  ON "WarehouseSpaceHold" ("workspaceId", "warehouse", "state");

ALTER TABLE "StorageAllocation"
  ADD COLUMN "workspaceId" TEXT,
  ADD COLUMN "reconciliationRequired" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "StorageAllocation_workspaceId_start_end_idx"
  ON "StorageAllocation" ("workspaceId", "start", "end");

ALTER TABLE "WarehouseInventory"
  ADD COLUMN "workspaceId" TEXT,
  ADD COLUMN "reconciliationRequired" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "WarehouseInventory_warehouse_workspaceId_idx"
  ON "WarehouseInventory" ("warehouse", "workspaceId");

CREATE TABLE "Workspace" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL UNIQUE,
  "gstin" TEXT,
  "billingEmail" TEXT,
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Workspace_createdByUserId_idx" ON "Workspace" ("createdByUserId");

CREATE TABLE "WorkspaceMember" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("workspaceId", "userId")
);
CREATE INDEX "WorkspaceMember_userId_status_idx" ON "WorkspaceMember" ("userId", "status");

CREATE TABLE "WorkspaceInvite" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "email" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL UNIQUE,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "invitedByUserId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WorkspaceInvite_workspaceId_status_idx" ON "WorkspaceInvite" ("workspaceId", "status");
CREATE INDEX "WorkspaceInvite_email_status_idx" ON "WorkspaceInvite" ("email", "status");

CREATE TABLE "StaffFacilityAccess" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "warehouse" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("userId", "warehouse")
);
CREATE INDEX "StaffFacilityAccess_warehouse_idx" ON "StaffFacilityAccess" ("warehouse");

CREATE TABLE "BookingQrRef" (
  "token" TEXT PRIMARY KEY,
  "bookingKey" TEXT NOT NULL UNIQUE,
  "warehouse" TEXT NOT NULL,
  "workspaceId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "BookingQrRef_warehouse_workspaceId_idx" ON "BookingQrRef" ("warehouse", "workspaceId");

CREATE TABLE "GoodsReceipt" (
  "id" TEXT PRIMARY KEY,
  "receiptNumber" TEXT NOT NULL UNIQUE,
  "bookingKey" TEXT NOT NULL,
  "warehouse" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "expectedQty" INTEGER NOT NULL,
  "receivedQty" INTEGER NOT NULL,
  "damagedQty" INTEGER NOT NULL DEFAULT 0,
  "discrepancyNote" TEXT,
  "storageLocation" TEXT NOT NULL,
  "items" JSONB NOT NULL,
  "staffUserId" TEXT NOT NULL,
  "staffEmail" TEXT NOT NULL,
  "sellerConfirmedAt" TIMESTAMP(3),
  "sellerConfirmationNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "GoodsReceipt_bookingKey_createdAt_idx" ON "GoodsReceipt" ("bookingKey", "createdAt");
CREATE INDEX "GoodsReceipt_workspaceId_createdAt_idx" ON "GoodsReceipt" ("workspaceId", "createdAt");
CREATE INDEX "GoodsReceipt_warehouse_createdAt_idx" ON "GoodsReceipt" ("warehouse", "createdAt");

CREATE TABLE "GoodsReceiptCorrection" (
  "id" TEXT PRIMARY KEY,
  "receiptId" TEXT NOT NULL,
  "staffUserId" TEXT NOT NULL,
  "staffEmail" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "beforeJson" JSONB NOT NULL,
  "afterJson" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "GoodsReceiptCorrection_receiptId_createdAt_idx" ON "GoodsReceiptCorrection" ("receiptId", "createdAt");

CREATE TABLE "OpsTask" (
  "id" TEXT PRIMARY KEY,
  "dedupeKey" TEXT NOT NULL UNIQUE,
  "facility" TEXT NOT NULL,
  "workspaceId" TEXT,
  "bookingKey" TEXT,
  "receiptId" TEXT,
  "invoiceId" TEXT,
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "issue" TEXT NOT NULL,
  "ownerUserId" TEXT,
  "ownerEmail" TEXT,
  "dueAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "nextActionLabel" TEXT NOT NULL,
  "nextActionHref" TEXT NOT NULL,
  "resolutionNote" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "resolvedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "OpsTask_facility_status_dueAt_idx" ON "OpsTask" ("facility", "status", "dueAt");
CREATE INDEX "OpsTask_workspaceId_status_dueAt_idx" ON "OpsTask" ("workspaceId", "status", "dueAt");
CREATE INDEX "OpsTask_ownerUserId_status_idx" ON "OpsTask" ("ownerUserId", "status");

CREATE TABLE "SubscriptionPlan" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "billingPeriod" TEXT NOT NULL DEFAULT 'MONTHLY',
  "pricePaise" INTEGER NOT NULL,
  "includedPalletDays" INTEGER NOT NULL DEFAULT 0,
  "includedCartonsHandled" INTEGER NOT NULL DEFAULT 0,
  "includedOrdersDispatched" INTEGER NOT NULL DEFAULT 0,
  "overagePalletDayPaise" INTEGER NOT NULL DEFAULT 0,
  "overageCartonPaise" INTEGER NOT NULL DEFAULT 0,
  "overageOrderPaise" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "FacilityRatePolicy" (
  "id" TEXT PRIMARY KEY,
  "warehouse" TEXT NOT NULL UNIQUE,
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  "storageBillingBasis" TEXT NOT NULL DEFAULT 'RESERVED',
  "palletDayRatePaise" INTEGER NOT NULL DEFAULT 0,
  "cartonHandlingPaise" INTEGER NOT NULL DEFAULT 0,
  "orderDispatchPaise" INTEGER NOT NULL DEFAULT 0,
  "partialDayRule" TEXT NOT NULL DEFAULT 'CEIL_FULL_DAY',
  "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedByUserId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "FacilityRateHistory" (
  "id" TEXT PRIMARY KEY,
  "warehouse" TEXT NOT NULL,
  "timezone" TEXT NOT NULL,
  "storageBillingBasis" TEXT NOT NULL,
  "palletDayRatePaise" INTEGER NOT NULL,
  "cartonHandlingPaise" INTEGER NOT NULL,
  "orderDispatchPaise" INTEGER NOT NULL,
  "partialDayRule" TEXT NOT NULL,
  "effectiveFrom" TIMESTAMP(3) NOT NULL,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "FacilityRateHistory_warehouse_effectiveFrom_idx" ON "FacilityRateHistory" ("warehouse", "effectiveFrom");

CREATE TABLE "WorkspaceSubscription" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL UNIQUE,
  "planId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "autoDebitEnabled" BOOLEAN NOT NULL DEFAULT false,
  "mandateRef" TEXT,
  "currentPeriodStart" DATE NOT NULL,
  "currentPeriodEnd" DATE NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "UsageEvent" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "warehouse" TEXT NOT NULL,
  "bookingKey" TEXT,
  "sourceEventKey" TEXT NOT NULL UNIQUE,
  "metric" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "unit" TEXT NOT NULL,
  "unitRatePaise" INTEGER NOT NULL,
  "amountPaise" INTEGER NOT NULL,
  "billingBasis" TEXT NOT NULL,
  "serviceDate" DATE NOT NULL,
  "periodStart" DATE NOT NULL,
  "periodEnd" DATE NOT NULL,
  "description" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "UsageEvent_workspaceId_periodStart_periodEnd_idx" ON "UsageEvent" ("workspaceId", "periodStart", "periodEnd");
CREATE INDEX "UsageEvent_bookingKey_idx" ON "UsageEvent" ("bookingKey");

CREATE TABLE "WorkspaceInvoice" (
  "id" TEXT PRIMARY KEY,
  "invoiceNumber" TEXT NOT NULL UNIQUE,
  "workspaceId" TEXT NOT NULL,
  "periodKey" TEXT NOT NULL,
  "periodStart" DATE NOT NULL,
  "periodEnd" DATE NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'FINALIZED',
  "subscriptionPaise" INTEGER NOT NULL DEFAULT 0,
  "usagePaise" INTEGER NOT NULL DEFAULT 0,
  "taxPaise" INTEGER NOT NULL DEFAULT 0,
  "prepaidCreditPaise" INTEGER NOT NULL DEFAULT 0,
  "totalPaise" INTEGER NOT NULL DEFAULT 0,
  "paidPaise" INTEGER NOT NULL DEFAULT 0,
  "balanceDuePaise" INTEGER NOT NULL DEFAULT 0,
  "linesJson" JSONB NOT NULL,
  "finalizedAt" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("workspaceId", "periodKey")
);
CREATE INDEX "WorkspaceInvoice_workspaceId_status_idx" ON "WorkspaceInvoice" ("workspaceId", "status");

CREATE TABLE "InvoiceAdjustment" (
  "id" TEXT PRIMARY KEY,
  "invoiceId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "amountPaise" INTEGER NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "createdByEmail" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "InvoiceAdjustment_invoiceId_createdAt_idx" ON "InvoiceAdjustment" ("invoiceId", "createdAt");

CREATE TABLE "InvoicePaymentRecord" (
  "id" TEXT PRIMARY KEY,
  "invoiceId" TEXT NOT NULL,
  "providerPaymentId" TEXT NOT NULL UNIQUE,
  "amountPaise" INTEGER NOT NULL,
  "method" TEXT NOT NULL,
  "paidAt" TIMESTAMP(3) NOT NULL,
  "rawEventId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "InvoicePaymentRecord_invoiceId_idx" ON "InvoicePaymentRecord" ("invoiceId");

CREATE TABLE "PickupRequest" (
  "id" TEXT PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "workspaceId" TEXT NOT NULL,
  "bookingKey" TEXT NOT NULL,
  "warehouse" TEXT NOT NULL,
  "dockKey" TEXT,
  "slotDate" TEXT NOT NULL,
  "slotTime" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "items" JSONB NOT NULL,
  "requestedByUserId" TEXT NOT NULL,
  "confirmedByUserId" TEXT,
  "confirmedByEmail" TEXT,
  "confirmedAt" TIMESTAMP(3),
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "PickupRequest_workspaceId_status_idx" ON "PickupRequest" ("workspaceId", "status");
CREATE INDEX "PickupRequest_warehouse_status_idx" ON "PickupRequest" ("warehouse", "status");
CREATE INDEX "PickupRequest_bookingKey_idx" ON "PickupRequest" ("bookingKey");

CREATE TABLE "NotificationPreference" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "inApp" BOOLEAN NOT NULL DEFAULT true,
  "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
  "whatsappEnabled" BOOLEAN NOT NULL DEFAULT false,
  "whatsappOptInAt" TIMESTAMP(3),
  "events" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("workspaceId", "userId")
);

CREATE TABLE "NotificationDelivery" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT,
  "channel" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "dedupeKey" TEXT NOT NULL UNIQUE,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "actionHref" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DELIVERED',
  "attempts" INTEGER NOT NULL DEFAULT 1,
  "lastError" TEXT,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "NotificationDelivery_workspaceId_channel_status_idx" ON "NotificationDelivery" ("workspaceId", "channel", "status");
CREATE INDEX "NotificationDelivery_workspaceId_createdAt_idx" ON "NotificationDelivery" ("workspaceId", "createdAt");

CREATE TABLE "InventoryImportBatch" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "fileHash" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'COMMITTED',
  "totalRows" INTEGER NOT NULL,
  "validRows" INTEGER NOT NULL,
  "duplicateRows" INTEGER NOT NULL DEFAULT 0,
  "errorRows" INTEGER NOT NULL DEFAULT 0,
  "summaryJson" JSONB NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("workspaceId", "fileHash")
);
CREATE INDEX "InventoryImportBatch_workspaceId_createdAt_idx" ON "InventoryImportBatch" ("workspaceId", "createdAt");

CREATE TABLE "SellerExpectedStock" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "warehouse" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'cartons',
  "expectedQty" INTEGER NOT NULL DEFAULT 0,
  "sourceBatchId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("workspaceId", "warehouse", "sku")
);
CREATE INDEX "SellerExpectedStock_workspaceId_warehouse_idx" ON "SellerExpectedStock" ("workspaceId", "warehouse");

CREATE TABLE "WorkspaceApiKey" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "keyPrefix" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL UNIQUE,
  "scopes" JSONB NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastUsedAt" TIMESTAMP(3),
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WorkspaceApiKey_workspaceId_revokedAt_idx" ON "WorkspaceApiKey" ("workspaceId", "revokedAt");

CREATE TABLE "WorkspaceWebhook" (
  "id" TEXT PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "secret" TEXT NOT NULL,
  "events" JSONB NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "WorkspaceWebhook_workspaceId_active_idx" ON "WorkspaceWebhook" ("workspaceId", "active");

CREATE TABLE "WebhookDelivery" (
  "id" TEXT PRIMARY KEY,
  "webhookId" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "signature" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "httpStatus" INTEGER,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "nextRetryAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("webhookId", "eventId")
);
CREATE INDEX "WebhookDelivery_workspaceId_createdAt_idx" ON "WebhookDelivery" ("workspaceId", "createdAt");
