import {expect,test} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {
  attachStrictErrorListeners,
  cleanupE2EData,
  createE2EBookedFacility,
  gotoReady,
  registerViaApiInBrowser,
  resetE2ERateLimits,
  waitForAppReady,
} from './helpers';

test.describe('Real-world failure modes & fallback resilience',()=>{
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

  test.beforeEach(async()=>{
    await resetE2ERateLimits();
  });

  test.afterAll(async()=>{
    await cleanupE2EData({warehouseKey,emails:createdEmails});
  });

  test('WebGL disabled + prefers-reduced-motion gracefully renders photo hero & 2D warehouse map with zero errors',async({page})=>{
    const tracker=attachStrictErrorListeners(page);

    await page.emulateMedia({reducedMotion:'reduce'});
    await page.addInitScript(()=>{
      const orig=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,type:string,...rest:unknown[]){
        if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;
        return orig.call(this,type,...(rest as [CanvasRenderingContext2DSettings?]));
      } as typeof HTMLCanvasElement.prototype.getContext;
    });

    await gotoReady(page,'/');
    await expect(page.locator('.hero-visual img').first()).toBeVisible();

    await gotoReady(page,`/warehouse-booking/${warehouseKey}/map?start=${start}&end=${end}`);
    await expect(page.getByRole('button',{name:'2D Floor Map'})).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('button.floor-unit').first()).toBeVisible();

    tracker.assertNoErrors('WebGL disabled + reduced motion');
  });

  test('SSE stream disconnect triggers backoff recovery without breaking map selection',async({page})=>{
    const tracker=attachStrictErrorListeners(page,{
      allowConsolePatterns:[/ERR_FAILED|net::ERR_ABORTED|EventSource/i],
    });

    let streamHits=0;
    await page.route('**/api/warehouses/*/stream*',async route=>{
      streamHits++;
      if(streamHits<=2){
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    await gotoReady(page,`/warehouse-booking/${warehouseKey}/map?start=${start}&end=${end}`);
    await expect.poll(()=>streamHits,{timeout:6_000}).toBeGreaterThanOrEqual(1);

    await page.getByRole('button',{name:'2D Floor Map'}).click();
    const bay=page.locator('button.floor-unit').first();
    await expect(bay).toBeVisible();
    await bay.click();
    await expect(bay).toHaveAttribute('aria-pressed','true');

    tracker.assertNoErrors('SSE stream abort recovery');
  });

  test('Razorpay script abort displays clear recoverable error and never leaves Pay button hung',async({page})=>{
    const tracker=attachStrictErrorListeners(page,{
      allowConsolePatterns:[/ERR_FAILED|checkout\.razorpay\.com/i],
    });

    await gotoReady(page,'/login');
    const acct=await registerViaApiInBrowser(page,{role:'customer',tag});
    createdEmails.push(acct.email);

    await gotoReady(page,`/warehouse-booking/${warehouseKey}/map?start=${start}&end=${end}`);
    await page.getByRole('button',{name:'2D Floor Map'}).click();
    await page.locator('button.floor-unit',{hasText:'A-02'}).first().click();

    const checkoutLink=page.locator('a[href*="/warehouse-booking/checkout?hold="]:visible').first();
    await expect(checkoutLink).toBeVisible({timeout:10_000});
    await checkoutLink.click();
    await page.waitForURL(/\/warehouse-booking\/checkout\?hold=/,{timeout:15_000});
    await waitForAppReady(page);

    // Force non-sandbox Razorpay SDK path & abort Razorpay external script load
    await page.route('**/api/warehouses/bookings/razorpay-order',async route=>{
      const realRes=await route.fetch();
      const json=await realRes.json().catch(()=>({}));
      await route.fulfill({
        status:realRes.status(),
        contentType:'application/json',
        body:JSON.stringify({
          ...json,
          key:'rzp_test_aborted_fixture',
          sandbox:false,
          sandboxPaymentId:undefined,
          sandboxSignature:undefined,
        }),
      });
    });
    await page.route('https://checkout.razorpay.com/v1/checkout.js',route=>route.abort('failed'));

    await expect(page.locator('.space-checkout-summary')).toContainText('₹',{timeout:10_000});
    await page.waitForFunction(
      ()=>Array.from((document.querySelector('.space-checkout-form select') as HTMLSelectElement|null)?.options??[]).some(o=>o.value!==''),
      null,
      {timeout:10_000},
    );

    await page.locator('input[name="company"]').fill('Fallback Test Pvt Ltd');
    await page.locator('input[name="phone"]').fill('9876543211');
    const slotSelect=page.locator('.space-checkout-form select').first();
    const validSlot=await slotSelect.evaluate(sel=>{
      const opt=Array.from((sel as HTMLSelectElement).options).find(o=>o.value!=='');
      return opt?.value??'';
    });
    expect(validSlot).not.toBe('');
    await slotSelect.selectOption(validSlot);
    await page.locator('textarea[name="billingAddress"]').fill('99 Resilience Road, Bengaluru 560048');

    const submitBtn=page.locator('.space-checkout-form button[type="submit"]');
    await expect(submitBtn).toBeEnabled({timeout:10_000});
    await submitBtn.click();

    await expect(page.locator('.space-checkout-form [role="alert"]').first()).toContainText(/Razorpay checkout script could not load/i,{timeout:10_000});
    await expect(submitBtn).toBeEnabled();

    tracker.assertNoErrors('Razorpay script abort recovery');
  });

  test('SpeechSynthesis and SpeechRecognition unavailable gracefully show fallback notices with zero crashes',async({page})=>{
    const tracker=attachStrictErrorListeners(page);

    await page.addInitScript(()=>{
      try{
        Object.defineProperty(window,'speechSynthesis',{value:undefined,configurable:true});
        Object.defineProperty(window,'SpeechRecognition',{value:undefined,configurable:true});
        Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined,configurable:true});
      }catch{}
    });

    await gotoReady(page,'/');
    await page.locator('button.assistant-trigger').click();
    const panel=page.locator('section.zeni-panel');
    await expect(panel).toBeVisible();

    // Test Live Conversation fallback when browser speech APIs are absent
    await panel.getByRole('tab',{name:/Live Conversation/i}).click();
    const liveMic=panel.locator('.zeni-call-pill button').nth(1);
    await liveMic.click();
    await expect(panel.locator('.zeni-stage-caption [role="alert"]')).toContainText(/Voice|Chrome, Edge, or Safari|Azure Speech/i);

    // Switch cleanly back to Chat and verify Chat dictation fallback
    await panel.getByRole('tab',{name:/Chat/i}).click();
    await panel.locator('button.zeni-chat-mic').click();
    await expect(panel.locator('.form-error[role="alert"]')).toContainText(/Chrome, Edge, or Safari/i);

    tracker.assertNoErrors('Speech APIs unavailable fallback');
  });
});
