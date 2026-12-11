import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function isTsxLoaded() {
  return process.execArgv.some((arg) => arg.includes('tsx'));
}

export async function runNormalizedBackfill() {
  const { db } = await import('../lib/db');
  const {
    syncOrderRecord,
    syncPaymentTransactionRecord,
    syncWarehouseBookingRecord,
    writeAuditLog,
  } = await import('../lib/normalized-commerce');

  const summary = {
    ordersUpserted: 0,
    bookingsUpserted: 0,
    paymentsUpserted: 0,
    auditLogsInserted: 0,
    auditLogsSkippedExisting: 0,
    allocationsLinked: 0,
  };

  const [orders, bookings, payments, audits] = await Promise.all([
    db.entry.findMany({ where: { kind: 'order' }, orderBy: { createdAt: 'asc' } }),
    db.entry.findMany({ where: { kind: 'booking' }, orderBy: { createdAt: 'asc' } }),
    db.entry.findMany({ where: { kind: 'payment' }, orderBy: { createdAt: 'asc' } }),
    db.entry.findMany({ where: { kind: 'audit' }, orderBy: { createdAt: 'asc' } }),
  ]);

  for (const row of orders) {
    const data = row.data && typeof row.data === 'object' ? row.data : {};
    const payload = {
      ...data,
      key: row.key,
      kind: row.kind,
      ownerId: row.ownerId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
    await syncOrderRecord(db, payload);
    summary.ordersUpserted += 1;
  }

  for (const row of bookings) {
    const data = row.data && typeof row.data === 'object' ? row.data : {};
    const payload = {
      ...data,
      key: row.key,
      kind: row.kind,
      ownerId: row.ownerId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
    const wb = await syncWarehouseBookingRecord(db, payload);
    const linked = await db.storageAllocation.updateMany({
      where: { bookingKey: row.key, bookingId: null },
      data: { bookingId: wb.id },
    });
    summary.allocationsLinked += linked.count;
    summary.bookingsUpserted += 1;
  }

  for (const row of payments) {
    const d = row.data && typeof row.data === 'object' ? row.data : {};
    const reference = String(d.reference ?? '');
    const isBooking = reference.startsWith('ZB-');
    const rzpPayId = d.razorpayPaymentId ? String(d.razorpayPaymentId) : row.key;
    const rzpOrderId = d.razorpayOrderId ? String(d.razorpayOrderId) : null;
    await syncPaymentTransactionRecord(db, {
      idempotencyKey: `legacy-payment:${row.key}`,
      type: isBooking ? 'WAREHOUSE_BOOKING' : 'PRODUCT_ORDER',
      orderNumber: !isBooking && reference ? reference : null,
      bookingKey: isBooking && reference ? reference : null,
      userId: row.ownerId,
      provider: d.method === 'sandbox' ? 'SANDBOX_DEV' : 'RAZORPAY',
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: rzpPayId,
      receiptNumber: d.receipt ? String(d.receipt) : null,
      amountPaise: Math.round(Number(d.amount ?? 0)),
      refundedPaise: Math.round(Number(d.refunded ?? 0)),
      status: String(d.status ?? '').toLowerCase() === 'refunded' ? 'REFUNDED' : 'CAPTURED',
      signatureVerifiedAt: d.paidAt ? new Date(String(d.paidAt)) : row.createdAt,
      method: d.method ? String(d.method) : null,
      rawMetaJson: d,
    });
    summary.paymentsUpserted += 1;
  }

  const existingBackfillMarkers = new Set(
    (
      await db.auditLog.findMany({
        where: { requestId: { startsWith: 'backfill:' } },
        select: { requestId: true },
      })
    ).map((r) => r.requestId),
  );

  for (const row of audits) {
    const marker = `backfill:${row.key}`;
    if (existingBackfillMarkers.has(marker)) {
      summary.auditLogsSkippedExisting += 1;
      continue;
    }
    const d = row.data && typeof row.data === 'object' ? row.data : {};
    await writeAuditLog(db, {
      actorUserId: d.actorId ? String(d.actorId) : row.ownerId,
      actorEmail: d.actor ? String(d.actor) : null,
      action: String(d.action ?? 'legacy_audit').toUpperCase().replace(/[^A-Z0-9]+/g, '_'),
      entityType: String(d.target ?? 'system'),
      entityId: String(d.reference ?? row.key),
      beforeJson: d.before ?? undefined,
      afterJson: d.after ?? d,
      requestId: marker,
      createdAt: row.createdAt,
    });
    summary.auditLogsInserted += 1;
  }

  return summary;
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

  const { db } = await import('../lib/db');
  try {
    const summary = await runNormalizedBackfill();
    console.log(JSON.stringify({ ok: true, summary }, null, 2));
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    process.exit(1);
  });
}
