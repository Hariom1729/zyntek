import {expect,test} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {assertZeroHorizontalOverflow,attachStrictErrorListeners,cleanupE2EData,gotoReady,registerViaApiInBrowser,resetE2ERateLimits} from './helpers';

test.describe('Mobile 390x844 UX, navigation drawer & Ask Zeni fit',()=>{
  const tag=randomBytes(4).toString('hex');
  const createdEmails:string[]=[];

  test.beforeEach(async()=>{
    await resetE2ERateLimits();
  });

  test.afterAll(async()=>{
    await cleanupE2EData({emails:createdEmails});
  });

  test('mobile drawer, Ask Zeni two-mode switch, and key routes fit 390px viewport with zero overflow',async({page},testInfo)=>{
    test.skip(testInfo.project.name!=='mobile-chromium','Mobile-only stress check');
    const tracker=attachStrictErrorListeners(page);

    await gotoReady(page,'/login');
    const acct=await registerViaApiInBrowser(page,{role:'customer',tag});
    createdEmails.push(acct.email);

    for(const route of ['/','/warehouse-booking','/products','/account']){
      const res=await gotoReady(page,route);
      expect(res?.status()).toBe(200);
      await expect(page.locator('#main')).toBeVisible();
      await page.waitForTimeout(200);
      await assertZeroHorizontalOverflow(page,route);
    }

    await gotoReady(page,'/');

    // Open & close mobile navigation drawer cleanly
    const menuBtn=page.getByRole('button',{name:/Open navigation|Open menu|Menu/i}).first();
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(page.locator('#mobile-links, .mobile-drawer, [role="dialog"]').first()).toBeVisible();
    const closeMenuBtn=page.getByRole('button',{name:/Close navigation|Close menu|Close/i}).first();
    if(await closeMenuBtn.isVisible().catch(()=>false)){
      await closeMenuBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }

    // Open floating Ask Zeni widget & verify both Chat and Live Conversation fit inside 390px width
    const zeniTrigger=page.locator('button.assistant-trigger');
    await expect(zeniTrigger).toBeVisible();
    await zeniTrigger.click();

    const zeniPanel=page.locator('section.zeni-panel');
    await expect(zeniPanel).toBeVisible();
    const panelBox=await zeniPanel.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(panelBox!.x).toBeGreaterThanOrEqual(0);
    expect(panelBox!.x+panelBox!.width).toBeLessThanOrEqual(391);

    const liveTab=zeniPanel.getByRole('tab',{name:/Live Conversation/i});
    await liveTab.click();
    await expect(zeniPanel.locator('.zeni-call-pill')).toBeVisible();
    const pillBox=await zeniPanel.locator('.zeni-call-pill').boundingBox();
    expect(pillBox).not.toBeNull();
    expect(pillBox!.x).toBeGreaterThanOrEqual(0);
    expect(pillBox!.x+pillBox!.width).toBeLessThanOrEqual(391);

    // End call returns to Chat & closes cleanly
    await zeniPanel.getByRole('button',{name:/End call/i}).click();
    await expect(zeniPanel.getByRole('tab',{name:/Chat/i})).toHaveAttribute('aria-selected','true');
    await zeniTrigger.click();
    await expect(zeniPanel).toBeHidden();

    await assertZeroHorizontalOverflow(page,'mobile Ask Zeni closed');
    tracker.assertNoErrors('mobile UX flow');
  });
});
