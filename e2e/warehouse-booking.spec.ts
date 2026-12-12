import {expect,test} from '@playwright/test';
import {createHmac,randomBytes} from 'node:crypto';
import {
  assertZeroHorizontalOverflow,
  attachStrictErrorListeners,
  cleanupE2EData,
  createE2EBookedFacility,
  gotoReady,
  registerViaApiInBrowser,
  resetE2ERateLimits,
  waitForAppReady,
} from './helpers';

test.describe('Warehouse booking money path (Map -> Hold -> Checkout -> Receipt)',()=>{
  const tag=randomBytes(4).toString('hex');
  let warehouseKey='';
  let start='';
  let end='';
  const createdEmails:string[]=[];

  test.beforeAll(async()=>{
    await resetE2ERateLimits();
    const seeded=await createE2EBookedFacility(tag);
    warehouseKey=seeded.warehouseKey;
    start=seeded.start;
    end=seeded.end;
  });

  test.afterAll(async()=>{
    await cleanupE2EData({warehouseKey,emails:createdEmails});
  });

  test('customer holds a bay on the map, checks out with sandbox verification, and downloads a valid PDF receipt',async({page})=>{
    const tracker=attachStrictErrorListeners(page);

    await gotoReady(page,'/login');
    const acct=await registerViaApiInBrowser(page,{role:'customer',tag});
    createdEmails.push(acct.email);

    const mapUrl=`/warehouse-booking/${warehouseKey}/map?start=${start}&end=${end}`;
    const res=await gotoReady(page,mapUrl);
    expect(res?.status()).toBe(200);
    await expect(page.locator('.live-map-status')).toBeVisible();

    // Switch to 2D Floor Map for deterministic direct bay button interaction on desktop & mobile
    await page.getByRole('button',{name:'2D Floor Map'}).click();
    const bayA01=page.locator('button.floor-unit',{hasText:'A-01'}).first();
    await expect(bayA01).toBeVisible();
    await bayA01.click();

    await expect(bayA01).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.hold-clock:visible').first()).toBeVisible();

    const checkoutLink=page.locator('a[href*="/warehouse-booking/checkout?hold="]:visible').first();
    await expect(checkoutLink).toBeVisible({timeout:10_000});
    await checkoutLink.click();

    await page.waitForURL(/\/warehouse-booking\/checkout\?hold=/,{timeout:15_000});
    await waitForAppReady(page);
    await assertZeroHorizontalOverflow(page,'/warehouse-booking/checkout');

    // Verify itemized rent, GST & total render cleanly in INR
    await expect(page.locator('.space-checkout-summary')).toContainText('₹');
    await expect(page.locator('.space-checkout-summary')).toContainText('GST');

    await page.locator('input[name="company"]').fill(`E2E Logistics Co ${tag}`);
    await page.locator('input[name="phone"]').fill('9876543210');
    await page.locator('input[name="category"]').fill('Apparel');
    await page.waitForFunction(
      ()=>Array.from((document.querySelector('.space-checkout-form select') as HTMLSelectElement|null)?.options??[]).some(o=>o.value!==''),
      null,
      {timeout:10_000},
    );
    const slotSelect=page.locator('.space-checkout-form select').first();
    await expect(slotSelect).toBeVisible();
    const firstValidSlot=await slotSelect.evaluate(sel=>{
      const opt=Array.from((sel as HTMLSelectElement).options).find(o=>o.value!=='');
      return opt?.value??'';
    });
    expect(firstValidSlot).not.toBe('');
    await slotSelect.selectOption(firstValidSlot);
    await page.locator('textarea[name="billingAddress"]').fill('42 Logistics Avenue, Industrial Estate, Bengaluru 560048');

    const payButton=page.locator('.space-checkout-form button[type="submit"]');
    await expect(payButton).toBeEnabled({timeout:10_000});

    // If real Razorpay Test Mode keys are configured in .env, intercept checkout.js so E2E verifies
    // real Razorpay order creation + Checkout modal initialization + HMAC-SHA256 verification cleanly.
    const rzpKeySecret=(process.env.RAZORPAY_KEY_SECRET??'').trim();
    if(rzpKeySecret) {
      await page.route('https://checkout.razorpay.com/v1/checkout.js',async route=>{
        await route.fulfill({
          status:200,
          contentType:'application/javascript',
          body:`window.Razorpay = function(opts) {
            window.__e2eRazorpayOpts = opts;
            return {
              on: function() {},
              open: function() {
                window.__e2eRazorpayOpened = true;
                if (typeof window.__e2eSignRazorpay === 'function') {
                  window.__e2eSignRazorpay(opts.order_id).then(function(res) {
                    opts.handler(res);
                  });
                }
              }
            };
          };`,
        });
      });
      await page.exposeFunction('__e2eSignRazorpay',(orderId:string)=>{
        const payId='pay_e2e'+randomBytes(5).toString('hex');
        const sig=createHmac('sha256',rzpKeySecret).update(`${orderId}|${payId}`).digest('hex');
        return {razorpay_order_id:orderId,razorpay_payment_id:payId,razorpay_signature:sig};
      });
    }

    await payButton.click();

    await page.waitForURL(/\/warehouse-booking\/confirmation\/ZB-/,{timeout:20_000});
    await waitForAppReady(page);
    const bookingKey=page.url().split('/').pop()?.split('?')[0]??'';
    expect(bookingKey).toMatch(/^ZB-[A-F0-9]+$/);
    await expect(page.locator('#main')).toContainText(bookingKey);

    const pdfRes=await page.request.get(`/api/download/booking/${bookingKey}`);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type']??'').toContain('application/pdf');
    const pdfBytes=await pdfRes.body();
    expect(pdfBytes.subarray(0,5).toString()).toBe('%PDF-');

    tracker.assertNoErrors('warehouse booking E2E flow');
  });
});
