CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE "WarehouseLayout" (
  "warehouse" TEXT PRIMARY KEY, "draft" JSONB NOT NULL, "revision" INTEGER NOT NULL DEFAULT 0,
  "published" JSONB, "version" INTEGER NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "WarehouseLayoutVersion" (
  "warehouse" TEXT NOT NULL REFERENCES "WarehouseLayout" ("warehouse") ON DELETE CASCADE ON UPDATE CASCADE,
  "version" INTEGER NOT NULL, "design" JSONB NOT NULL, "actorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY ("warehouse","version")
);
CREATE TABLE "StoragePosition" (
  "warehouse" TEXT NOT NULL REFERENCES "WarehouseLayout" ("warehouse") ON DELETE RESTRICT ON UPDATE CASCADE,
  "code" TEXT NOT NULL, "published" BOOLEAN NOT NULL DEFAULT true, "details" JSONB NOT NULL,
  PRIMARY KEY ("warehouse","code")
);
CREATE TABLE "WarehouseSpaceHold" (
  "id" TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL, "warehouse" TEXT NOT NULL,
  "start" DATE NOT NULL, "end" DATE NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
  "state" TEXT NOT NULL CHECK ("state" IN ('held','payment_started','payment_failed','confirmed','expired','cancelled')),
  "selection" JSONB NOT NULL, "nudgedAt" TIMESTAMP(3), "bookingKey" TEXT UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CHECK ("end" > "start")
);
CREATE INDEX "WarehouseSpaceHold_state_expiresAt_idx" ON "WarehouseSpaceHold" ("state","expiresAt");
CREATE INDEX "WarehouseSpaceHold_ownerId_warehouse_state_idx" ON "WarehouseSpaceHold" ("ownerId","warehouse","state");
CREATE TABLE "StorageAllocation" (
  "id" TEXT PRIMARY KEY, "warehouse" TEXT NOT NULL, "position" TEXT NOT NULL, "start" DATE NOT NULL, "end" DATE NOT NULL,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('hold','booking','maintenance','reserved')),
  "holdId" TEXT REFERENCES "WarehouseSpaceHold" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "bookingKey" TEXT, "blockKey" TEXT, "ownerId" TEXT, "note" TEXT,
  FOREIGN KEY ("warehouse","position") REFERENCES "StoragePosition" ("warehouse","code") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK ("end" > "start"),
  EXCLUDE USING GIST ("warehouse" WITH =, "position" WITH =, daterange("start","end",'[)') WITH &&)
);
CREATE INDEX "StorageAllocation_warehouse_start_end_idx" ON "StorageAllocation" ("warehouse","start","end");
CREATE INDEX "StorageAllocation_holdId_idx" ON "StorageAllocation" ("holdId");
CREATE INDEX "StorageAllocation_bookingKey_idx" ON "StorageAllocation" ("bookingKey");
CREATE INDEX "StorageAllocation_blockKey_idx" ON "StorageAllocation" ("blockKey");
CREATE TABLE "WarehouseInventory" (
  "id" TEXT PRIMARY KEY, "warehouse" TEXT NOT NULL, "bookingKey" TEXT NOT NULL, "position" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL, "sku" TEXT NOT NULL, "category" TEXT, "title" TEXT NOT NULL, "media" TEXT,
  "received" INTEGER NOT NULL DEFAULT 0, "returned" INTEGER NOT NULL DEFAULT 0,
  "dispatched" INTEGER NOT NULL DEFAULT 0, "damaged" INTEGER NOT NULL DEFAULT 0,
  "reorder" INTEGER NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP(3) NOT NULL,
  UNIQUE ("bookingKey","position","sku"),
  CHECK ("received" >= 0 AND "returned" >= 0 AND "dispatched" >= 0 AND "damaged" >= 0 AND "reorder" >= 0 AND "received"+"returned">="dispatched"+"damaged"),
  FOREIGN KEY ("warehouse","position") REFERENCES "StoragePosition" ("warehouse","code") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "WarehouseInventory_warehouse_ownerId_idx" ON "WarehouseInventory" ("warehouse","ownerId");
