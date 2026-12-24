import type { Prisma } from '@prisma/client';
import {
  blindIndex,
  blindIndexCandidates,
  decryptField,
  decryptJsonField,
  encryptField,
  encryptJsonField,
  isEncrypted,
} from './crypto';

if (typeof window !== 'undefined') {
  throw new Error('backend/db/pii.ts is strictly server-only and must never be imported in client code.');
}

const aad = (table: string, column: string, recordId: string) => `${table}:${column}:${recordId}`;

function cleanOptional(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

// ============================================================================
// User
// ============================================================================

export function encryptUserPhoneFields(userId: string, phone: string | null | undefined): {
  phone: string | null;
  phoneHash: string | null;
} {
  const clean = cleanOptional(phone);
  if (!clean) return { phone: null, phoneHash: null };
  return {
    phone: encryptField(clean, { aad: aad('User', 'phone', userId) }),
    phoneHash: blindIndex(clean, 'phone'),
  };
}

export function decryptUserPhone(row: { id: string; phone: string | null }): string | null {
  return decryptField(row.phone, { aad: aad('User', 'phone', row.id) });
}

export function userPhoneLookupWhere(phone: string): Prisma.UserWhereInput {
  const clean = phone.trim();
  const hashes = blindIndexCandidates(clean, 'phone');
  return {
    OR: [
      ...(hashes.length ? [{ phoneHash: { in: hashes } }] : []),
      { phone: clean },
    ],
  };
}

// ============================================================================
// SellerProfile
// ============================================================================

export function encryptSellerProfileFields(
  profileId: string,
  input: {
    gstin?: string | null;
    pan?: string | null;
    registeredAddress?: string | null;
    bankAccountNumber?: string | null;
    bankIfsc?: string | null;
    razorpayAccountId?: string | null;
  },
): {
  gstin?: string | null;
  gstinHash?: string | null;
  pan?: string | null;
  panHash?: string | null;
  registeredAddress?: string | null;
  bankAccountNumber?: string | null;
  bankAccountLast4?: string | null;
  bankIfsc?: string | null;
  razorpayAccountId?: string | null;
} {
  const out: {
    gstin?: string | null;
    gstinHash?: string | null;
    pan?: string | null;
    panHash?: string | null;
    registeredAddress?: string | null;
    bankAccountNumber?: string | null;
    bankAccountLast4?: string | null;
    bankIfsc?: string | null;
    razorpayAccountId?: string | null;
  } = {};

  if ('gstin' in input) {
    const clean = cleanOptional(input.gstin);
    const upper = clean ? (isEncrypted(clean) ? clean : clean.toUpperCase()) : null;
    out.gstin = upper ? encryptField(upper, { aad: aad('SellerProfile', 'gstin', profileId) }) : null;
    const plainForHash = upper && isEncrypted(upper) ? decryptField(upper, { aad: aad('SellerProfile', 'gstin', profileId) }) : upper;
    out.gstinHash = blindIndex(plainForHash, 'gstin');
  }
  if ('pan' in input) {
    const clean = cleanOptional(input.pan);
    const upper = clean ? (isEncrypted(clean) ? clean : clean.toUpperCase()) : null;
    out.pan = upper ? encryptField(upper, { aad: aad('SellerProfile', 'pan', profileId) }) : null;
    const plainForHash = upper && isEncrypted(upper) ? decryptField(upper, { aad: aad('SellerProfile', 'pan', profileId) }) : upper;
    out.panHash = blindIndex(plainForHash, 'pan');
  }
  if ('registeredAddress' in input) {
    const clean = cleanOptional(input.registeredAddress);
    out.registeredAddress = clean
      ? encryptField(clean, { aad: aad('SellerProfile', 'registeredAddress', profileId) })
      : null;
  }
  if ('bankAccountNumber' in input) {
    const clean = cleanOptional(input.bankAccountNumber);
    const plain = clean && isEncrypted(clean)
      ? decryptField(clean, { aad: aad('SellerProfile', 'bankAccountNumber', profileId) })
      : clean;
    out.bankAccountNumber = plain
      ? encryptField(plain, { aad: aad('SellerProfile', 'bankAccountNumber', profileId) })
      : null;
    out.bankAccountLast4 = plain ? plain.slice(-4) : null;
  }
  if ('bankIfsc' in input) {
    const clean = cleanOptional(input.bankIfsc);
    const upper = clean ? (isEncrypted(clean) ? clean : clean.toUpperCase()) : null;
    out.bankIfsc = upper
      ? encryptField(upper, { aad: aad('SellerProfile', 'bankIfsc', profileId) })
      : null;
  }
  if ('razorpayAccountId' in input) {
    const clean = cleanOptional(input.razorpayAccountId);
    out.razorpayAccountId = clean
      ? encryptField(clean, { aad: aad('SellerProfile', 'razorpayAccountId', profileId) })
      : null;
  }
  return out;
}

export function decryptSellerProfile<
  T extends {
    id: string;
    gstin: string | null;
    pan: string | null;
    registeredAddress: string | null;
    bankAccountNumber?: string | null;
    bankIfsc?: string | null;
    razorpayAccountId?: string | null;
  },
>(row: T): T {
  return {
    ...row,
    gstin: decryptField(row.gstin, { aad: aad('SellerProfile', 'gstin', row.id) }),
    pan: decryptField(row.pan, { aad: aad('SellerProfile', 'pan', row.id) }),
    registeredAddress: decryptField(row.registeredAddress, {
      aad: aad('SellerProfile', 'registeredAddress', row.id),
    }),
    ...(row.bankAccountNumber !== undefined
      ? {
          bankAccountNumber: decryptField(row.bankAccountNumber, {
            aad: aad('SellerProfile', 'bankAccountNumber', row.id),
          }),
        }
      : {}),
    ...(row.bankIfsc !== undefined
      ? {
          bankIfsc: decryptField(row.bankIfsc, {
            aad: aad('SellerProfile', 'bankIfsc', row.id),
          }),
        }
      : {}),
    ...(row.razorpayAccountId !== undefined
      ? {
          razorpayAccountId: decryptField(row.razorpayAccountId, {
            aad: aad('SellerProfile', 'razorpayAccountId', row.id),
          }),
        }
      : {}),
  };
}

// ============================================================================
// CrmCustomer & CustomerAddress
// ============================================================================

export function encryptCrmCustomerFields(
  customerId: string,
  input: {
    email?: string;
    phone?: string;
    whatsapp?: string | null;
    gst?: string | null;
  },
): {
  email?: string;
  emailHash?: string | null;
  phone?: string;
  phoneHash?: string | null;
  whatsapp?: string | null;
  gst?: string | null;
  gstHash?: string | null;
} {
  const out: {
    email?: string;
    emailHash?: string | null;
    phone?: string;
    phoneHash?: string | null;
    whatsapp?: string | null;
    gst?: string | null;
    gstHash?: string | null;
  } = {};

  if (input.email !== undefined) {
    const lower = isEncrypted(input.email) ? input.email : input.email.trim().toLowerCase();
    out.email = encryptField(lower, { aad: aad('CrmCustomer', 'email', customerId) }) ?? lower;
    const plain = isEncrypted(lower) ? decryptField(lower, { aad: aad('CrmCustomer', 'email', customerId) }) : lower;
    out.emailHash = blindIndex(plain, 'email');
  }
  if (input.phone !== undefined) {
    const clean = isEncrypted(input.phone) ? input.phone : input.phone.trim();
    out.phone = encryptField(clean, { aad: aad('CrmCustomer', 'phone', customerId) }) ?? clean;
    const plain = isEncrypted(clean) ? decryptField(clean, { aad: aad('CrmCustomer', 'phone', customerId) }) : clean;
    out.phoneHash = blindIndex(plain, 'phone');
  }
  if ('whatsapp' in input) {
    const clean = cleanOptional(input.whatsapp);
    out.whatsapp = clean ? encryptField(clean, { aad: aad('CrmCustomer', 'whatsapp', customerId) }) : null;
  }
  if ('gst' in input) {
    const clean = cleanOptional(input.gst);
    const upper = clean ? (isEncrypted(clean) ? clean : clean.toUpperCase()) : null;
    out.gst = upper ? encryptField(upper, { aad: aad('CrmCustomer', 'gst', customerId) }) : null;
    const plain = upper && isEncrypted(upper) ? decryptField(upper, { aad: aad('CrmCustomer', 'gst', customerId) }) : upper;
    out.gstHash = blindIndex(plain, 'gstin');
  }
  return out;
}

export function decryptCrmCustomer<
  T extends {
    id: string;
    email: string;
    phone: string;
    whatsapp?: string | null;
    gst?: string | null;
  },
>(row: T): T {
  return {
    ...row,
    email: decryptField(row.email, { aad: aad('CrmCustomer', 'email', row.id) }) ?? row.email,
    phone: decryptField(row.phone, { aad: aad('CrmCustomer', 'phone', row.id) }) ?? row.phone,
    ...('whatsapp' in row
      ? { whatsapp: decryptField(row.whatsapp ?? null, { aad: aad('CrmCustomer', 'whatsapp', row.id) }) }
      : {}),
    ...('gst' in row
      ? { gst: decryptField(row.gst ?? null, { aad: aad('CrmCustomer', 'gst', row.id) }) }
      : {}),
  };
}

export function crmCustomerLookupWhere(params: {
  userId?: string | null;
  email?: string | null;
  phone?: string | null;
}): Prisma.CrmCustomerWhereInput {
  const or: Prisma.CrmCustomerWhereInput[] = [];
  if (params.userId) {
    or.push({ userId: params.userId });
  }
  if (params.email?.trim()) {
    const cleanEmail = params.email.trim().toLowerCase();
    const hashes = blindIndexCandidates(cleanEmail, 'email');
    if (hashes.length) or.push({ emailHash: { in: hashes } });
    or.push({ email: cleanEmail });
  }
  if (params.phone?.trim()) {
    const cleanPhone = params.phone.trim();
    const hashes = blindIndexCandidates(cleanPhone, 'phone');
    if (hashes.length) or.push({ phoneHash: { in: hashes } });
    or.push({ phone: cleanPhone });
  }
  return or.length === 1 ? or[0] : { OR: or };
}

export function encryptCustomerAddressFields(
  addressId: string,
  input: { address: string; pincode: string },
): { address: string; pincode: string } {
  return {
    address: input.address
      ? encryptField(input.address, { aad: aad('CustomerAddress', 'address', addressId) }) ?? input.address
      : '',
    pincode: input.pincode
      ? encryptField(input.pincode, { aad: aad('CustomerAddress', 'pincode', addressId) }) ?? input.pincode
      : '',
  };
}

export function decryptCustomerAddress<T extends { id: string; address: string; pincode: string }>(
  row: T,
): T {
  return {
    ...row,
    address: decryptField(row.address, { aad: aad('CustomerAddress', 'address', row.id) }) ?? row.address,
    pincode: decryptField(row.pincode, { aad: aad('CustomerAddress', 'pincode', row.id) }) ?? row.pincode,
  };
}

// ============================================================================
// Order & WarehouseBooking
// ============================================================================

export function encryptOrderPiiFields(
  orderId: string,
  input: {
    customerEmail?: string | null;
    customerPhone?: string | null;
    billingGstin?: string | null;
    shippingAddressJson?: unknown;
  },
): {
  customerEmail: string | null;
  customerEmailHash: string | null;
  customerPhone: string | null;
  customerPhoneHash: string | null;
  billingGstin: string | null;
  shippingAddressJson?: Prisma.InputJsonValue;
} {
  const email = cleanOptional(input.customerEmail)?.toLowerCase() ?? null;
  const phone = cleanOptional(input.customerPhone);
  const gstin = cleanOptional(input.billingGstin)?.toUpperCase() ?? null;
  const encShip =
    input.shippingAddressJson !== undefined && input.shippingAddressJson !== null
      ? (encryptJsonField(input.shippingAddressJson, {
          aad: aad('Order', 'shippingAddressJson', orderId),
        }) as Prisma.InputJsonValue)
      : undefined;

  return {
    customerEmail: email ? encryptField(email, { aad: aad('Order', 'customerEmail', orderId) }) : null,
    customerEmailHash: blindIndex(email, 'email'),
    customerPhone: phone ? encryptField(phone, { aad: aad('Order', 'customerPhone', orderId) }) : null,
    customerPhoneHash: blindIndex(phone, 'phone'),
    billingGstin: gstin ? encryptField(gstin, { aad: aad('Order', 'billingGstin', orderId) }) : null,
    ...(encShip !== undefined ? { shippingAddressJson: encShip } : {}),
  };
}

export function decryptOrderPii<
  T extends {
    id: string;
    customerEmail: string | null;
    customerPhone: string | null;
    billingGstin: string | null;
    shippingAddressJson: unknown;
  },
>(row: T): T {
  return {
    ...row,
    customerEmail: decryptField(row.customerEmail, { aad: aad('Order', 'customerEmail', row.id) }),
    customerPhone: decryptField(row.customerPhone, { aad: aad('Order', 'customerPhone', row.id) }),
    billingGstin: decryptField(row.billingGstin, { aad: aad('Order', 'billingGstin', row.id) }),
    shippingAddressJson: decryptJsonField(row.shippingAddressJson, {
      aad: aad('Order', 'shippingAddressJson', row.id),
    }),
  };
}

export function encryptWarehouseBookingPiiFields(
  bookingId: string,
  input: {
    customerName?: string | null;
    customerEmail?: string | null;
    customerPhone?: string | null;
    gstin?: string | null;
    receivingAddress?: string | null;
  },
): {
  customerName: string | null;
  customerEmail: string | null;
  customerEmailHash: string | null;
  customerPhone: string | null;
  customerPhoneHash: string | null;
  gstin: string | null;
  receivingAddress: string | null;
} {
  const name = cleanOptional(input.customerName);
  const email = cleanOptional(input.customerEmail)?.toLowerCase() ?? null;
  const phone = cleanOptional(input.customerPhone);
  const gstin = cleanOptional(input.gstin)?.toUpperCase() ?? null;
  const receivingAddress = cleanOptional(input.receivingAddress);

  return {
    customerName: name ? encryptField(name, { aad: aad('WarehouseBooking', 'customerName', bookingId) }) : null,
    customerEmail: email ? encryptField(email, { aad: aad('WarehouseBooking', 'customerEmail', bookingId) }) : null,
    customerEmailHash: blindIndex(email, 'email'),
    customerPhone: phone ? encryptField(phone, { aad: aad('WarehouseBooking', 'customerPhone', bookingId) }) : null,
    customerPhoneHash: blindIndex(phone, 'phone'),
    gstin: gstin ? encryptField(gstin, { aad: aad('WarehouseBooking', 'gstin', bookingId) }) : null,
    receivingAddress: receivingAddress
      ? encryptField(receivingAddress, { aad: aad('WarehouseBooking', 'receivingAddress', bookingId) })
      : null,
  };
}

export function decryptWarehouseBookingPii<
  T extends {
    id: string;
    customerName: string | null;
    customerEmail: string | null;
    customerPhone: string | null;
    gstin: string | null;
    receivingAddress: string | null;
  },
>(row: T): T {
  return {
    ...row,
    customerName: decryptField(row.customerName, { aad: aad('WarehouseBooking', 'customerName', row.id) }),
    customerEmail: decryptField(row.customerEmail, { aad: aad('WarehouseBooking', 'customerEmail', row.id) }),
    customerPhone: decryptField(row.customerPhone, { aad: aad('WarehouseBooking', 'customerPhone', row.id) }),
    gstin: decryptField(row.gstin, { aad: aad('WarehouseBooking', 'gstin', row.id) }),
    receivingAddress: decryptField(row.receivingAddress, {
      aad: aad('WarehouseBooking', 'receivingAddress', row.id),
    }),
  };
}

// ============================================================================
// Workspace, WorkspaceSubscription, WorkspaceWebhook
// ============================================================================

export function encryptWorkspacePiiFields(
  workspaceId: string,
  input: { gstin?: string | null; billingEmail?: string | null },
): { gstin?: string | null; billingEmail?: string | null } {
  const out: { gstin?: string | null; billingEmail?: string | null } = {};
  if ('gstin' in input) {
    const clean = cleanOptional(input.gstin);
    const upper = clean ? (isEncrypted(clean) ? clean : clean.toUpperCase()) : null;
    out.gstin = upper ? encryptField(upper, { aad: aad('Workspace', 'gstin', workspaceId) }) : null;
  }
  if ('billingEmail' in input) {
    const clean = cleanOptional(input.billingEmail);
    const lower = clean ? (isEncrypted(clean) ? clean : clean.toLowerCase()) : null;
    out.billingEmail = lower ? encryptField(lower, { aad: aad('Workspace', 'billingEmail', workspaceId) }) : null;
  }
  return out;
}

export function decryptWorkspacePii<
  T extends { id: string; gstin?: string | null; billingEmail?: string | null },
>(row: T): T {
  return {
    ...row,
    ...('gstin' in row
      ? { gstin: decryptField(row.gstin ?? null, { aad: aad('Workspace', 'gstin', row.id) }) }
      : {}),
    ...('billingEmail' in row
      ? { billingEmail: decryptField(row.billingEmail ?? null, { aad: aad('Workspace', 'billingEmail', row.id) }) }
      : {}),
  };
}

export function encryptMandateRef(subscriptionId: string, mandateRef: string | null | undefined): string | null {
  const clean = cleanOptional(mandateRef);
  return clean ? encryptField(clean, { aad: aad('WorkspaceSubscription', 'mandateRef', subscriptionId) }) : null;
}

export function decryptMandateRef(row: { id: string; mandateRef: string | null }): string | null {
  return decryptField(row.mandateRef, { aad: aad('WorkspaceSubscription', 'mandateRef', row.id) });
}

export function encryptWebhookSecret(webhookId: string, secret: string): string {
  return encryptField(secret, { aad: aad('WorkspaceWebhook', 'secret', webhookId) }) ?? secret;
}

export function decryptWebhookSecret(row: { id: string; secret: string }): string {
  return decryptField(row.secret, { aad: aad('WorkspaceWebhook', 'secret', row.id) }) ?? row.secret;
}

// ============================================================================
// Sensitive Legacy Entry JSON Kinds (profile, booking, order, lead)
// ============================================================================

const ENTRY_PII_FIELDS: Record<string, readonly string[]> = {
  profile: ['phone', 'gst', 'address'],
  booking: ['phone', 'email', 'gst', 'billingAddress', 'emergency', 'receivingAddress'],
  order: ['phone', 'email', 'gst', 'address', 'billingAddress'],
  lead: ['phone', 'email', 'contact'],
};

export function isSensitiveEntryKind(kind: string): boolean {
  return Object.prototype.hasOwnProperty.call(ENTRY_PII_FIELDS, kind);
}

/**
 * Symmetrically encrypts ONLY the PII string fields on sensitive Entry kinds.
 * Never mutates financial numbers, frozen invoice snapshots, or quoteToken fields.
 */
export function encryptEntrySensitiveData(
  kind: string,
  key: string,
  data: Record<string, unknown>,
  options?: { forceReencrypt?: boolean },
): Record<string, unknown> {
  const fields = ENTRY_PII_FIELDS[kind];
  if (!fields) return data;
  const next: Record<string, unknown> = { ...data };
  for (const field of fields) {
    const val = next[field];
    if (typeof val === 'string' && val.trim().length > 0) {
      next[field] = encryptField(val, {
        aad: aad(`Entry:${kind}`, field, key),
        forceReencrypt: options?.forceReencrypt,
      });
    }
  }
  return next;
}

export function decryptEntrySensitiveData(
  kind: string,
  key: string,
  data: Record<string, unknown>,
): Record<string, unknown> {
  const fields = ENTRY_PII_FIELDS[kind];
  if (!fields) return data;
  let changed = false;
  const next: Record<string, unknown> = { ...data };
  for (const field of fields) {
    const val = next[field];
    if (typeof val === 'string' && val.startsWith('enc:')) {
      next[field] = decryptField(val, { aad: aad(`Entry:${kind}`, field, key) });
      changed = true;
    }
  }
  return changed ? next : data;
}

// ============================================================================
// Employee PII (phone + phoneHash, email + emailHash)
// ============================================================================

export function encryptEmployeeFields(
  employeeId: string,
  input: { phone?: string | null; email?: string | null },
  options?: { forceReencrypt?: boolean },
): {
  phone?: string;
  phoneHash?: string | null;
  email?: string | null;
  emailHash?: string | null;
} {
  const out: {
    phone?: string;
    phoneHash?: string | null;
    email?: string | null;
    emailHash?: string | null;
  } = {};

  if ('phone' in input && typeof input.phone === 'string') {
    const cleanPhone = input.phone.trim();
    const plain = isEncrypted(cleanPhone)
      ? decryptField(cleanPhone, { aad: aad('Employee', 'phone', employeeId) })
      : cleanPhone;
    out.phone = cleanPhone
      ? encryptField(cleanPhone, {
          aad: aad('Employee', 'phone', employeeId),
          forceReencrypt: options?.forceReencrypt,
        }) ?? cleanPhone
      : '';
    out.phoneHash = blindIndex(plain, 'phone');
  }

  if ('email' in input) {
    const clean = cleanOptional(input.email);
    const normalized = clean && !isEncrypted(clean) ? clean.toLowerCase() : clean;
    out.email = normalized
      ? encryptField(normalized, {
          aad: aad('Employee', 'email', employeeId),
          forceReencrypt: options?.forceReencrypt,
        })
      : null;
    const plainForHash =
      normalized && isEncrypted(normalized)
        ? decryptField(normalized, { aad: aad('Employee', 'email', employeeId) })
        : normalized;
    out.emailHash = blindIndex(plainForHash, 'email');
  }

  return out;
}

export function decryptEmployeePii<
  T extends { id: string; phone: string; email?: string | null },
>(row: T): T {
  return {
    ...row,
    phone: decryptField(row.phone, { aad: aad('Employee', 'phone', row.id) }) ?? row.phone,
    ...('email' in row
      ? { email: decryptField(row.email ?? null, { aad: aad('Employee', 'email', row.id) }) }
      : {}),
  };
}
