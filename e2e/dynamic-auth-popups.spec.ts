import {expect,test} from '@playwright/test';
import {attachStrictErrorListeners,gotoReady} from './helpers';

test.describe('Dynamic Auth Modal (Google + Phone OTP) & Global Pop-Up Toast System',()=>{
  test('header Login opens frosted AuthModal, shows OTP 6-box flow, and Escape closes cleanly',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await gotoReady(page,'/');

    const loginBtn=page.locator('.header-login-trigger');
    await expect(loginBtn).toBeVisible();
    await loginBtn.click();

    const modal=page.locator('.auth-modal-backdrop[role="dialog"]');
    await expect(modal).toBeVisible();
    const googleBtn=modal.getByRole('button',{name:/Continue with Google/i});
    await expect(googleBtn).toBeVisible();
    // Official 4-color Google "G" brand logo paths are present and unfiltered
    await expect(googleBtn.locator('svg.auth-google-logo path')).toHaveCount(4);

    // Entering 10-digit mobile number enables Send OTP and transitions to 6-box OTP entry + toast popup
    const phoneInput=modal.getByLabel('10-digit Indian mobile number');
    const uniqueSuffix=String(Math.floor(100000000+Math.random()*899999999));
    await phoneInput.fill('9'+uniqueSuffix);
    await modal.getByRole('button',{name:/Send 6-Digit OTP/i}).click();

    await expect(modal.locator('.auth-otp-box')).toHaveCount(6,{timeout:10_000});
    await expect(modal.locator('.auth-resend-row')).toContainText(/00:/);

    // Toast popup confirms OTP sent with z-index 9999 above modal
    const toastViewport=page.locator('[data-toast-viewport="true"]');
    await expect(toastViewport).toBeVisible();
    const zIndex=await toastViewport.evaluate(el=>Number(getComputedStyle(el).zIndex));
    expect(zIndex).toBeGreaterThanOrEqual(9999);
    await expect(toastViewport.locator('.toast-card').first()).toContainText(/OTP sent/i);

    // Escape closes the modal cleanly
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    tracker.assertNoErrors('auth modal + phone OTP UI');
  });

  test('global toast system supports zyntek:toast and zyntek-toast-push in Light & Dark modes and dismisses cleanly',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await gotoReady(page,'/');

    // Dispatch via zyntek:toast alias
    await page.evaluate(()=>{
      window.dispatchEvent(new CustomEvent('zyntek:toast',{
        detail:{type:'success',title:'Popup verified',message:'Toast bus is live on top-right.'},
      }));
    });

    const card=page.locator('[data-toast-viewport="true"] .toast-card').first();
    await expect(card).toBeVisible();
    await expect(card).toContainText('Popup verified');
    await expect(card).toContainText('Toast bus is live on top-right.');

    // Dismiss via × button
    await card.getByRole('button',{name:'Dismiss notification'}).click();
    await expect(card).toBeHidden();

    // Verify Dark Mode strict monochrome styling on toast
    await page.evaluate(()=>{
      document.documentElement.dataset.theme='dark';
      window.dispatchEvent(new CustomEvent('zyntek-toast-push',{
        detail:{tone:'default',title:'Monochrome dark toast',description:'Zero colored glows.'},
      }));
    });
    const darkCard=page.locator('[data-toast-viewport="true"] .toast-card').first();
    await expect(darkCard).toBeVisible();
    const bg=await darkCard.evaluate(el=>getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(17, 17, 17)');

    tracker.assertNoErrors('global toast popup system');
  });

  test('unauthenticated homepage Explore CTA opens Verify-to-Explore modal while direct /products & /warehouses stay 200',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await gotoReady(page,'/');

    // Clicking primary section explore CTA when logged out opens AuthModal
    const servicesCta=page.locator('#services a.section-cta').first();
    await expect(servicesCta).toBeVisible();
    await servicesCta.click();
    await expect(page.locator('.auth-modal-backdrop[role="dialog"]')).toBeVisible();
    await page.keyboard.press('Escape');

    // Direct URL navigation to public pages remains HTTP 200
    for(const route of ['/products','/warehouses','/login']) {
      await gotoReady(page,route);
    }

    // /login displays both Google/Phone OTP and Email/Password fields
    await expect(page.getByRole('button',{name:/Continue with Google/i})).toBeVisible();
    await expect(page.locator('form input[type="email"]').first()).toBeVisible();
    await expect(page.locator('form input[type="password"]').first()).toBeVisible();

    tracker.assertNoErrors('verify-to-explore and /login');
  });
});
