import {expect,test} from '@playwright/test';
import {assertVisibleImagesHealthy,assertZeroHorizontalOverflow,attachStrictErrorListeners,gotoReady,waitForAppReady} from './helpers';

const PUBLIC_ROUTES=[
  '/',
  '/services',
  '/warehouses',
  '/warehouse-booking',
  '/products',
  '/how-it-works',
  '/faq',
  '/contact',
  '/track',
];

test.describe('Storefront theme, media, hydration and overflow sanity',()=>{
  test('all public routes return 200 with zero hydration/console errors, healthy images, and zero horizontal overflow',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await page.addInitScript(()=>{try{localStorage.setItem('zyntekPopupSubmitted','1');}catch{}});

    for(const route of PUBLIC_ROUTES){
      const response=await gotoReady(page,route);
      expect(response?.status(),`Expected HTTP 200 on ${route}`).toBe(200);
      await expect(page.locator('#main')).toBeVisible();
      await page.waitForTimeout(250);

      await assertZeroHorizontalOverflow(page,route);
      await assertVisibleImagesHealthy(page,route);
      await expect(page.locator('.crm-popup-card[open]')).toHaveCount(0);
    }

    tracker.assertNoErrors('public routes sweep');
  });

  test('theme toggle persists Dark Mode across reloads with zero FOUC and monochrome surfaces',async({page},testInfo)=>{
    const tracker=attachStrictErrorListeners(page);
    await gotoReady(page,'/');

    if(testInfo.project.name==='mobile-chromium'){
      await page.getByRole('button',{name:/Open navigation|Open menu|Menu/i}).first().click();
      await page.getByRole('button',{name:/Switch to dark mode|Dark mode/i}).first().click();
      await page.keyboard.press('Escape').catch(()=>{});
    } else {
      await page.locator('.desktop-theme-toggle').click();
    }

    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    const savedTheme=await page.evaluate(()=>localStorage.getItem('zyntekTheme'));
    expect(savedTheme).toBe('dark');

    await page.reload({waitUntil:'load'});
    await waitForAppReady(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');

    const visualAudit=await page.evaluate(()=>{
      const bodyBg=getComputedStyle(document.body).backgroundColor;
      const card=document.querySelector('.service-card,.product-card,.panel');
      const cardShadow=card?getComputedStyle(card).boxShadow:'none';
      const imgs=Array.from(document.querySelectorAll('img')).filter(el=>{
        const r=el.getBoundingClientRect();
        return r.width>0&&r.height>0&&getComputedStyle(el).display!=='none';
      });
      const badMedia=imgs
        .map(el=>({src:el.getAttribute('src'),filter:getComputedStyle(el).filter}))
        .filter(item=>item.filter!=='none');
      const decoPillCount=document.querySelectorAll(
        '.gallery-view-badge,.product-photo-count,.walkthrough-stage-badge,.live-preview-pill,.sf-tag-pill,.sf-map-chip,.calc-badge,.billing-savings-pill',
      ).length;
      return {bodyBg,cardShadow,badMedia,decoPillCount};
    });

    const rgbMatch=visualAudit.bodyBg.match(/\d+/g)?.slice(0,3).map(Number)??[255,255,255];
    expect(Math.max(...rgbMatch)-Math.min(...rgbMatch),'Dark mode body must be strict neutral monochrome').toBeLessThanOrEqual(4);
    expect(Math.max(...rgbMatch),'Dark mode body background must stay dark (#050505/#0a0a0a)').toBeLessThanOrEqual(16);
    expect(visualAudit.badMedia,'Dark mode images must preserve filter: none').toEqual([]);
    expect(visualAudit.decoPillCount,'Decorative pill badges must stay removed').toBe(0);

    // Switch cleanly back to light mode
    if(testInfo.project.name==='mobile-chromium'){
      await page.getByRole('button',{name:/Open navigation|Open menu|Menu/i}).first().click();
      await page.getByRole('button',{name:/Switch to light mode|Light mode/i}).first().click();
    } else {
      await page.locator('.desktop-theme-toggle').click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme','light');

    tracker.assertNoErrors('theme persistence');
  });
});
