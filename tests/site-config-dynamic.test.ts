import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { db, get, save } from '@backend/db/db';
import { quoteCart } from '@backend/commerce/commerce';
import { getSiteConfig, saveSiteConfig } from '@backend/admin/site-config';
import {
  computeOrderShippingPaise,
  DEFAULT_SITE_CONFIG,
  resolveEffectiveDepositPercent,
  resolveEffectiveGstPct,
  siteConfigSchema,
  type SiteConfig,
} from '@shared/site-config-shared';
import { priceSpaces } from '@backend/warehouse/warehouse-spaces';
import { getWorkspaceCurrentCharges } from '@backend/commerce/billing-engine';
import { calculate3plSavings, calculateFulfillmentBundle } from '@shared/storefront-tools';
import { resolveCalculatorPlatform, resolveCategoryFeeTable } from '@ml/analytics/seller-calculators';
import { applyBillingCycleDiscount } from '@frontend/lib/ui-helpers';
import { asDate, emptyLayout, indiaDate, iso, newPosition, type Layout } from '@shared/space-shared';

const base = process.env.TEST_APP_URL ?? 'http://127.0.0.1:3000';
const runId = randomBytes(4).toString('hex');
const inheritPrdKey = `dyn-prd-inherit-${runId}`;
const exemptPrdKey = `dyn-prd-exempt-${runId}`;
const customPrdKey = `dyn-prd-custom-${runId}`;
const whKey = `dyn-wh-${runId}`;
const workspaceSlug = `dyn-ws-${runId}`;
const planCode = `dyn-plan-${runId}`;
const actor = { id: `dyn-admin-${runId}`, email: `dyn-admin-${runId}@zyntek.invalid`, role: 'super-admin' };
const customerEmail = `dyn-cust-${runId}@example.invalid`;
let originalSiteConfig: SiteConfig;
let createdWorkspaceId = '';
let createdPlanId = '';

before(async () => {
  originalSiteConfig = await getSiteConfig();

  // Seed products: 1 inheriting global GST (tax: null), 1 exempt (tax: 0), 1 explicit 28%
  await save(db, 'product', inheritPrdKey, {
    title: 'Dynamic Inherit Carton',
    sku: `SKU-INH-${runId}`,
    category: 'DynamicTest',
    priceType: 'fixed',
    price: 1000,
    tax: null,
    shipping: null,
    stock: 50,
    minimum: 1,
    checkout: true,
    quotes: true,
    published: true,
  });
  await save(db, 'product', exemptPrdKey, {
    title: 'Dynamic Tax Exempt Supply',
    sku: `SKU-EXM-${runId}`,
    category: 'DynamicTest',
    priceType: 'fixed',
    price: 500,
    tax: 0,
    shipping: 0,
    stock: 50,
    minimum: 1,
    checkout: true,
    quotes: true,
    published: true,
  });
  await save(db, 'product', customPrdKey, {
    title: 'Dynamic 28% Hardware',
    sku: `SKU-28-${runId}`,
    category: 'DynamicTest',
    priceType: 'fixed',
    price: 1000,
    tax: 28,
    shipping: 50,
    stock: 50,
    minimum: 1,
    checkout: true,
    quotes: true,
    published: true,
  });

  // Seed warehouse with null tax & null depositPercent (inherits global)
  await save(db, 'warehouse', whKey, {
    title: 'Dynamic Test Hub',
    address: 'Plot 7, Dynamic Logistics Park, Ranchi',
    open: true,
    published: true,
    terms: 'Standard terms',
    restrictions: 'No hazmat',
    arrival: 'Dock 1',
    tax: null,
    depositPercent: null,
    handling: 0,
    minDays: 1,
    maxDays: 90,
    units: [{ key: 'pallet', title: 'Pallet', capacity: 10, minimum: 1, rate: 500, period: 'day' }],
    addons: [],
  });

  const plan = await db.subscriptionPlan.create({
    data: {
      code: planCode,
      name: 'Dynamic Test Plan',
      billingPeriod: 'MONTHLY',
      pricePaise: 500_000, // Rs 5,000
      active: true,
    },
  });
  createdPlanId = plan.id;
  const ws = await db.workspace.create({
    data: {
      name: 'Dynamic Test Workspace',
      slug: workspaceSlug,
      createdByUserId: actor.id,
    },
  });
  createdWorkspaceId = ws.id;
  await db.workspaceSubscription.create({
    data: {
      workspaceId: ws.id,
      planId: plan.id,
      status: 'ACTIVE',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86400_000),
    },
  });
});

after(async () => {
  if (originalSiteConfig) {
    await saveSiteConfig(actor, originalSiteConfig, { partial: false });
  }
  await db.workspaceSubscription.deleteMany({ where: { workspaceId: createdWorkspaceId } });
  await db.workspace.deleteMany({ where: { id: createdWorkspaceId } });
  await db.subscriptionPlan.deleteMany({ where: { id: createdPlanId } });
  await db.entry.deleteMany({
    where: {
      OR: [
        { kind: 'product', key: { in: [inheritPrdKey, exemptPrdKey, customPrdKey] } },
        { kind: 'warehouse', key: whKey },
        { kind: 'audit', data: { path: ['actor'], equals: actor.email } },
      ],
    },
  });
  await db.auditLog.deleteMany({ where: { actorEmail: actor.email } });
  await db.session.deleteMany({ where: { user: { email: customerEmail } } });
  await db.user.deleteMany({ where: { email: customerEmail } });
});

test('site_config Zod schema rejects invalid GST/deposit bounds and resolves null vs 0% GST accurately', () => {
  assert.throws(() =>
    siteConfigSchema.parse({
      ...DEFAULT_SITE_CONFIG,
      tax: { ...DEFAULT_SITE_CONFIG.tax, defaultProductGstPct: 140 },
    }),
  );
  assert.throws(() =>
    siteConfigSchema.parse({
      ...DEFAULT_SITE_CONFIG,
      commerce: { ...DEFAULT_SITE_CONFIG.commerce, defaultDepositPercent: 0 },
    }),
  );

  const cfg: SiteConfig = {
    ...DEFAULT_SITE_CONFIG,
    tax: { ...DEFAULT_SITE_CONFIG.tax, defaultProductGstPct: 12, defaultWarehouseGstPct: 18 },
    commerce: { ...DEFAULT_SITE_CONFIG.commerce, defaultDepositPercent: 25, defaultShippingFeeInr: 120, freeShippingThresholdInr: 2000 },
  };
  assert.equal(resolveEffectiveGstPct(null, 'product', cfg), 12);
  assert.equal(resolveEffectiveGstPct(undefined, 'product', cfg), 12);
  assert.equal(resolveEffectiveGstPct(0, 'product', cfg), 0); // explicit 0% exempt!
  assert.equal(resolveEffectiveGstPct(28, 'product', cfg), 28);
  assert.equal(resolveEffectiveDepositPercent(null, cfg), 25);
  assert.equal(resolveEffectiveDepositPercent(40, cfg), 40);

  const below = computeOrderShippingPaise([12000], 150000, cfg);
  assert.equal(below.shippingPaise, 12000);
  assert.equal(below.freeShippingApplied, false);
  const above = computeOrderShippingPaise([12000], 200000, cfg);
  assert.equal(above.shippingPaise, 0);
  assert.equal(above.freeShippingApplied, true);
});

test('quoteCart, priceSpaces, and SaaS billing read live site_config (GST, shipping threshold, deposit, SaaS tax)', async () => {
  await saveSiteConfig(
    actor,
    {
      tax: {
        defaultProductGstPct: 12,
        defaultServiceGstPct: 15,
        defaultWarehouseGstPct: 14,
        defaultSaasGstPct: 18,
      },
      commerce: {
        defaultShippingFeeInr: 100,
        freeShippingThresholdInr: 1500,
        defaultDepositPercent: 25,
      },
    },
    { partial: true },
  );

  // 1. Single inheriting product (Rs 1,000 < Rs 1,500 threshold => Rs 100 shipping + 12% GST on 1,100 = Rs 132)
  const q1 = await quoteCart(db, { items: [{ product: inheritPrdKey, quantity: 1 }] });
  assert.equal(q1.shipping, 10000);
  assert.equal(q1.freeShippingApplied, false);
  assert.equal(q1.tax, 13200);
  assert.equal(q1.effectiveTaxRatePct, 12);

  // 2. Quantity 2 (Rs 2,000 >= Rs 1,500 threshold => FREE shipping + 12% GST on 2,000 = Rs 240)
  const q2 = await quoteCart(db, { items: [{ product: inheritPrdKey, quantity: 2 }] });
  assert.equal(q2.shipping, 0);
  assert.equal(q2.freeShippingApplied, true);
  assert.equal(q2.tax, 24000);

  // 3. Explicit 0% exempt product remains 0% even though global is 12%
  const qExempt = await quoteCart(db, { items: [{ product: exemptPrdKey, quantity: 1 }] });
  assert.equal(qExempt.tax, 0);
  assert.equal(qExempt.shipping, 0);

  // 4. Explicit 28% custom product keeps 28%
  const qCustom = await quoteCart(db, { items: [{ product: customPrdKey, quantity: 1 }] });
  assert.equal(qCustom.tax, Math.round((100000 + 5000) * 28 / 100));

  // 5. Mapped warehouse booking inherits global 14% GST & 25% deposit
  const facility = (await get('warehouse', whKey))!;
  const unit = { ...newPosition('A1', 10, 10, 'pallet'), daily: 1000, monthly: 20000, tax: null };
  const layout: Layout = { ...emptyLayout, units: [unit] };
  const start = iso(new Date(asDate(indiaDate()).getTime() + 5 * 86400_000));
  const end = iso(new Date(asDate(indiaDate()).getTime() + 7 * 86400_000)); // 2 days => Rs 2,000
  const spaceQuote = await priceSpaces(
    db,
    facility,
    layout,
    { start, end, billing: 'daily', codes: ['A1'], count: 1, weight: 0, category: '' },
    { addons: [], deposit: true },
  );
  assert.equal(spaceQuote.subtotal, 200_000);
  assert.equal(spaceQuote.effectiveTaxRatePct, 14);
  assert.equal(spaceQuote.tax, 28_000);
  assert.equal(spaceQuote.total, 228_000);
  assert.equal(spaceQuote.depositPercent, 25);
  assert.equal(spaceQuote.amount, 57_000); // 25% of 228,000

  // 6. SaaS monthly workspace charges calculate dynamic 18% GST on Rs 5,000 subscription
  const saasCharges = await getWorkspaceCurrentCharges(createdWorkspaceId);
  assert.equal(saasCharges.subscriptionPaise, 500_000);
  assert.equal(saasCharges.gstRatePct, 18);
  assert.equal(saasCharges.taxPaise, 90_000);
  assert.equal(saasCharges.totalPaise, 590_000);
});

test('dynamic calculators & billing cycles respond immediately to site_config overrides', () => {
  const defaultSavings = calculate3plSavings({ platforms: ['Amazon'], monthlyOrders: 2000, cartons: 100, returnRatePct: 10 });
  const updatedSavings = calculate3plSavings(
    { platforms: ['Amazon'], monthlyOrders: 2000, cartons: 100, returnRatePct: 10 },
    { zyntekBayMonthlyInr: 2200, zyntekPickPackTierMidInr: 12 },
  );
  assert.ok(updatedSavings.zyntekMonthlyInr < defaultSavings.zyntekMonthlyInr);

  const bundle12 = calculateFulfillmentBundle(['inbound-qc', 'marketplace-prep'], 1000, {
    basePickFeeInr: 10,
    gstRatePct: 12,
  });
  assert.equal(bundle12.gstRatePct, 12);
  assert.equal(bundle12.gstAmountInr, Math.round(bundle12.estimatedMonthlyFeeInr * 0.12));

  const amazonCfg = resolveCalculatorPlatform(
    'amazon-india',
    {
      indiaGstPct: 12,
      shippingSlabs: {
        local: { base500g: 30, perExtra500g: 10 },
        regional: { base500g: 40, perExtra500g: 12 },
        national: { base500g: 60, perExtra500g: 20 },
      },
    },
    18,
    5,
  )!;
  assert.equal(amazonCfg.defaultTaxRatePct, 12);
  assert.equal(amazonCfg.defaults.taxRatePct, 12);
  assert.equal(amazonCfg.shippingBaseRates?.national.base500g, 60);

  const cats = resolveCategoryFeeTable({ smartphones: { indian: 4.5 } });
  assert.equal(cats.find((c) => c.id === 'smartphones')?.indianCommissionPct, 4.5);

  const cycleCalc = applyBillingCycleDiscount(5000, 'annual', [
    { id: 'monthly', label: 'Monthly', months: 1, discountPct: 0 },
    { id: 'quarterly', label: 'Quarterly', badge: '-12%', months: 3, discountPct: 12 },
    { id: 'annual', label: 'Annual', badge: '-25%', months: 12, discountPct: 25 },
  ]);
  assert.equal(cycleCalc.savingsPercent, 25);
  assert.equal(cycleCalc.effectiveMonthly, 3750);
});

test('strict client/server import boundary: zero "use client" files import server-only modules', () => {
  const forbidden = [
    /from\s+['"]@prisma\/client['"]/,
    /from\s+['"]next\/headers['"]/,
    /from\s+['"]pdf-lib['"]/,
    /from\s+['"]node:crypto['"]/,
    /from\s+['"](?:@backend\/|@ml\/server\/)/,
    /from\s+['"](?:@\/lib\/|\.\.?\/(?:lib\/)?)(?:db|auth|commerce|site-config|cms-modules|checklist-pdf|bulk-pricing|receipt-pdf|invoice-snapshot|normalized-commerce)['"]/,
  ];
  const dirs = [
    join(process.cwd(), 'frontend'),
    join(process.cwd(), 'ml', 'client'),
    join(process.cwd(), 'app'),
  ];
  const violations: string[] = [];

  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) {
        const src = readFileSync(full, 'utf8');
        if (!/^\s*['"]use client['"]/.test(src)) continue;
        // Strip `import type ...` lines since type-only imports are erased at compile time
        const runtimeLines = src
          .split('\n')
          .filter((line) => !/^\s*import\s+type\b/.test(line))
          .join('\n');
        for (const pattern of forbidden) {
          if (pattern.test(runtimeLines)) {
            violations.push(`${full} matched ${pattern}`);
          }
        }
      }
    }
  }
  for (const d of dirs) walk(d);
  assert.deepEqual(violations, [], `Client/server boundary violations:\n${violations.join('\n')}`);
});

test('RBAC: unauthenticated (401) and customer (403) requests to /api/admin/site-config and /api/admin/bulk-pricing/* are blocked with Cache-Control: no-store', async () => {
  // 1. Unauthenticated GET & POST -> 401
  const rUnauth = await fetch(`${base}/api/admin/site-config`);
  assert.equal(rUnauth.status, 401);
  assert.match(rUnauth.headers.get('cache-control') ?? '', /no-store/i);

  const rUnauthPost = await fetch(`${base}/api/admin/site-config`, {
    method: 'POST',
    headers: { origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ partial: true, data: { tax: { defaultProductGstPct: 5 } } }),
  });
  assert.equal(rUnauthPost.status, 401);

  // 2. Authenticated normal customer -> 403
  const regRes = await fetch(`${base}/api/register`, {
    method: 'POST',
    headers: {
      origin: base,
      'Content-Type': 'application/json',
      'x-forwarded-for': '198.51.106.41',
    },
    body: JSON.stringify({ name: 'Dyn Customer', email: customerEmail, password: `CustPass_${runId}!9` }),
  });
  assert.equal(regRes.status, 200, await regRes.clone().text());
  const cookie = regRes.headers.get('set-cookie')!.split(';')[0];

  const rCustCfg = await fetch(`${base}/api/admin/site-config`, { headers: { cookie } });
  assert.equal(rCustCfg.status, 403);

  const rCustBulk = await fetch(`${base}/api/admin/bulk-pricing/preview`, {
    method: 'POST',
    headers: { origin: base, cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: 'products', operation: 'percent_price', value: 10 }),
  });
  assert.equal(rCustBulk.status, 403);

  // 3. Public site-config endpoint returns 200 with Cache-Control: no-store
  const rPub = await fetch(`${base}/api/public/site-config`);
  assert.equal(rPub.status, 200);
  assert.match(rPub.headers.get('cache-control') ?? '', /no-store/i);
  const pubJson = (await rPub.json()) as SiteConfig;
  assert.equal(typeof pubJson.tax.defaultProductGstPct, 'number');
});
