CREATE TABLE "CrmCustomer" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "phone" TEXT NOT NULL UNIQUE,
  "whatsapp" TEXT,
  "company" TEXT,
  "gst" TEXT,
  "customerType" TEXT NOT NULL DEFAULT 'lead',
  "leadStatus" TEXT NOT NULL DEFAULT 'new',
  "assignedTo" TEXT,
  "followUpAt" TIMESTAMP(3),
  "lastContactAt" TIMESTAMP(3),
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CrmCustomer_userId_idx" ON "CrmCustomer"("userId");
CREATE INDEX "CrmCustomer_leadStatus_archived_createdAt_idx" ON "CrmCustomer"("leadStatus","archived","createdAt");

CREATE TABLE "CustomerAddress" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "customerId" TEXT NOT NULL REFERENCES "CrmCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "address" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "pincode" TEXT NOT NULL,
  "isPrimary" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CustomerAddress_customerId_idx" ON "CustomerAddress"("customerId");
CREATE INDEX "CustomerAddress_city_idx" ON "CustomerAddress"("city");

CREATE TABLE "ServiceInterest" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "customerId" TEXT NOT NULL REFERENCES "CrmCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "service" TEXT NOT NULL,
  "productCategory" TEXT,
  "skuCount" INTEGER,
  "warehouseCapacity" TEXT,
  "monthlyOrders" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ServiceInterest_customerId_idx" ON "ServiceInterest"("customerId");
CREATE INDEX "ServiceInterest_service_idx" ON "ServiceInterest"("service");

CREATE TABLE "CrmLead" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reference" TEXT NOT NULL UNIQUE,
  "customerId" TEXT NOT NULL REFERENCES "CrmCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "service" TEXT NOT NULL,
  "productCategory" TEXT,
  "skuCount" INTEGER,
  "warehouseCapacity" TEXT,
  "monthlyOrders" INTEGER,
  "message" TEXT,
  "status" TEXT NOT NULL DEFAULT 'new',
  "assignedTo" TEXT,
  "followUpAt" TIMESTAMP(3),
  "lastContactAt" TIMESTAMP(3),
  "pageUrl" TEXT,
  "trafficSource" TEXT,
  "utmSource" TEXT,
  "utmMedium" TEXT,
  "utmCampaign" TEXT,
  "utmTerm" TEXT,
  "utmContent" TEXT,
  "ipAddress" TEXT,
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CrmLead_customerId_createdAt_idx" ON "CrmLead"("customerId","createdAt");
CREATE INDEX "CrmLead_status_archived_createdAt_idx" ON "CrmLead"("status","archived","createdAt");

CREATE TABLE "ConsentRecord" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "customerId" TEXT NOT NULL REFERENCES "CrmCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "privacyAccepted" BOOLEAN NOT NULL DEFAULT true,
  "marketingConsent" BOOLEAN NOT NULL DEFAULT false,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "pageUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ConsentRecord_customerId_idx" ON "ConsentRecord"("customerId");

CREATE TABLE "CustomerActivity" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "customerId" TEXT REFERENCES "CrmCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "visitorId" TEXT,
  "userId" TEXT,
  "event" TEXT NOT NULL,
  "detail" JSONB,
  "pageUrl" TEXT,
  "actorEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CustomerActivity_customerId_createdAt_idx" ON "CustomerActivity"("customerId","createdAt");
CREATE INDEX "CustomerActivity_visitorId_createdAt_idx" ON "CustomerActivity"("visitorId","createdAt");
CREATE INDEX "CustomerActivity_userId_createdAt_idx" ON "CustomerActivity"("userId","createdAt");

CREATE TABLE "CrmNote" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "customerId" TEXT NOT NULL REFERENCES "CrmCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "leadId" TEXT,
  "kind" TEXT NOT NULL DEFAULT 'note',
  "text" TEXT NOT NULL,
  "authorEmail" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CrmNote_customerId_createdAt_idx" ON "CrmNote"("customerId","createdAt");
