-- Strictly additive blind-index columns & indexes for AES-256-GCM field-level encryption at rest.
-- Preserves StorageAllocation_warehouse_position_daterange_excl and all existing tables/constraints intact.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneHash" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_phoneHash_key" ON "User"("phoneHash");

ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "gstinHash" TEXT;
ALTER TABLE "SellerProfile" ADD COLUMN IF NOT EXISTS "panHash" TEXT;
CREATE INDEX IF NOT EXISTS "SellerProfile_gstinHash_idx" ON "SellerProfile"("gstinHash");
CREATE INDEX IF NOT EXISTS "SellerProfile_panHash_idx" ON "SellerProfile"("panHash");

ALTER TABLE "CrmCustomer" ADD COLUMN IF NOT EXISTS "emailHash" TEXT;
ALTER TABLE "CrmCustomer" ADD COLUMN IF NOT EXISTS "phoneHash" TEXT;
ALTER TABLE "CrmCustomer" ADD COLUMN IF NOT EXISTS "gstHash" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "CrmCustomer_emailHash_key" ON "CrmCustomer"("emailHash");
CREATE UNIQUE INDEX IF NOT EXISTS "CrmCustomer_phoneHash_key" ON "CrmCustomer"("phoneHash");
CREATE INDEX IF NOT EXISTS "CrmCustomer_gstHash_idx" ON "CrmCustomer"("gstHash");

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "customerEmailHash" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "customerPhoneHash" TEXT;
CREATE INDEX IF NOT EXISTS "Order_customerEmailHash_idx" ON "Order"("customerEmailHash");
CREATE INDEX IF NOT EXISTS "Order_customerPhoneHash_idx" ON "Order"("customerPhoneHash");

ALTER TABLE "WarehouseBooking" ADD COLUMN IF NOT EXISTS "customerEmailHash" TEXT;
ALTER TABLE "WarehouseBooking" ADD COLUMN IF NOT EXISTS "customerPhoneHash" TEXT;
CREATE INDEX IF NOT EXISTS "WarehouseBooking_customerEmailHash_idx" ON "WarehouseBooking"("customerEmailHash");
CREATE INDEX IF NOT EXISTS "WarehouseBooking_customerPhoneHash_idx" ON "WarehouseBooking"("customerPhoneHash");
