# ZYNTEK

A Next.js App Router application for the ZYNTEK public site, customer account and admin dashboard. It uses TypeScript, Tailwind CSS, a shadcn Button, Framer Motion, Zod, Prisma and PostgreSQL.

## Run locally

Use Node 22.18 or newer and npm. Run `npm ci` and copy `.env.example` to `.env`. Start PostgreSQL with **either** `npm run db:local` or `docker compose up -d postgres`. Both options use port 54329. The embedded database keeps its files under `data/postgres`.

1. Run `npm run db:migrate` and `npm run db:seed`.
2. For local review, run `npm run owner:local` once. The command creates a preview administrator and writes the credentials to `data/local-owner.txt`, which Git ignores. For a different environment, supply `ADMIN_EMAIL` and `ADMIN_PASSWORD` through its secret store when running `npm run db:seed`. Remove those seed credentials from the application runtime after bootstrap.
3. Run `npm run dev` and open [the website](http://localhost:3000), [customer login](http://localhost:3000/login), or [admin](http://localhost:3000/admin). The local server and PostgreSQL must be running for `npm test`. The test suite creates disposable records and uses a simulated payment endpoint and signed webhook fixtures. Use an isolated local or test database.
4. Run `npm run typecheck` and `npm run build` before deployment.

The seed includes ZYNTEK's 29 services, contact details verified on the current reference, and FAQs. Public booking starts closed. No facility address, product prices, commercial results, customer statistics, or testimonials are invented.

## Routes and migration

- Public service hubs live at `/marketplace-management`, `/growth-services` and `/fulfillment`. Search all offerings at `/services` and open individual offerings by slug.
- The original homepage anchors `#account-management`, `#growth-services` and `#fulfillment` land on the corresponding service cards. The original site's service overlays map to individual service detail pages. Common keyword URLs redirect to the appropriate hub or detail.
- Warehouse intake starts at `/warehouse-booking`. Published products live at `/products`, with separate cart and checkout pages. Customers track records under `/account`.
- `/sitemap.xml` includes published public records. Drafts and private areas are excluded. Page metadata, redirects and indexing preferences are configurable under Admin → SEO settings. Add a record with the URL path as its key, such as `/products`.

## Data and operations

PostgreSQL provides dedicated user, session, and rate-limit tables. Business records use a Prisma `Entry` model with unique type and reference keys, indexed ownership, typed validation at mutation boundaries, and JSON snapshots for the different record types. Public products, private goods, and services use distinct record types. Quantity balances come from the receipt and release history on each booking. The current implementation serialises commerce mutations with one PostgreSQL transaction lock. Plan load testing and more granular locking before running a high-volume site.

Dates are interpreted in Asia/Kolkata. The storage period includes its start and excludes its end. Storage availability and receiving appointments are checked separately. A checkout holds both for 15 minutes. Once the hold expires, captured payments are checked against current availability. A conflict creates a support record with a payment reference. Overdue goods continue to consume capacity until staff release them.

## Owner guide

- **Publish or reprice a product.** Open Admin → Products → Create product. Add its name, unique page key, SKU, description, price, stock, shipping and GST. Set Publish and set Checkout only if the product can be sold online. Save. Use Preview before publishing or View public page after publishing. To schedule a price change, enter a price and a UTC timestamp such as `2027-01-15T06:30:00Z`. Historical receipts keep the captured price. Audit logs retain previous and new prices. Product gallery fields accept one image URL per line. Variant lists use JSON objects with `key`, `title`, `sku`, `stock` and optional `price`.
- **Open storage.** Create a warehouse with the real receiving address, arrival instructions, goods restrictions and cancellation terms. Configure one or more unit types. Each unit specifies a key, title, capacity, minimum, rate in INR and billing period of day or month. Set Open and Published. In Booking calendar, create published appointments with the warehouse, date, local time, and maximum arrivals. Use Blocked dates on the warehouse for holidays and blackouts. Use test settings before opening public availability.
- **Choose what the assistant shares.** In Admin → Warehouses, edit a facility and select **Public assistant figures**. Bookable availability is public by default. Each additional figure is individually selectable. Staff with both warehouse and booking access can ask for the full breakdown in either mode.
- **Receive and release goods.** Open a booking by reference. Choose Receive goods, enter the actual count and storage location, and record any discrepancy. Close inbound when the delivery is complete. Use Release goods to record a partial or final collection. The customer sees the same quantities and history.
- **Record completed work.** Open a customer record to enter work such as listings completed, orders dispatched or returns processed. The account timeline and analytics show recorded work separately from website benefits.
- **Refund a payment.** Open Admin → Payments, find the reference, enter an eligible INR amount and confirm. Use Refunds to see provider states. If the booking needs to be cancelled, use the booking action and review the support task separately.
- **Manage content and people.** Website settings manage the brand, contact details, platforms, homepage content and trust figures. Publish verified testimonials and owner-approved policy text. The owner assigns roles to existing accounts under Team members and chooses role scopes under Roles and permissions. Use text values one per line for list fields. For fields such as statistics, use JSON lists, for example `[{"label":"Orders fulfilled","value":"Actual measured value"}]`.

## Integrations and deployment

| Integration | Default status | Enable and verify |
| --- | --- | --- |
| PostgreSQL | Running in the local preview | Set `DATABASE_URL` to a managed PostgreSQL database with backups and encrypted connections for deployment. |
| Analytics | Available, with consent | Allow analytics in the browser and open Admin → Analytics. Visitors are estimates based on browser IDs. Booking, payment and warehouse counts read operational records. |
| Razorpay | Awaiting merchant configuration | Set `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`. Configure automatic capture and a webhook at `https://YOUR_HOST/api/webhook/razorpay` for `payment.captured`, `payment.failed`, `refund.created`, `refund.processed` and `refund.failed`. Use a public HTTPS staging URL. Confirm success, failure and retry, then close checkout after a test payment and verify the account receipt. Review the [Razorpay test checklist](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps). Set live keys and `RAZORPAY_MODE=live` only after sandbox verification. |
| Email | Awaiting configuration | Set `RESEND_API_KEY` and `EMAIL_FROM` using a verified email domain. Schedule the jobs endpoint and verify delivery with a test address. |
| WhatsApp | Link available. Notifications await configuration. | Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_BOOKING_TEMPLATE` and `WHATSAPP_TEMPLATE_LANGUAGE`. Use an approved template with one reference parameter and verify an opted-in test recipient. |
| Object storage | Awaiting configuration | Set the `S3_*` variables. Expose only the `media/` prefix through `S3_PUBLIC_URL`. Keep `documents/` private. Customer documents download through an ownership check. |
| Zeni assistant | Chat is available. Talk requires an Azure Speech resource and browser microphone permission. | Set `ZYNTEK_SPEECH_KEY` and `ZYNTEK_SPEECH_REGION` on the server and restart. Talk uses continuous Azure recognition and streamed neural speech in English (India) and Hindi (India). Use HTTPS or localhost. Edit Zeni’s name, voice setting, suggestions and retention in Admin → Chatbot settings. Optional answer generation for general site questions uses `OPENAI_API_KEY` and `OPENAI_MODEL`. |
| Jobs | Endpoint available. Scheduling awaits deployment. | Set a long random `JOB_SECRET` and schedule an authenticated POST to `/api/jobs` every few minutes with header `Authorization: Bearer <JOB_SECRET>`. Limit scheduling to one worker. The job checks recent payments, expires holds, cleans sessions and delivers queued notifications. |

Deploy to a Node-compatible host. Set `APP_URL` to the canonical HTTPS origin at build and runtime. Apply migrations, seed the owner and business content, run the build, and start the service with `npm start`. The included Dockerfile takes `APP_URL` as a build argument. Use platform logs for error alerts. Before public launch, publish the business-approved policies, verify the real warehouse setup, and run hosted checkout and notifications on staging. The current payment breakdown is a receipt, not a GST tax invoice. Review invoice requirements before accepting live payments.

Zeni is an original Three.js character with an illustrated fallback on devices without WebGL. The browser exchanges a short-lived Azure authorization token for recognition. The server streams reply audio after validating a signed reply for the requesting visitor. In **Assistant settings**, Automatic detects English or Hindi across utterances. The explicit language choice is useful when a mixed-language utterance is misheard. On localhost, `ZYNTEK_VOICE_LAYOUT_PREVIEW=1` adds a labelled call layout preview. That preview keeps the microphone off and uses no synthetic business answers.

Photo supplied by the [Unsplash image service](https://images.unsplash.com/photo-1553413077-190dd305871c) as illustrative warehouse imagery. Instrument Sans is distributed under the [SIL Open Font License](public/fonts/OFL.txt).

## Editorial redesign and image library

The site uses licensed [Pexels](https://www.pexels.com/license/) photography for service imagery and product-category fallbacks. The optimized WebP files ship with the app, and the [source manifest](lib/stock-photography.json) records the original photo page and alt text for each image. Stock photos illustrate the work and do not depict ZYNTEK premises, staff, or products. The existing [editorial illustrations](public/editorial/ASSETS.md) remain available for fallback.

Run `npm run db:seed` to add the photography records without overwriting existing uploads or catalogue content. Under **Admin → Media library**, upload an image, add alt text and optional source/caption, set desktop and mobile crop points, and publish. The **Images and gallery** panel on a saved product or service can feature and reorder gallery photos, select a listing thumbnail, or associate an image with a product variant.

The homepage loads the warehouse photograph first. The optional Three.js scene loads after the page is ready and the hero comes into view. Reduced motion, data saving, slow connections, constrained devices, and unavailable WebGL keep the photo visible.

Uploads are optimized as desktop and mobile WebP. Local preview stores them in `data/media` (or `ZYNTEK_MEDIA_DIR`). Deployed instances require configured private S3-compatible storage. Public variants are eligible for CDN caching. Private previews and customer PDF downloads require authorization and are excluded from shared caches.

The dashboard supports a persistent light/dark theme, a collapsible sidebar, date filters, CSV export and charts based on existing operational records. Customers can download their warehouse confirmation and payment receipt PDFs. Payment receipts remain separate from GST tax invoices.

## Position-by-position warehouse booking

- Open the warehouse directory at `/warehouses`. For a local-only working example, run `npm run seed:warehouse-preview`, then visit `/warehouse-booking/ranchi-layout-preview/map`. The demo contains illustrative floor plans, prices and booked positions. It accepts real database holds but cannot create a payment order. The seed refuses non-local database URLs and the demo is excluded from a non-local `APP_URL`.
- Under **Admin → Warehouses**, configure the facility, receiving hours, terms, contact, deposit percentage and add-ons. Publish receiving appointments under **Booking calendar**. A storage position and a receiving appointment are reserved separately.
- In **Warehouse layout editor**, draw the layout with shape and position controls, or upload a floor plan. Accepted SVGs contain self-contained shapes and labels and are rasterized to WebP through the image pipeline. Set each position's dimensions, stock and weight limits, pricing and tax, then publish. Restoring a version creates a draft for inspection before publishing. Dates are interpreted in Asia/Kolkata and the end date is exclusive. Monthly prices use started 30-day billing periods.
- The **Availability** tab supports maintenance and staff reservations for exact positions and dates. **Bookings and stock** includes customer documents, internal notes, stock totals by SKU and position, completion, refunds via Payments and cancellation. Transfers and date changes are allowed on unused bookings of equivalent total price. For a price or duration change, cancel and rebook. Stock and outstanding balances remain visible in the customer account.
- A ten-minute hold starts when the first position is selected. Edits to that selection retain the original expiry. Live availability uses Server-Sent Events with database snapshots about once per second. A PostgreSQL exclusion constraint and row locking prevent overlapping allocations. Keep reverse-proxy buffering disabled for `/api/warehouses/*/stream`. The jobs endpoint removes expired holds and processes configured alerts. Without the scheduler, expired holds are still omitted from reads and cleared before the next allocation.
- For real checkout, configure Razorpay on the HTTPS deployment and verify signed `payment.captured` and `payment.failed` deliveries. The browser callback alone cannot confirm a mapped booking. A late capture is recorded for staff review. Refunds release unused positions after a processed full refund. Stored goods continue to occupy their position until cleared. Deposit and full checkout are supported, and the account shows any remaining balance. Recurring charges and online balance collection are not enabled.
- PostgreSQL needs the `btree_gist` extension for the warehouse migration. Use your database host's backups and test restore before going live. Enable the existing S3, Razorpay, job secret, email and WhatsApp configuration as needed. Confirmations, receipts, and commercial invoice PDFs are included. GST tax invoice compliance requires a separate configuration and review.

## Warehouse consultation enquiries

The public enquiry form saves consultation requests in **Admin → Customers and Leads**. The **Notifications** area also shows new requests. Admins with both customer and website-settings access can configure the popup and its alert recipients in **Popup & CRM Settings**.

Set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` to enable Cloudflare Turnstile for the canonical `APP_URL` hostname. The local loopback preview uses a signed arithmetic challenge. For email alerts, configure Resend and schedule the jobs endpoint as described above. For WhatsApp admin alerts, configure the provider and template credentials and set the destination number in **Popup & CRM Settings**.
