import {z} from 'zod';
import {
  AUDIT_MARKETPLACES,
  AUDIT_TYPES,
  normalizeAuditIndianPhone,
} from './free-audit-constants';

export * from './free-audit-constants';

export const freeAuditSubmissionSchema=z.object({
  name:z.string().trim().min(2,'Enter your full name (at least 2 characters).').max(150),
  phone:z.string().trim().min(10,'Enter a valid 10-digit Indian mobile number (+91).').max(24)
    .refine(val=>normalizeAuditIndianPhone(val)!==null,'Enter a valid 10-digit Indian mobile number starting with 6–9.'),
  email:z.union([z.literal(''),z.string().trim().max(180).pipe(z.email('Enter a valid email address.'))]).optional().default(''),
  marketplaces:z.array(z.enum(AUDIT_MARKETPLACES)).min(1,'Select at least one marketplace to audit.').max(9),
  language:z.enum(['English','हिन्दी','தமிழ்','ಕನ್ನಡ','తెలుగు','मराठी']).default('English'),
  auditType:z.enum(AUDIT_TYPES).default('Full Seller Account Audit'),
  notes:z.string().trim().max(600).optional().default(''),
  pageUrl:z.string().trim().max(320).optional().default('/'),
  website_url:z.string().max(200).optional().default(''),
});

export type FreeAuditSubmissionInput=z.infer<typeof freeAuditSubmissionSchema>;
