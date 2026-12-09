# ZYNTEK Multi-Tenant 3PL & Warehouse SaaS — Admin & Operations Guide

## 1. Core Data Separation
ZYNTEK strictly separates three domains across PostgreSQL, APIs, UI, and Zeni Assistant:
1. **Public Catalogue (`Entry` kinds `product`, `service`)**: ZYNTEK's public ecommerce SKUs, services, and selling prices.
2. **Seller Private Warehouse Stock (`WarehouseInventory`, `SellerExpectedStock`)**: Strictly isolated per seller `Workspace`. Never leaks across seller companies or public routes.
3. **ZYNTEK Rates & SaaS Plans (`SubscriptionPlan`, `FacilityRatePolicy`, `UsageEvent`, `WorkspaceInvoice`)**: Storage, handling, pickup dispatch, and recurring monthly subscription plans billed in INR (calculated in integer paise).

---

## 2. Workspaces & Permissions
- **Seller Workspaces**: Sellers create company workspaces in `/seller/team`, invite teammates with expiring revocable tokens (`ZINV_...`), and switch active companies via the topbar **Workspace Switcher** (automatically resetting browser/Zeni context).
- **Roles & Permissions**:
  - `SELLER_OWNER`: Team management, bookings, inventory, billing, notification preferences, API keys, webhooks, Zeni briefings.
  - `SELLER_OPS`: Bookings, extensions, deliveries, discrepancy responses, pickups, CSV inventory, Zeni briefings.
  - `SELLER_FINANCE`: Billing preview, invoice statements, Razorpay payment settlement, Zeni financial briefings.
  - `WAREHOUSE_STAFF`: Facility-scoped check-in, digital goods receipts, receipt corrections, pickup handover confirmation (`StaffFacilityAccess`).
  - `ZYNTEK_ADMIN`: Global facilities, rate policies, subscription plans, public catalogue, staff assignments, ownership reconciliation, SaaS analytics.
- **Ownership Backfill**: Use **Admin -> Plans & Rates (`/admin/plans`) -> Run Ownership Backfill** to migrate legacy bookings/inventory/payments into seller workspaces. Records missing an identifiable owner are flagged `reconciliationRequired: true` and placed in the reconciliation queue.

---

## 3. Warehouse Door Operations (`/admin/receiving` & `/admin/inbox`)
- **QR Check-In**: Each confirmed booking generates an opaque `ZQR-...` token. Warehouse staff must be signed in and granted facility access (`StaffFacilityAccess`) for that warehouse.
- **Split Deliveries & Safe Retries**: Recording 8 of 10 cartons generates `GRN-...`, updates `WarehouseInventory`, and opens one deduped `DISCREPANCY` task (`"Review 2 missing cartons"`). Double-tapping **Confirm** with the same `idempotencyKey` replays safely without duplicating stock. Receiving the remaining 2 cartons later closes the original discrepancy task automatically.
- **Corrections & Handovers**: Any post-receipt correction records an immutable `GoodsReceiptCorrection` audit trail (staff email, timestamp, reason). Seller pickup requests schedule dock slots without reducing physical onsite stock until staff click **Confirm Handover**.

---

## 4. Billing Policies, Usage & Statements (`/admin/plans` & `/seller/billing`)
- **RESERVED vs OCCUPIED Basis**: Configure per facility in `/admin/plans`. Accepted bookings store a snapshot (`acceptedBillingPolicy`) so later rate edits take effect from `effectiveFrom` without retroactively rewriting active accepted quotes.
- **Monthly Statements**: Generating an invoice (`WorkspaceInvoice`) is idempotent per `(workspaceId, periodKey)`, subtracts prepaid booking credits automatically, and separates **Subscription Revenue** from **Variable Warehouse Charges** in `/admin/saas-analytics`. Corrections to finalized statements use `InvoiceAdjustment` rows.

---

## 5. Production Configuration Checklist
To move from local/sandbox mode to live production:
- **Payments (Razorpay Live)**: Set `RAZORPAY_MODE=live`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` (pointing Razorpay webhook to `/api/webhook/razorpay`). Recurring auto-debit mandates only unlock when live keys + customer `mandateRef` are configured.
- **Email Notifications**: Set `RESEND_API_KEY` + `EMAIL_FROM` (or `SMTP_WEBHOOK_URL`). Failed deliveries persist as `status: 'FAILED'` and can be retried from `/seller/settings`.
- **WhatsApp Alerts**: Set `WHATSAPP_API_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`. WhatsApp messages only send to recipients who explicitly opted in via Notification Preferences.
- **Security & Jobs**: Set strong unique `GATE_PASS_SECRET` and `JOB_SECRET` for scheduled cron jobs (`/api/jobs`).
