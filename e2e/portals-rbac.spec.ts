import {expect,test} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {
  assertZeroHorizontalOverflow,
  attachStrictErrorListeners,
  cleanupE2EData,
  gotoReady,
  readLocalOwnerCredentials,
  registerViaApiInBrowser,
  resetE2ERateLimits,
  waitForAppReady,
} from './helpers';

test.describe('Portals Auth & RBAC Isolation (/account, /seller, /admin)',()=>{
  const tag=randomBytes(4).toString('hex');
  const createdEmails:string[]=[];

  test.beforeEach(async()=>{
    await resetE2ERateLimits();
  });

  test.afterAll(async()=>{
    await cleanupE2EData({emails:createdEmails});
  });

  test('unauthenticated requests to protected portals redirect to /login without leaking HTML',async({page})=>{
    const tracker=attachStrictErrorListeners(page);

    for(const portal of ['/account','/seller','/admin']){
      await page.goto(portal,{waitUntil:'domcontentloaded'});
      await page.waitForURL(new RegExp(`/login\\?next=${encodeURIComponent(portal).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}`),{timeout:15_000});
      await waitForAppReady(page);
      await expect(page.locator('#main')).toContainText(/Welcome back|Sign in/i);
    }

    tracker.assertNoErrors('unauthenticated portal redirects');
  });

  test('customer is isolated from /admin and /api/admin/*',async({page})=>{
    const tracker=attachStrictErrorListeners(page);

    await gotoReady(page,'/login');
    const acct=await registerViaApiInBrowser(page,{role:'customer',tag});
    createdEmails.push(acct.email);

    await gotoReady(page,'/account');
    await expect(page).toHaveURL(/\/account/);
    await expect(page.locator('#main')).toBeVisible();
    await assertZeroHorizontalOverflow(page,'/account');

    await page.goto('/admin',{waitUntil:'domcontentloaded'});
    await waitForAppReady(page);
    await expect(page).not.toHaveURL(/\/admin/);

    const apiForbidden=await page.request.get('/api/admin/verifications');
    expect([401,403]).toContain(apiForbidden.status());

    tracker.assertNoErrors('customer RBAC isolation');
  });

  test('seller accesses /seller and is blocked from /admin and /api/admin/*',async({page})=>{
    const tracker=attachStrictErrorListeners(page);

    await gotoReady(page,'/login');
    const acct=await registerViaApiInBrowser(page,{role:'seller',tag});
    createdEmails.push(acct.email);

    await gotoReady(page,'/seller');
    await expect(page).toHaveURL(/\/seller/);
    await expect(page.locator('#main')).toBeVisible();
    await assertZeroHorizontalOverflow(page,'/seller');

    await page.goto('/admin',{waitUntil:'domcontentloaded'});
    await waitForAppReady(page);
    await expect(page).not.toHaveURL(/\/admin/);

    const apiForbidden=await page.request.get('/api/admin/verifications');
    expect([401,403]).toContain(apiForbidden.status());

    tracker.assertNoErrors('seller RBAC isolation');
  });

  test('local owner signs in and accesses /admin dashboard with theme toggle',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    const owner=await readLocalOwnerCredentials();

    await gotoReady(page,'/login');
    await page.locator('input[type="email"]').fill(owner.email);
    await page.locator('input[type="password"]').fill(owner.password);
    await page.getByRole('button',{name:/Sign in/i}).click();

    await page.waitForURL(/\/admin/,{timeout:15_000});
    await waitForAppReady(page);
    await expect(page.locator('#main')).toBeVisible();
    await assertZeroHorizontalOverflow(page,'/admin');

    const adminThemeToggle=page.locator('button[aria-label*="theme" i], button[aria-label*="dark mode" i], button[aria-label*="light mode" i]').first();
    await expect(adminThemeToggle).toBeVisible();
    const before=await page.locator('html').getAttribute('data-theme');
    await adminThemeToggle.click();
    const after=await page.locator('html').getAttribute('data-theme');
    expect(after).not.toBe(before);

    // Restore initial light theme
    if(after==='dark'){
      await adminThemeToggle.click();
    }

    tracker.assertNoErrors('admin portal & theme toggle');
  });
});
