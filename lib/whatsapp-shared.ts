/**
 * Client-safe WhatsApp phone formatting and contextual click-to-chat URL builders.
 * Never imports server secrets, Prisma, or Node-only modules.
 */

export const DEFAULT_WHATSAPP_COUNTRY_CODE = '91';

/**
 * Normalizes a raw phone number into WhatsApp digit-only E.164 format (no leading `+`),
 * e.g. `9876543210` -> `919876543210`, `+91 98765-43210` -> `919876543210`, `09876543210` -> `919876543210`.
 */
export function normalizeWhatsAppDigits(
  raw: string | null | undefined,
  defaultCountryCode: string = DEFAULT_WHATSAPP_COUNTRY_CODE,
): string | null {
  if (!raw) return null;
  const cc = defaultCountryCode.replace(/\D/g, '') || DEFAULT_WHATSAPP_COUNTRY_CODE;
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `${cc}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `${cc}${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith(cc)) return digits;
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return null;
}

/**
 * Formats normalized digits into a human-readable E.164 string (`+919876543210`).
 */
export function formatWhatsAppE164(
  raw: string | null | undefined,
  defaultCountryCode: string = DEFAULT_WHATSAPP_COUNTRY_CODE,
): string | null {
  const digits = normalizeWhatsAppDigits(raw, defaultCountryCode);
  return digits ? `+${digits}` : null;
}

/**
 * Builds a clean `https://wa.me/<digits>?text=<encoded>` link.
 * Returns `null` if the target number is missing or invalid.
 */
export function buildWhatsAppUrl(
  phone: string | null | undefined,
  message?: string,
  defaultCountryCode: string = DEFAULT_WHATSAPP_COUNTRY_CODE,
): string | null {
  const digits = normalizeWhatsAppDigits(phone, defaultCountryCode);
  if (!digits) return null;
  const cleanMsg = (message ?? '').trim();
  if (!cleanMsg) return `https://wa.me/${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(cleanMsg)}`;
}

export function buildProductWhatsAppMessage(params: {
  title: string;
  sku?: string;
  priceLabel?: string;
  variant?: string;
}): string {
  const parts = [`Hi ZYNTEK, I'm interested in "${params.title}"`];
  if (params.variant) parts.push(`(Variant: ${params.variant})`);
  if (params.sku) parts.push(`[SKU: ${params.sku}]`);
  if (params.priceLabel) parts.push(`listed at ${params.priceLabel}`);
  return `${parts.join(' ')}. Could you share bulk pricing, GST invoice details, and dispatch timeline?`;
}

export function buildWarehouseWhatsAppMessage(params: {
  warehouseTitle: string;
  city?: string;
  dates?: string;
}): string {
  const location = params.city ? ` (${params.city})` : '';
  const window = params.dates ? ` for dates ${params.dates}` : '';
  return `Hi ZYNTEK, I would like to inquire about warehouse storage & fulfillment slots at ${params.warehouseTitle}${location}${window}. Please share current availability and onboarding details.`;
}

export function buildOrderOrBookingWhatsAppMessage(params: {
  reference: string;
  kind: 'booking' | 'order';
  facilityOrSummary?: string;
}): string {
  const label = params.kind === 'booking' ? 'warehouse booking' : 'order';
  const extra = params.facilityOrSummary ? ` (${params.facilityOrSummary})` : '';
  return `Hi ZYNTEK Support, I need assistance with my ${label} reference ${params.reference}${extra}.`;
}

export function buildGeneralWhatsAppMessage(topic?: string): string {
  if (topic?.trim()) {
    return `Hi ZYNTEK, I'd like to speak with your team regarding ${topic.trim()}.`;
  }
  return `Hi ZYNTEK, I'd like to discuss ecommerce fulfillment, marketplace management, or warehouse storage.`;
}
