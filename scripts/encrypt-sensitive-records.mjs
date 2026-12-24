import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function isTsxLoaded() {
  return process.execArgv.some((arg) => arg.includes('tsx'));
}

function isUniqueConstraintError(err) {
  return Boolean(
    err &&
      typeof err === 'object' &&
      ('code' in err ? err.code === 'P2002' : false),
  );
}

/**
 * Idempotently encrypts all legacy plaintext PII & secret columns across PostgreSQL tables
 * and sensitive Entry records using AES-256-GCM + deterministic HMAC-SHA256 blind indexes.
 *
 * Safe to re-run repeatedly: already-encrypted rows under the active key version with
 * populated blind indexes are skipped without double-encryption.
 * Pass `{ rotate: true }` (or CLI `--rotate`) after rotating APP_ENCRYPTION_KEY to re-encrypt
 * older key versions (`v1` -> `v2`) and refresh blind indexes.
 */
export async function runEncryptionBackfill(options = {}) {
  const batchSize = Math.max(10, Math.min(500, Number(options.batchSize ?? 100) || 100));
  const rotate = Boolean(options.rotate);
  const dryRun = Boolean(options.dryRun);

  const { db } = await import('../backend/db/db');
  const {
    blindIndex,
    decryptField,
    encryptField,
    encryptJsonField,
    getActiveEncryptionVersion,
    getCiphertextVersion,
    isEncrypted,
    isEncryptedJsonEnvelope,
  } = await import('../backend/db/crypto');
  const { encryptEntrySensitiveData } = await import('../backend/db/pii');
  const { logger } = await import('../backend/ops/logger');

  const activeVersion = getActiveEncryptionVersion();
  const needsEncrypt = (val) => {
    if (typeof val !== 'string' || val.trim().length === 0) return false;
    if (!isEncrypted(val)) return true;
    return rotate && getCiphertextVersion(val) !== activeVersion;
  };
  const needsJsonEncrypt = (val) => {
    if (val === null || val === undefined) return false;
    if (!isEncryptedJsonEnvelope(val)) return true;
    return rotate && getCiphertextVersion(val._enc) !== activeVersion;
  };

  const tables = {};
  const initStat = (name) => {
    tables[name] = { scanned: 0, updated: 0, skipped: 0, duplicateIndexWarnings: 0 };
    return tables[name];
  };

  async function processCursor(tableName, fetchPage, handleRow) {
    const stat = initStat(tableName);
    let cursorId = undefined;
    for (;;) {
      const rows = await fetchPage(cursorId, batchSize);
      if (!rows.length) break;
      for (const row of rows) {
        stat.scanned += 1;
        try {
          const changed = await handleRow(row);
          if (changed) stat.updated += 1;
          else stat.skipped += 1;
        } catch (err) {
          if (isUniqueConstraintError(err)) {
            stat.duplicateIndexWarnings += 1;
            logger.warn('encrypt_backfill.duplicate_blind_index', {
              table: tableName,
              recordId: row.id,
              reason: 'Duplicate normalized blind index detected; preserved ciphertext update without overwriting unique hash.',
            });
          } else {
            throw err;
          }
        }
      }
      cursorId = rows[rows.length - 1].id;
      if (rows.length < batchSize) break;
    }
  }

  // 1. User.phone + phoneHash
  await processCursor(
    'User',
    (cursorId, take) =>
      db.user.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, phone: true, phoneHash: true },
      }),
    async (row) => {
      if (!row.phone || !row.phone.trim()) return false;
      const aad = `User:phone:${row.id}`;
      const plain = decryptField(row.phone, { aad });
      if (!plain || !plain.trim()) return false;
      const expectedHash = blindIndex(plain, 'phone');
      const phoneNeeds = needsEncrypt(row.phone);
      const hashNeeds = Boolean(expectedHash && row.phoneHash !== expectedHash);
      if (!phoneNeeds && !hashNeeds) return false;

      const encPhone = phoneNeeds ? encryptField(plain, { aad, forceReencrypt: rotate }) : row.phone;
      if (!dryRun) {
        try {
          await db.user.update({
            where: { id: row.id },
            data: {
              ...(phoneNeeds ? { phone: encPhone } : {}),
              ...(hashNeeds ? { phoneHash: expectedHash } : {}),
            },
          });
        } catch (err) {
          if (isUniqueConstraintError(err) && phoneNeeds) {
            await db.user.update({ where: { id: row.id }, data: { phone: encPhone } });
            throw err;
          }
          throw err;
        }
      }
      return true;
    },
  );

  // 2. SellerProfile (gstin, pan, registeredAddress, bankAccountNumber, bankIfsc, razorpayAccountId + hashes)
  await processCursor(
    'SellerProfile',
    (cursorId, take) =>
      db.sellerProfile.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          gstin: true,
          gstinHash: true,
          pan: true,
          panHash: true,
          registeredAddress: true,
          bankAccountNumber: true,
          bankAccountLast4: true,
          bankIfsc: true,
          razorpayAccountId: true,
        },
      }),
    async (row) => {
      const data = {};
      if (row.gstin && row.gstin.trim()) {
        const aad = `SellerProfile:gstin:${row.id}`;
        const plain = decryptField(row.gstin, { aad });
        const expectedHash = blindIndex(plain, 'gstin');
        if (needsEncrypt(row.gstin)) {
          data.gstin = encryptField(plain.trim().toUpperCase(), { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.gstinHash !== expectedHash) {
          data.gstinHash = expectedHash;
        }
      }
      if (row.pan && row.pan.trim()) {
        const aad = `SellerProfile:pan:${row.id}`;
        const plain = decryptField(row.pan, { aad });
        const expectedHash = blindIndex(plain, 'pan');
        if (needsEncrypt(row.pan)) {
          data.pan = encryptField(plain.trim().toUpperCase(), { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.panHash !== expectedHash) {
          data.panHash = expectedHash;
        }
      }
      if (needsEncrypt(row.registeredAddress)) {
        const aad = `SellerProfile:registeredAddress:${row.id}`;
        const plain = decryptField(row.registeredAddress, { aad });
        data.registeredAddress = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (row.bankAccountNumber && row.bankAccountNumber.trim()) {
        const aad = `SellerProfile:bankAccountNumber:${row.id}`;
        const plain = decryptField(row.bankAccountNumber, { aad });
        if (plain && plain.trim()) {
          const clean = plain.trim();
          const last4 = clean.slice(-4);
          if (needsEncrypt(row.bankAccountNumber)) {
            data.bankAccountNumber = encryptField(clean, { aad, forceReencrypt: rotate });
          }
          if (row.bankAccountLast4 !== last4) {
            data.bankAccountLast4 = last4;
          }
        }
      }
      if (needsEncrypt(row.bankIfsc)) {
        const aad = `SellerProfile:bankIfsc:${row.id}`;
        const plain = decryptField(row.bankIfsc, { aad });
        if (plain && plain.trim()) {
          data.bankIfsc = encryptField(plain.trim().toUpperCase(), { aad, forceReencrypt: rotate });
        }
      }
      if (needsEncrypt(row.razorpayAccountId)) {
        const aad = `SellerProfile:razorpayAccountId:${row.id}`;
        const plain = decryptField(row.razorpayAccountId, { aad });
        if (plain && plain.trim()) {
          data.razorpayAccountId = encryptField(plain.trim(), { aad, forceReencrypt: rotate });
        }
      }
      if (Object.keys(data).length === 0) return false;
      if (!dryRun) {
        await db.sellerProfile.update({ where: { id: row.id }, data });
      }
      return true;
    },
  );

  // 3. CrmCustomer (email, phone, whatsapp, gst + emailHash, phoneHash, gstHash)
  await processCursor(
    'CrmCustomer',
    (cursorId, take) =>
      db.crmCustomer.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          email: true,
          emailHash: true,
          phone: true,
          phoneHash: true,
          whatsapp: true,
          gst: true,
          gstHash: true,
        },
      }),
    async (row) => {
      const cipherData = {};
      const hashData = {};

      if (row.email && row.email.trim()) {
        const aad = `CrmCustomer:email:${row.id}`;
        const plain = decryptField(row.email, { aad }).trim().toLowerCase();
        const expectedHash = blindIndex(plain, 'email');
        if (needsEncrypt(row.email)) {
          cipherData.email = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.emailHash !== expectedHash) {
          hashData.emailHash = expectedHash;
        }
      }
      if (row.phone && row.phone.trim()) {
        const aad = `CrmCustomer:phone:${row.id}`;
        const plain = decryptField(row.phone, { aad }).trim();
        const expectedHash = blindIndex(plain, 'phone');
        if (needsEncrypt(row.phone)) {
          cipherData.phone = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.phoneHash !== expectedHash) {
          hashData.phoneHash = expectedHash;
        }
      }
      if (needsEncrypt(row.whatsapp)) {
        const aad = `CrmCustomer:whatsapp:${row.id}`;
        const plain = decryptField(row.whatsapp, { aad }).trim();
        cipherData.whatsapp = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (row.gst && row.gst.trim()) {
        const aad = `CrmCustomer:gst:${row.id}`;
        const plain = decryptField(row.gst, { aad }).trim().toUpperCase();
        const expectedHash = blindIndex(plain, 'gstin');
        if (needsEncrypt(row.gst)) {
          cipherData.gst = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.gstHash !== expectedHash) {
          hashData.gstHash = expectedHash;
        }
      }

      const combined = { ...cipherData, ...hashData };
      if (Object.keys(combined).length === 0) return false;
      if (!dryRun) {
        try {
          await db.crmCustomer.update({ where: { id: row.id }, data: combined });
        } catch (err) {
          if (isUniqueConstraintError(err) && Object.keys(cipherData).length > 0) {
            await db.crmCustomer.update({ where: { id: row.id }, data: cipherData });
            throw err;
          }
          throw err;
        }
      }
      return true;
    },
  );

  // 4. CustomerAddress (address, pincode)
  await processCursor(
    'CustomerAddress',
    (cursorId, take) =>
      db.customerAddress.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, address: true, pincode: true },
      }),
    async (row) => {
      const data = {};
      if (needsEncrypt(row.address)) {
        const aad = `CustomerAddress:address:${row.id}`;
        const plain = decryptField(row.address, { aad });
        data.address = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (needsEncrypt(row.pincode)) {
        const aad = `CustomerAddress:pincode:${row.id}`;
        const plain = decryptField(row.pincode, { aad });
        data.pincode = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (Object.keys(data).length === 0) return false;
      if (!dryRun) {
        await db.customerAddress.update({ where: { id: row.id }, data });
      }
      return true;
    },
  );

  // 5. Order (customerEmail, customerPhone, billingGstin, shippingAddressJson + hashes)
  await processCursor(
    'Order',
    (cursorId, take) =>
      db.order.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          customerEmail: true,
          customerEmailHash: true,
          customerPhone: true,
          customerPhoneHash: true,
          billingGstin: true,
          shippingAddressJson: true,
        },
      }),
    async (row) => {
      const data = {};
      if (row.customerEmail && row.customerEmail.trim()) {
        const aad = `Order:customerEmail:${row.id}`;
        const plain = decryptField(row.customerEmail, { aad }).trim().toLowerCase();
        const expectedHash = blindIndex(plain, 'email');
        if (needsEncrypt(row.customerEmail)) {
          data.customerEmail = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.customerEmailHash !== expectedHash) {
          data.customerEmailHash = expectedHash;
        }
      }
      if (row.customerPhone && row.customerPhone.trim()) {
        const aad = `Order:customerPhone:${row.id}`;
        const plain = decryptField(row.customerPhone, { aad }).trim();
        const expectedHash = blindIndex(plain, 'phone');
        if (needsEncrypt(row.customerPhone)) {
          data.customerPhone = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.customerPhoneHash !== expectedHash) {
          data.customerPhoneHash = expectedHash;
        }
      }
      if (needsEncrypt(row.billingGstin)) {
        const aad = `Order:billingGstin:${row.id}`;
        const plain = decryptField(row.billingGstin, { aad }).trim().toUpperCase();
        data.billingGstin = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (needsJsonEncrypt(row.shippingAddressJson)) {
        const aad = `Order:shippingAddressJson:${row.id}`;
        data.shippingAddressJson = encryptJsonField(row.shippingAddressJson, {
          aad,
          forceReencrypt: rotate,
        });
      }
      if (Object.keys(data).length === 0) return false;
      if (!dryRun) {
        await db.order.update({ where: { id: row.id }, data });
      }
      return true;
    },
  );

  // 6. WarehouseBooking (customerName, customerEmail, customerPhone, gstin, receivingAddress + hashes)
  await processCursor(
    'WarehouseBooking',
    (cursorId, take) =>
      db.warehouseBooking.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          customerName: true,
          customerEmail: true,
          customerEmailHash: true,
          customerPhone: true,
          customerPhoneHash: true,
          gstin: true,
          receivingAddress: true,
        },
      }),
    async (row) => {
      const data = {};
      if (needsEncrypt(row.customerName)) {
        const aad = `WarehouseBooking:customerName:${row.id}`;
        const plain = decryptField(row.customerName, { aad }).trim();
        data.customerName = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (row.customerEmail && row.customerEmail.trim()) {
        const aad = `WarehouseBooking:customerEmail:${row.id}`;
        const plain = decryptField(row.customerEmail, { aad }).trim().toLowerCase();
        const expectedHash = blindIndex(plain, 'email');
        if (needsEncrypt(row.customerEmail)) {
          data.customerEmail = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.customerEmailHash !== expectedHash) {
          data.customerEmailHash = expectedHash;
        }
      }
      if (row.customerPhone && row.customerPhone.trim()) {
        const aad = `WarehouseBooking:customerPhone:${row.id}`;
        const plain = decryptField(row.customerPhone, { aad }).trim();
        const expectedHash = blindIndex(plain, 'phone');
        if (needsEncrypt(row.customerPhone)) {
          data.customerPhone = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.customerPhoneHash !== expectedHash) {
          data.customerPhoneHash = expectedHash;
        }
      }
      if (needsEncrypt(row.gstin)) {
        const aad = `WarehouseBooking:gstin:${row.id}`;
        const plain = decryptField(row.gstin, { aad }).trim().toUpperCase();
        data.gstin = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (needsEncrypt(row.receivingAddress)) {
        const aad = `WarehouseBooking:receivingAddress:${row.id}`;
        const plain = decryptField(row.receivingAddress, { aad }).trim();
        data.receivingAddress = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (Object.keys(data).length === 0) return false;
      if (!dryRun) {
        await db.warehouseBooking.update({ where: { id: row.id }, data });
      }
      return true;
    },
  );

  // 7. Workspace (gstin, billingEmail)
  await processCursor(
    'Workspace',
    (cursorId, take) =>
      db.workspace.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, gstin: true, billingEmail: true },
      }),
    async (row) => {
      const data = {};
      if (needsEncrypt(row.gstin)) {
        const aad = `Workspace:gstin:${row.id}`;
        const plain = decryptField(row.gstin, { aad }).trim().toUpperCase();
        data.gstin = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (needsEncrypt(row.billingEmail)) {
        const aad = `Workspace:billingEmail:${row.id}`;
        const plain = decryptField(row.billingEmail, { aad }).trim().toLowerCase();
        data.billingEmail = encryptField(plain, { aad, forceReencrypt: rotate });
      }
      if (Object.keys(data).length === 0) return false;
      if (!dryRun) {
        await db.workspace.update({ where: { id: row.id }, data });
      }
      return true;
    },
  );

  // 8. WorkspaceSubscription (mandateRef)
  await processCursor(
    'WorkspaceSubscription',
    (cursorId, take) =>
      db.workspaceSubscription.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, mandateRef: true },
      }),
    async (row) => {
      if (!needsEncrypt(row.mandateRef)) return false;
      const aad = `WorkspaceSubscription:mandateRef:${row.id}`;
      const plain = decryptField(row.mandateRef, { aad }).trim();
      const enc = encryptField(plain, { aad, forceReencrypt: rotate });
      if (!dryRun) {
        await db.workspaceSubscription.update({ where: { id: row.id }, data: { mandateRef: enc } });
      }
      return true;
    },
  );

  // 9. WorkspaceWebhook (secret)
  await processCursor(
    'WorkspaceWebhook',
    (cursorId, take) =>
      db.workspaceWebhook.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, secret: true },
      }),
    async (row) => {
      if (!needsEncrypt(row.secret)) return false;
      const aad = `WorkspaceWebhook:secret:${row.id}`;
      const plain = decryptField(row.secret, { aad });
      const enc = encryptField(plain, { aad, forceReencrypt: rotate });
      if (!dryRun) {
        await db.workspaceWebhook.update({ where: { id: row.id }, data: { secret: enc } });
      }
      return true;
    },
  );

  // 10. Sensitive Entry records (profile, booking, order, lead)
  await processCursor(
    'Entry',
    (cursorId, take) =>
      db.entry.findMany({
        where: { kind: { in: ['profile', 'booking', 'order', 'lead'] } },
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, kind: true, key: true, data: true },
      }),
    async (row) => {
      if (!row.data || typeof row.data !== 'object' || Array.isArray(row.data)) return false;
      const before = row.data;
      const after = encryptEntrySensitiveData(row.kind, row.key, before, { forceReencrypt: rotate });
      const changed = Object.keys(after).some((k) => after[k] !== before[k]);
      if (!changed) return false;
      if (!dryRun) {
        await db.entry.update({
          where: { id: row.id },
          data: { data: JSON.parse(JSON.stringify(after)) },
        });
      }
      return true;
    },
  );

  // 10. Employee (phone + phoneHash, email + emailHash)
  await processCursor(
    'Employee',
    (cursorId, take) =>
      db.employee.findMany({
        take,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        orderBy: { id: 'asc' },
        select: { id: true, phone: true, phoneHash: true, email: true, emailHash: true },
      }),
    async (row) => {
      const cipherData = {};
      const hashData = {};

      if (row.phone && row.phone.trim()) {
        const aad = `Employee:phone:${row.id}`;
        const plain = decryptField(row.phone, { aad }).trim();
        const expectedHash = blindIndex(plain, 'phone');
        if (needsEncrypt(row.phone)) {
          cipherData.phone = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.phoneHash !== expectedHash) {
          hashData.phoneHash = expectedHash;
        }
      }

      if (row.email && row.email.trim()) {
        const aad = `Employee:email:${row.id}`;
        const plain = decryptField(row.email, { aad }).trim().toLowerCase();
        const expectedHash = blindIndex(plain, 'email');
        if (needsEncrypt(row.email)) {
          cipherData.email = encryptField(plain, { aad, forceReencrypt: rotate });
        }
        if (expectedHash && row.emailHash !== expectedHash) {
          hashData.emailHash = expectedHash;
        }
      }

      if (Object.keys(cipherData).length === 0 && Object.keys(hashData).length === 0) return false;
      if (!dryRun) {
        try {
          await db.employee.update({
            where: { id: row.id },
            data: { ...cipherData, ...hashData },
          });
        } catch (err) {
          if (isUniqueConstraintError(err) && Object.keys(cipherData).length > 0) {
            await db.employee.update({ where: { id: row.id }, data: cipherData });
            throw err;
          }
          throw err;
        }
      }
      return true;
    },
  );

  let totalScanned = 0;
  let totalUpdated = 0;
  let totalSkipped = 0;
  let totalDuplicateWarnings = 0;
  for (const s of Object.values(tables)) {
    totalScanned += s.scanned;
    totalUpdated += s.updated;
    totalSkipped += s.skipped;
    totalDuplicateWarnings += s.duplicateIndexWarnings;
  }

  return {
    activeVersion,
    rotate,
    dryRun,
    totalScanned,
    totalUpdated,
    totalSkipped,
    totalDuplicateWarnings,
    tables,
  };
}

async function main() {
  if (!isTsxLoaded()) {
    execFileSync(
      process.execPath,
      ['--env-file-if-exists=.env', '--import', 'tsx', process.argv[1], ...process.argv.slice(2)],
      { stdio: 'inherit' },
    );
    return;
  }

  const args = new Set(process.argv.slice(2));
  const rotate = args.has('--rotate');
  const dryRun = args.has('--dry-run');
  const { db } = await import('../backend/db/db');
  try {
    const summary = await runEncryptionBackfill({ rotate, dryRun });
    console.log(JSON.stringify({ ok: true, summary }, null, 2));
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }),
    );
    process.exit(1);
  });
}
