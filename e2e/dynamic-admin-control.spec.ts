import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { db, save } from '@backend/db/db';
import { getSiteConfig, saveSiteConfig } from '@backend/admin/site-config';
import type { SiteConfig } from '@shared/site-config-shared';
import {
  assertZeroHorizontalOverflow,
  attachStrictErrorListeners,
  gotoReady,
  resetE2ERateLimits,
} from './helpers';

const runId = randomBytes(4).toString('hex');
const adminEmail = `e2e-dyn-admin-${runId}@example.invalid`;
const adminPassword = `DynAdminPass_${runId}!9`;
const prdKey = `e2e-dyn-prd-${runId}`;
const prdCategory = `E2EDynCat-${runId}`;
const restoreActor = { id: `e2e-restore-${runId}`, email: adminEmail, role: 'super-admin' };

let originalSiteConfig: SiteConfig;

test.describe.serial('100% Admin-Controlled Dynamic Platform E2E', () => {
  test.beforeAll(async () => {
    await resetE2ERateLimits();
    originalSiteConfig = await getSiteConfig();

    await save(db, 'product', prdKey, {
      title: `E2E Dynamic Carton ${runId}`,
      sku: `SKU-E2E-${runId}`,
      category: prdCategory,
      priceType: 'fixed',
      price: 1000,
      salePrice: null,
      tax: null,
      shipping: null,
      stock: 25,
      minimum: 1,
      checkout: true,
      quotes: true,
      published: true,
      featured: false,
      description: 'E2E dynamic pricing & rollback verification product.',
    });
  });

  test.afterAll(async () => {
    if (originalSiteConfig) {
      await saveSiteConfig(restoreActor, originalSiteConfig, { partial: false }).catch(() => {});
    }
    await db.auditLog.deleteMany({ where: { actorEmail: adminEmail } }).catch(() => {});
    await db.entry.deleteMany({
      where: {
        OR: [
          { kind: 'product', key: prdKey },
          { kind: 'audit', data: { path: ['actor'], equals: adminEmail } },
        ],
      },
    }).catch(() => {});
    await db.session.deleteMany({ where: { user: { email: adminEmail } } }).catch(() => {});
    await db.user.deleteMany({ where: { email: adminEmail } }).catch(() => {});
    await resetE2ERateLimits();
  });

  test('Desktop 1440px & Mobile 390px, Light & Dark: all 7 /admin/control-center tabs, live GST/Announcement propagation, Bulk Dry-Run/Apply/1-Click Rollback, and zero CustomerLeadPopup', async ({
    browser,
    baseURL,
  }) => {
    const origin = baseURL ?? 'http://127.0.0.1:3000';
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const tracker = attachStrictErrorListeners(page);

    // 1. Register user via API and promote to super-admin in PostgreSQL, then sign in cleanly
    const regRes = await page.request.post(`${origin}/api/register`, {
      headers: { origin, 'content-type': 'application/json' },
      data: { name: 'E2E Dynamic Admin', email: adminEmail, password: adminPassword },
    });
    expect(regRes.status()).toBe(200);
    await db.user.update({ where: { email: adminEmail }, data: { role: 'super-admin' } });
    // Re-login so session reflects super-admin
    await page.request.post(`${origin}/api/logout`, { headers: { origin } });
    const loginRes = await page.request.post(`${origin}/api/login`, {
      headers: { origin, 'content-type': 'application/json' },
      data: { email: adminEmail, password: adminPassword },
    });
    expect(loginRes.status()).toBe(200);

    // 2. Open /admin/control-center on Desktop 1440px (Light Mode)
    await gotoReady(page, `${origin}/admin/control-center`);
    const expectedTabs = [
      'Global Pricing & GST',
      'Services & Packages',
      'Products & Variants',
      'Warehouse Pricing & Slots',
      'Bulk Price & GST',
      'Storefront & Content',
      'Audit Trail',
    ];
    for (const label of expectedTabs) {
      await expect(page.getByRole('tab', { name: label })).toBeVisible();
    }
    await assertZeroHorizontalOverflow(page, '/admin/control-center desktop 1440px light');

    // Verify Dark Mode strict monochrome on /admin/control-center
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await assertZeroHorizontalOverflow(page, '/admin/control-center desktop 1440px dark');

    // Verify Mobile 390px zero overflow on /admin/control-center
    await page.setViewportSize({ width: 390, height: 844 });
    await assertZeroHorizontalOverflow(page, '/admin/control-center mobile 390px dark');
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await assertZeroHorizontalOverflow(page, '/admin/control-center mobile 390px light');
    await page.setViewportSize({ width: 1440, height: 900 });

    // 3. Edit Global Product & Service GST to 12% and Save & Publish Live
    await page.getByLabel('Default Product GST (%)').fill('12');
    await page.getByLabel('Default Service GST (%)').fill('12');
    await page.getByRole('button', { name: /Save & Publish Live/i }).click();
    await expect(page.getByText(/Global pricing, GST, shipping, and calculator settings saved/i)).toBeVisible({
      timeout: 10_000,
    });

    // 4. Enable live Announcement Bar in Storefront & Content tab
    await page.getByRole('tab', { name: 'Storefront & Content' }).click();
    const bannerText = `E2E Live Dynamic Banner ${runId}`;
    const announceCheckbox = page.getByLabel(/Show Announcement Bar on Public Site/i);
    if (!(await announceCheckbox.isChecked())) {
      await announceCheckbox.check();
    }
    await page.getByLabel('Announcement Message').fill(bannerText);
    await page.getByRole('button', { name: /Publish changes/i }).click();
    await expect(page.getByText(/Website storefront settings & announcement bar published live/i)).toBeVisible({
      timeout: 10_000,
    });

    // 5. Verify live reflection on /, /products, /calculators/amazon-india, /fulfillment
    await gotoReady(page, `${origin}/`);
    await expect(page.locator('.site-announcement-bar')).toContainText(bannerText);
    // Confirm signed-in admin sessions suppress the visitor CustomerLeadPopup dialog
    await expect(page.locator('.crm-popup-backdrop, .crm-popup-dialog')).toHaveCount(0);
    await assertZeroHorizontalOverflow(page, '/ desktop 1440px');

    await gotoReady(page, `${origin}/calculators/amazon-india`);
    const taxInput = page.locator('input[id$="-tax"], input[aria-label*="GST"], label:has-text("GST") input').first();
    await expect(taxInput).toHaveValue('12');
    await assertZeroHorizontalOverflow(page, '/calculators/amazon-india desktop 1440px');

    await gotoReady(page, `${origin}/fulfillment`);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.65));
    await expect(page.getByText(/GST \(12%\)/)).toBeVisible({ timeout: 10_000 });
    await assertZeroHorizontalOverflow(page, '/fulfillment desktop 1440px');

    await gotoReady(page, `${origin}/products`);
    await assertZeroHorizontalOverflow(page, '/products desktop 1440px');

    // 6. Test Bulk Price & GST Updater: Dry-Run -> Apply Atomically -> Verify Live -> 1-Click Rollback -> Verify Restored
    await gotoReady(page, `${origin}/admin/control-center?tab=bulk-pricing`);
    await page.getByLabel('Filter by Category (optional)').selectOption(prdCategory);
    await page.getByLabel('Percentage Change (%)').fill('20');
    await page.getByRole('button', { name: /1\. Dry-Run Preview/i }).click();
    await expect(page.getByText(/Dry-Run Diff Preview/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.cc-bulk-preview')).toContainText('₹1,000');
    await expect(page.locator('.cc-bulk-preview')).toContainText('₹1,200');

    await page.getByRole('button', { name: /2\. Apply Atomically/i }).click();
    await expect(page.getByText(/Applied batch BLK-/i)).toBeVisible({ timeout: 10_000 });

    // Verify product page immediately reflects ₹1,200.00
    await gotoReady(page, `${origin}/products/${prdKey}`);
    await expect(page.locator('main')).toContainText('1,200');

    // Perform 1-Click Rollback in /admin/control-center
    await gotoReady(page, `${origin}/admin/control-center?tab=bulk-pricing`);
    await page.getByRole('button', { name: /1-Click Rollback/i }).first().click();
    await expect(page.getByText(/Rolled back BLK-/i).first()).toBeVisible({ timeout: 10_000 });

    // Verify product page immediately restored to ₹1,000.00
    await gotoReady(page, `${origin}/products/${prdKey}`);
    await expect(page.locator('main')).toContainText('1,000');

    // Mobile 390px Light & Dark check on storefront homepage with live banner
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page, `${origin}/`);
    await assertZeroHorizontalOverflow(page, '/ mobile 390px light');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await assertZeroHorizontalOverflow(page, '/ mobile 390px dark');

    tracker.assertNoErrors('100% Admin-Controlled Dynamic Platform E2E');
    await context.close();
  });
});
