# ZYNTEK Platform Handbook & Complete Feature Reference

> **Purpose:** Complete, codebase-verified guide covering the ZYNTEK storefront, Customer Portal (`/account`), Multi-Tenant Seller Hub (`/seller`), Admin & Warehouse Operations Center (`/admin`), Ask Zeni Assistant, booking & payment workflows, APIs, and local/production setup.

---

## 1. Architecture, Tech Stack & Core Separation

- **Stack:** Next.js 16.5 (`--webpack`), React 19, TypeScript, Prisma 6.19 + PostgreSQL (`btree_gist` exclusion constraint `StorageAllocation_warehouse_position_daterange_excl`), Tailwind v4 + modular CSS (`app/globals.css`, `app/cinematic.css`, `app/operations.css`, `app/warehouse-spaces.css`), `framer-motion`, `lucide-react`, `recharts`, `three` (3D warehouse scene), `pdf-lib` (B2B GST PDF invoices), `qrcode`, Razorpay Checkout & Webhooks, Web Audio API / Azure Speech / OpenAI-compatible LLM.
- **Theme System (Initial Light + Monochrome Dark):**
  - **Light Mode (Default):** Dimensional Layering (`#FFFFFF` elevated panels, `#F5F5F5` canvas, crisp `1px` borders, subtle shadows, `#4F46E5` / `#6366F1` accents).
  - **Dark Mode:** Strict monochrome (`#050505` canvas, `#0A0A0A` surfaces, `#111111` cards, `#181818` hover, `#292929` / `#444444` borders, `#FFFFFF` primary buttons with `#000000` text, natural unaltered colors on all photos/videos/3D canvases).
  - Pre-hydration inline script in `app/layout.tsx` avoids flash-of-unstyled-content (FOUC).
- **Three Strictly Separated Business Domains:**
  1. **ZYNTEK Public Catalogue (`Entry` kinds `product`, `service`)**: ZYNTEK’s public ecommerce SKUs, consulting/management packages, and selling prices.
  2. **Seller Private Warehouse Inventory (`WarehouseInventory`, `SellerExpectedStock`)**: Strictly isolated per seller `Workspace` (`workspaceId`). Never mixes with public products or other sellers.
  3. **ZYNTEK Rates & SaaS Billing (`SubscriptionPlan`, `FacilityRatePolicy`, `FacilityRateHistory`, `UsageEvent`, `WorkspaceInvoice`, `InvoiceAdjustment`)**: Storage, handling, pickup release fees, and recurring SaaS plans calculated deterministically in **integer paise** (`1 INR = 100 paise`).

### PostgreSQL Data Models (`prisma/schema.prisma`)
| Domain | Models |
| --- | --- |
| **Auth & Seller KYC** | `User`, `SellerProfile`, `Session` (includes `activeWorkspaceId`), `RateLimit` |
| **Workspaces & Staff Access** | `Workspace`, `WorkspaceMember`, `WorkspaceInvite`, `StaffFacilityAccess` |
| **Warehouse Mapping & Stock** | `WarehouseLayout`, `WarehouseLayoutVersion`, `StoragePosition`, `WarehouseSpaceHold`, `StorageAllocation`, `WarehouseInventory`, `BookingQrRef` |
| **Receiving, Inbox & Self-Service** | `GoodsReceipt`, `GoodsReceiptCorrection`, `OpsTask`, `PickupRequest`, `SellerExpectedStock`, `InventoryImportBatch` |
| **Billing & Invoices** | `SubscriptionPlan`, `FacilityRatePolicy`, `FacilityRateHistory`, `WorkspaceSubscription`, `UsageEvent`, `WorkspaceInvoice`, `InvoiceAdjustment`, `InvoicePaymentRecord` |
| **Notifications & Integrations** | `NotificationPreference`, `NotificationDelivery`, `WorkspaceApiKey`, `WorkspaceWebhook`, `WebhookDelivery` |
| **CRM & Leads** | `CrmCustomer`, `CustomerAddress`, `ServiceInterest`, `CrmLead`, `ConsentRecord`, `CustomerActivity`, `CrmNote` |
| **Polymorphic Records** | `Entry` (`product`, `service`, `warehouse`, `slot`, `booking`, `order`, `payment`, `refund`, `lead`, `ticket`, `faq`, `testimonial`, `category`, `blog`, `legal`, `coupon`, `chatbot`, `seo`, `settings`, `media`, `document`, `conversation`, `milestone`, `notification`, `audit`, `role`, `asn`, `dock_appointment`, `dispatch_request`, `stock_ledger`, `crm-settings`, `crm-popup-submitted`, `provider-order`) |

---

## 2. Roles, Permissions & Local Demo Credentials

### Workspace Roles (`lib/saas-shared.ts`)
| Role | Capabilities |
| --- | --- |
| **`SELLER_OWNER`** | Full workspace control: team invites/roles/revocations, bookings, extensions, inventory, pickups, billing/invoices/payments, notifications, API keys, webhooks, Zeni briefings. |
| **`SELLER_OPS`** | Bookings, storage extensions, delivery discrepancy responses, pickup requests, inventory & CSV import, Zeni briefings. Blocked (`403`) from billing and team management. |
| **`SELLER_FINANCE`** | Open charges, finalized invoices, Razorpay/statement payments, financial briefings. Blocked from mutating bookings/inventory/team. |

### Internal Staff / Admin Roles (`lib/auth.ts`)
| Role | Default Permission Scopes |
| --- | --- |
| **`super-admin`** | `*` (All platform areas & all warehouse facilities) |
| **`operations-manager`** | `warehouse`, `slot`, `booking`, `order`, `customer`, `analytics` (All facilities) |
| **`warehouse-manager`** | `warehouse`, `slot`, `booking` (Scoped by `StaffFacilityAccess`) |
| **`sales-manager`** | `lead`, `customer`, `coupon`, `analytics` |
| **`content-manager`** | `service`, `product`, `category`, `faq`, `testimonial`, `blog`, `media`, `settings`, `seo` |
| **`support-agent`** | `lead`, `ticket`, `chatbot`, `customer` |
| **`finance-manager`** | `payment`, `booking`, `order`, `coupon`, `analytics` |

### Local Seeded Accounts (`npm run seed:saas` & `npm run seed:portals`)
| Email | Password | Portal / Workspace Role |
| --- | --- | --- |
| `admin@zyntek.in` | `ZyntekAdmin!2026` | Super Admin + `ranchi-layout-preview` facility access (`/admin`) |
| `seller@zyntek.in` | `ZyntekSell!2026` | Verified Seller Owner (`/seller`, workspaces: `Alpha Brands Pvt Ltd`, `Alpha Exports Division`; demo booking `ZB-SAASDEV01`, receipt `GRN-DEV00001`) |
| `ops.alpha@zyntek.in` | `ZyntekSell!2026` | `SELLER_OPS` in `Alpha Brands Pvt Ltd` (`/seller`) |
| `finance.alpha@zyntek.in` | `ZyntekSell!2026` | `SELLER_FINANCE` in `Alpha Brands Pvt Ltd` (`/seller`) |
| `beta@zyntek.in` | `ZyntekSell!2026` | Seller Owner — `Beta Retail LLP` (`/seller`) |
| `customer@zyntek.in` | `ZyntekCust!2026` | Retail Customer (`/account`) |
| `owner@zyntek.example` | *(in `data/local-owner.txt`)* | Created by `npm run owner:local` (`super-admin`) |

> **Smart Login & Registration Routing:** `/register` lets new users choose **Customer Account** (`/account`) or **Seller / Brand Account** (`/seller`, auto-provisions personal `Workspace` + `SellerProfile`). `/login` redirects automatically to `/account`, `/seller`, or `/admin` based on role unless a permitted `?next=` target is set.

---

## 3. Public Storefront & Global UX

### Header & Navigation (`components/public.tsx`)
- **Desktop Nav** with gliding `layoutId="header-nav-pill"`: `Home`, `Services` dropdown (`Marketplace Account Management`, `Ecommerce Growth Services`, `Fulfillment & Warehouse`), `Warehouse Booking`, `Products`, `About`, `Contact`.
- **Global Command Palette (`⌘K` / `Ctrl+K`)** (`components/command-palette.tsx`): Fuzzy multi-token jump across warehouses, services, products, role-permitted portals, and Light/Dark theme toggle.
- **Quick Cart Bottom Sheet (`CartPreviewTrigger`)**: Slide-up cart preview synced in real time via `zyntek-cart-updated`.
- **Theme Toggle**, **Portal Link** (shows `My Account`, `Seller Hub`, or `Admin Panel` + role badge), **`Book a Slot`** CTA, and responsive mobile drawer below `900px`.

### Homepage `/` Sections (Top to Bottom)
1. **Animated Hero (`AnimatedHero` + `HERO_3D_SLIDES`):** Headline, primary/secondary CTAs, and `Photo` / `3D view` slideshow toggle.
2. **Statistics Strip** (when configured) & **Section Navigation Bar**.
3. **Services (`#services`):** 3 featured category cards + Horizontal **29-service Carousel** + **Billing Cycle Savings Toggle** (`Monthly`, `Quarterly -10%`, `Annual -18%`).
4. **Inside ZYNTEK (`#inside-zyntek`):** Dedicated operations slideshow (`OPERATIONS_SLIDES`) with step thumbnails, captions, and controls.
5. **Warehouse Booking Band (`#storage`):** Interactive `StorageJump` date/facility selector, Live SSE Capacity Progress Bar (`LiveCapacityBar`), and Billing Cycle rates.
6. **Marketplace Platform Strip:** Branded SVG badges for Amazon, Flipkart, Meesho, Myntra, JioMart, and All Online Platforms.
7. **Featured Products (`#products`):** Product cards with hover alternate imagery, GST price/quote display, and stock indicator.
8. **How Fulfillment Works (`FulfillmentWalkthrough`):** 5-step sticky scroll storytelling (`01 Inbound & Intake` -> `02 Quality Check & Barcoding` -> `03 Smart Bay Storage` -> `04 Pick, Pack & Marketplace Sync` -> `05 Same-Day Dispatch`).
9. **Customer Testimonials**, **FAQs (`#questions`)**, and **Final CTA Band**.

### Additional Public Routes
- `/services`, `/marketplace-management`, `/growth-services`, `/fulfillment`, `/services/[slug]` (overview, deliverables, FAQs, quote link, fixed-price checkout)
- `/products`, `/products/[slug]` (filters: search, category, min/max ₹, in-stock, popularity/price/featured sort; variant selector; specifications & accordion policies)
- `/warehouses`, `/warehouses/[id]` (network directory & facility specs)
- `/about`, `/how-it-works`, `/faq`, `/blog`, `/blog/[slug]`, `/contact`
- Legal & SEO: `/privacy-policy`, `/terms`, `/refund-policy`, `/shipping-policy`, `/cookie-policy`, `/ecommerce-services-india`, `/warehouse-services-ranchi`

### Global Interactive Layers
- **Slim `2px` Top Route Progress Bar** (`components/route-progress.tsx`).
- **Stacked Action Toasts** (`components/toast-provider.tsx`) with countdown progress bars and 1-click links.
- **Swipe-to-Dismiss Mobile Sheets** (`components/mobile-sheet.tsx`) with `env(safe-area-inset-bottom)` clearance.
- **Customer Lead Capture Popup (`components/crm-popup.tsx`)**: Appears automatically on eligible public pages (auto-excluded on `/login`, `/register`, `/cart`, `/account`, `/seller`, `/admin`, checkout, map, confirmation). Re-opens on full refresh if closed unsubmitted; stays suppressed via `zyntekPopupSubmitted` cookie/`localStorage` once submitted; stores `CrmCustomer`, `CrmLead`, `ConsentRecord`, `CustomerActivity` visible only to Admin CRM.

---

## 4. Playbook: How to Book Warehouse Space & Buy Products

### A. Mapped Interactive Warehouse Booking (`/warehouse-booking`)
1. **Estimate Space (Optional):** Expand **Calculate Space Needed** (`components/space-calculator.tsx`), choose a carton preset (*Amazon FBA Master Carton*, *Apparel Polybag Crate*, *Footwear Box*, *Heavy Palletized Goods*), switch `cm` / `in`, set stackability and quantity. Click **Find & Pre-Select Matching Slots** to highlight contiguous vacant bays on the map.
2. **Choose Warehouse (`/warehouse-booking/[id]/map`):** Review live bay capacity bar and open the interactive floor map.
3. **Explore Map (2D & 3D):**
   - Pick **Start** and **End** dates (end date excluded, minimum 1 day).
   - Switch between **2D Floor Map** (zoom/pan, Zone/Rack/Aisle/Level inspection, status legend: Available, Selected, Held, Occupied, Maintenance, Reserved) and **3D Warehouse View** (Three.js scene with camera focus & hover tooltips).
   - Live availability updates automatically over SSE (`/api/warehouses/[id]/stream`).
4. **Select Bays & 10-Minute Hold:**
   - Clicking an available bay triggers an **optimistic UI highlight**, creates a **10-minute `WarehouseSpaceHold`** (`POST /api/warehouses/[id]/hold`), opens a toast with `Checkout →`, and slides up the **Floating Sticky Selection Dock** (bay chips, subtotal + GST, live countdown, **Clear** release button, **Continue to Checkout →**).
5. **Checkout (`/warehouse-booking/checkout?hold=...`):**
   - Sign in if prompted. Review itemized base rent + facility/category/weight fees + optional add-ons + coupon discount + GST + optional deposit percentage.
   - Select a receiving appointment slot and enter company/GSTIN/phone + optional uploaded document.
   - Click **Pay Online via Razorpay**: extends your hold by `+10 minutes`, opens Razorpay Checkout (or runs local Sandbox verification when live keys aren't set), verifies HMAC-SHA256 signature on `POST /api/warehouses/bookings/razorpay-verify`, and transitions `StorageAllocation` from `hold` to `booking` (protected by DB exclusion constraint). Webhook `/api/webhook/razorpay` acts as idempotent backup.
6. **Confirmation (`/warehouse-booking/confirmation/[key]`):**
   - Shows **Paid** badge, Razorpay Payment ID, 2D/3D bay map preview, **Digital QR Gate Pass (`ZGP1`)**, **Confirmation PDF** (`/api/download/booking/[key]`), and **B2B GST Invoice PDF** (`/api/download/invoice/[receipt]`, SAC `996729`, CGST+SGST or IGST split).

### B. Legacy Pooled-Capacity Booking (`/warehouse-booking?legacy=1`)
For facilities without a published floor-plan layout, select unit type, quantity, dates, receiving slot, and proceed through `POST /api/checkout/booking`.

### C. Purchasing Products & Fixed-Price Services (`/products` -> `/cart` -> `/checkout`)
Browse `/products` (filter/sort), choose a product variant, click **Add to cart**, adjust quantities in the Quick Cart sheet or `/cart`, enter delivery address/coupon on `/checkout`, and complete Razorpay payment. Receipts and GST PDFs appear under `/account/orders`.

---

## 5. Customer Portal (`/account`) Guide

| Tab / Route | What You Can Do |
| --- | --- |
| **`/account` (Overview)** | View account identity, verify email & phone badges, inspect quick summary cards, or click **Apply for Seller Account** to submit business details and upgrade to `/seller`. |
| **`/account/orders`** | Track retail & service orders on a 5-stage progress timeline (`Placed -> Paid -> Packed -> Shipped -> Completed`), verify Razorpay Payment IDs, and download GST / Receipt PDFs. |
| **`/account/services`** | View submitted quote inquiries (`CrmLead` / `lead` records) and current follow-up status. |
| **`/account/support`** | Create new support tickets linked optionally to an order/booking reference, and send threaded replies. |
| **`/account/profile`** | Update contact name, company, GSTIN, phone, and view saved CRM shipping/billing addresses (`CustomerAddress`). |
| **`/account/bookings`** | Inspect retail warehouse bookings, expandable history logs, printable confirmations (`/account/bookings?confirmation=...`), and scannable QR Gate Passes. |
| **Additional Sub-Routes** | `/account/payments` (individual printable payment receipts), `/account/documents` (upload/download private PDFs/images), `/account/chat` (saved Ask Zeni transcripts), `/account/milestones` (admin-recorded completed deliverables), `/account/notifications`, `/account/inventory`. |

---

## 6. Multi-Tenant Seller Hub (`/seller`) Guide

### Topbar Controls (`components/seller-shell.tsx`)
- **Workspace Switcher (`WorkspaceSwitcher`):** View all seller company workspaces you belong to + your role (`Owner` / `Operations` / `Finance`), create a **New company workspace**, or switch active workspace (automatically calls `/api/saas/workspaces/switch`, clears browser cache, and resets Zeni's conversation history so zero data leaks between companies).
- **KYC Status Pill:** Live badge (`Unverified`, `Pending Review`, `Verified Seller`, `Changes Requested`, `Suspended`).

### Seller Navigation Tabs
| Tab / Route | Features & How to Use |
| --- | --- |
| **`/seller` (Overview)** | Workspace-scoped KPIs (**Active Booked Bays**, **Total Stored Units**, **Pending Inbound ASNs**, **Open Dispatches**, **Total Paid**), **Restock & Capacity Recommendations** (30-day rolling velocity alerts), Verified Checklist, and Quick Actions. |
| **`/seller/verification` (KYC & Verification)** | Onboarding progress tracker + form for Legal Business Name, Entity Type, City, 15-char GSTIN, 10-char PAN, Address, Marketplaces (Amazon/Flipkart/Meesho/Myntra/JioMart), and KYC document upload + Feature Access Matrix showing what unlocks upon `VERIFIED`. |
| **`/seller/warehouses` (My Warehouse Slots)** | Lists active bookings with QR Gate Passes, **Show check-in QR ref** (`ZQR-...`), **Digital Goods Receipts** (`GRN-...`, qty received/expected/damaged, storage location, **Confirm balance** / **Report issue** buttons), **Request Extra Storage Days** (checks live availability + price before confirming extension), **Request Partial / Full Pickup** (schedules SKU/bay/qty/slot without deducting onsite stock prematurely), and Pickup status table. |
| **`/seller/inventory` (Live Inventory & Sync)** | 3 operational panels (`AccountInventoryPortal`) + CSV Importer:<br>1. **Live Bay Stock:** Search SKUs across Warehouse/Zone/Rack/Bay, view low-stock badges, launch **Request Dispatch** (Amazon FBA / Flipkart FBF / Direct B2C / B2B + optional dock reservation).<br>2. **Marketplace Channel Sync:** Import Amazon/Flipkart/Meesho/Myntra CSV order deductions.<br>3. **CSV Expected Stock Importer (`SellerCsvImporterPanel`):** Download Template CSV, **Validate & Preview** (flags unknown SKUs, invalid units/qty, duplicate rows & previously imported `fileHash` batches), **Commit Expected Stock** (never creates physical onsite stock without a staff receipt), and **Export Onsite CSV**. |
| **`/seller/inbound` (Inbound ASNs & Docks)** | Schedule Advance Shipping Notices against confirmed bookings (carton count, vehicle/AWB, SKU/batch/expiry lines) + optional 60-min Loading Dock Door reservation (`08:00–20:00 IST`), with live conflict checks and expandable QR Gate Passes. |
| **`/seller/billing` (Billing & GST Invoices)** | **Current Charges & Statement (`SellerCurrentChargesPanel`):** Live open-period charges broken down by quantity, unit, dates, rate, `RESERVED`/`OCCUPIED` basis, booking ref, subscription base fee, and **Prepaid Credits** deducted. Switch subscription plan, click **Finalise Statement** (idempotent monthly invoice), click **Pay balance** (Razorpay / Sandbox), and download CGST/SGST vs IGST PDF invoices (`/api/download/invoice/...`) + inspect Security Deposit Ledger. |
| **`/seller/team` (Team & Access)** | Available to `SELLER_OWNER`: Invite teammates by email + role (`SELLER_OWNER`, `SELLER_OPS`, `SELLER_FINANCE`), share generated `ZINV_...` token (expiring & revocable), join another company via token, change member roles (protects last owner), and revoke member/invite access. |
| **`/seller/settings` (Alerts & API Keys)** | Toggle notification channels (**In-app**, **Email**, **WhatsApp opt-in**) and per-event toggles (`goods_received`, `discrepancy_opened`, `booking_expiring`, `pickup_confirmed`, `invoice_issued`); inspect **Notification Delivery Log** and **Retry** failed deliveries. Create/revoke scoped **Workspace API Keys** (`zk_live_...`) and register HMAC-SHA256 **Outbound Webhooks** (`goods.received`, `stock.released`, `invoice.issued`) with delivery logs. |

---

## 7. Admin & Warehouse Staff Control Center (`/admin`) Guide

Sidebar sections are organized into **5 operational groups**:

### Group 1: Workspace
| Route | Capabilities |
| --- | --- |
| **`/admin` (Overview)** | KPI cards, Recharts trend charts (Revenue, Bookings, Leads, Visitors), Warehouse Capacity ring, Customer Journey Funnel, and Recent Activity timeline. |
| **`/admin/inbox` (Daily Ops Inbox)** | *"What Needs Attention Today"*: Unified triage queue for **Upcoming Arrivals**, **Discrepancies** (e.g., `"Review 2 missing cartons"`), **Overdue Pickups**, **Expiring Bookings**, **Payment Reconciliations**, and **Ownership Reconciliations**. Filter by facility/category/status, click **Assign me**, **Ack**, **Resolve** (with note), jump to the linked record, or click **Confirm Handover** on scheduled seller pickups. |
| **`/admin/verifications` (Verifications)** | 4 tabs (`AdminVerificationCenter`):<br>1. **Seller KYC Queue:** Approve (`VERIFIED`), Request Changes (`REJECTED` with mandatory note), or Suspend.<br>2. **ASN Receiving:** Receive ASNs by facility, verify carton counts, atomically credit `WarehouseInventory`.<br>3. **QR Gate Verification:** Validate `ZGP1` gate pass tokens / refs against live DB status.<br>4. **Payments Reconciliation:** Inspect Razorpay IDs & resolve edge-case `pending`/`payment_started`/`resolution` bookings/orders. |
| **`/admin/control-center` (Website & Pricing)** | 5-tab unified publisher (`ControlCenter`): **Services & Packages** (inline price/status/sort edit + drawer), **Products & Variants** (base/sale/variant stock matrix + inline quick-save), **Warehouse Pricing & Slots** (global/unit rates + GST/deposit/add-ons + live preview calculator), **Storefront & Content** (Hero text/CTAs/slides, Coupons, FAQs, Testimonials, Legal), and **Audit Trail** (before/after price & status diffs). |
| **`/admin/analytics`** | Website visitor/session analytics, funnel metrics, revenue charts, source records drill-down, and CSV export. |
| **`/admin/saas-analytics` (SaaS Analytics)** | Multi-tenant SaaS dashboard reporting: **Active Workspaces**, **Warehouse Utilization %**, **Received vs Expected Units**, **Open Discrepancies**, **Subscription Revenue** *(reported separately)*, **Variable Warehouse Charges**, **Payments Collected**, and **Outstanding Balances**, plus Workspace & Facility drill-down tables. |
| **`/admin/customers`** | Full CRM dashboard (`CustomersAndLeadsDashboard`): Lead status pipeline (`new` -> `contacted` -> `qualified` -> `won`/`closed`), Customer 360° detail view (`/admin/customers?record=<id>`), notes, bulk updates, and **Customer Popup & CRM Settings** editor (enable toggle, delay, required/visible fields, display pages, reminders). |
| **`/admin/leads`, `/admin/support`, `/admin/notifications`** | Standard tables to manage submitted enquiries, support tickets (reply + status), and notification logs. |

### Group 2: Operations
| Route | Capabilities |
| --- | --- |
| **`/admin/receiving` (QR Check-In & Receipts)** | **Mobile-first Door Receiving Desk:**<br>1. **Find Booking:** Scan opaque QR (`ZQR-...`) or enter `ZB-...` reference (enforces login + `StaffFacilityAccess`).<br>2. **Enter Quantity:** Expected, received so far, remaining, damaged, storage bay/location, and discrepancy note.<br>3. **Confirm Receipt:** Uses unique `idempotencyKey` so double-tapping Confirm or refreshing never duplicates receipts. Split deliveries accumulate until total arrives and auto-resolve the booking's discrepancy task. Supports **Correct** with immutable `GoodsReceiptCorrection` audit trail (staff email, timestamp, reason). |
| **`/admin/warehouses`** | Warehouse list + per-facility **6-Tab Console (`/admin/warehouses/[id]/*`)**:<br>• **Overview:** Occupancy KPIs, mini live map preview, 14-day trend, zone breakdown.<br>• **Layout Editor:** Drag-and-drop canvas builder for zones, aisles, racks, bays, floor-plan image, draft/publish/restore versions.<br>• **Availability:** Live holds, block dates/bays for `maintenance` or `reserved`, cancel/reschedule.<br>• **Bookings & Stock:** Receive/release units, internal notes, upload media/SKUs.<br>• **Logistics (`ASNs, Docks & Gate`):** Daily Dock Timeline Board (`08:00–20:00`, check-in/check-out), ASN receiving, QR Gate Verification, Channel Stock Alerts.<br>• **Position Pricing:** Unit rates, seasonal/peak multipliers, category/size/weight fees. |
| **`/admin/warehouse-layout-editor`** | Quick launcher for any facility's floor-plan layout editor. |
| **`/admin/plans` (Plans & Rates)** | Configure SaaS `SubscriptionPlan`s (monthly ₹, included pallet-days/cartons/orders, overage rates), per-warehouse `FacilityRatePolicy` (`RESERVED` vs `OCCUPIED`, effective dates, timezone, pallet/carton/pickup fees), run **Ownership Backfill** & reconcile unowned legacy bookings, and view `StaffFacilityAccess`. |
| **`/admin/calendar`**, `/bookings`, `/orders`, `/payments`, `/refunds` | Booking calendar + Dock Timeline + Gate Verifier; full CRUD and Razorpay refund processing (`/admin/payments`). |

### Groups 3, 4 & 5: Catalogue, Website & Access
- **Catalogue:** `/admin/services`, `/admin/products` (with CSV import/export), `/admin/categories`, `/admin/coupons`, `/admin/media` (Media Library: upload, focal crop points, responsive optimization, assign to products/services/warehouses).
- **Website:** `/admin/testimonials`, `/admin/faqs`, `/admin/blog`, `/admin/chatbot`, `/admin/transcripts`, `/admin/content` (legal pages), `/admin/seo`, `/admin/settings`.
- **Access:** `/admin/users` (Role-segmented tabs: Customers, Sellers, Staff + CRM/bookings/orders counts), `/admin/team` (change staff/user roles), `/admin/roles` (customize permission scopes per role), `/admin/audit-logs`.

---

## 8. Ask Zeni AI Assistant (`components/assistant-widget.tsx`, `assistant-avatar.tsx`)

- **Dual Mode:** Switch smoothly between **Talk** (quiet, avatar-first call screen via Azure Speech / browser Web Speech) and **Chat** (text + microphone dictation).
- **Animated SVG Avatar:**
  - Real-time **Web Audio API FFT (`150Hz–3000Hz`)** 5-viseme lip-sync (`closed`, `small`, `medium`, `wide`, `round`) + syllable-paced fallback during Web Speech TTS.
  - Natural idle breathing, eye blinking every 3–5s, listening lean, thinking state, and **contextual hand gestures** (`wave`, `explain`, `warehouse`, `pricing`).
- **4 Interactive Voice Demos (`lib/assistant-demos.ts`):** Live Warehouse Availability, Pricing & GST Breakdown, Marketplace Onboarding, and Bilingual Hinglish Demo (with Play/Pause/Replay & header Mute controls; drop custom studio `.mp3` files in `public/audio/demos/` to override TTS automatically).
- **Live Server Intelligence:**
  - **Bilingual Operations Briefing (`lib/assistant-briefing.ts`):** Asking *"What needs my attention?"* or *"Aaj mujhe kya dekhna hai?"* reads the active workspace's authorized `OpsTask`, receipts, expiring bookings, and unpaid statements; replies in English, Hindi, or natural Hinglish; and renders at most **2 action links** (e.g., `Review receipt`, `Check extension`) without silently mutating any data. Switching workspaces clears Zeni's conversation history and blocks reuse of old workspace conversations (`403`).
  - **Real-Time Warehouse Queries:** Answers slot availability, occupancy, and generates prefilled booking links in EN/HI.
  - **Product Catalogue & Private Queries:** Variant/stock/price lookup and workspace-scoped private stock/booking/order status checks.
  - **LLM Fallback & Handoff:** Uses `OPENAI_BASE_URL` + `OPENAI_MODEL` when configured, or opens a support ticket (`handoff: true`).

---

## 9. Developer Reference: APIs, Scripts & Environment Setup

### API Endpoints (`lib/api.ts`, `lib/warehouse-api.ts`, `lib/saas-api.ts`)
| Route Prefix | Purpose |
| --- | --- |
| `/api/login`, `/api/register`, `/api/logout` | Cookie session auth (`zyntek_session`), dual customer/seller signup, auto-workspace binding |
| `/api/saas/workspaces/*` | List/create/switch workspaces; manage invites (`accept`/`revoke`), member roles, and revocations |
| `/api/saas/receiving/*` & `/api/saas/inbox/*` | Staff QR/booking lookup (`lookup`), idempotent receipt confirm/correct, Ops Inbox list & task mutations (`assign`, `acknowledge`, `resolve`) |
| `/api/saas/bookings/*`, `/api/saas/receipts/*`, `/api/saas/pickups/*` | Booking QR token, extension preview/commit (with concurrency locking), drop-off reschedule, receipt response, partial pickup request & staff handover |
| `/api/saas/billing/*` | Open-period current charges, plans, auto-debit toggle, idempotent invoice generation, Razorpay pay-order & verify |
| `/api/saas/inventory/*`, `/api/saas/notifications/*`, `/api/saas/integrations/*` | CSV template, preview, idempotent commit, authorized CSV export; notification prefs & retry; API keys (`zk_live_...`) & webhooks; API-key endpoints `/api/saas/v1/{inventory,receipts,invoices}` |
| `/api/saas/admin/*` | Plans CRUD, facility rate policies (`RESERVED`/`OCCUPIED`), invoice adjustments, opening balance, ownership backfill/reconcile, staff facility grants, SaaS analytics |
| `/api/warehouses/*` | Facilities, 2D/3D layout, SSE availability stream, 10-min holds, Razorpay booking checkout & verify, ASNs, docks, dispatches, gate pass verify, marketplace sync |
| `/api/account/*`, `/api/seller/*`, `/api/admin/*` | Role-guarded portal overview & mutations, KYC review, segmented users, refunds, analytics CSV, CRM popup (`crm/*`), media library |
| `/api/chat`, `/api/chat/speech`, `/api/chat/voice-session` | Text/briefing chat, Azure SSML TTS, ephemeral voice session |
| `/api/webhook/razorpay`, `/api/webhook/marketplace` | Signed idempotent webhooks (bookings, orders, workspace invoices, marketplace sync) |
| `/api/download/{booking,payment,invoice}/[id]`, `/api/jobs` | PDF confirmations & B2B GST invoices (`pdf-lib`); cron cleanup, hold nudges, expiry reminders |

### NPM Commands (`package.json`)
| Command | Action |
| --- | --- |
| `npm run db:local` | Starts isolated embedded PostgreSQL on `127.0.0.1:54329` |
| `npm run db:migrate` | Applies Prisma migrations (`prisma migrate deploy`) |
| `npm run db:seed` | Seeds public services, settings, FAQs, stock photography |
| `npm run owner:local` | Creates local owner credentials in `data/local-owner.txt` |
| `npm run seed:warehouse-preview` | Seeds interactive Ranchi 2D/3D preview warehouse |
| `npm run seed:portals` | Seeds local `customer@zyntek.in` and verified `seller@zyntek.in` |
| `npm run seed:saas` | Seeds multi-tenant dev workspaces, plans, rates, split receipt `GRN-DEV00001` & `ZB-SAASDEV01` |
| `npm run dev` / `npm run build` / `npm start` | Next.js dev server / `prisma generate && next build --webpack` / production start |
| `npm run typecheck` / `npm test` | `tsc --noEmit` / runs all 62 tests across `tests/*.test.ts` |

### Production Configuration Checklist (`.env.example`)
- **Database & App:** `DATABASE_URL`, `APP_URL`
- **Payments (Razorpay Live):** `RAZORPAY_MODE=live`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (webhook URL -> `/api/webhook/razorpay`)
- **Email & WhatsApp:** `RESEND_API_KEY` + `EMAIL_FROM` (or `SMTP_WEBHOOK_URL`); `WHATSAPP_API_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` (and `WHATSAPP_TOKEN` / `WHATSAPP_PHONE_ID` / `WHATSAPP_BOOKING_TEMPLATE` for legacy/job alerts)
- **AI & Voice:** `ZYNTEK_SPEECH_REGION`, `ZYNTEK_SPEECH_KEY`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`
- **Security & Storage:** `GATE_PASS_SECRET`, `JOB_SECRET`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
