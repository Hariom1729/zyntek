import { getAppBaseUrl } from './env';

export interface RenderedTemplate {
  subject: string;
  html: string;
  text: string;
  whatsappText: string;
  payload: Record<string, unknown>;
}

/**
 * Normalizes Indian phone numbers to +91XXXXXXXXXX format (or preserves valid E.164 numbers).
 */
export function normalizeIndianPhone(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  // Standard 10-digit Indian mobile number starting 6-9
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  // Leading 0 + 10 digits
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }
  // 91 + 10 digits
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+91${digits.slice(2)}`;
  }
  // International E.164 when explicitly formatted with +
  if (trimmed.startsWith('+') && digits.length >= 10 && digits.length <= 15 && !digits.startsWith('0')) {
    return `+${digits}`;
  }
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatINRFromPaise(paise?: number | null): string {
  const num = Number(paise ?? 0) / 100;
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(num)}`;
}

function renderZyntekEmailHtml(opts: {
  preheader: string;
  heading: string;
  badge: string;
  bodyLines: string[];
  details: Array<{ label: string; value: string }>;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const detailRows = opts.details
    .map(
      (d) =>
        `<tr>
          <td style="padding:9px 0;border-bottom:1px solid #EAEAEA;color:#666666;font-size:13px;width:42%;vertical-align:top;">${escapeHtml(d.label)}</td>
          <td style="padding:9px 0;border-bottom:1px solid #EAEAEA;color:#111111;font-size:13px;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;vertical-align:top;">${escapeHtml(d.value)}</td>
        </tr>`,
    )
    .join('');

  const paragraphs = opts.bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 12px;color:#333333;font-size:14px;line-height:1.6;">${escapeHtml(line)}</p>`,
    )
    .join('');

  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:24px 0 8px;">
          <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#111111;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;padding:11px 20px;border-radius:8px;letter-spacing:0.01em;">${escapeHtml(opts.ctaLabel)}</a>
        </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#F5F5F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111111;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F5F5F5;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E2E2E2;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="padding:22px 28px;border-bottom:1px solid #EAEAEA;background:#FFFFFF;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size:16px;font-weight:800;letter-spacing:0.06em;color:#111111;">ZYNTEK.</td>
                  <td align="right"><span style="display:inline-block;padding:4px 10px;border:1px solid #E5E3DD;border-radius:3px;background:#F7F1E5;font-size:11px;font-weight:600;color:#806022;text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(opts.badge)}</span></td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;font-weight:700;color:#111111;">${escapeHtml(opts.heading)}</h1>
              ${paragraphs}
              ${
                detailRows
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 8px;border-top:1px solid #EAEAEA;">${detailRows}</table>`
                  : ''
              }
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#FAFAFA;border-top:1px solid #EAEAEA;font-size:12px;line-height:1.5;color:#666666;">
              ${escapeHtml(opts.footerNote ?? 'ZYNTEK Logistics & Ecommerce Operations · Automated transactional update')}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildBookingConfirmedTemplate(input: {
  bookingKey: string;
  facilityName: string;
  city?: string;
  positionCodes: string[];
  start: string;
  end: string;
  totalPaise: number;
  paymentId: string;
}): RenderedTemplate {
  const base = getAppBaseUrl();
  const trackUrl = `${base}/track?ref=${encodeURIComponent(input.bookingKey)}`;
  const confirmationUrl = `${base}/warehouse-booking/confirmation/${encodeURIComponent(input.bookingKey)}`;
  const bays = input.positionCodes.length ? input.positionCodes.join(', ') : 'Assigned at dock';
  const totalInr = formatINRFromPaise(input.totalPaise);

  const subject = `Warehouse booking confirmed · ${input.bookingKey} (${input.facilityName})`;
  const text = [
    `Your ZYNTEK warehouse storage booking ${input.bookingKey} is confirmed.`,
    `Facility: ${input.facilityName}${input.city ? ` (${input.city})` : ''}`,
    `Positions: ${bays}`,
    `Dates: ${input.start} to ${input.end}`,
    `Total Paid: ${totalInr}`,
    `Razorpay Payment ID: ${input.paymentId}`,
    `Confirmation & QR Gate Pass: ${confirmationUrl}`,
    `Public Tracker: ${trackUrl}`,
  ].join('\n');

  const html = renderZyntekEmailHtml({
    preheader: `Confirmed ${input.bookingKey} at ${input.facilityName} · ${totalInr}`,
    heading: 'Warehouse booking confirmed',
    badge: 'Booking Confirmed',
    bodyLines: [
      `Your storage reservation ${input.bookingKey} is locked in and active. Present your QR gate pass upon vehicle arrival.`,
    ],
    details: [
      { label: 'Booking Reference', value: input.bookingKey },
      { label: 'Warehouse Facility', value: input.city ? `${input.facilityName} · ${input.city}` : input.facilityName },
      { label: 'Assigned Slots', value: bays },
      { label: 'Storage Window', value: `${input.start} → ${input.end}` },
      { label: 'Amount Paid (incl. GST/Deposit)', value: totalInr },
      { label: 'Payment ID', value: input.paymentId },
    ],
    ctaLabel: 'Open Confirmation & Receipt',
    ctaUrl: confirmationUrl,
    footerNote: `Track live arrival & receipt status anytime at ${trackUrl}`,
  });

  const whatsappText = `*ZYNTEK Booking Confirmed*\nRef: ${input.bookingKey}\nWarehouse: ${input.facilityName}\nSlots: ${bays}\nDates: ${input.start} to ${input.end}\nPaid: ${totalInr} (${input.paymentId})\nTrack: ${trackUrl}`;

  return {
    subject,
    html,
    text,
    whatsappText,
    payload: {
      bookingKey: input.bookingKey,
      facilityName: input.facilityName,
      city: input.city ?? null,
      positionCodes: input.positionCodes,
      start: input.start,
      end: input.end,
      totalPaise: input.totalPaise,
      paymentId: input.paymentId,
      confirmationUrl,
      trackUrl,
      html,
      text,
    },
  };
}

export function buildOrderConfirmedTemplate(input: {
  orderKey: string;
  itemsSummary: string;
  totalPaise: number;
  paymentId: string;
}): RenderedTemplate {
  const base = getAppBaseUrl();
  const trackUrl = `${base}/track?ref=${encodeURIComponent(input.orderKey)}`;
  const accountUrl = `${base}/account`;
  const totalInr = formatINRFromPaise(input.totalPaise);

  const subject = `Order confirmed · ${input.orderKey}`;
  const text = [
    `Thank you for your ZYNTEK order ${input.orderKey}.`,
    `Items: ${input.itemsSummary}`,
    `Total Paid: ${totalInr}`,
    `Payment ID: ${input.paymentId}`,
    `Track order: ${trackUrl}`,
  ].join('\n');

  const html = renderZyntekEmailHtml({
    preheader: `Order ${input.orderKey} confirmed (${totalInr})`,
    heading: 'Order payment confirmed',
    badge: 'Order Paid',
    bodyLines: [
      `We received your payment for order ${input.orderKey}. Our fulfillment desk is preparing your items for dispatch.`,
    ],
    details: [
      { label: 'Order ID', value: input.orderKey },
      { label: 'Items', value: input.itemsSummary },
      { label: 'Total Paid', value: totalInr },
      { label: 'Razorpay Payment ID', value: input.paymentId },
    ],
    ctaLabel: 'Track Order Status',
    ctaUrl: trackUrl,
    footerNote: `Download your PDF receipt from ${accountUrl}`,
  });

  const whatsappText = `*ZYNTEK Order Confirmed*\nOrder: ${input.orderKey}\nItems: ${input.itemsSummary}\nPaid: ${totalInr}\nTrack: ${trackUrl}`;

  return {
    subject,
    html,
    text,
    whatsappText,
    payload: {
      orderKey: input.orderKey,
      itemsSummary: input.itemsSummary,
      totalPaise: input.totalPaise,
      paymentId: input.paymentId,
      trackUrl,
      html,
      text,
    },
  };
}

export function buildOrderDispatchedTemplate(input: {
  orderKey: string;
  status: string;
  itemsSummary: string;
}): RenderedTemplate {
  const base = getAppBaseUrl();
  const trackUrl = `${base}/track?ref=${encodeURIComponent(input.orderKey)}`;
  const statusLabel = input.status.toUpperCase();

  const subject = `Order update (${statusLabel}) · ${input.orderKey}`;
  const text = [
    `Your ZYNTEK order ${input.orderKey} is now marked as ${statusLabel}.`,
    `Items: ${input.itemsSummary}`,
    `Live tracking: ${trackUrl}`,
  ].join('\n');

  const html = renderZyntekEmailHtml({
    preheader: `Order ${input.orderKey} is now ${statusLabel}`,
    heading: `Order ${input.status === 'completed' ? 'completed' : 'dispatched'}`,
    badge: statusLabel,
    bodyLines: [
      `Your order ${input.orderKey} status has been updated to ${statusLabel}.`,
    ],
    details: [
      { label: 'Order ID', value: input.orderKey },
      { label: 'Status', value: statusLabel },
      { label: 'Items', value: input.itemsSummary },
    ],
    ctaLabel: 'View Live Tracking',
    ctaUrl: trackUrl,
  });

  const whatsappText = `*ZYNTEK Order Update*\nOrder ${input.orderKey} is now *${statusLabel}*.\nItems: ${input.itemsSummary}\nTrack: ${trackUrl}`;

  return {
    subject,
    html,
    text,
    whatsappText,
    payload: {
      orderKey: input.orderKey,
      status: input.status,
      itemsSummary: input.itemsSummary,
      trackUrl,
      html,
      text,
    },
  };
}

export function buildSellerKycTemplate(input: {
  businessName: string;
  status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED';
  notes?: string | null;
}): RenderedTemplate {
  const base = getAppBaseUrl();
  const sellerUrl = `${base}/seller`;
  const approved = input.status === 'VERIFIED';

  const subject = approved
    ? `Seller KYC Approved · ${input.businessName}`
    : `Seller KYC ${input.status} · ${input.businessName}`;
  const text = [
    approved
      ? `Congratulations! ${input.businessName} is verified on ZYNTEK Seller Hub.`
      : `Your seller verification status for ${input.businessName} is ${input.status}.`,
    input.notes ? `Reviewer note: ${input.notes}` : '',
    `Open Seller Hub: ${sellerUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = renderZyntekEmailHtml({
    preheader: `${input.businessName} KYC ${input.status}`,
    heading: approved ? 'Seller account verified' : `Seller verification ${input.status.toLowerCase()}`,
    badge: input.status,
    bodyLines: [
      approved
        ? `Your business verification for ${input.businessName} is approved. Live inbound ASN scheduling, loading dock booking, and dispatch tools are now unlocked.`
        : `Our compliance team reviewed ${input.businessName} and marked the submission as ${input.status}.`,
      ...(input.notes ? [`Reviewer notes: ${input.notes}`] : []),
    ],
    details: [
      { label: 'Business Name', value: input.businessName },
      { label: 'Verification Status', value: input.status },
      ...(input.notes ? [{ label: 'Reviewer Notes', value: input.notes }] : []),
    ],
    ctaLabel: 'Open Seller Hub',
    ctaUrl: sellerUrl,
  });

  const whatsappText = `*ZYNTEK Seller KYC ${input.status}*\nBusiness: ${input.businessName}${input.notes ? `\nNote: ${input.notes}` : ''}\nPortal: ${sellerUrl}`;

  return {
    subject,
    html,
    text,
    whatsappText,
    payload: {
      businessName: input.businessName,
      status: input.status,
      notes: input.notes ?? null,
      sellerUrl,
      html,
      text,
    },
  };
}

export function buildAsnEventTemplate(input: {
  asnKey: string;
  bookingKey: string;
  warehouseName: string;
  status: 'SCHEDULED' | 'RECEIVED' | 'DISCREPANCY';
  cartonCount: number;
  skuCount: number;
  note?: string | null;
}): RenderedTemplate {
  const base = getAppBaseUrl();
  const inboundUrl = `${base}/seller/inbound`;

  const subjectMap = {
    SCHEDULED: `Inbound ASN scheduled · ${input.asnKey} (${input.warehouseName})`,
    RECEIVED: `Inbound stock received · ${input.asnKey} (${input.warehouseName})`,
    DISCREPANCY: `Inbound ASN discrepancy reported · ${input.asnKey}`,
  };
  const badgeMap = {
    SCHEDULED: 'ASN Scheduled',
    RECEIVED: 'Goods Received',
    DISCREPANCY: 'Discrepancy Alert',
  };

  const subject = subjectMap[input.status];
  const text = [
    `ASN ${input.asnKey} for booking ${input.bookingKey} at ${input.warehouseName}: ${input.status}.`,
    `Cartons: ${input.cartonCount} · SKUs: ${input.skuCount}`,
    input.note ? `Note: ${input.note}` : '',
    `Seller Inbound Portal: ${inboundUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  const html = renderZyntekEmailHtml({
    preheader: `${input.asnKey} (${input.status}) at ${input.warehouseName}`,
    heading: subject,
    badge: badgeMap[input.status],
    bodyLines: [
      `Inbound Advance Shipping Notice ${input.asnKey} at ${input.warehouseName} has been updated to ${input.status}.`,
      ...(input.note ? [`Dock note: ${input.note}`] : []),
    ],
    details: [
      { label: 'ASN Reference', value: input.asnKey },
      { label: 'Booking Reference', value: input.bookingKey },
      { label: 'Warehouse', value: input.warehouseName },
      { label: 'Cartons / SKUs', value: `${input.cartonCount} cartons · ${input.skuCount} SKUs` },
      ...(input.note ? [{ label: 'Remarks', value: input.note }] : []),
    ],
    ctaLabel: 'View Inbound Shipment',
    ctaUrl: inboundUrl,
  });

  const whatsappText = `*ZYNTEK Inbound ${badgeMap[input.status]}*\nASN: ${input.asnKey}\nBooking: ${input.bookingKey}\nWarehouse: ${input.warehouseName}\nCartons: ${input.cartonCount}${input.note ? `\nNote: ${input.note}` : ''}`;

  return {
    subject,
    html,
    text,
    whatsappText,
    payload: {
      asnKey: input.asnKey,
      bookingKey: input.bookingKey,
      warehouseName: input.warehouseName,
      status: input.status,
      cartonCount: input.cartonCount,
      skuCount: input.skuCount,
      note: input.note ?? null,
      inboundUrl,
      html,
      text,
    },
  };
}

export function buildBookingExpiryReminderTemplate(input: {
  bookingKey: string;
  warehouseName: string;
  positionCodes: string[];
  endDate: string;
  daysLeft: number;
}): RenderedTemplate {
  const base = getAppBaseUrl();
  const renewUrl = `${base}/seller/warehouses`;
  const bays = input.positionCodes.length ? input.positionCodes.join(', ') : 'Assigned slots';

  const subject = `Storage booking expiring in ${input.daysLeft} day${input.daysLeft === 1 ? '' : 's'} · ${input.bookingKey}`;
  const text = [
    `Reminder: Your ZYNTEK warehouse booking ${input.bookingKey} at ${input.warehouseName} ends on ${input.endDate} (${input.daysLeft} days remaining).`,
    `Slots: ${bays}`,
    `Renew or schedule pickup: ${renewUrl}`,
  ].join('\n');

  const html = renderZyntekEmailHtml({
    preheader: `${input.bookingKey} expires in ${input.daysLeft} days (${input.endDate})`,
    heading: `Booking ends in ${input.daysLeft} days`,
    badge: `${input.daysLeft}d Reminder`,
    bodyLines: [
      `Your warehouse reservation ${input.bookingKey} at ${input.warehouseName} is scheduled to conclude on ${input.endDate}. Please renew storage dates or arrange outbound pickup to avoid overstay charges.`,
    ],
    details: [
      { label: 'Booking Reference', value: input.bookingKey },
      { label: 'Facility', value: input.warehouseName },
      { label: 'Reserved Bays', value: bays },
      { label: 'End Date', value: input.endDate },
      { label: 'Days Remaining', value: `${input.daysLeft} days` },
    ],
    ctaLabel: 'Manage Booking',
    ctaUrl: renewUrl,
  });

  const whatsappText = `*ZYNTEK Booking Reminder (${input.daysLeft}d left)*\nRef: ${input.bookingKey}\nWarehouse: ${input.warehouseName}\nSlots: ${bays}\nEnds: ${input.endDate}\nManage: ${renewUrl}`;

  return {
    subject,
    html,
    text,
    whatsappText,
    payload: {
      bookingKey: input.bookingKey,
      warehouseName: input.warehouseName,
      positionCodes: input.positionCodes,
      endDate: input.endDate,
      daysLeft: input.daysLeft,
      renewUrl,
      html,
      text,
    },
  };
}

export function buildPasswordResetTemplate(input: {
  resetUrl: string;
  expiresMinutes: number;
}): RenderedTemplate {
  const subject = 'Reset your ZYNTEK account password';
  const text = [
    'We received a request to reset your ZYNTEK password.',
    `Use this one-time link within ${input.expiresMinutes} minutes:`,
    input.resetUrl,
    'If you did not request this, you can safely ignore this message.',
  ].join('\n\n');

  const html = renderZyntekEmailHtml({
    preheader: `Reset your password (expires in ${input.expiresMinutes} minutes)`,
    heading: 'Reset your password',
    badge: 'Security Alert',
    bodyLines: [
      `A password reset was requested for your ZYNTEK account. Click below within ${input.expiresMinutes} minutes to set a new password.`,
      'Once your password is updated, all existing active sessions across every device will be signed out immediately.',
    ],
    details: [
      { label: 'Link Expiry', value: `${input.expiresMinutes} minutes` },
      { label: 'Scope', value: 'Single use · Revokes active sessions' },
    ],
    ctaLabel: 'Set New Password',
    ctaUrl: input.resetUrl,
    footerNote: 'If you did not request a password reset, no action is needed and your current password remains unchanged.',
  });

  return {
    subject,
    html,
    text,
    whatsappText: text,
    payload: {
      resetUrl: input.resetUrl,
      expiresMinutes: input.expiresMinutes,
      html,
      text,
    },
  };
}

export function buildOtpVerificationTemplate(input: {
  code: string;
  purpose: 'EMAIL_VERIFY' | 'PHONE_OTP';
  expiresMinutes: number;
}): RenderedTemplate {
  const isPhone = input.purpose === 'PHONE_OTP';
  const channelLabel = isPhone ? 'phone number' : 'email address';
  const subject = `Your ZYNTEK verification code: ${input.code}`;
  const text = `Your ZYNTEK ${channelLabel} verification code is ${input.code}. It expires in ${input.expiresMinutes} minutes. Do not share this code with anyone.`;

  const html = renderZyntekEmailHtml({
    preheader: `${input.code} is your ZYNTEK verification code`,
    heading: `Verify your ${channelLabel}`,
    badge: '6-Digit OTP',
    bodyLines: [
      `Enter the 6-digit verification code below to confirm your ${channelLabel} on ZYNTEK.`,
    ],
    details: [
      { label: 'Verification Code', value: input.code },
      { label: 'Valid For', value: `${input.expiresMinutes} minutes` },
      { label: 'Max Attempts', value: '5 tries' },
    ],
    footerNote: 'Never share this verification code with anyone.',
  });

  const whatsappText = `*ZYNTEK Verification Code*\nYour 6-digit code is *${input.code}* (valid ${input.expiresMinutes} min). Do not share this code.`;

  return {
    subject,
    html,
    text,
    whatsappText,
    payload: {
      purpose: input.purpose,
      expiresMinutes: input.expiresMinutes,
      html,
      text,
    },
  };
}
