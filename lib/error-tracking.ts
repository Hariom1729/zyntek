import { randomUUID } from 'node:crypto';
import { logger, redactSensitive } from './logger';

interface ParsedSentryDsn {
  endpoint: string;
  publicKey: string;
}

function parseSentryDsn(rawDsn?: string): ParsedSentryDsn | null {
  if (!rawDsn) return null;
  try {
    const parsed = new URL(rawDsn.trim());
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (!publicKey || !projectId) return null;
    const basePath = parsed.pathname.replace(/\/+$/, '').split('/').slice(0, -1).join('/');
    return {
      endpoint: `${parsed.protocol}//${parsed.host}${basePath}/api/${projectId}/envelope/`,
      publicKey,
    };
  } catch {
    return null;
  }
}

async function sendToSentryEnvelope(payload: {
  eventId: string;
  level: 'info' | 'warning' | 'error';
  message: string;
  name?: string;
  stack?: string;
  context: Record<string, unknown>;
}) {
  const parsed = parseSentryDsn(process.env.SENTRY_DSN);
  if (!parsed) return;

  const sentAt = new Date().toISOString();
  const header = JSON.stringify({ event_id: payload.eventId, sent_at: sentAt, dsn: process.env.SENTRY_DSN });
  const itemHeader = JSON.stringify({ type: 'event' });
  const eventBody = JSON.stringify({
    event_id: payload.eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'node',
    level: payload.level,
    environment: process.env.NODE_ENV || 'development',
    server_name: 'zyntek-web',
    message: { formatted: payload.message },
    exception: payload.name
      ? {
          values: [
            {
              type: payload.name,
              value: payload.message,
              stacktrace: payload.stack ? { frames: [{ filename: payload.stack.slice(0, 600) }] } : undefined,
            },
          ],
        }
      : undefined,
    extra: payload.context,
  });

  const body = `${header}\n${itemHeader}\n${eventBody}\n`;
  await fetch(parsed.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=zyntek-ops/1.0, sentry_key=${parsed.publicKey}`,
    },
    body,
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});
}

export async function captureException(
  error: unknown,
  context: Record<string, unknown> = {},
): Promise<void> {
  const errObj =
    error instanceof Error
      ? error
      : new Error(typeof error === 'string' ? error : 'Unknown server exception');
  const safeContext = (redactSensitive(context) as Record<string, unknown>) ?? {};
  const eventId = randomUUID().replaceAll('-', '');

  logger.error('exception.captured', {
    eventId,
    error: errObj,
    ...safeContext,
  });

  if (process.env.SENTRY_DSN?.trim()) {
    await sendToSentryEnvelope({
      eventId,
      level: 'error',
      message: errObj.message,
      name: errObj.name,
      stack: errObj.stack,
      context: safeContext,
    }).catch(() => {});
  }
}

export async function captureMessage(
  message: string,
  level: 'info' | 'warning' | 'error' = 'warning',
  context: Record<string, unknown> = {},
): Promise<void> {
  const safeContext = (redactSensitive(context) as Record<string, unknown>) ?? {};
  const eventId = randomUUID().replaceAll('-', '');
  if (level === 'error') logger.error('message.captured', { eventId, message, ...safeContext });
  else if (level === 'warning') logger.warn('message.captured', { eventId, message, ...safeContext });
  else logger.info('message.captured', { eventId, message, ...safeContext });

  if (process.env.SENTRY_DSN?.trim()) {
    await sendToSentryEnvelope({
      eventId,
      level,
      message,
      context: safeContext,
    }).catch(() => {});
  }
}
