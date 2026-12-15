export interface IntegrationReadiness {
  razorpay: boolean;
  s3: boolean;
  email: boolean;
  whatsapp: boolean;
  sms: boolean;
  sentry: boolean;
  cron: boolean;
  encryption: boolean;
}

export interface ServerEnvValidationResult {
  ok: boolean;
  mode: 'cloud-production' | 'local';
  missing: string[];
  warnings: string[];
}

export function isLoopbackUrl(url?: string | null): boolean {
  if (!url) return false;
  return /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(url.trim());
}

/**
 * Distinguishes real cloud/live deployments from local `next start` runs
 * (which also have NODE_ENV=production on 127.0.0.1:3000 for Playwright E2E).
 */
export function isCloudProduction(): boolean {
  if (process.env.NODE_ENV !== 'production') return false;
  if (process.env.ZYNTEK_FORCE_LOCAL_DEV === '1') return false;
  if (
    process.env.RENDER ||
    process.env.VERCEL ||
    process.env.FLY_APP_NAME ||
    process.env.RAILWAY_ENVIRONMENT
  ) {
    return true;
  }
  const appUrl = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (appUrl && !isLoopbackUrl(appUrl)) {
    return true;
  }
  return false;
}

export function getAppBaseUrl(): string {
  return (
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    'http://localhost:3000'
  ).replace(/\/+$/, '');
}

export function getIntegrationReadiness(): IntegrationReadiness {
  return {
    razorpay: Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()),
    s3: Boolean(
      process.env.S3_BUCKET?.trim() &&
        process.env.S3_ACCESS_KEY_ID?.trim() &&
        process.env.S3_SECRET_ACCESS_KEY?.trim(),
    ),
    email: Boolean(process.env.RESEND_API_KEY?.trim() || process.env.SMTP_WEBHOOK_URL?.trim()),
    whatsapp: Boolean(
      (process.env.WHATSAPP_ACCESS_TOKEN?.trim() ||
        process.env.WHATSAPP_API_TOKEN?.trim() ||
        process.env.WHATSAPP_TOKEN?.trim()) &&
        (process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || process.env.WHATSAPP_PHONE_ID?.trim()),
    ),
    sms: Boolean(process.env.MSG91_AUTH_KEY?.trim()),
    sentry: Boolean(process.env.SENTRY_DSN?.trim()),
    cron: Boolean(process.env.CRON_SECRET?.trim() || process.env.JOB_SECRET?.trim()),
    encryption: Boolean(
      process.env.APP_ENCRYPTION_KEY?.trim() && process.env.APP_PEPPER_SECRET?.trim(),
    ),
  };
}

let validatedOnce = false;

export function validateServerEnv(options?: { throwOnMissing?: boolean }): ServerEnvValidationResult {
  const cloud = isCloudProduction();
  const missing: string[] = [];
  const warnings: string[] = [];

  if (!process.env.DATABASE_URL?.trim()) missing.push('DATABASE_URL');
  if (!process.env.APP_URL?.trim()) {
    if (cloud) missing.push('APP_URL');
    else warnings.push('APP_URL is unset; defaulting to http://localhost:3000');
  }

  const cronConfigured = Boolean(process.env.CRON_SECRET?.trim() || process.env.JOB_SECRET?.trim());
  if (!cronConfigured) {
    if (cloud) missing.push('CRON_SECRET');
    else warnings.push('CRON_SECRET is unset; /api/internal/cron/run will reject HTTP cron calls');
  }

  if (cloud) {
    if (!process.env.APP_ENCRYPTION_KEY?.trim()) missing.push('APP_ENCRYPTION_KEY');
    if (!process.env.APP_PEPPER_SECRET?.trim()) missing.push('APP_PEPPER_SECRET');
    if (!process.env.RAZORPAY_KEY_ID?.trim()) missing.push('RAZORPAY_KEY_ID');
    if (!process.env.RAZORPAY_KEY_SECRET?.trim()) missing.push('RAZORPAY_KEY_SECRET');
    if (!process.env.RAZORPAY_WEBHOOK_SECRET?.trim()) missing.push('RAZORPAY_WEBHOOK_SECRET');
    if (!process.env.GATE_PASS_SECRET?.trim()) missing.push('GATE_PASS_SECRET');
    if (!process.env.RESEND_API_KEY?.trim() && !process.env.SMTP_WEBHOOK_URL?.trim()) {
      warnings.push('Neither RESEND_API_KEY nor SMTP_WEBHOOK_URL is set; outbound emails will fail until configured.');
    }
  } else {
    if (!process.env.APP_ENCRYPTION_KEY?.trim() || !process.env.APP_PEPPER_SECRET?.trim()) {
      warnings.push('APP_ENCRYPTION_KEY / APP_PEPPER_SECRET unset; using deterministic local-dev crypto fallback');
    }
    if (!process.env.RAZORPAY_KEY_ID?.trim()) warnings.push('Razorpay keys unset; running local test/sandbox mode');
  }

  const ok = missing.length === 0;
  if (!validatedOnce) {
    validatedOnce = true;
    if (!ok) {
      console.error(
        JSON.stringify({
          level: 'error',
          timestamp: new Date().toISOString(),
          event: 'env.validation.failed',
          mode: cloud ? 'cloud-production' : 'local',
          missing,
        }),
      );
    } else if (warnings.length > 0 && process.env.NODE_ENV !== 'test') {
      console.warn(
        JSON.stringify({
          level: 'warn',
          timestamp: new Date().toISOString(),
          event: 'env.validation.warnings',
          mode: cloud ? 'cloud-production' : 'local',
          warnings,
        }),
      );
    }
  }

  if (!ok && options?.throwOnMissing && cloud) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }

  return {
    ok,
    mode: cloud ? 'cloud-production' : 'local',
    missing,
    warnings,
  };
}
