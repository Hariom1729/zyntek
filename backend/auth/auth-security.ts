import { randomBytes, randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  isThrottleExceeded,
  passwordPolicySchema,
  Problem,
  recordThrottleHit,
} from './auth';
import {
  authTokenHashCandidates,
  blindIndex,
  decryptField,
  encryptField,
  hashAuthToken,
  hashPassword,
  safeEqual,
  verifyPassword,
} from '@backend/db/crypto';
import { db } from '@backend/db/db';
import { getAppBaseUrl } from '@backend/ops/env';
import { writeAuditLog } from '@backend/commerce/normalized-commerce';
import { sendTransactionalNotification } from '@backend/ops/notifications';
import {
  buildOtpVerificationTemplate,
  buildPasswordResetTemplate,
  normalizeIndianPhone,
} from '@backend/ops/notification-templates';

export function parseDeviceLabel(userAgent?: string | null): string {
  const ua = (userAgent || '').trim();
  if (!ua) return 'Browser Session';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/curl/i.test(ua)) browser = 'API Client';

  let os = '';
  if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

export function maskIpAddress(ip?: string | null): string {
  const raw = (ip || '').trim();
  if (!raw || raw === 'local' || raw === '::1' || raw === '127.0.0.1') return 'Localhost';
  if (raw.includes('.')) {
    const parts = raw.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.•.${parts[3]}`;
  }
  if (raw.includes(':')) {
    const parts = raw.split(':');
    return `${parts.slice(0, 2).join(':')}:••••:${parts.at(-1) || ''}`;
  }
  return 'Masked';
}

export async function requestPasswordReset(
  rawEmail: unknown,
  meta: { ipAddress?: string; requestId?: string },
) {
  const { email } = z.object({ email: z.email().max(180) }).parse(rawEmail);
  const cleanEmail = email.trim().toLowerCase();
  const genericResponse = {
    ok: true,
    message: 'If an account matches that email, a password reset link has been sent.',
  };

  // Silent per-account throttle prevents flooding while maintaining zero user enumeration
  const emailHash = blindIndex(cleanEmail, 'email') ?? cleanEmail;
  if (await isThrottleExceeded(`forgot-pwd:acct:${emailHash}`, 4)) {
    return genericResponse;
  }
  await recordThrottleHit(`forgot-pwd:acct:${emailHash}`, 900);

  const account = await db.user.findUnique({ where: { email: cleanEmail } });
  if (!account) return genericResponse;

  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashAuthToken('PASSWORD_RESET', rawToken);
  const encryptedTarget = encryptField(cleanEmail, { aad: `AuthToken:target:${account.id}` }) ?? cleanEmail;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 60_000);

  await db.$transaction(async (tx) => {
    await tx.authToken.updateMany({
      where: { userId: account.id, purpose: 'PASSWORD_RESET', consumedAt: null },
      data: { consumedAt: now },
    });
    await tx.authToken.create({
      data: {
        userId: account.id,
        purpose: 'PASSWORD_RESET',
        tokenHash,
        target: encryptedTarget,
        maxAttempts: 3,
        expiresAt,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: account.id,
      actorEmail: cleanEmail,
      actorRole: account.role,
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'user',
      entityId: account.id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  });

  const resetUrl = `${getAppBaseUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const tpl = buildPasswordResetTemplate({ resetUrl, expiresMinutes: 30 });
  await sendTransactionalNotification({
    idempotencyKey: `pwd_reset:${account.id}:${tokenHash.slice(0, 16)}`,
    channel: 'EMAIL',
    recipient: cleanEmail,
    eventType: 'password_reset',
    ...tpl,
  });

  return genericResponse;
}

export async function confirmPasswordReset(
  raw: unknown,
  meta: { ipAddress?: string; requestId?: string },
) {
  const input = z
    .object({
      token: z.string().trim().min(20).max(200),
      password: passwordPolicySchema,
    })
    .parse(raw);

  const tokenCandidates = authTokenHashCandidates('PASSWORD_RESET', input.token, input.token);
  const now = new Date();

  const tokenRow = await db.authToken.findFirst({
    where: { tokenHash: { in: tokenCandidates } },
    include: { user: true },
  });
  if (
    !tokenRow ||
    tokenRow.purpose !== 'PASSWORD_RESET' ||
    tokenRow.consumedAt !== null ||
    tokenRow.expiresAt <= now
  ) {
    throw new Problem('This password reset link is invalid or has expired.', 400);
  }

  if (!tokenRow.userId || !tokenRow.user) {
    throw new Problem('This password reset link is invalid or has expired.', 400);
  }
  const resetUserId = tokenRow.userId;
  const resetUser = tokenRow.user;
  const nextHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    // Atomic single-use claim to prevent race double-consume
    const claimed = await tx.authToken.updateMany({
      where: { id: tokenRow.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) {
      throw new Problem('This password reset link has already been used.', 400);
    }
    await tx.user.update({
      where: { id: resetUserId },
      data: { passwordHash: nextHash },
    });
    await tx.session.updateMany({
      where: { userId: resetUserId, revokedAt: null },
      data: { revokedAt: now },
    });
    await writeAuditLog(tx, {
      actorUserId: resetUserId,
      actorEmail: resetUser.email,
      actorRole: resetUser.role,
      action: 'PASSWORD_RESET',
      entityType: 'user',
      entityId: resetUserId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      afterJson: { sessionsRevoked: true },
    });
  });

  return { ok: true, message: 'Password updated. All devices have been signed out.' };
}

export async function requestContactOtp(
  userId: string,
  raw: unknown,
  meta: { ipAddress?: string; requestId?: string },
) {
  const input = z
    .object({
      purpose: z.enum(['EMAIL_VERIFY', 'PHONE_OTP']),
      target: z.string().trim().max(180).optional(),
    })
    .parse(raw);

  const account = await db.user.findUnique({ where: { id: userId } });
  if (!account) throw new Problem('Account not found.', 404);

  let target: string;
  if (input.purpose === 'EMAIL_VERIFY') {
    if (!account.email) throw new Problem('Add an email address before requesting email verification.', 400);
    target = account.email.toLowerCase();
  } else {
    const profile = await db.entry.findUnique({ where: { kind_key: { kind: 'profile', key: userId } } });
    const rawPhone =
      input.target ||
      ((profile?.data as Record<string, unknown> | null)?.phone as string | undefined) ||
      '';
    const normalized = normalizeIndianPhone(rawPhone);
    if (!normalized) {
      throw new Problem('Enter a valid 10-digit Indian mobile number (+91) to verify.', 400);
    }
    target = normalized;
  }

  const otp = String(randomInt(100000, 1000000));
  const tokenHash = hashAuthToken(input.purpose, `${userId}:${otp}`);
  const encryptedTarget = encryptField(target, { aad: `AuthToken:target:${userId}` }) ?? target;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60_000);

  const created = await db.$transaction(async (tx) => {
    await tx.authToken.updateMany({
      where: { userId, purpose: input.purpose, consumedAt: null },
      data: { consumedAt: now },
    });
    const row = await tx.authToken.create({
      data: {
        userId,
        purpose: input.purpose,
        tokenHash,
        target: encryptedTarget,
        attempts: 0,
        maxAttempts: 5,
        expiresAt,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: userId,
      actorEmail: account.email,
      actorRole: account.role,
      action: `${input.purpose}_REQUESTED`,
      entityType: 'user',
      entityId: userId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return row;
  });

  const tpl = buildOtpVerificationTemplate({
    code: otp,
    purpose: input.purpose,
    expiresMinutes: 10,
  });

  await sendTransactionalNotification({
    idempotencyKey: `otp:${created.id}:${input.purpose}`,
    channel: input.purpose === 'PHONE_OTP' ? 'WHATSAPP' : 'EMAIL',
    recipient: target,
    eventType: input.purpose === 'PHONE_OTP' ? 'phone_otp' : 'email_verify_otp',
    ...tpl,
  });

  return {
    ok: true,
    purpose: input.purpose,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function confirmContactOtp(
  userId: string,
  raw: unknown,
  meta: { ipAddress?: string; requestId?: string },
) {
  const input = z
    .object({
      purpose: z.enum(['EMAIL_VERIFY', 'PHONE_OTP']),
      code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
    })
    .parse(raw);

  const now = new Date();
  const tokenRow = await db.authToken.findFirst({
    where: {
      userId,
      purpose: input.purpose,
      consumedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'desc' },
    include: { user: true },
  });

  if (!tokenRow) {
    throw new Problem('Verification code expired or not found. Request a new code.', 400);
  }
  if (tokenRow.attempts >= tokenRow.maxAttempts) {
    throw new Problem('Too many failed verification attempts. Request a new code.', 429);
  }

  const incremented = await db.authToken.update({
    where: { id: tokenRow.id },
    data: { attempts: { increment: 1 } },
  });

  const candidateHashes = authTokenHashCandidates(
    input.purpose,
    `${userId}:${input.code}`,
    `${userId}:${input.purpose}:${input.code}`,
  );
  const matched = candidateHashes.some((h) => safeEqual(h, tokenRow.tokenHash));
  if (!matched) {
    if (incremented.attempts >= tokenRow.maxAttempts) {
      await db.authToken.update({
        where: { id: tokenRow.id },
        data: { consumedAt: now },
      });
      throw new Problem('Maximum OTP attempts exceeded. Request a new verification code.', 429);
    }
    throw new Problem(
      `Invalid verification code. ${tokenRow.maxAttempts - incremented.attempts} attempt(s) left.`,
      400,
    );
  }

  const decryptedTarget = decryptField(tokenRow.target, { aad: `AuthToken:target:${userId}` });
  const updatedUser = await db.$transaction(async (tx) => {
    await tx.authToken.update({
      where: { id: tokenRow.id },
      data: { consumedAt: now },
    });
    const userRes = await tx.user.update({
      where: { id: userId },
      data: input.purpose === 'EMAIL_VERIFY' ? { emailVerifiedAt: now } : { phoneVerifiedAt: now },
    });
    if (input.purpose === 'PHONE_OTP' && decryptedTarget) {
      const existingProf = await tx.entry.findUnique({ where: { kind_key: { kind: 'profile', key: userId } } });
      if (existingProf) {
        const encryptedPhone = encryptField(decryptedTarget, { aad: `Entry:profile:phone:${userId}` }) ?? decryptedTarget;
        await tx.entry.update({
          where: { id: existingProf.id },
          data: { data: { ...(existingProf.data as Record<string, unknown>), phone: encryptedPhone } },
        });
      }
    }
    await writeAuditLog(tx, {
      actorUserId: userId,
      actorEmail: tokenRow.user?.email ?? null,
      actorRole: tokenRow.user?.role ?? null,
      action: input.purpose === 'EMAIL_VERIFY' ? 'EMAIL_VERIFIED' : 'PHONE_VERIFIED',
      entityType: 'user',
      entityId: userId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return userRes;
  });

  return {
    ok: true,
    emailVerifiedAt: updatedUser.emailVerifiedAt ? updatedUser.emailVerifiedAt.toISOString() : null,
    phoneVerifiedAt: updatedUser.phoneVerifiedAt ? updatedUser.phoneVerifiedAt.toISOString() : null,
  };
}

export async function listUserSessions(userId: string, currentTokenHash: string | null) {
  const now = new Date();
  const rows = await db.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { lastActiveAt: 'desc' },
    select: {
      id: true,
      tokenHash: true,
      ipAddress: true,
      userAgent: true,
      lastActiveAt: true,
      createdAt: true,
      expiresAt: true,
    },
  });

  return rows.map((row) => ({
    id: row.id,
    current: Boolean(currentTokenHash && row.tokenHash === currentTokenHash),
    deviceLabel: parseDeviceLabel(row.userAgent),
    maskedIp: maskIpAddress(row.ipAddress),
    lastActiveAt: row.lastActiveAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  }));
}

export async function revokeUserSession(
  userId: string,
  sessionId: string,
  currentTokenHash: string | null,
  meta: { ipAddress?: string; requestId?: string },
) {
  const session = await db.session.findFirst({
    where: { id: sessionId, userId, revokedAt: null },
  });
  if (!session) throw new Problem('Active session not found.', 404);

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.session.update({
      where: { tokenHash: session.tokenHash },
      data: { revokedAt: now },
    });
    await writeAuditLog(tx, {
      actorUserId: userId,
      action: 'SESSION_REVOKED',
      entityType: 'session',
      entityId: sessionId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  });

  return {
    ok: true,
    revokedCurrent: Boolean(currentTokenHash && session.tokenHash === currentTokenHash),
  };
}

export async function revokeAllUserSessions(
  userId: string,
  currentTokenHash: string | null,
  includeCurrent: boolean,
  meta: { ipAddress?: string; requestId?: string },
) {
  const now = new Date();
  const result = await db.$transaction(async (tx) => {
    const res = await tx.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(!includeCurrent && currentTokenHash ? { tokenHash: { not: currentTokenHash } } : {}),
      },
      data: { revokedAt: now },
    });
    await writeAuditLog(tx, {
      actorUserId: userId,
      action: 'SESSIONS_REVOKED_ALL',
      entityType: 'user',
      entityId: userId,
      afterJson: { includeCurrent, revokedCount: res.count },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  });

  return { ok: true, revokedCount: result.count, revokedCurrent: includeCurrent };
}

export async function changeUserPassword(
  userId: string,
  currentTokenHash: string | null,
  raw: unknown,
  meta: { ipAddress?: string; requestId?: string },
) {
  const input = z
    .object({
      currentPassword: z.string().min(1).max(100),
      newPassword: passwordPolicySchema,
    })
    .parse(raw);

  const account = await db.user.findUnique({ where: { id: userId } });
  if (!account) throw new Problem('Account not found.', 404);

  if (!account.passwordHash) {
    throw new Problem('This account uses Google or Phone OTP sign-in and does not have a local password.', 400);
  }
  const { valid } = await verifyPassword(input.currentPassword, account.passwordHash);
  if (!valid) throw new Problem('Current password is incorrect.', 400);

  const nextHash = await hashPassword(input.newPassword);
  const now = new Date();
  const res = await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: nextHash },
    });
    const revoked = await tx.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(currentTokenHash ? { tokenHash: { not: currentTokenHash } } : {}),
      },
      data: { revokedAt: now },
    });
    await writeAuditLog(tx, {
      actorUserId: userId,
      actorEmail: account.email,
      actorRole: account.role,
      action: 'PASSWORD_CHANGED',
      entityType: 'user',
      entityId: userId,
      afterJson: { otherSessionsRevoked: revoked.count },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return revoked;
  });

  return { ok: true, otherSessionsRevoked: res.count };
}
