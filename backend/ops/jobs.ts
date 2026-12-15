import { db, get, list } from '@backend/db/db';
import { captureException } from './error-tracking';
import { logger } from './logger';
import { releaseDueEscrowHolds } from '@backend/commerce/marketplace-payouts';
import { retryFailedNotificationLogs, sendTransactionalNotification } from './notifications';
import { buildBookingExpiryReminderTemplate, normalizeIndianPhone } from './notification-templates';
import { indiaDate, iso } from '@shared/space-shared';
import {
  expireSpaceHolds,
  nudgeSpaceHolds,
  remindEndingWarehouseBookings,
} from '@backend/warehouse/warehouse-spaces';

export interface MaintenanceJobsReport {
  ok: boolean;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  jobs: {
    expiredHolds: {
      expiredHolds: number;
      releasedAllocations: number;
      warehousesAffected: string[];
    } | null;
    renewalReminders: {
      checkedBookings: number;
      sent7d: number;
      sent2d: number;
      deduplicated: number;
    } | null;
    notificationRetries: {
      attempted: number;
      sent: number;
      simulated: number;
      failed: number;
      deadLettered: number;
    } | null;
    sessionPruner: {
      sessionsDeleted: number;
      rateLimitsDeleted: number;
      authTokensDeleted?: number;
      conversationsDeleted: number;
    } | null;
    escrowRelease: {
      checked: number;
      promoted: number;
      routeHoldsReleased: number;
      errors: Array<{ ledgerId: string; error: string }>;
    } | null;
  };
  errors: Array<{ job: string; error: string }>;
}

/**
 * 1. Sweeps expired 10-minute warehouse holds, deletes orphan hold allocations,
 * emits SSE refresh events, and nudges soon-to-expire holds.
 */
export async function runExpiredHoldSweeper() {
  const swept = await expireSpaceHolds();
  await nudgeSpaceHolds();
  return {
    expiredHolds: swept.expiredCount,
    releasedAllocations: swept.releasedAllocations,
    warehousesAffected: swept.warehousesAffected,
  };
}

/**
 * 2. Sends idempotent 7-day and 2-day warehouse booking renewal reminders.
 */
export async function runBookingRenewalReminders() {
  const today = indiaDate();
  const plus2 = iso(new Date(Date.parse(today) + 2 * 86400_000));
  const plus7 = iso(new Date(Date.parse(today) + 7 * 86400_000));

  const bookings = await list('booking');
  const eligible = bookings.filter(
    (b) =>
      b.mapped &&
      b.ownerId &&
      ['confirmed', 'rescheduled', 'active'].includes(String(b.status)) &&
      typeof b.end === 'string' &&
      (b.end === plus7 || b.end === plus2),
  );

  let sent7d = 0;
  let sent2d = 0;
  let deduplicated = 0;

  for (const booking of eligible.slice(0, 120)) {
    const daysLeft = booking.end === plus7 ? 7 : 2;
    const ownerUser = booking.ownerId
      ? await db.user
          .findUnique({ where: { id: String(booking.ownerId) }, select: { email: true } })
          .catch(() => null)
      : null;
    const profile = booking.ownerId
      ? await get('profile', String(booking.ownerId)).catch(() => null)
      : null;

    const email = (booking.email ? String(booking.email) : null) || ownerUser?.email || null;
    const phone = normalizeIndianPhone(
      (booking.phone ? String(booking.phone) : null) || (profile?.phone ? String(profile.phone) : null),
    );
    const tpl = buildBookingExpiryReminderTemplate({
      bookingKey: String(booking.key),
      warehouseName: String(booking.facilityName ?? booking.facility ?? 'ZYNTEK Warehouse'),
      positionCodes: Array.isArray(booking.positionCodes) ? booking.positionCodes.map(String) : [],
      endDate: String(booking.end),
      daysLeft,
    });

    if (email) {
      const res = await sendTransactionalNotification({
        idempotencyKey: `booking_expiring_${daysLeft}d:${booking.key}:${booking.end}:EMAIL`,
        channel: 'EMAIL',
        recipient: email,
        eventType: `booking_expiring_${daysLeft}d`,
        ...tpl,
      });
      if (res?.deduplicated) deduplicated += 1;
      else if (res) {
        if (daysLeft === 7) sent7d += 1;
        else sent2d += 1;
      }
    }
    if (phone) {
      const res = await sendTransactionalNotification({
        idempotencyKey: `booking_expiring_${daysLeft}d:${booking.key}:${booking.end}:WHATSAPP`,
        channel: 'WHATSAPP',
        recipient: phone,
        eventType: `booking_expiring_${daysLeft}d`,
        ...tpl,
      });
      if (res?.deduplicated) deduplicated += 1;
      else if (res) {
        if (daysLeft === 7) sent7d += 1;
        else sent2d += 1;
      }
    }
  }

  await remindEndingWarehouseBookings();
  return {
    checkedBookings: eligible.length,
    sent7d,
    sent2d,
    deduplicated,
  };
}

/**
 * 3. Retries due FAILED notifications with backoff and promotes >3 attempt failures to DEAD_LETTER.
 */
export async function runNotificationRetryWorker(options?: { force?: boolean; limit?: number }) {
  return retryFailedNotificationLogs(options);
}

/**
 * 4. Deletes expired Session tokens, expired RateLimit counters, and aged chatbot conversations.
 */
export async function runSessionAndRateLimitPruner() {
  const now = new Date();
  const [sessions, rateLimits, authTokens, config] = await Promise.all([
    db.session.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: new Date(Date.now() - 7 * 86400_000) } }],
      },
    }),
    db.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.authToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: now } }, { consumedAt: { lt: new Date(Date.now() - 7 * 86400_000) } }],
      },
    }),
    get('chatbot', 'settings').catch(() => null),
  ]);
  const retentionDays = Number(config?.retentionDays ?? 30);
  const cutoff = new Date(Date.now() - Math.max(1, retentionDays) * 86400_000);
  const conversations = await db.entry.deleteMany({
    where: { kind: 'conversation', updatedAt: { lt: cutoff } },
  });
  return {
    sessionsDeleted: sessions.count,
    rateLimitsDeleted: rateLimits.count,
    authTokensDeleted: authTokens.count,
    conversationsDeleted: conversations.count,
  };
}

export async function runEscrowEligibilityRelease() {
  return releaseDueEscrowHolds();
}

export async function runAllMaintenanceJobs(options?: {
  forceRetry?: boolean;
}): Promise<MaintenanceJobsReport> {
  const startedAt = new Date();
  const errors: Array<{ job: string; error: string }> = [];

  const runSafe = async <T>(name: string, fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push({ job: name, error: msg });
      await captureException(err, { job: name });
      return null;
    }
  };

  const [expiredHolds, renewalReminders, notificationRetries, sessionPruner, escrowRelease] = [
    await runSafe('expiredHoldSweeper', runExpiredHoldSweeper),
    await runSafe('bookingRenewalReminders', runBookingRenewalReminders),
    await runSafe('notificationRetryWorker', () =>
      runNotificationRetryWorker({ force: options?.forceRetry }),
    ),
    await runSafe('sessionAndRateLimitPruner', runSessionAndRateLimitPruner),
    await runSafe('escrowEligibilityRelease', runEscrowEligibilityRelease),
  ];

  const finishedAt = new Date();
  const report: MaintenanceJobsReport = {
    ok: errors.length === 0,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    jobs: {
      expiredHolds,
      renewalReminders,
      notificationRetries,
      sessionPruner,
      escrowRelease,
    },
    errors,
  };

  logger.info('maintenance.jobs.completed', {
    ok: report.ok,
    durationMs: report.durationMs,
    expiredHolds,
    renewalReminders,
    notificationRetries,
    sessionPruner,
    escrowRelease,
    errorCount: errors.length,
  });

  return report;
}
