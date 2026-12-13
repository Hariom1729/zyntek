const SENSITIVE_KEY_PATTERN =
  /pass(word)?|secret|token|authorization|cookie|signature|apikey|api_key|private_?key|access_?key|credential|dsn|otp|pepper|reset_?url|mandate_?ref|bank_?account(_?number)?|account_?number|bank_?ifsc|razorpay_?account_?id|routing_?number|^(?:pin|cvv|pan|ifsc|session|session_?id|session_?token|set-cookie)$/i;

function sanitizeString(input: string): string {
  let out = input.replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
  out = out.replace(/\bBasic\s+[A-Za-z0-9+/]+=*/gi, 'Basic [REDACTED]');
  out = out.replace(
    /((?:postgres|postgresql|mysql|redis|rediss|mongodb|amqp):\/\/[^:\s/]+:)([^@\s]+)(@)/gi,
    '$1[REDACTED]$3',
  );
  out = out.replace(/([?&]token=)([^&\s"'#]+)/gi, '$1[REDACTED]');
  out = out.replace(/(zyntek_(?:session|google_oauth)=)([^;\s"']+)/gi, '$1[REDACTED]');
  out = out.replace(/\b(?:whsec|zk_live)_[A-Za-z0-9_-]{12,}/g, '[REDACTED_SECRET]');
  return out;
}

export interface RedactOptions {
  maxDepth?: number;
  maxArrayLength?: number;
}

export function redactSensitive(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>(),
  options?: RedactOptions,
): unknown {
  const maxDepth = options?.maxDepth ?? 6;
  const maxArrayLength = options?.maxArrayLength ?? 50;
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return sanitizeString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (depth > maxDepth) return '[TRUNCATED]';

  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeString(value.message),
      stack: value.stack ? sanitizeString(value.stack).slice(0, 1200) : undefined,
    };
  }

  if (typeof value === 'object') {
    if (seen.has(value)) return '[CIRCULAR]';
    seen.add(value);

    if (Array.isArray(value)) {
      return value.slice(0, maxArrayLength).map((item) => redactSensitive(item, depth + 1, seen, options));
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitive(v, depth + 1, seen, options);
      }
    }
    return out;
  }

  return String(value);
}

type LogLevel = 'info' | 'warn' | 'error';

function emit(level: LogLevel, event: string, context?: Record<string, unknown>) {
  const safeContext = context ? (redactSensitive(context) as Record<string, unknown>) : {};
  const payload = {
    level,
    timestamp: new Date().toISOString(),
    event,
    ...safeContext,
  };
  const line = JSON.stringify(payload);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  info(event: string, context?: Record<string, unknown>) {
    emit('info', event, context);
  },
  warn(event: string, context?: Record<string, unknown>) {
    emit('warn', event, context);
  },
  error(event: string, context?: Record<string, unknown>) {
    emit('error', event, context);
  },
};

export function createRequestLogger(requestId: string, baseContext?: Record<string, unknown>) {
  const mergedBase = { requestId, ...(baseContext ?? {}) };
  return {
    info(event: string, context?: Record<string, unknown>) {
      emit('info', event, { ...mergedBase, ...(context ?? {}) });
    },
    warn(event: string, context?: Record<string, unknown>) {
      emit('warn', event, { ...mergedBase, ...(context ?? {}) });
    },
    error(event: string, context?: Record<string, unknown>) {
      emit('error', event, { ...mergedBase, ...(context ?? {}) });
    },
  };
}
