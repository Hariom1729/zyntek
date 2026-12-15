import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { Problem } from '@backend/auth/auth';
import { db, list, type RecordData, type Row, type Store } from '@backend/db/db';
import { redactSensitive } from '@backend/ops/logger';
import {
  crmCustomerLookupWhere,
  decryptOrderPii,
  decryptWarehouseBookingPii,
  encryptOrderPiiFields,
  encryptWarehouseBookingPiiFields,
} from '@backend/db/pii';

const toInt = (val: unknown): number => {
  const n = Math.round(Number(val ?? 0));
  return Number.isSafeInteger(n) ? n : 0;
};

const toJsonValue = (val: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(val ?? null)) as Prisma.InputJsonValue;

function safeDate(val: unknown, fallback = new Date()): Date {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val === 'string' && val.trim()) {
    const parsed = new Date(val.trim());
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

export function normalizeOrderStatus(raw?: string | null): string {
  const s = String(raw ?? 'pending').trim().toUpperCase();
  if (['PENDING_PAYMENT', 'CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'].includes(s)) {
    return s;
  }
  if (s === 'PENDING' || s === 'PAYMENT_STARTED') return 'PENDING_PAYMENT';
  if (s === 'PAID' || s === 'RESOLUTION') return 'CONFIRMED';
  if (s === 'COMPLETED') return 'DELIVERED';
  if (s === 'EXPIRED' || s === 'FAILED' || s === 'PAYMENT_FAILED') return 'CANCELLED';
  return 'PENDING_PAYMENT';
}

export function legacyOrderStatus(norm?: string | null): string {
  const s = String(norm ?? 'PENDING_PAYMENT').trim().toUpperCase();
  switch (s) {
    case 'CONFIRMED':
      return 'paid';
    case 'PACKED':
      return 'packed';
    case 'SHIPPED':
      return 'shipped';
    case 'DELIVERED':
      return 'completed';
    case 'CANCELLED':
      return 'cancelled';
    case 'REFUNDED':
      return 'refunded';
    default:
      return 'pending';
  }
}

export function normalizeBookingStatus(raw?: string | null): string {
  const s = String(raw ?? 'pending').trim().toUpperCase();
  if (['PENDING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'REFUNDED'].includes(s)) {
    return s;
  }
  if (s === 'PENDING' || s === 'PAYMENT_STARTED') return 'PENDING_PAYMENT';
  if (s === 'CONFIRMED' || s === 'RESCHEDULED' || s === 'RESOLUTION') return 'CONFIRMED';
  if (s === 'EXPIRED' || s === 'FAILED' || s === 'PAYMENT_FAILED') return 'CANCELLED';
  return 'PENDING_PAYMENT';
}

export function legacyBookingStatus(norm?: string | null): string {
  const s = String(norm ?? 'PENDING_PAYMENT').trim().toUpperCase();
  switch (s) {
    case 'CONFIRMED':
      return 'confirmed';
    case 'ACTIVE':
      return 'active';
    case 'COMPLETED':
      return 'completed';
    case 'CANCELLED':
      return 'cancelled';
    case 'REFUNDED':
      return 'refunded';
    default:
      return 'pending';
  }
}

async function resolveUserAndCrm(
  client: Store,
  ownerId?: string | null,
  email?: string | null,
): Promise<{ userId: string | null; crmCustomerId: string | null }> {
  let userId: string | null = null;
  if (ownerId) {
    const u = await client.user.findUnique({ where: { id: ownerId }, select: { id: true } });
    if (u) userId = u.id;
  }
  const cleanEmail = email?.trim().toLowerCase() || null;
  let crmCustomerId: string | null = null;
  if (userId || cleanEmail) {
    const crm = await client.crmCustomer.findFirst({
      where: crmCustomerLookupWhere({ userId, email: cleanEmail }),
      select: { id: true },
    });
    if (crm) crmCustomerId = crm.id;
  }
  return { userId, crmCustomerId };
}

export async function syncOrderRecord(client: Store, row: Row, invoiceSnapshot?: unknown) {
  const orderNumber = String(row.key);
  const [{ userId, crmCustomerId }, existingOrder] = await Promise.all([
    resolveUserAndCrm(
      client,
      row.ownerId,
      typeof row.email === 'string' ? row.email : null,
    ),
    client.order.findUnique({
      where: { orderNumber },
      select: { id: true, pricingLockedAt: true, invoiceSnapshotJson: true },
    }),
  ]);
  const subtotalPaise = toInt(row.subtotal ?? row.amount ?? row.total);
  const discountPaise = toInt(row.discount);
  const gstPaise = toInt(row.tax);
  const shippingPaise = toInt(row.shipping);
  const totalPaise = toInt(row.total ?? row.amount);
  const effectiveGstRateBps =
    row.effectiveTaxRateBps != null && Number.isFinite(Number(row.effectiveTaxRateBps))
      ? toInt(row.effectiveTaxRateBps)
      : row.effectiveTaxRatePct != null && Number.isFinite(Number(row.effectiveTaxRatePct))
        ? Math.round(Number(row.effectiveTaxRatePct) * 100)
        : null;
  const status = normalizeOrderStatus(String(row.status ?? 'pending'));
  const isLocked = Boolean(existingOrder?.pricingLockedAt);
  const shouldLockNow =
    !isLocked &&
    Boolean(invoiceSnapshot || row.paidAt || ['CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'REFUNDED'].includes(status));
  const lockDate = shouldLockNow ? safeDate(row.paidAt) : undefined;
  const shippingAddr =
    row.address !== undefined && row.address !== null
      ? toJsonValue(typeof row.address === 'string' ? { address: row.address } : row.address)
      : undefined;

  const orderId = existingOrder?.id ?? randomUUID();
  const encOrderPii = encryptOrderPiiFields(orderId, {
    customerEmail: row.email ? String(row.email).trim().toLowerCase() : null,
    customerPhone: row.phone ? String(row.phone).trim() : null,
    billingGstin: row.gst ? String(row.gst) : null,
    shippingAddressJson: shippingAddr,
  });

  const order = await client.order.upsert({
    where: { orderNumber },
    create: {
      id: orderId,
      orderNumber,
      userId,
      crmCustomerId,
      status,
      subtotalPaise,
      discountPaise,
      gstPaise,
      shippingPaise,
      totalPaise,
      effectiveGstRateBps,
      ...(invoiceSnapshot !== undefined ? { invoiceSnapshotJson: toJsonValue(invoiceSnapshot) } : {}),
      ...(lockDate ? { pricingLockedAt: lockDate } : {}),
      currency: 'INR',
      couponCode: row.coupon ? String(row.coupon) : null,
      ...(encOrderPii.shippingAddressJson !== undefined ? { shippingAddressJson: encOrderPii.shippingAddressJson } : {}),
      billingGstin: encOrderPii.billingGstin,
      customerEmail: encOrderPii.customerEmail,
      customerEmailHash: encOrderPii.customerEmailHash,
      customerPhone: encOrderPii.customerPhone,
      customerPhoneHash: encOrderPii.customerPhoneHash,
      receiptNumber: row.receipt ? String(row.receipt) : null,
      carrier: row.carrier ? String(row.carrier) : null,
      trackingCode: row.tracking ? String(row.tracking) : null,
      createdAt: safeDate(row.createdAt),
    },
    update: {
      ...(userId ? { userId } : {}),
      ...(crmCustomerId ? { crmCustomerId } : {}),
      status,
      // Write-once pricing immutability: never mutate financial totals or frozen invoice snapshot once locked.
      ...(!isLocked
        ? {
            subtotalPaise,
            discountPaise,
            gstPaise,
            shippingPaise,
            totalPaise,
            ...(effectiveGstRateBps !== null ? { effectiveGstRateBps } : {}),
            ...(invoiceSnapshot !== undefined ? { invoiceSnapshotJson: toJsonValue(invoiceSnapshot) } : {}),
            ...(lockDate ? { pricingLockedAt: lockDate } : {}),
            couponCode: row.coupon ? String(row.coupon) : null,
          }
        : !existingOrder?.invoiceSnapshotJson && invoiceSnapshot !== undefined
          ? { invoiceSnapshotJson: toJsonValue(invoiceSnapshot) }
          : {}),
      ...(encOrderPii.shippingAddressJson !== undefined ? { shippingAddressJson: encOrderPii.shippingAddressJson } : {}),
      billingGstin: encOrderPii.billingGstin,
      customerEmail: encOrderPii.customerEmail,
      customerEmailHash: encOrderPii.customerEmailHash,
      customerPhone: encOrderPii.customerPhone,
      customerPhoneHash: encOrderPii.customerPhoneHash,
      receiptNumber: row.receipt ? String(row.receipt) : null,
      carrier: row.carrier ? String(row.carrier) : null,
      trackingCode: row.tracking ? String(row.tracking) : null,
    },
  });

  const rawItems = Array.isArray(row.items) ? (row.items as RecordData[]) : [];
  if (rawItems.length > 0 && !isLocked) {
    await client.orderItem.deleteMany({ where: { orderId: order.id } });
    await client.orderItem.createMany({
      data: rawItems.map((item) => {
        const qty = Math.max(1, toInt(item.quantity || 1));
        const unitPricePaise = toInt(item.unitPrice ?? item.price);
        const lineTotalPaise = toInt(item.amount ?? unitPricePaise * qty);
        return {
          orderId: order.id,
          productSlug: String(item.product ?? item.productSlug ?? item.sku ?? 'item'),
          sku: item.sku ? String(item.sku) : null,
          title: String(item.title ?? item.product ?? 'ZYNTEK Item'),
          variantLabel: item.variant ? String(item.variant) : null,
          quantity: qty,
          unitPricePaise,
          gstRateBps: Math.round(Number(item.tax ?? 0) * 100),
          lineTotalPaise,
          sellerUserId: item.sellerUserId ? String(item.sellerUserId) : null,
          commissionRateBps: toInt(item.commissionRateBps),
          commissionPaise: toInt(item.commissionPaise),
          commissionGstPaise: toInt(item.commissionGstPaise),
          tcsPaise: toInt(item.tcsPaise),
          sellerNetPaise: toInt(item.sellerNetPaise),
        };
      }),
    });
  }
  if (status === 'DELIVERED') {
    const effectiveDelivered = (await client.order.findUnique({ where: { id: order.id }, select: { deliveredAt: true } }))?.deliveredAt;
    const deliveredStamp = effectiveDelivered ?? safeDate(row.updatedAt);
    if (!effectiveDelivered) {
      await client.order.update({ where: { id: order.id }, data: { deliveredAt: deliveredStamp } });
    }
    const pendingRows = await client.sellerPayoutLedger.findMany({
      where: { orderId: order.id, entryType: 'ORDER_CREDIT', status: 'PENDING_HOLD', eligibleAt: null },
      select: { id: true, holdDays: true },
    });
    for (const pr of pendingRows) {
      await client.sellerPayoutLedger.update({
        where: { id: pr.id },
        data: { eligibleAt: new Date(deliveredStamp.getTime() + Math.max(0, pr.holdDays) * 86_400_000) },
      });
    }
  }
  return order;
}

export async function syncWarehouseBookingRecord(client: Store, row: Row, invoiceSnapshot?: unknown) {
  const bookingKey = String(row.key);
  const warehouseKey = String(row.facility ?? row.warehouse ?? 'unknown');
  const [{ userId, crmCustomerId }, layoutRow, existingBooking] = await Promise.all([
    resolveUserAndCrm(
      client,
      row.ownerId,
      typeof row.email === 'string' ? row.email : null,
    ),
    client.warehouseLayout.findUnique({
      where: { warehouse: warehouseKey },
      select: { warehouse: true },
    }),
    client.warehouseBooking.findUnique({
      where: { bookingKey },
      select: { id: true, pricingLockedAt: true, invoiceSnapshotJson: true },
    }),
  ]);

  const startDate = safeDate(row.start);
  const endDate = safeDate(row.end, new Date(startDate.getTime() + 86400_000));
  const baseRentPaise = toInt(row.baseAmount ?? row.subtotal);
  const addonsPaise = toInt(row.addonAmount);
  const handlingPaise = toInt(row.surchargeAmount ?? row.handling);
  const discountPaise = toInt(row.discount);
  const depositPaise = toInt(row.deposit);
  const gstPaise = toInt(row.tax);
  const effectiveGstRateBps =
    row.effectiveTaxRateBps != null && Number.isFinite(Number(row.effectiveTaxRateBps))
      ? toInt(row.effectiveTaxRateBps)
      : row.effectiveTaxRatePct != null && Number.isFinite(Number(row.effectiveTaxRatePct))
        ? Math.round(Number(row.effectiveTaxRatePct) * 100)
        : null;
  const totalPaise = toInt(row.total ?? row.amount);
  const status = normalizeBookingStatus(String(row.status ?? 'pending'));
  const isLocked = Boolean(existingBooking?.pricingLockedAt);
  const shouldLockNow =
    !isLocked &&
    Boolean(invoiceSnapshot || row.paidAt || ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'REFUNDED'].includes(status));
  const lockDate = shouldLockNow ? safeDate(row.paidAt) : undefined;

  const bookingId = existingBooking?.id ?? randomUUID();
  const encBookingPii = encryptWarehouseBookingPiiFields(bookingId, {
    customerName: row.name ? String(row.name) : null,
    customerEmail: row.email ? String(row.email).trim().toLowerCase() : null,
    customerPhone: row.phone ? String(row.phone).trim() : null,
    gstin: row.gst ? String(row.gst) : null,
    receivingAddress: row.receivingAddress ? String(row.receivingAddress) : null,
  });

  const wb = await client.warehouseBooking.upsert({
    where: { bookingKey },
    create: {
      id: bookingId,
      bookingKey,
      userId,
      crmCustomerId,
      warehouseId: layoutRow?.warehouse ?? null,
      warehouseKey,
      facilityName: row.facilityName ? String(row.facilityName) : null,
      status,
      startDate,
      endDate,
      baseRentPaise,
      addonsPaise,
      handlingPaise,
      discountPaise,
      depositPaise,
      gstPaise,
      effectiveGstRateBps,
      totalPaise,
      ...(invoiceSnapshot !== undefined ? { invoiceSnapshotJson: toJsonValue(invoiceSnapshot) } : {}),
      ...(lockDate ? { pricingLockedAt: lockDate } : {}),
      addonsJson: Array.isArray(row.addons) ? toJsonValue(row.addons) : undefined,
      positionCodes: Array.isArray(row.positionCodes) ? toJsonValue(row.positionCodes) : undefined,
      customerName: encBookingPii.customerName,
      customerEmail: encBookingPii.customerEmail,
      customerEmailHash: encBookingPii.customerEmailHash,
      customerPhone: encBookingPii.customerPhone,
      customerPhoneHash: encBookingPii.customerPhoneHash,
      companyName: row.company ? String(row.company) : null,
      gstin: encBookingPii.gstin,
      receiptNumber: row.receipt ? String(row.receipt) : null,
      receivingAddress: encBookingPii.receivingAddress,
      appointmentDate: row.appointmentDate ? String(row.appointmentDate) : null,
      appointmentTime: row.time ? String(row.time) : null,
      createdAt: safeDate(row.createdAt),
    },
    update: {
      ...(userId ? { userId } : {}),
      ...(crmCustomerId ? { crmCustomerId } : {}),
      ...(layoutRow?.warehouse ? { warehouseId: layoutRow.warehouse } : {}),
      warehouseKey,
      facilityName: row.facilityName ? String(row.facilityName) : null,
      status,
      startDate,
      endDate,
      // Write-once pricing immutability once payment is captured/locked.
      ...(!isLocked
        ? {
            baseRentPaise,
            addonsPaise,
            handlingPaise,
            discountPaise,
            depositPaise,
            gstPaise,
            ...(effectiveGstRateBps !== null ? { effectiveGstRateBps } : {}),
            totalPaise,
            ...(invoiceSnapshot !== undefined ? { invoiceSnapshotJson: toJsonValue(invoiceSnapshot) } : {}),
            ...(lockDate ? { pricingLockedAt: lockDate } : {}),
          }
        : !existingBooking?.invoiceSnapshotJson && invoiceSnapshot !== undefined
          ? { invoiceSnapshotJson: toJsonValue(invoiceSnapshot) }
          : {}),
      ...(Array.isArray(row.addons) ? { addonsJson: toJsonValue(row.addons) } : {}),
      ...(Array.isArray(row.positionCodes) ? { positionCodes: toJsonValue(row.positionCodes) } : {}),
      customerName: encBookingPii.customerName,
      customerEmail: encBookingPii.customerEmail,
      customerEmailHash: encBookingPii.customerEmailHash,
      customerPhone: encBookingPii.customerPhone,
      customerPhoneHash: encBookingPii.customerPhoneHash,
      companyName: row.company ? String(row.company) : null,
      gstin: encBookingPii.gstin,
      receiptNumber: row.receipt ? String(row.receipt) : null,
      receivingAddress: encBookingPii.receivingAddress,
      appointmentDate: row.appointmentDate ? String(row.appointmentDate) : null,
      appointmentTime: row.time ? String(row.time) : null,
    },
  });

  await client.storageAllocation.updateMany({
    where: { bookingKey, bookingId: null },
    data: { bookingId: wb.id },
  });

  return wb;
}

export async function syncPaymentTransactionRecord(
  client: Store,
  params: {
    idempotencyKey: string;
    type: 'PRODUCT_ORDER' | 'WAREHOUSE_BOOKING';
    orderNumber?: string | null;
    bookingKey?: string | null;
    userId?: string | null;
    provider?: 'RAZORPAY' | 'SANDBOX_DEV';
    razorpayOrderId?: string | null;
    razorpayPaymentId?: string | null;
    receiptNumber?: string | null;
    amountPaise: number;
    refundedPaise?: number;
    status: 'CREATED' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED';
    signatureVerifiedAt?: Date | null;
    webhookVerifiedAt?: Date | null;
    method?: string | null;
    failureReason?: string | null;
    rawMetaJson?: unknown;
  },
) {
  const validUser = params.userId
    ? await client.user.findUnique({ where: { id: params.userId }, select: { id: true } })
    : null;
  const orderRow = params.orderNumber
    ? await client.order.findUnique({ where: { orderNumber: params.orderNumber }, select: { id: true } })
    : null;
  const bookingRow = params.bookingKey
    ? await client.warehouseBooking.findUnique({
        where: { bookingKey: params.bookingKey },
        select: { id: true },
      })
    : null;

  const cleanRzpOrderId = params.razorpayOrderId?.trim() || null;
  const cleanRzpPayId = params.razorpayPaymentId?.trim() || null;

  const existing = await client.paymentTransaction.findFirst({
    where: {
      OR: [
        { idempotencyKey: params.idempotencyKey },
        ...(cleanRzpPayId ? [{ razorpayPaymentId: cleanRzpPayId }] : []),
        ...(cleanRzpOrderId ? [{ razorpayOrderId: cleanRzpOrderId }] : []),
      ],
    },
  });

  const payloadData = {
    type: params.type,
    orderId: orderRow?.id ?? existing?.orderId ?? null,
    bookingId: bookingRow?.id ?? existing?.bookingId ?? null,
    userId: validUser?.id ?? existing?.userId ?? null,
    provider: params.provider ?? existing?.provider ?? 'RAZORPAY',
    razorpayOrderId: cleanRzpOrderId ?? existing?.razorpayOrderId ?? null,
    razorpayPaymentId: cleanRzpPayId ?? existing?.razorpayPaymentId ?? null,
    receiptNumber: params.receiptNumber ?? existing?.receiptNumber ?? null,
    amountPaise: toInt(params.amountPaise),
    refundedPaise: toInt(params.refundedPaise ?? existing?.refundedPaise ?? 0),
    currency: 'INR',
    status: params.status,
    signatureVerifiedAt: params.signatureVerifiedAt ?? existing?.signatureVerifiedAt ?? null,
    webhookVerifiedAt: params.webhookVerifiedAt ?? existing?.webhookVerifiedAt ?? null,
    method: params.method ?? existing?.method ?? null,
    failureReason: params.failureReason ?? existing?.failureReason ?? null,
    rawMetaJson:
      params.rawMetaJson !== undefined
        ? toJsonValue(params.rawMetaJson)
        : existing?.rawMetaJson
          ? (existing.rawMetaJson as Prisma.InputJsonValue)
          : undefined,
  };

  if (existing) {
    return client.paymentTransaction.update({
      where: { id: existing.id },
      data: payloadData,
    });
  }

  return client.paymentTransaction.create({
    data: {
      idempotencyKey: params.idempotencyKey,
      ...payloadData,
    },
  });
}

export async function writeAuditLog(
  client: Store,
  params: {
    actorUserId?: string | null;
    actorEmail?: string | null;
    actorRole?: string | null;
    action: string;
    entityType: string;
    entityId: string;
    beforeJson?: unknown;
    afterJson?: unknown;
    ipAddress?: string | null;
    requestId?: string | null;
    createdAt?: Date;
  },
) {
  let validActorId: string | null = null;
  if (params.actorUserId) {
    const u = await client.user.findUnique({ where: { id: params.actorUserId }, select: { id: true } });
    if (u) validActorId = u.id;
  } else if (params.actorEmail) {
    const u = await client.user.findUnique({
      where: { email: params.actorEmail.toLowerCase() },
      select: { id: true },
    });
    if (u) validActorId = u.id;
  }

  return client.auditLog.create({
    data: {
      actorUserId: validActorId,
      actorEmail: params.actorEmail?.trim().toLowerCase() || null,
      actorRole: params.actorRole || null,
      action: params.action.slice(0, 120),
      entityType: params.entityType.slice(0, 80),
      entityId: params.entityId.slice(0, 160),
      beforeJson:
        params.beforeJson !== undefined
          ? toJsonValue(redactSensitive(params.beforeJson, 0, new WeakSet(), { maxDepth: 20, maxArrayLength: 5000 }))
          : undefined,
      afterJson:
        params.afterJson !== undefined
          ? toJsonValue(redactSensitive(params.afterJson, 0, new WeakSet(), { maxDepth: 20, maxArrayLength: 5000 }))
          : undefined,
      ipAddress: params.ipAddress || null,
      requestId: params.requestId || null,
      ...(params.createdAt ? { createdAt: params.createdAt } : {}),
    },
  });
}

export async function listUserOrdersNormalized(userId: string) {
  const [normalized, legacy] = await Promise.all([
    db.order.findMany({
      where: { userId },
      include: {
        items: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    list('order', db, userId),
  ]);

  const legacyMap = new Map(legacy.map((o) => [o.key, o]));
  const result = normalized.map((n) => {
    const leg = legacyMap.get(n.orderNumber);
    const capPay = n.payments.find((p) => p.status === 'CAPTURED' || p.status === 'REFUNDED') ?? n.payments[0];
    const meta = (capPay?.rawMetaJson as Record<string, unknown> | null) ?? null;
    return {
      id: n.id,
      key: n.orderNumber,
      status: legacyOrderStatus(n.status),
      normalizedStatus: n.status,
      total: n.totalPaise,
      amount: n.totalPaise,
      subtotal: n.subtotalPaise,
      discount: n.discountPaise,
      tax: n.gstPaise,
      shipping: n.shippingPaise,
      createdAt: n.createdAt.toISOString(),
      paidAt: (capPay?.signatureVerifiedAt ?? capPay?.webhookVerifiedAt ?? (leg?.paidAt ? safeDate(leg.paidAt) : null))?.toISOString(),
      paymentId: capPay?.razorpayPaymentId ?? (leg?.razorpayPaymentId ? String(leg.razorpayPaymentId) : undefined),
      receipt: n.receiptNumber ?? capPay?.receiptNumber ?? (leg?.receipt ? String(leg.receipt) : undefined),
      paymentVerified: Boolean(capPay?.status === 'CAPTURED' || capPay?.status === 'REFUNDED' || leg?.paidAt),
      invoiceNumber: (meta?.invoice as Record<string, unknown> | undefined)?.number as string | undefined,
      items: n.items.map((it) => ({
        product: it.productSlug,
        sku: it.sku ?? undefined,
        title: it.title,
        variant: it.variantLabel ?? undefined,
        quantity: it.quantity,
        unitPrice: it.unitPricePaise,
        amount: it.lineTotalPaise,
      })),
    };
  });

  const seen = new Set(result.map((r) => r.key));
  for (const leg of legacy) {
    if (seen.has(leg.key)) continue;
    result.push({
      id: leg.key,
      key: leg.key,
      status: String(leg.status ?? 'pending'),
      normalizedStatus: normalizeOrderStatus(String(leg.status ?? 'pending')),
      total: toInt(leg.total ?? leg.amount),
      amount: toInt(leg.amount ?? leg.total),
      subtotal: toInt(leg.subtotal ?? leg.amount),
      discount: toInt(leg.discount),
      tax: toInt(leg.tax),
      shipping: toInt(leg.shipping),
      createdAt: leg.createdAt,
      paidAt: leg.paidAt ? String(leg.paidAt) : undefined,
      paymentId: leg.razorpayPaymentId ? String(leg.razorpayPaymentId) : undefined,
      receipt: leg.receipt ? String(leg.receipt) : undefined,
      paymentVerified: Boolean(leg.paidAt),
      invoiceNumber: undefined,
      items: Array.isArray(leg.items) ? leg.items : [],
    });
  }
  return result;
}

export async function listUserBookingsNormalized(userId: string) {
  const [normalized, legacy] = await Promise.all([
    db.warehouseBooking.findMany({
      where: { userId },
      include: {
        allocations: true,
        payments: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    list('booking', db, userId),
  ]);

  const legacyMap = new Map(legacy.map((b) => [b.key, b]));
  const result = normalized.map((rawN) => {
    const n = decryptWarehouseBookingPii(rawN);
    const leg = legacyMap.get(n.bookingKey);
    const capPay = n.payments.find((p) => p.status === 'CAPTURED' || p.status === 'REFUNDED') ?? n.payments[0];
    const codes = Array.isArray(n.positionCodes)
      ? n.positionCodes.map(String)
      : n.allocations.map((a) => a.position);
    return {
      ...(leg ?? {}),
      id: n.id,
      key: n.bookingKey,
      kind: 'booking',
      ownerId: n.userId,
      facility: n.warehouseKey,
      facilityName: n.facilityName ?? (leg?.facilityName ? String(leg.facilityName) : n.warehouseKey),
      status: leg?.status ? String(leg.status) : legacyBookingStatus(n.status),
      normalizedStatus: n.status,
      start: n.startDate.toISOString().slice(0, 10),
      end: n.endDate.toISOString().slice(0, 10),
      total: n.totalPaise,
      amount: capPay?.amountPaise ?? (leg?.amount != null ? toInt(leg.amount) : n.totalPaise),
      deposit: n.depositPaise,
      tax: n.gstPaise,
      receipt: n.receiptNumber ?? capPay?.receiptNumber ?? (leg?.receipt ? String(leg.receipt) : undefined),
      receivingAddress: n.receivingAddress ?? (leg?.receivingAddress ? String(leg.receivingAddress) : undefined),
      appointmentDate: n.appointmentDate ?? (leg?.appointmentDate ? String(leg.appointmentDate) : undefined),
      time: n.appointmentTime ?? (leg?.time ? String(leg.time) : undefined),
      positionCodes: codes,
      razorpayPaymentId: capPay?.razorpayPaymentId ?? (leg?.razorpayPaymentId ? String(leg.razorpayPaymentId) : undefined),
      mapped: Boolean(leg?.mapped ?? n.warehouseId),
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    } as Row;
  });

  const seen = new Set(result.map((r) => r.key));
  for (const leg of legacy) {
    if (!seen.has(leg.key)) result.push(leg);
  }
  return result;
}

export async function getOwnedOrderNormalized(orderNumber: string, userId: string, isAdmin = false) {
  const row = await db.order.findFirst({
    where: isAdmin ? { orderNumber } : { orderNumber, userId },
    include: { items: true, payments: true },
  });
  if (row) return decryptOrderPii(row);
  // Backward-compatible legacy fallback for pre-backfill test fixtures
  const leg = await db.entry.findUnique({ where: { kind_key: { kind: 'order', key: orderNumber } } });
  if (leg && (isAdmin || leg.ownerId === userId)) return leg;
  throw new Problem('Order not found.', 404);
}

export async function getOwnedBookingNormalized(bookingKey: string, userId: string, isAdmin = false) {
  const rawRow = await db.warehouseBooking.findFirst({
    where: isAdmin ? { bookingKey } : { bookingKey, userId },
    include: { allocations: true, payments: true },
  });
  const row = rawRow ? decryptWarehouseBookingPii(rawRow) : null;
  const leg = await db.entry.findUnique({ where: { kind_key: { kind: 'booking', key: bookingKey } } });
  if (row) {
    const legData = (leg?.data as RecordData | undefined) ?? {};
    return {
      ...legData,
      id: row.id,
      key: row.bookingKey,
      kind: 'booking',
      ownerId: row.userId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      facility: row.warehouseKey,
      facilityName: row.facilityName ?? legData.facilityName,
      status: legData.status ?? legacyBookingStatus(row.status),
      normalizedStatus: row.status,
      start: row.startDate.toISOString().slice(0, 10),
      end: row.endDate.toISOString().slice(0, 10),
      total: row.totalPaise,
      deposit: row.depositPaise,
      tax: row.gstPaise,
      receipt: row.receiptNumber ?? legData.receipt,
      receivingAddress: row.receivingAddress ?? legData.receivingAddress,
      appointmentDate: row.appointmentDate ?? legData.appointmentDate,
      time: row.appointmentTime ?? legData.time,
      positionCodes: Array.isArray(row.positionCodes)
        ? row.positionCodes.map(String)
        : row.allocations.map((a) => a.position),
      mapped: Boolean(legData.mapped ?? row.warehouseId),
    } as Row;
  }
  if (leg && (isAdmin || leg.ownerId === userId)) {
    return { ...(leg.data as RecordData), key: leg.key, kind: leg.kind, ownerId: leg.ownerId } as Row;
  }
  throw new Problem('Booking not found.', 404);
}

export async function listUserPaymentsNormalized(userId: string) {
  const [normalized, legacy] = await Promise.all([
    db.paymentTransaction.findMany({
      where: { userId, status: { in: ['CAPTURED', 'REFUNDED'] } },
      orderBy: { createdAt: 'desc' },
    }),
    list('payment', db, userId),
  ]);

  const legByKey = new Map(legacy.map((p) => [p.key, p]));
  const result: Row[] = normalized.map((n) => {
    const key = n.razorpayPaymentId ?? n.id;
    const leg = legByKey.get(key) ?? legacy.find((l) => l.receipt === n.receiptNumber);
    const meta = (n.rawMetaJson as Record<string, unknown> | null) ?? {};
    return {
      ...(leg ?? {}),
      key,
      kind: 'payment',
      ownerId: n.userId,
      receipt: n.receiptNumber ?? leg?.receipt ?? n.id,
      reference: String(meta.reference ?? leg?.reference ?? ''),
      amount: n.amountPaise,
      refunded: n.refundedPaise,
      status: n.status === 'REFUNDED' ? 'refunded' : n.refundedPaise > 0 ? 'partially refunded' : 'captured',
      paidAt: (n.signatureVerifiedAt ?? n.webhookVerifiedAt ?? n.createdAt).toISOString(),
      razorpayPaymentId: n.razorpayPaymentId ?? n.id,
      invoice: meta.invoice ?? leg?.invoice ?? {},
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    } as Row;
  });

  const seenReceipts = new Set(result.map((r) => String(r.receipt)));
  for (const leg of legacy) {
    if (!seenReceipts.has(String(leg.receipt))) result.push(leg);
  }
  return result;
}

export async function getOwnedPaymentByReceiptNormalized(
  receiptNumber: string,
  userId: string,
  isAdmin = false,
) {
  const tx = await db.paymentTransaction.findFirst({
    where: isAdmin ? { receiptNumber } : { receiptNumber, userId },
  });
  const legacyList = await list('payment', db, isAdmin ? undefined : userId);
  const leg = legacyList.find((p) => p.receipt === receiptNumber || p.key === receiptNumber);
  if (leg) return leg;
  if (tx) {
    const meta = (tx.rawMetaJson as Record<string, unknown> | null) ?? {};
    return {
      key: tx.razorpayPaymentId ?? tx.id,
      kind: 'payment',
      ownerId: tx.userId,
      receipt: tx.receiptNumber ?? receiptNumber,
      reference: String(meta.reference ?? ''),
      amount: tx.amountPaise,
      refunded: tx.refundedPaise,
      status: tx.status.toLowerCase(),
      paidAt: (tx.signatureVerifiedAt ?? tx.webhookVerifiedAt ?? tx.createdAt).toISOString(),
      razorpayPaymentId: tx.razorpayPaymentId,
      invoice: (meta.invoice as RecordData) ?? { total: tx.amountPaise, tax: 0 },
      createdAt: tx.createdAt.toISOString(),
      updatedAt: tx.updatedAt.toISOString(),
    } as Row;
  }
  throw new Problem('Confirmation not found.', 404);
}

export async function listNormalizedAuditLogs(params: {
  page?: number;
  pageSize?: number;
  action?: string;
  entityType?: string;
  actor?: string;
  q?: string;
}) {
  const pageSize = Math.min(100, Math.max(10, params.pageSize ?? 25));
  const page = Math.max(1, params.page ?? 1);
  const where: Prisma.AuditLogWhereInput = {
    ...(params.action ? { action: { contains: params.action, mode: 'insensitive' } } : {}),
    ...(params.entityType ? { entityType: { equals: params.entityType, mode: 'insensitive' } } : {}),
    ...(params.actor
      ? {
          OR: [
            { actorEmail: { contains: params.actor, mode: 'insensitive' } },
            { actorUserId: params.actor },
          ],
        }
      : {}),
    ...(params.q
      ? {
          OR: [
            { action: { contains: params.q, mode: 'insensitive' } },
            { entityType: { contains: params.q, mode: 'insensitive' } },
            { entityId: { contains: params.q, mode: 'insensitive' } },
            { actorEmail: { contains: params.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [total, items, actions, entityTypes] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.auditLog.findMany({ select: { action: true }, distinct: ['action'], take: 40 }),
    db.auditLog.findMany({ select: { entityType: true }, distinct: ['entityType'], take: 40 }),
  ]);

  return {
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    items: items.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    })),
    facets: {
      actions: actions.map((a) => a.action).sort(),
      entityTypes: entityTypes.map((e) => e.entityType).sort(),
    },
  };
}
