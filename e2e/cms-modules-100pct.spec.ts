import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { db } from '@backend/db/db';
import { CMS_MODULE_KEYS } from '@shared/cms-modules-shared';
import { resetCmsModule } from '@backend/admin/cms-modules';
import {
  assertZeroHorizontalOverflow,
  attachStrictErrorListeners,
  gotoReady,
  resetE2ERateLimits,
} from './helpers';

const runId = randomBytes(4).toString('hex');
const adminEmail = `e2e-cms-admin-${runId}@example.invalid`;
const adminPassword = `CmsAdminPass_${runId}!9`;
const restoreActor = { id: `e2e-cms-restore-${runId}`, email: adminEmail, role: 'super-admin' };

test.describe.serial('100% Dynamic Site Modules CMS E2E (All 8 Modules)', () => {
  test.beforeAll(async () => {
    await resetE2ERateLimits();
  });

  test.afterAll(async () => {
    // Guarantee every CMS module is restored to clean defaults even on failure
    for (const key of CMS_MODULE_KEYS) {
      await resetCmsModule(restoreActor, key).catch(() => {});
    }
    await db.auditLog.deleteMany({ where: { actorEmail: adminEmail } }).catch(() => {});
    await db.entry.deleteMany({
      where: { kind: 'audit', data: { path: ['actor'], equals: adminEmail } },
    }).catch(() => {});
    await db.session.deleteMany({ where: { user: { email: adminEmail } } }).catch(() => {});
    await db.user.deleteMany({ where: { email: adminEmail } }).catch(() => {});
    await resetE2ERateLimits();
  });

  test('Desktop 1440px & Mobile 390px, Light & Dark: edit modules in /admin/control-center?tab=cms-modules, verify live storefront reflection, strict monochrome Dark Mode, zero CustomerLeadPopup, and 1-click Reset', async ({
    browser,
    baseURL,
  }) => {
    const origin = baseURL ?? 'http://127.0.0.1:3000';
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const tracker = attachStrictErrorListeners(page);

    try {
      // 1. Register & promote disposable super-admin
      const regRes = await page.request.post(`${origin}/api/register`, {
        headers: { origin, 'content-type': 'application/json' },
        data: { name: 'E2E CMS Admin', email: adminEmail, password: adminPassword },
      });
      expect(regRes.status()).toBe(200);
      await db.user.update({ where: { email: adminEmail }, data: { role: 'super-admin' } });
      await page.request.post(`${origin}/api/logout`, { headers: { origin } });
      const loginRes = await page.request.post(`${origin}/api/login`, {
        headers: { origin, 'content-type': 'application/json' },
        data: { email: adminEmail, password: adminPassword },
      });
      expect(loginRes.status()).toBe(200);

      // 2. Open /admin/control-center?tab=cms-modules and verify all 8 modules load cleanly
      await gotoReady(page, `${origin}/admin/control-center?tab=cms-modules`);
      await expect(page.getByRole('tab', { name: /Site Modules CMS/i })).toHaveAttribute('aria-selected', 'true');
      for (const key of CMS_MODULE_KEYS) {
        await expect(page.locator(`[data-cms-module="${key}"]`)).toBeVisible();
      }
      await assertZeroHorizontalOverflow(page, '/admin/control-center?tab=cms-modules (Desktop Light)');

      // 3. Edit Module 7 (navigation_i18n): override nav.products EN & HI
      await page.locator('[data-cms-module="navigation_i18n"]').click();
      await page.getByRole('tab', { name: /EN \/ हिन्दी Labels/i }).click();
      const filterInput = page.getByPlaceholder(/Filter UI keys/i);
      await filterInput.fill('nav.products');
      const enOverrideInput = page.locator('.cc-cms-i18n-list input').nth(0);
      const hiOverrideInput = page.locator('.cc-cms-i18n-list input').nth(1);
      const customEnNav = `Supplies ${runId.slice(0, 4)}`;
      const customHiNav = `सप्लाई ${runId.slice(0, 4)}`;
      await enOverrideInput.fill(customEnNav);
      await hiOverrideInput.fill(customHiNav);
      await page.locator('[data-cms-save="navigation_i18n"]').click();
      await expect(page.locator('.cc-cms-success')).toContainText(/Published live changes/i);

      // 4. Edit Module 1 (marketplace_catalog): update Blinkit delivery promise
      await page.locator('[data-cms-module="marketplace_catalog"]').click();
      const customDelivery = `9-min E2E express ${runId.slice(0, 4)}`;
      const deliveryInput = page.locator('.cc-cms-accordion').first().getByLabel('Delivery Promise');
      await deliveryInput.fill(customDelivery);
      await page.locator('[data-cms-save="marketplace_catalog"]').click();
      await expect(page.locator('.cc-cms-success')).toContainText(/Published live changes/i);

      // 5. Edit Module 4 (network_cases_workflow): update first Workflow Comparison row ZYNTEK Headline
      await page.locator('[data-cms-module="network_cases_workflow"]').click();
      const customWorkflowTitle = `Zero-waste dynamic bays ${runId.slice(0, 4)}`;
      await page.locator('.cc-cms-accordion').first().getByLabel('ZYNTEK Headline').fill(customWorkflowTitle);
      await page.locator('[data-cms-save="network_cases_workflow"]').click();
      await expect(page.locator('.cc-cms-success')).toContainText(/Published live changes/i);

      // 6. Edit Module 5 (readiness_grader): update first Pillar Label
      await page.locator('[data-cms-module="readiness_grader"]').click();
      const customPillarLabel = `A+ Catalog Score ${runId.slice(0, 4)}`;
      await page.locator('.cc-cms-accordion').first().getByLabel('Pillar Label').fill(customPillarLabel);
      await page.locator('[data-cms-save="readiness_grader"]').click();
      await expect(page.locator('.cc-cms-success')).toContainText(/Published live changes/i);

      // 7. Edit Module 6 (seller_playbooks): update first Playbook Title
      await page.locator('[data-cms-module="seller_playbooks"]').click();
      const customPlaybookTitle = `Amazon FBA Live SOP ${runId.slice(0, 4)}`;
      await page.locator('.cc-cms-accordion').first().getByLabel('Playbook Title').fill(customPlaybookTitle);
      await page.locator('[data-cms-save="seller_playbooks"]').click();
      await expect(page.locator('.cc-cms-success')).toContainText(/Published live changes/i);

      // 8. Edit Module 8 (dock_defaults): add a new global dock door
      await page.locator('[data-cms-module="dock_defaults"]').click();
      const customDoor = `Dock E2E-${runId.slice(0, 3)}`;
      await page.getByPlaceholder(/Dock 5/i).fill(customDoor);
      await page.getByRole('button', { name: /Add Door/i }).click();
      await page.locator('[data-cms-save="dock_defaults"]').click();
      await expect(page.locator('.cc-cms-success')).toContainText(/Published live changes/i);

      // 9. Verify Dark Mode monochrome integrity on /admin/control-center?tab=cms-modules
      await page.mouse.move(0, 0);
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
        localStorage.setItem('zyntekAdminTheme', 'dark');
      });
      await expect
        .poll(async () =>
          page.locator('[data-cms-save="dock_defaults"]').evaluate((el) => {
            const s = getComputedStyle(el);
            return { bg: s.backgroundColor, color: s.color, boxShadow: s.boxShadow };
          }),
        )
        .toEqual(
          expect.objectContaining({
            bg: 'rgb(255, 255, 255)',
            color: 'rgb(0, 0, 0)',
          }),
        );
      const darkBtnShadow = await page
        .locator('[data-cms-save="dock_defaults"]')
        .evaluate((el) => getComputedStyle(el).boxShadow);
      expect(darkBtnShadow).not.toMatch(/79,\s*70,\s*229|99,\s*102,\s*241/i);
      await assertZeroHorizontalOverflow(page, '/admin/control-center?tab=cms-modules (Desktop Dark)');

      // Switch back to Light Mode for public storefront checks
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'light';
        localStorage.setItem('zyntekTheme', 'light');
      });

      // 10. Verify live reflection across all 5 storefront routes + zero CustomerLeadPopup
      // A. Homepage `/` — EN & HI nav override
      await gotoReady(page, `${origin}/`);
      await expect(page.locator('.desktop-nav')).toContainText(customEnNav);
      await expect(page.locator('[data-testid="customer-lead-popup"], .lead-popup-backdrop')).toHaveCount(0);
      await assertZeroHorizontalOverflow(page, '/ (Desktop Light)');

      // Toggle to Hindi (हिं) -> verify HI override without hydration errors
      await page.locator('.sf-locale-toggle button', { hasText: 'हिं' }).click();
      await expect(page.locator('.desktop-nav')).toContainText(customHiNav);
      // Restore EN toggle
      await page.locator('.sf-locale-toggle button', { hasText: 'EN' }).click();
      await expect(page.locator('.desktop-nav')).toContainText(customEnNav);

      // B. `/quick-commerce` — custom Blinkit delivery promise
      await gotoReady(page, `${origin}/quick-commerce`);
      await expect(page.locator('main')).toContainText(customDelivery);
      await expect(page.locator('[data-testid="customer-lead-popup"], .lead-popup-backdrop')).toHaveCount(0);
      await assertZeroHorizontalOverflow(page, '/quick-commerce (Desktop Light)');

      // C. `/how-it-works` — custom Workflow Comparison title
      await gotoReady(page, `${origin}/how-it-works`);
      await expect(page.locator('main')).toContainText(customWorkflowTitle);
      await assertZeroHorizontalOverflow(page, '/how-it-works (Desktop Light)');

      // D. `/marketplace-management` — custom Readiness Grader pillar label
      await gotoReady(page, `${origin}/marketplace-management`);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.65));
      await expect(page.locator('.sf-grader-section')).toContainText(customPillarLabel, { timeout: 10000 });
      await assertZeroHorizontalOverflow(page, '/marketplace-management (Desktop Light)');

      // E. `/blog` — custom Seller Playbook title
      await gotoReady(page, `${origin}/blog`);
      await expect(page.locator('main')).toContainText(customPlaybookTitle);
      await assertZeroHorizontalOverflow(page, '/blog (Desktop Light)');

      // 11. Mobile 390px + Dark Mode check across storefront routes
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
        localStorage.setItem('zyntekTheme', 'dark');
      });
      for (const route of ['/', '/quick-commerce', '/how-it-works', '/blog']) {
        await gotoReady(page, `${origin}${route}`);
        await expect(page.locator('[data-testid="customer-lead-popup"], .lead-popup-backdrop')).toHaveCount(0);
        await assertZeroHorizontalOverflow(page, `${route} (Mobile 390px Dark)`);
      }

      // 12. Return to Desktop 1440px and use 1-Click "Reset Section to Default" on all edited modules
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoReady(page, `${origin}/admin/control-center?tab=cms-modules`);
      for (const key of [
        'navigation_i18n',
        'marketplace_catalog',
        'network_cases_workflow',
        'readiness_grader',
        'seller_playbooks',
        'dock_defaults',
      ] as const) {
        await page.locator(`[data-cms-module="${key}"]`).click();
        await page.locator(`[data-cms-reset="${key}"]`).click();
        await expect(page.locator('.cc-cms-success')).toContainText(/Restored .* to built-in defaults/i);
      }

      // 13. Confirm reset immediately propagated to `/quick-commerce`
      await gotoReady(page, `${origin}/quick-commerce`);
      await expect(page.locator('main')).not.toContainText(customDelivery);
      await expect(page.locator('main')).toContainText('10–15 min urban delivery');

      tracker.assertNoErrors('Site Modules CMS 100% E2E');
    } finally {
      await context.close();
    }
  });
});
