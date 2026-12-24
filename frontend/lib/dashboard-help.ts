export interface InfoTipDefinition {
  label: string;
  what: string;
  why: string;
}

export interface SectionGuideDefinition {
  title: string;
  officialTerm?: string;
  subtitle: string;
  steps: [string, string, string];
  whyUse: string;
}

export interface FieldHintDefinition {
  what: string;
  why: string;
  example?: string;
}

export const ADMIN_SIDEBAR_SUBLABELS: Record<string, string> = {
  overview: 'Live KPIs & daily snapshot',
  inbox: 'Triage tasks & handovers',
  receiving: 'Door QR scan & receipts',
  verifications: 'Approve KYC, ASNs & payments',
  'control-center': 'Edit live prices & site copy',
  analytics: 'Traffic, funnel & conversions',
  'saas-analytics': 'Workspace & revenue metrics',
  plans: 'Subscriptions & billing basis',
  customers: 'CRM directory & lead stages',
  leads: 'Service enquiries & quotes',
  services: 'Service offerings & packages',
  products: 'Storefront SKUs & stock',
  categories: 'Service category groups',
  warehouses: 'Facilities, maps & dock ops',
  'warehouse-layout-editor': '2D & 3D floor plan builder',
  calendar: 'Bay schedule & dock timeline',
  bookings: 'Storage leases & receipts',
  orders: 'Retail product purchases',
  payments: 'Captured payments & invoices',
  refunds: 'Issued payment refunds',
  coupons: 'Promo codes & discounts',
  testimonials: 'Client reviews & quotes',
  faqs: 'Help answers on public site',
  blog: 'Articles & case studies',
  chatbot: 'Ask Zeni voice & knowledge',
  transcripts: 'Saved Zeni conversations',
  support: 'Customer helpdesk tickets',
  notifications: 'Email & WhatsApp queue',
  system: 'Health checks, cron jobs & outbox',
  media: 'Photos & focal point crops',
  content: 'Privacy, terms & policies',
  seo: 'Page titles & redirects',
  settings: 'Brand contact & hero copy',
  users: 'All accounts & role selector',
  employees: 'Staff directory & QR ID tags',
  attendance: 'Camera QR check-in & logs',
  team: 'Assign staff permissions',
  roles: 'Permission matrix by role',
  'audit-logs': 'Before/after change history',
};

export const SECTION_GUIDES: Record<string, SectionGuideDefinition> = {
  // =========================================================================
  // A. CUSTOMER PORTAL (/account)
  // =========================================================================
  'account.overview': {
    title: 'Account Overview',
    subtitle: 'Track your orders, download payment receipts, and manage your service inquiries in one place.',
    steps: [
      'Check summary cards for active orders, service quotes, and open support tickets',
      'Verify your email and phone so order alerts and tax receipts arrive reliably',
      'Apply for a Seller Account anytime if you want to rent warehouse bays or store inventory',
    ],
    whyUse: 'Gives you an instant snapshot of every purchase, quote, and saved address tied to your login.',
  },
  'account.orders': {
    title: 'My Orders & Payment Verification',
    subtitle: 'Follow every storefront order from checkout to delivery and download official PDF payment receipts.',
    steps: [
      'Place an order online using UPI, Card, or NetBanking via Razorpay',
      'Watch the 5-stage progress bar move from Placed and Paid to Packed, Shipped, and Completed',
      'Click "Download Receipt PDF" anytime for accounting or expense claims',
    ],
    whyUse: 'Confirms cryptographic payment verification ("Verified Paid") and keeps every invoice ready for download.',
  },
  'account.services': {
    title: 'Service Requests & Quotes',
    subtitle: 'Review marketplace management, cataloguing, and growth consultations you have requested from ZYNTEK.',
    steps: [
      'Submit a service inquiry from any service page or click "New Service Enquiry"',
      'ZYNTEK specialists review your requirements and update the quote status here',
      'Coordinate scope, pricing, and onboarding milestones directly with your assigned manager',
    ],
    whyUse: 'Keeps all custom service proposals and status updates organized under reference numbers.',
  },
  'account.support': {
    title: 'Support Tickets',
    subtitle: 'Get direct help with orders, invoices, or service questions and keep a written reply history.',
    steps: [
      'Open a ticket with a short subject and optional Order or Booking reference number',
      'ZYNTEK support replies directly inside the ticket thread',
      'Send follow-up replies until the issue is resolved and marked Closed',
    ],
    whyUse: 'Linking your order or booking code lets support resolve billing or delivery questions faster.',
  },
  'account.profile': {
    title: 'Profile & Saved Addresses',
    subtitle: 'Update your contact details, company GST info, and saved delivery or billing addresses.',
    steps: [
      'Keep your name, phone, and optional company GST details up to date',
      'Addresses entered during checkout are saved here automatically for future orders',
      'Your primary address and GSTIN prefill future checkouts and tax receipts',
    ],
    whyUse: 'Speeds up repeat checkouts and ensures accurate billing details on every receipt.',
  },
  'account.bookings': {
    title: 'Warehouse Bookings & Gate Passes',
    subtitle: 'View storage reservations placed under your account, download GST invoices, and show QR gate passes.',
    steps: [
      'Inspect reserved dates, assigned bay codes, and stored carton balances',
      'Present the Digital QR Gate Pass to warehouse security when dropping off goods',
      'Download your Booking Confirmation or GST Tax Invoice PDF with one click',
    ],
    whyUse: 'Keeps your gate entry pass and storage tax documents accessible on mobile or desktop.',
  },

  // =========================================================================
  // B. SELLER HUB (/seller)
  // =========================================================================
  'seller.overview': {
    title: 'Seller Hub Overview',
    subtitle: 'Monitor your booked warehouse bays, stored inventory units, incoming shipments, and restock alerts at a glance.',
    steps: [
      'Review live KPIs across active storage bays, onsite units, and open dispatches',
      'Act on 30-day velocity restock or bay capacity alerts before stock runs out',
      'Use Quick Actions to reserve bays, sync marketplace sales CSVs, or schedule deliveries',
    ],
    whyUse: 'Surfaces daily operational priorities for your brand in one tenant-isolated workspace.',
  },
  'seller.verification': {
    title: 'Business Verification',
    officialTerm: 'KYC',
    subtitle: 'Verify your business identity and GST details to unlock live dock scheduling, outbound dispatch, and B2B tax invoicing.',
    steps: [
      'Enter your legal business name, GSTIN, PAN, marketplaces, and upload a business document',
      'ZYNTEK Operations reviews your submission (status moves to Under Admin Review)',
      'Once marked Verified, live ASN dock bookings, dispatches, and GST tax invoices unlock immediately',
    ],
    whyUse: 'Required by warehouse security and Indian GST regulations before physical commercial stock enters or leaves a facility.',
  },
  'seller.warehouses': {
    title: 'My Storage Bays',
    officialTerm: 'Slots & Receipts',
    subtitle: 'Manage your booked warehouse bays, open QR gate passes, inspect goods receipts, extend storage dates, or schedule pickups.',
    steps: [
      'Check each booking’s exact bay codes (Facility • Zone • Rack • Bay) and capacity used',
      'Open the QR Gate Pass for drivers arriving at the warehouse gate and review dated Digital Goods Receipts',
      'Request extra storage days (with instant price check) or schedule a partial/full stock pickup',
    ],
    whyUse: 'Gives you self-service control over active leases, split-delivery receipts, extensions, and stock pickups.',
  },
  'seller.inventory': {
    title: 'Live Inventory & Marketplace Sync',
    subtitle: 'Track every SKU stored in your bays, import expected stock spreadsheets, sync marketplace sales, and request dispatches.',
    steps: [
      'Search live onsite stock by SKU, bay code, or batch and check Low Stock vs. Healthy badges',
      'Upload expected stock CSVs for validation, or sync Amazon/Flipkart/Meesho order CSVs to deduct sold units',
      'Click "Request Dispatch" on any SKU to ship stock to Amazon FBA, Flipkart FBF, or B2C customers',
    ],
    whyUse: 'Keeps private warehouse stock accurate across sales channels without mixing expected spreadsheets with physically counted units.',
  },
  'seller.inbound': {
    title: 'Incoming Shipments & Loading Docks',
    officialTerm: 'ASN',
    subtitle: 'Notify the warehouse before your truck arrives and reserve a dedicated loading dock door window.',
    steps: [
      'Select an active warehouse booking, arrival date, carton count, vehicle number, and SKU manifest',
      'Reserve a 30- or 60-minute loading dock window (08:00–20:00 IST) so your truck avoids gate delays',
      'Share the generated QR Gate Pass with your driver; warehouse staff count cartons and update your stock automatically',
    ],
    whyUse: 'An Advance Shipping Notice (ASN) prepares dock staff ahead of time so receiving is fast, accurate, and conflict-free.',
  },
  'seller.billing': {
    title: 'Billing, Statements & GST Invoices',
    subtitle: 'Preview open monthly usage charges, apply prepaid booking credits, switch SaaS plans, and download B2B GST PDF invoices.',
    steps: [
      'Inspect "Current Charges" to see subscription fees, itemized storage/handling usage, and prepaid credits deducted',
      'Finalise a monthly statement or pay any remaining balance online',
      'Download SAC 996729 GST tax invoices (CGST+SGST or IGST) and track refundable security deposits',
    ],
    whyUse: 'Eliminates billing surprises by linking every rupee charged to the exact booking, rate basis, and date window.',
  },
  'seller.team': {
    title: 'Team & Workspace Access',
    subtitle: 'Invite teammates to your company workspace with role-based permissions or join another company workspace.',
    steps: [
      'Invite colleagues by email as Owner (full control), Operations (bookings & stock), or Finance (invoices & payments)',
      'Share the expiring invite token or revoke pending invitations anytime',
      'Change member roles or revoke access immediately when responsibilities change',
    ],
    whyUse: 'Lets operations and accounting staff collaborate safely without sharing a single login password.',
  },
  'seller.settings': {
    title: 'Notifications, API Keys & Webhooks',
    subtitle: 'Choose how operational alerts reach your team and connect your ERP or storefront with workspace API keys.',
    steps: [
      'Toggle In-App, Email, and opt-in WhatsApp alerts for receipts, discrepancies, expiring leases, pickups, and invoices',
      'Inspect the delivery log and retry any failed alert with one click',
      'Generate scoped API keys or add HMAC-signed webhook URLs for automated stock and invoice sync',
    ],
    whyUse: 'Keeps your team informed of dock events in real time and automates back-office ERP integrations.',
  },

  // =========================================================================
  // C. ADMIN CONTROL CENTER (/admin)
  // =========================================================================
  'admin.overview': {
    title: 'Operations Overview',
    subtitle: 'Monitor platform revenue, active warehouse bookings, live facility occupancy, and recent customer activity.',
    steps: [
      'Filter by date range to compare net revenue, booking volume, and customer growth against prior periods',
      'Check live occupancy rings, conversion funnels, and top-performing products or services',
      'Jump directly into Website & Pricing Control, Layout Editor, or Booking Calendar from quick actions',
    ],
    whyUse: 'Gives leadership a real-time pulse across ecommerce orders, 3PL warehouse utilization, and service leads.',
  },
  'admin.inbox': {
    title: 'Daily Operations Inbox',
    subtitle: 'Prioritized staff queue answering "What needs attention today?" across arrivals, discrepancies, pickups, and payments.',
    steps: [
      'Filter open tasks by facility, category (such as missing cartons or expiring leases), or status',
      'Click "Assign me" or "Ack" so teammates know an issue is actively being handled',
      'Open the linked record, complete the action or confirm pickup handover, and click "Resolve"',
    ],
    whyUse: 'Prevents missed dock arrivals, unresolved carton shortages, and overdue pickups across facilities.',
  },
  'admin.receiving': {
    title: 'Warehouse Door Check-In & Receipts',
    officialTerm: 'QR Receiving',
    subtitle: 'Scan a driver QR code or booking number at the loading dock, record counted cartons, and issue a dated digital receipt.',
    steps: [
      'Scan the driver’s QR token (ZQR-...) or type the booking code (ZB-...) to pull up expected quantities',
      'Enter actual units received now, any damaged units, assigned bay location, and condition notes',
      'Tap "Confirm Receipt" to update seller stock and issue a digital receipt (safe against accidental double-taps)',
    ],
    whyUse: 'Built for fast mobile/tablet use at the warehouse door with split-delivery support and audited recount corrections.',
  },
  'admin.verifications': {
    title: 'Unified Verification Queue',
    subtitle: 'Review and approve Seller KYC documents, incoming ASN shipments, driver QR gate passes, and pending payment reconciliations.',
    steps: [
      'Inspect Seller KYC details (GSTIN, PAN, attached certificates) and click Approve or Request Changes with notes',
      'Verify arriving ASNs by facility, or validate a driver’s signed QR Gate Pass token at security',
      'Reconcile pending bookings or orders with a payment reference and mandatory audit reason',
    ],
    whyUse: 'Centralizes all trust, compliance, dock security, and finance sign-offs into one audited workspace.',
  },
  'admin.control-center': {
    title: 'Website, Catalogue & Pricing Control Center',
    subtitle: 'View, inline-edit, and publish every service price, product SKU, warehouse slot rate, hero banner, coupon, and FAQ live on the site.',
    steps: [
      'Use inline quick-edit fields in the table for fast price, stock, or publish status updates',
      'Open the slide-over detail drawer for rich descriptions, variants, media selection, or live price simulation',
      'Save changes to revalidate the live storefront immediately and record a before/after snapshot in Audit Trail',
    ],
    whyUse: 'Lets authorized admins update any public price or webpage copy in seconds without developer deployments.',
  },
  'admin.analytics': {
    title: 'Traffic & Conversion Analytics',
    subtitle: 'Analyze visitor sessions, warehouse booking conversion rates, daily revenue bars, and traffic sources.',
    steps: [
      'Choose a start and end date to recalculate funnel metrics and daily activity charts',
      'Compare availability searches → quotes → checkout holds → captured payments → physical check-ins',
      'Export the period report as CSV or drill down into individual source records below',
    ],
    whyUse: 'Identifies where visitors drop off in the booking funnel and which services attract the most demand.',
  },
  'admin.saas-analytics': {
    title: 'Multi-Tenant SaaS Analytics',
    subtitle: 'Track active seller workspaces, warehouse utilization, received vs. expected units, and recurring vs. variable revenue.',
    steps: [
      'Compare recurring Subscription Revenue separately from Variable Warehouse & Handling Charges',
      'Monitor facility utilization percentages and open receiving discrepancies across hubs',
      'Drill down into any seller workspace to inspect invoiced totals, collections, and outstanding balances',
    ],
    whyUse: 'Separates predictable SaaS subscription MRR from usage-based 3PL storage and handling revenue.',
  },
  'admin.plans': {
    title: 'Subscription Plans & Facility Billing Policies',
    subtitle: 'Configure SaaS tiers, per-facility storage billing basis (Reserved vs. Occupied), handling rates, and staff facility access.',
    steps: [
      'Create or update monthly SaaS plans with included pallet-day allowances',
      'Set each warehouse’s billing basis (Reserved vs. Occupied capacity) and per-pallet/carton/pickup rates',
      'Reconcile legacy unowned bookings into seller workspaces and review staff facility assignments',
    ],
    whyUse: 'Controls how automated monthly seller statements calculate storage and handling charges.',
  },
  'admin.customers': {
    title: 'Customers & Leads CRM',
    subtitle: 'Manage inbound sales leads, track customer timelines and internal staff notes, and configure lead capture settings.',
    steps: [
      'Filter leads by status (New, Contacted, Qualified, Converted), city, requested service, or date range',
      'Open any customer profile to log call/email notes, assign an owner, or convert a lead into an active customer',
      'Use bulk actions or CSV export for sales outreach and follow-up tracking',
    ],
    whyUse: 'Keeps sales follow-ups organized while keeping internal CRM notes strictly private to ZYNTEK staff.',
  },
  'admin.leads': {
    title: 'Service Enquiries & Quote Leads',
    subtitle: 'Review contact form submissions and custom quote requests sent from the public website.',
    steps: [
      'Search or filter enquiries by status to spot new inbound requests',
      'Open a record to update its qualification status and add internal sales notes',
      'Follow up with a tailored service quote or warehouse storage proposal',
    ],
    whyUse: 'Ensures every prospective brand inquiry receives a timely response.',
  },
  'admin.services': {
    title: 'Services Directory Manager',
    subtitle: 'Create and edit marketplace management, growth, and fulfillment service pages shown on the storefront.',
    steps: [
      'Select a service to edit deliverables, pricing mode (Quote, Starting, or Fixed), GST %, and SEO fields',
      'Assign gallery photos and toggle Featured or Published visibility',
      'Save and click "View public page" to inspect the live service listing',
    ],
    whyUse: 'Controls the 29+ specialized ecommerce and fulfillment services offered to brands.',
  },
  'admin.products': {
    title: 'Products & SKU Catalogue',
    subtitle: 'Manage packaging supplies and commercial products, inventory stock levels, variants, and bulk CSV drafts.',
    steps: [
      'Create or edit product SKUs, fixed or quote pricing, sale prices, GST %, and stock quantities',
      'Use Product CSV import/export to upload up to 50 draft products at once for review',
      'Preview or duplicate existing items before publishing them to the storefront',
    ],
    whyUse: 'Maintains ZYNTEK’s public retail catalogue separately from private seller warehouse inventory.',
  },
  'admin.categories': {
    title: 'Service Categories',
    subtitle: 'Organize storefront services into clear top-level groups and control display ordering.',
    steps: [
      'Edit category titles, short descriptions, and sort order numbers',
      'Toggle Published status to show or hide a category group',
      'Save changes to update navigation menus immediately',
    ],
    whyUse: 'Helps website visitors browse services by business goal.',
  },
  'admin.warehouses': {
    title: 'Warehouses & Facility Operations',
    subtitle: 'Configure warehouse locations, operating hours, 2D/3D floor layouts, live availability blocks, docks, and slot pricing.',
    steps: [
      'Open a warehouse to view its 6-tab operations console (Overview, Layout, Availability, Bookings, Logistics, Pricing)',
      'Edit facility address, receiving hours, restrictions, or open/closed booking status',
      'Jump straight into the Layout Editor or Pricing Engine for any mapped facility',
    ],
    whyUse: 'Acts as the master hub for every physical ZYNTEK warehouse.',
  },
  'admin.warehouse-layout-editor': {
    title: 'Warehouse Layout Builder',
    officialTerm: '2D & 3D Map',
    subtitle: 'Design zones, aisles, racks, and bookable bays that render directly on the customer-facing 2D floor plan and 3D view.',
    steps: [
      'Add or drag zones, aisles, docks, and individual storage bays on the visual canvas (or bulk-generate a rack grid)',
      'Click any bay to set its code, dimensions, capacity, daily/monthly rate, and open/maintenance state',
      'Preview the customer view, save drafts automatically, and click "Publish" to push the new version live',
    ],
    whyUse: 'Every bay placed and published here becomes immediately interactive on the public 2D and 3D booking maps.',
  },
  'admin.calendar': {
    title: 'Booking Calendar & Daily Dock Schedule',
    subtitle: 'Coordinate daily bay occupancy, inbound receiving slots, maintenance blocks, and loading dock truck traffic.',
    steps: [
      'Click any date on the monthly calendar to see active leases, inbound arrivals, and blocked bays',
      'Use the Daily Dock Timeline below to check arriving/departing trucks in and out of Dock Doors 1–4',
      'Verify driver QR gate passes right from the schedule screen when vehicles arrive',
    ],
    whyUse: 'Prevents dock congestion by aligning storage reservations with hourly loading bay appointments.',
  },
  'admin.bookings': {
    title: 'Warehouse Storage Bookings',
    subtitle: 'Inspect all customer and seller storage bookings, payment statuses, receiving history, and bay assignments.',
    steps: [
      'Filter bookings by status or search by booking code (ZB-...) or company name',
      'Open a booking to manage receiving/release quantities, reschedule dates, or add internal notes',
      'Jump to mapped warehouse operations for bay transfers or admin discounts',
    ],
    whyUse: 'Provides complete operational history for every storage reservation.',
  },
  'admin.orders': {
    title: 'Storefront Product Orders',
    subtitle: 'Fulfill retail packaging and equipment purchases from Paid through Packed, Shipped, and Completed.',
    steps: [
      'Review paid customer orders and itemized SKU quantities',
      'Update order status as warehouse staff pack and hand parcels to couriers',
      'Customers automatically see the updated timeline in their Customer Portal',
    ],
    whyUse: 'Tracks retail order fulfillment cleanly alongside payment receipts.',
  },
  'admin.payments': {
    title: 'Captured Payments & Invoices',
    subtitle: 'Audit verified online Razorpay transactions, receipt references, and itemized GST tax breakdowns.',
    steps: [
      'Search payments by receipt code, booking/order reference, or status',
      'Open any payment record to inspect invoice lines, GST amounts, and Razorpay IDs',
      'Initiate partial or full refunds when authorized',
    ],
    whyUse: 'Serves as the financial ledger for all online customer and seller collections.',
  },
  'admin.refunds': {
    title: 'Payment Refunds',
    subtitle: 'Review processed payment refunds and audit refund timestamps and amounts.',
    steps: [
      'Browse issued refund records linked to original payment receipts',
      'Open a record to inspect full provider metadata and refund totals',
      'Cross-check customer ledger balances in Payments or Seller Billing',
    ],
    whyUse: 'Maintains a clear accounting trail for returned funds.',
  },
  'admin.coupons': {
    title: 'Promo Codes & Discounts',
    subtitle: 'Create percentage or flat-amount discount codes with minimum order values, expiry dates, and usage caps.',
    steps: [
      'Create a coupon code and choose whether it applies to Bookings, Orders, or All checkouts',
      'Set discount value, minimum spend threshold, optional expiry date, and usage limit',
      'Toggle Published to activate or pause the promo code immediately',
    ],
    whyUse: 'Enables targeted seasonal promotions without altering base catalogue prices.',
  },
  'admin.testimonials': {
    title: 'Client Testimonials',
    subtitle: 'Curate verified customer and brand reviews displayed across the homepage and service pages.',
    steps: [
      'Add client name, company, industry, quote text, and star rating',
      'Toggle Published so approved stories appear on the storefront',
      'Adjust sort order to highlight flagship case studies first',
    ],
    whyUse: 'Builds buyer trust with real social proof on high-intent pages.',
  },
  'admin.faqs': {
    title: 'Frequently Asked Questions',
    subtitle: 'Edit common buyer and seller Q&As shown on the homepage, service pages, and FAQ directory.',
    steps: [
      'Write a clear question title and plain-English answer',
      'Set sort order and Published visibility',
      'Published FAQs automatically generate search-engine FAQ schema',
    ],
    whyUse: 'Reduces repetitive pre-sales support questions by answering them upfront.',
  },
  'admin.blog': {
    title: 'Resources & Case Studies',
    subtitle: 'Publish educational articles and fulfillment case studies to help ecommerce brands scale.',
    steps: [
      'Choose Article or Case Study format and write the summary and full body',
      'Add SEO title/description and cover photography',
      'Publish when ready for visitors and search engines',
    ],
    whyUse: 'Attracts organic search traffic and educates prospective sellers.',
  },
  'admin.chatbot': {
    title: 'Ask Zeni Assistant Settings',
    subtitle: 'Configure Zeni’s greeting, tone, suggested prompts, voice playback, and custom business knowledge.',
    steps: [
      'Customize Zeni’s welcome message, quick-prompt chips, and support handoff details',
      'Enable or disable voice replies and set conversation retention days',
      'Add custom knowledge lines so Zeni answers brand-specific policy questions accurately',
    ],
    whyUse: 'Keeps the bilingual AI assistant aligned with current operating hours and policies.',
  },
  'admin.transcripts': {
    title: 'Assistant Chat Transcripts',
    subtitle: 'Review saved visitor and seller conversations with Ask Zeni to spot common questions and leads.',
    steps: [
      'Browse recent Zeni conversation sessions by timestamp',
      'Open a transcript to read user prompts and assistant replies',
      'Use insights to improve FAQs, service descriptions, or chatbot knowledge',
    ],
    whyUse: 'Shows real questions visitors ask while exploring storage and marketplace services.',
  },
  'admin.support': {
    title: 'Customer Support Requests',
    subtitle: 'Respond to customer helpdesk tickets and track open, in-progress, and closed issues.',
    steps: [
      'Filter tickets by Open or In-Progress status to prioritize waiting customers',
      'Open a ticket to read the customer thread and post an official support reply',
      'Mark the ticket Closed once confirmed resolved',
    ],
    whyUse: 'Centralizes post-purchase and account support in one trackable queue.',
  },
  'admin.notifications': {
    title: 'Notification Queue & Logs',
    subtitle: 'Monitor outbound email, WhatsApp, and system alerts generated by bookings, leads, and orders.',
    steps: [
      'Check pending vs. delivered notification records',
      'Inspect timestamps and recipient details on any notification entry',
      'Verify alert delivery health across communication channels',
    ],
    whyUse: 'Confirms operational alerts are being queued and dispatched as expected.',
  },
  'admin.system': {
    title: 'System Health & Transactional Outbox',
    subtitle: 'Monitor PostgreSQL latency, third-party integration readiness, background maintenance jobs, and Email/WhatsApp delivery logs.',
    steps: [
      'Check live system status, database response time, and configured integration flags',
      'Trigger maintenance jobs manually to sweep expired holds, send renewal reminders, and retry notifications',
      'Filter transactional notification logs and click any row to inspect rendered HTML or retry failed alerts',
    ],
    whyUse: 'Gives operations teams instant observability and safe 1-click recovery without SSH or server logs.',
  },
  'admin.media': {
    title: 'Media Library & Focal Cropping',
    subtitle: 'Upload, optimize, tag, and set desktop/mobile focal crop points for storefront and warehouse photography.',
    steps: [
      'Upload a photo (auto-optimized into responsive WebP variants) and add descriptive alt text',
      'Click on the preview image to set the Desktop and Mobile focal point so subjects never get awkwardly cropped',
      'Assign the image directly to any product, service, warehouse gallery, or homepage slot',
    ],
    whyUse: 'Keeps photography sharp, fast-loading, and naturally framed across desktop and mobile cards.',
  },
  'admin.content': {
    title: 'Legal & Policy Pages',
    subtitle: 'Manage Privacy Policy, Terms & Conditions, Refund Policy, Shipping Policy, and Cookie Policy content.',
    steps: [
      'Select a policy slug (such as privacy-policy or refund-policy)',
      'Update the approved policy text and publish status',
      'Changes appear immediately in the website footer legal pages',
    ],
    whyUse: 'Keeps statutory ecommerce and warehousing terms current and transparent.',
  },
  'admin.seo': {
    title: 'SEO Metadata & Redirects',
    subtitle: 'Customize per-page search titles, meta descriptions, social share images, noindex flags, and URL redirects.',
    steps: [
      'Create a record matching any public path (for example, /services or /warehouses)',
      'Override the default browser title, meta description, keywords, or 301 redirect path',
      'Save to update search metadata and sitemap behavior immediately',
    ],
    whyUse: 'Gives marketing teams fine-grained search engine control without editing code.',
  },
  'admin.settings': {
    title: 'Website & Brand Settings',
    subtitle: 'Edit company contact details, GSTIN, homepage headlines, CTAs, platform badges, and footer links.',
    steps: [
      'Update brand phone, email, WhatsApp number, physical address, and company GSTIN',
      'Customize hero headlines, primary/secondary CTA buttons, and trust statistics',
      'Save to refresh global headers, footers, and homepage sections immediately',
    ],
    whyUse: 'Acts as the single source of truth for company-wide branding and contact info.',
  },
  'admin.users': {
    title: 'Users & Portal Roles',
    subtitle: 'View all registered Customer, Seller, and Staff accounts, check KYC status, and update user roles.',
    steps: [
      'Filter accounts by portal segment (All Users, Customers, Sellers, or Admin & Staff)',
      'Search by name, email, business name, or GSTIN and inspect order/booking counts',
      'Change an account’s role dropdown (if authorized) or jump to their CRM profile',
    ],
    whyUse: 'Provides one directory across all three portals with role-based access control.',
  },
  'admin.employees': {
    title: 'Employee Management & QR ID Tags',
    officialTerm: 'HR & Access Badges',
    subtitle: 'Register warehouse and operations staff, generate HMAC-SHA256 signed QR ID badges, print cards, or revoke lost tags.',
    steps: [
      'Click "Add Employee" to issue an auto-numbered ZYN-EMP code and configure IST shift hours',
      'Open "ID Tag" on any row to preview the printable QR badge or download the CR80 PDF card',
      'Use "Regenerate Badge" if an ID card is lost to invalidate the previous QR signature immediately',
    ],
    whyUse: 'Gives every warehouse and operations teammate a tamper-evident digital & printable badge tied to shift schedules.',
  },
  'admin.attendance': {
    title: 'Camera QR Attendance Scanner & Daily Log',
    officialTerm: 'IST Shift Attendance',
    subtitle: 'Scan employee QR ID badges using the system webcam to mark IST Check-In, Late arrival, or Check-Out in real time.',
    steps: [
      'Allow camera access, choose front/rear webcam if needed, and hold an Employee QR ID badge in frame',
      'First scan of the IST day marks Check-In (Present or Late past 15-min grace); a later scan records Check-Out',
      'Use Manual Employee Code fallback for camera-free desks, adjust overrides cleanly, or export CSV logs',
    ],
    whyUse: 'Automates daily shift attendance without extra hardware while keeping a full audited trail.',
  },
  'admin.team': {
    title: 'Assign Team Member Role',
    subtitle: 'Grant or change internal staff or portal roles by account email address.',
    steps: [
      'Enter the registered email address of the team member',
      'Choose their target role (such as operations-manager, warehouse-manager, or support-agent)',
      'Confirm to apply their new dashboard permissions immediately',
    ],
    whyUse: 'Quickly promotes or adjusts staff permissions without browsing the full user list.',
  },
  'admin.roles': {
    title: 'Roles & Permission Matrix',
    subtitle: 'Define exactly which admin modules and actions each staff role is permitted to view or edit.',
    steps: [
      'Select a staff role record to inspect its granted permission scopes',
      'Add or remove scopes (one per line, such as warehouse, booking, payment, or audit)',
      'Save to enforce updated server-side RBAC checks immediately',
    ],
    whyUse: 'Enforces least-privilege security so staff only modify areas relevant to their job.',
  },
  'admin.audit-logs': {
    title: 'Admin Audit Logs',
    subtitle: 'Review an uneditable chronological record of price edits, KYC approvals, payment reconciliations, and stock changes.',
    steps: [
      'Search or filter audit entries by actor email, action summary, or reference code',
      'Open any audit log entry to inspect exact before/after field diffs and timestamps',
      'Use records for financial compliance, quality reviews, and operational accountability',
    ],
    whyUse: 'Tracks who changed what and when across pricing, approvals, and inventory.',
  },

  // Per-Warehouse 6-Tab Operations Console
  'admin.wh.overview': {
    title: 'Facility Live Overview',
    subtitle: 'Check today’s live bay occupancy, active holds, revenue by storage type, and stored tenant inventory for this hub.',
    steps: [
      'Review live occupied vs. available bay counts and maintenance blocks',
      'Inspect the scaled floor-plan status map and 14-day occupancy trend chart',
      'Click through to manage availability blocks or inspect individual tenant bookings',
    ],
    whyUse: 'Gives facility managers an instant visual health check of a single warehouse.',
  },
  'admin.wh.layout': {
    title: 'Visual Floor Layout Builder',
    subtitle: 'Draw zones, aisles, and storage bays that render live on the public 2D and 3D warehouse booking maps.',
    steps: [
      'Drag, resize, or bulk-add storage bays and draw zones, aisles, or loading docks',
      'Configure bay dimensions, unit type, capacity, and per-bay rates in the inspector panel',
      'Save drafts or click "Publish" to push the updated layout version to customers',
    ],
    whyUse: 'Keeps the digital 2D/3D booking map in exact sync with physical racks on the warehouse floor.',
  },
  'admin.wh.availability': {
    title: 'Live Availability, Holds & Blocks',
    subtitle: 'Inspect real-time bay states (Available, Held, Occupied, Reserved, Maintenance) and place date-range blocks.',
    steps: [
      'Select a date window to view live bay colors updated over the real-time stream',
      'Click one or more bays on the map to block them for maintenance or reserve them for a client',
      'Monitor active 10-minute customer checkout holds and reopen blocked bays anytime',
    ],
    whyUse: 'Prevents customers from booking bays undergoing rack maintenance or reserved for offline contracts.',
  },
  'admin.wh.bookings': {
    title: 'Facility Bookings & Stored Stock',
    subtitle: 'Manage storage reservations at this warehouse, transfer bays, apply credits, and update cumulative SKU stock.',
    steps: [
      'Select any booking to inspect reserved vs. received balances and customer business details',
      'Approve pending details, reschedule unused bookings, or apply an audited admin discount',
      'Record or edit inbound, dispatched, returned, and damaged SKU counts per bay',
    ],
    whyUse: 'Connects each tenant lease directly to the physical inventory sitting in their bays.',
  },
  'admin.wh.logistics': {
    title: 'Inbound ASNs, Dock Doors & Gate Security',
    subtitle: 'Receive scheduled seller shipments, manage Dock 1–4 check-ins, and verify signed QR gate passes.',
    steps: [
      'Mark arriving ASNs as At Dock, verify counted cartons per SKU, and click "Verify & Receive Stock"',
      'Check trucks in and out on the Daily Dock Timeline so dock doors stay on schedule',
      'Paste or scan any QR Gate Pass token to confirm active gate authorization',
    ],
    whyUse: 'Coordinates gate security and dock crews while atomically incrementing seller bay stock on receipt.',
  },
  'admin.wh.pricing': {
    title: 'Facility Pricing Engine & Simulator',
    subtitle: 'Configure GST %, security deposit %, zone multipliers, unit-type rates, add-on fees, and simulate customer quotes.',
    steps: [
      'Set base GST %, deposit %, handling fees, and min/max booking duration limits',
      'Add zone multipliers, unit-type daily/monthly defaults, seasonal rules, and optional add-on services',
      'Run the Quote Simulator to verify the exact itemized total a customer will pay before publishing',
    ],
    whyUse: 'Automatically powers server-verified checkout totals across daily, weekly, and monthly bookings.',
  },
};

export const INFO_TIPS: Record<string, InfoTipDefinition> = {
  // Customer Portal
  'account.kpi.orders': {
    label: 'My Orders',
    what: 'Total retail product orders placed from your account.',
    why: 'Shows how many orders have cryptographically verified online payments.',
  },
  'account.kpi.services': {
    label: 'Service Requests',
    what: 'Marketplace management, cataloguing, and growth inquiries you submitted.',
    why: 'Lets you track custom proposals and consultation status updates.',
  },
  'account.kpi.tickets': {
    label: 'Support Tickets',
    what: 'Helpdesk conversations opened with ZYNTEK customer support.',
    why: 'Highlights open tickets awaiting a reply or resolution.',
  },
  'account.kpi.addresses': {
    label: 'Saved Addresses',
    what: 'Delivery and billing addresses stored from your profile or past checkouts.',
    why: 'Prefills checkout forms automatically so repeat orders are faster.',
  },
  'account.verifiedPaid': {
    label: 'Verified Paid',
    what: 'Confirms Razorpay’s cryptographic payment signature matched on ZYNTEK’s server.',
    why: 'Guarantees your payment was captured safely and your official PDF receipt is ready.',
  },
  'account.orderTimeline': {
    label: 'Order Status Steps',
    what: 'Tracks fulfillment from Placed → Paid → Packed → Shipped → Completed.',
    why: 'Lets you see exactly whether your order is being packed at the hub or out with a courier.',
  },
  'account.invoicePdf': {
    label: 'Download Receipt PDF',
    what: 'Generates an itemized payment receipt and tax breakdown in PDF format.',
    why: 'Use this document for company expense reimbursement or GST accounting records.',
  },
  'account.sellerUpgrade': {
    label: 'Customer vs. Seller Account',
    what: 'Customer accounts buy supplies & services; Seller accounts rent 3D warehouse bays & manage stored inventory.',
    why: 'Upgrading unlocks the Seller Hub while keeping your existing retail order history intact.',
  },

  // Seller Hub
  'seller.kpi.activeBays': {
    label: 'Active Booked Bays',
    what: 'Total mapped warehouse storage positions currently leased by your workspace.',
    why: 'Monitor this to ensure you have enough reserved bays before scheduling new inbound trucks.',
  },
  'seller.kpi.storedUnits': {
    label: 'Total Stored Units',
    what: 'Sum of available physical units (received + returned − dispatched − damaged) across all bays.',
    why: 'Reflects verified onsite stock ready for marketplace or B2C dispatch.',
  },
  'seller.kpi.pendingAsns': {
    label: 'Incoming Shipments (ASNs)',
    what: 'Scheduled Advance Shipping Notices that have not yet been marked Received at the dock.',
    why: 'Helps you track trucks in transit and confirm loading dock appointments.',
  },
  'seller.kpi.openDispatches': {
    label: 'Open Dispatches & Next Due',
    what: 'Outbound shipment requests awaiting pick-pack release, plus your earliest lease renewal date.',
    why: 'Prevents fulfillment bottlenecks and reminds you before a bay booking expires.',
  },
  'seller.kpi.totalPaid': {
    label: 'Total Paid',
    what: 'Cumulative verified payments captured across your workspace’s storage bookings and invoices.',
    why: 'Provides a quick financial total matching your downloadable GST invoice ledger.',
  },
  'seller.restockAlerts': {
    label: '30-Day Velocity & Restock Alerts',
    what: 'Calculates how many days of stock remain based on your last 30 days of outbound sales.',
    why: 'Warns you early so you can schedule an inbound ASN before popular SKUs stock out.',
  },
  'seller.kycStatus': {
    label: 'KYC Verification Status',
    what: 'Waiting for Review = under admin check; Verified = full dock/dispatch access; Changes Needed = update requested.',
    why: 'Verifying GSTIN/PAN unlocks live inbound dock scheduling, outbound dispatches, and B2B GST tax credits.',
  },
  'seller.bayCode': {
    label: 'Bay Location Code',
    what: 'Identifies the exact physical slot inside a facility (Warehouse • Zone • Rack • Bay code).',
    why: 'Lets warehouse staff locate, count, and pick your exact pallets without mixing tenant goods.',
  },
  'seller.qrGatePass': {
    label: 'Digital QR Gate Pass',
    what: 'A tamper-evident HMAC-signed pass linking your booking or ASN to authorized bays and dates.',
    why: 'Share with your driver to show security at the warehouse gate for fast check-in.',
  },
  'seller.extendStorage': {
    label: 'Extend Storage Days',
    what: 'Checks live bay availability for extra days and previews the exact added charge before confirming.',
    why: 'Lets you keep your current bays seamlessly without moving physical stock.',
  },
  'seller.partialPickup': {
    label: 'Partial / Full Pickup',
    what: 'Schedules a time window to collect specific SKUs and quantities from your stored bays.',
    why: 'Updates your onsite balance automatically as soon as staff confirm physical handover.',
  },
  'seller.goodsReceipts': {
    label: 'Digital Goods Receipts',
    what: 'Official dated count issued by ZYNTEK dock staff each time cartons arrive against your booking.',
    why: 'Supports split deliveries and lets you confirm follow-up cartons or flag a discrepancy.',
  },
  'seller.reorderThreshold': {
    label: 'Reorder Threshold',
    what: 'Minimum unit count at which an SKU is flagged as "Low stock".',
    why: 'Triggers early replenishment warnings so marketplace listings never run out of inventory.',
  },
  'seller.channelSync': {
    label: 'Marketplace CSV / Channel Sync',
    what: 'Imports order CSVs from Amazon, Flipkart, Meesho, Myntra, or JioMart to deduct sold units.',
    why: 'Keeps warehouse bay counts accurate and feeds the 30-day sales velocity forecaster.',
  },
  'seller.expectedCsv': {
    label: 'Expected vs. Physical Onsite Stock',
    what: 'CSV imports record "Expected Stock" manifests; they do not inflate physical onsite stock.',
    why: 'Protects inventory accuracy—units only become active onsite stock after staff physically receive them.',
  },
  'seller.billingBasis': {
    label: 'Storage Billing Basis',
    what: 'Reserved = billed on total bays/pallets locked; Occupied = billed on actual physical capacity used.',
    why: 'Locked into your accepted quote upfront so you always know how daily storage charges are computed.',
  },
  'seller.prepaidCredit': {
    label: 'Prepaid Booking Credits',
    what: 'Amounts you already paid during online booking checkout during the billing period.',
    why: 'Automatically subtracted from your monthly statement so you never pay twice.',
  },
  'seller.gstSac': {
    label: 'GST Split & SAC 996729',
    what: 'SAC 996729 is the Indian tax code for warehousing; intra-state splits into CGST+SGST, inter-state uses IGST.',
    why: 'Ensures your B2B tax invoice qualifies cleanly for GST Input Tax Credit (ITC).',
  },
  'seller.securityDeposit': {
    label: 'Security Deposit & Lease Balance',
    what: 'Tracks upfront booking deposits or refundable security amounts held against active leases.',
    why: 'Gives your finance team clear visibility into paid amounts versus remaining balances.',
  },
  'seller.razorpayId': {
    label: 'Razorpay Payment ID',
    what: 'Unique payment gateway reference (e.g. pay_...) returned when your online payment was captured.',
    why: 'Use this ID to match bank statements or verify instant payment settlement with finance.',
  },
  'seller.workspaceRoles': {
    label: 'Workspace Roles',
    what: 'Owner = full team, stock & billing control; Operations = bookings, ASNs & pickups; Finance = statements & invoices.',
    why: 'Restricts sensitive billing or team actions to the appropriate people in your company.',
  },
  'seller.webhooks': {
    label: 'Signed Outbound Webhooks',
    what: 'Sends real-time HTTP notifications signed with an HMAC secret when goods arrive, ship, or invoice.',
    why: 'Lets your ERP or store verify authenticity and safely ignore duplicate retry deliveries.',
  },

  // Admin Control Center
  'admin.kpi.netRevenue': {
    label: 'Net Revenue',
    what: 'Captured payments minus issued refunds within the selected date window.',
    why: 'Watch the percentage badge to see whether cash collection is growing versus the prior period.',
  },
  'admin.kpi.bookings': {
    label: 'Warehouse Bookings',
    what: 'Confirmed and active storage reservations, alongside pending checkouts.',
    why: 'High pending counts can signal checkout drop-offs or holds awaiting payment.',
  },
  'admin.kpi.occupancy': {
    label: 'Facility Occupancy',
    what: 'Percentage of total usable warehouse storage units currently allocated.',
    why: 'Helps plan pricing adjustments or rack expansion when utilization approaches 85–90%.',
  },
  'admin.kpi.customers': {
    label: 'Registered Customers',
    what: 'Total customer and seller accounts, highlighting new signups in the selected range.',
    why: 'Tracks top-of-funnel account growth across retail and 3PL portals.',
  },
  'admin.chart.trend': {
    label: 'Revenue & Bookings Trend Graph',
    what: 'Daily time-series area chart plotting net captured revenue or new booking counts.',
    why: 'Spot weekly demand spikes, seasonal trends, or sudden dips at a glance.',
  },
  'admin.chart.capacity': {
    label: 'Warehouse Capacity Ring',
    what: 'Live breakdown of Used vs. Available units for each storage facility and unit type.',
    why: 'Switch units in the dropdown to verify whether pallet bays or shelf bins are filling fastest.',
  },
  'admin.chart.funnel': {
    label: 'Customer Journey Funnel',
    what: 'Tracks progression from consenting website visits to leads, bookings, and captured payments.',
    why: 'Reveals where prospective clients convert or stall before paying.',
  },
  'admin.saas.subVsVar': {
    label: 'Subscription vs. Variable Revenue',
    what: 'Separates fixed monthly SaaS plan fees from usage-based storage, carton handling, and pickup charges.',
    why: 'Essential for tracking recurring SaaS MRR independently from variable 3PL warehouse throughput.',
  },
  'admin.saas.discrepancies': {
    label: 'Open Discrepancies',
    what: 'Deliveries where physically counted cartons differed from expected quantities or arrived damaged.',
    why: 'Needs timely review with the seller to confirm split deliveries or adjust claims.',
  },
  'admin.inbox.actions': {
    label: 'Task Triage Actions',
    what: 'Assign me claims ownership; Ack marks seen/in-progress; Resolve closes the task with an audit note.',
    why: 'Keeps warehouse shifts coordinated without two staff members repeating the same check.',
  },
  'admin.receiving.idempotency': {
    label: 'Safe Retry Protection',
    what: 'A unique receipt key generated per check-in form load.',
    why: 'Prevents accidental double-counting if staff tap Confirm twice on a slow dock mobile connection.',
  },
  'admin.verif.kycCheck': {
    label: 'What to Check Before Approving KYC',
    what: 'Verify Business Name matches GSTIN/PAN format and inspect attached registration documents.',
    why: 'Clicking Approve immediately unlocks live ASN dock booking, dispatches, and B2B GST invoicing for the seller.',
  },
  'admin.verif.reconcile': {
    label: 'Manual Payment Reconciliation',
    what: 'Updates a pending booking or order after verifying bank/Razorpay settlement.',
    why: 'Requires a mandatory audit reason so finance always has a permanent record of manual overrides.',
  },
  'admin.wh.states': {
    label: 'Bay Availability States',
    what: 'Available = open to book; Held = 10-min checkout lock; Occupied = paid lease; Reserved = staff hold; Maintenance = offline.',
    why: 'Explains why specific bays can or cannot be selected by customers on the live booking map.',
  },
  'admin.wh.layoutSync': {
    label: 'Live 2D & 3D Map Sync',
    what: 'Draft edits stay private until you click Publish, which creates a new versioned floor plan.',
    why: 'Published zones and bay coordinates render directly on the public 2D map and 3D warehouse view.',
  },
  'admin.wh.pricingSim': {
    label: 'Checkout Quote Simulator',
    what: 'Runs the exact server pricing formula across dates, bay codes, weight, coupons, and add-ons.',
    why: 'Lets you verify customer subtotal, deposit, and GST calculations before publishing rate edits.',
  },
  'admin.cc.liveEdit': {
    label: 'Instant Storefront Sync & Audit',
    what: 'Saving any row or drawer revalidates public pages immediately and logs a before/after diff.',
    why: 'Keeps public prices up to date while preserving full history in the Audit Trail tab.',
  },
  'admin.crm.notes': {
    label: 'Private Staff Notes & Conversion',
    what: 'Internal call/email notes and lead qualification statuses stored on a CRM profile.',
    why: 'Visible only to authorized ZYNTEK staff—never exposed to the customer.',
  },
  'admin.media.focal': {
    label: 'Focal Point Cropping',
    what: 'Sets separate (X, Y) subject focus coordinates for wide desktop cards and tall mobile cards.',
    why: 'Ensures key subjects (like forklifts, racks, or products) are never cut off on any screen size.',
  },
  'admin.rbac.audit': {
    label: 'RBAC & Audit Accountability',
    what: 'Server-enforced role permissions paired with immutable audit entries on mutations.',
    why: 'Protects operational integrity and shows exactly which staff account performed any change.',
  },
};

export const FIELD_HINTS: Record<string, FieldHintDefinition> = {
  gstin: {
    what: '15-character Indian Goods & Services Tax Identification Number.',
    why: 'Used to verify business identity and calculate CGST/SGST vs. IGST on B2B tax invoices.',
    example: '20AAICZ9412K1Z5',
  },
  pan: {
    what: '10-character Permanent Account Number of the business or proprietor.',
    why: 'Cross-checked against your legal business name during Seller KYC approval.',
    example: 'AAICZ9412K',
  },
  warehouseCity: {
    what: 'Primary ZYNTEK hub city where you plan to store inventory.',
    why: 'Helps operations pre-align bay recommendations and regional GST state codes.',
    example: 'Ranchi or Bangalore',
  },
  dockWindow: {
    what: 'Dedicated 30- or 60-minute loading door appointment (IST).',
    why: 'Reserves a physical dock door so your driver unloads or loads without waiting in queue.',
    example: 'Dock 1 · 10:00 IST (60 min)',
  },
  vehicleNumber: {
    what: 'Truck or commercial delivery vehicle registration plate.',
    why: 'Printed on the Digital QR Gate Pass so gate security can verify the arriving vehicle.',
    example: 'JH01AB4521',
  },
  awbNumber: {
    what: 'Courier Air Waybill or Lorry Receipt (LR) tracking number.',
    why: 'Lets receiving staff match parcel shipments arriving via third-party carriers.',
    example: 'AWB-774920184',
  },
  batchCode: {
    what: 'Manufacturing lot code and optional expiry date for stored units.',
    why: 'Enables batch-level traceability and First-Expiry-First-Out (FEFO) dispatch control.',
    example: 'LOT-2026-Q4',
  },
  reorderThreshold: {
    what: 'Minimum unit quantity before an SKU is marked Low Stock.',
    why: 'Alerts you and ZYNTEK ops when inventory drops below safe safety-stock levels.',
    example: '25 units',
  },
  channelCsv: {
    what: 'Comma-separated order rows with sku, quantity, order_id, and order_date.',
    why: 'Deducts sold marketplace units from bay stock and updates 30-day velocity forecasts.',
    example: 'SKU-104,5,ORD-AMZ-9041,2026-12-09',
  },
  expectedCsv: {
    what: 'Spreadsheet listing warehouse, sku, title, unit, and expected_qty.',
    why: 'Pre-registers expected catalogue items; onsite stock increases only after dock receipt.',
    example: 'ranchi-layout-preview,SKU-101,Cotton Shirt,cartons,10',
  },
  inviteToken: {
    what: 'One-time expiring workspace invitation token shared by a Seller Owner.',
    why: 'Links your login to another company workspace so you can switch companies in the top bar.',
    example: 'ZINV_9f3a8c...',
  },
  apiKeyName: {
    what: 'Descriptive label for a workspace-scoped secret API key.',
    why: 'Identifies which ERP or storefront integration uses the key so you can revoke it safely later.',
    example: 'Shopify / Tally ERP Sync',
  },
  webhookUrl: {
    what: 'HTTPS endpoint on your server that receives signed JSON event payloads.',
    why: 'Pushes instant notifications when goods are received, stock is released, or invoices issue.',
    example: 'https://erp.yourbrand.in/webhooks/zyntek',
  },
  ticketRef: {
    what: 'Booking code (ZB-...) or Order code (ZO-...) related to your question.',
    why: 'Links your ticket directly to the transaction so support can inspect it immediately.',
    example: 'ZB-8F42A1 or ZO-3019',
  },
  qrLookup: {
    what: 'Opaque QR token (ZQR-...) scanned from a driver pass or manual booking reference (ZB-...).',
    why: 'Pulls up authorized expected quantities for your assigned warehouse facility.',
    example: 'ZQR-4a91c... or ZB-10492',
  },
  storageLocation: {
    what: 'Exact rack/bay code where counted goods are placed.',
    why: 'Maps the received SKU to a physical slot so sellers and pickers see its exact location.',
    example: 'A-01 or Zone-B-R2',
  },
  discrepancyNote: {
    what: 'Short note explaining missing cartons, split deliveries, or outer box damage.',
    why: 'Visible on the seller’s Digital Goods Receipt and creates an actionable follow-up task.',
    example: '8 of 10 cartons arrived; driver confirmed 2 arriving tomorrow',
  },
  razorpayPaymentId: {
    what: 'Razorpay payment identifier from the gateway dashboard or bank UTR check.',
    why: 'Links manual reconciliation to a verifiable payment transaction in audit logs.',
    example: 'pay_P9xK28mN10aQvZ',
  },
  reconcileReason: {
    what: 'Clear explanation for manually confirming, marking paid, or cancelling a record.',
    why: 'Permanently recorded in Admin Audit Logs for financial accountability.',
    example: 'Verified captured payment pay_P9xK28 in Razorpay dashboard',
  },
  depositPercent: {
    what: 'Percentage of total booking value collected upfront (or refundable security ratio).',
    why: 'Controls how much a customer pays online now to lock warehouse bays.',
    example: '30% deposit or 100% full prepayment',
  },
  gstRate: {
    what: 'Applicable Goods & Services Tax percentage added to taxable storage or product charges.',
    why: 'Automatically computes itemized CGST/SGST or IGST on checkout quotes and PDF invoices.',
    example: '18% (standard warehousing SAC 996729)',
  },
  billingBasisField: {
    what: 'RESERVED bills locked bay capacity; OCCUPIED bills actual stored pallet volume.',
    why: 'Saved onto new seller quotes according to effective date without altering past locked terms.',
    example: 'RESERVED — ₹10 / pallet-day',
  },
  includedPalletDays: {
    what: 'Monthly pallet-day usage allowance bundled into the subscription fee before overage.',
    why: 'Lets higher SaaS plans include baseline storage capacity for active brands.',
    example: '100 pallet-days / month',
  },
  altText: {
    what: 'Plain-English description of what appears in the photograph.',
    why: 'Essential for screen-reader accessibility and search engine image indexing.',
    example: 'Reach truck loading wrapped pallets inside ZYNTEK Ranchi Zone A',
  },
};

export function getSectionGuide(guideId: string): SectionGuideDefinition | undefined {
  return SECTION_GUIDES[guideId];
}

export function getInfoTip(tipKey: string): InfoTipDefinition | undefined {
  return INFO_TIPS[tipKey];
}

export function getFieldHint(hintKey: string): FieldHintDefinition | undefined {
  return FIELD_HINTS[hintKey];
}
