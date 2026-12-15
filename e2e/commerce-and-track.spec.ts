import {expect,test} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {db,save} from '@backend/db/db';
import {assertZeroHorizontalOverflow,attachStrictErrorListeners,cleanupE2EData,gotoReady,resetE2ERateLimits} from './helpers';

test.describe('Product commerce flow & /track self-service lookup',()=>{
  const tag=randomBytes(4).toString('hex');
  const productKey=`e2e-prod-${tag}`;
  const bookingKey=`ZB-E2E${tag.toUpperCase()}`;

  test.beforeAll(async()=>{
    await resetE2ERateLimits();
    await save(db,'product',productKey,{
      title:`E2E Heavy Master Carton ${tag}`,
      description:'Corrugated export master carton for Playwright cart checkout flow.',
      category:'Packaging',
      sku:`SKU-E2E-${tag.toUpperCase()}`,
      stock:40,
      minimum:1,
      price:199,
      shipping:49,
      tax:18,
      priceType:'fixed',
      checkout:true,
      published:true,
      variants:[
        {key:'pack10',title:'Pack of 10',sku:`SKU-E2E-${tag.toUpperCase()}-10`,stock:25,price:199},
        {key:'pack25',title:'Pack of 25',sku:`SKU-E2E-${tag.toUpperCase()}-25`,stock:25,price:449},
      ],
    });
    await save(db,'booking',bookingKey,{
      facility:'ranchi-layout-preview',
      facilityName:'Ranchi layout preview',
      name:'Rohan Sharma',
      company:'Sharma Retail Pvt Ltd',
      email:`track-${tag}@example.invalid`,
      phone:'+91 9811104821',
      start:'2026-12-12',
      end:'2026-12-20',
      appointmentDate:'2026-12-12',
      time:'10:00',
      positionCodes:['A-01'],
      unitTitle:'Pallet bay',
      quantity:1,
      received:0,
      amount:250000,
      status:'confirmed',
      receipt:`ZR-E2E${tag.toUpperCase()}`,
      receivingAddress:'Industrial Area, Ranchi',
      mapped:true,
    });
  });

  test.afterAll(async()=>{
    await db.entry.deleteMany({where:{key:{in:[productKey,bookingKey]}}}).catch(()=>{});
    await cleanupE2EData();
  });

  test('visitor selects a product variant, adds to cart, and verifies cart totals',async({page})=>{
    const tracker=attachStrictErrorListeners(page);

    const prodPage=await gotoReady(page,`/products/${productKey}`);
    expect(prodPage?.status()).toBe(200);
    await expect(page.locator('#main')).toContainText(`E2E Heavy Master Carton ${tag}`);

    const variantSelect=page.locator('.catalogue-purchase select').first();
    await expect(variantSelect).toBeVisible();
    await variantSelect.selectOption('pack25');
    await expect(page.locator('.catalogue-purchase .variant-price')).toContainText('₹449.00');

    await page.locator('.catalogue-purchase').getByRole('button',{name:/Add to cart/i}).click();
    await expect(page.locator('.catalogue-purchase a[href="/cart"]').first()).toBeVisible();

    await gotoReady(page,'/cart');
    await expect(page.locator('#main')).toContainText(`E2E Heavy Master Carton ${tag}`);
    await expect(page.locator('#main')).toContainText('Pack of 25');
    await expect(page.locator('.cart-line')).toHaveCount(1);
    await assertZeroHorizontalOverflow(page,'/cart');

    await gotoReady(page,'/checkout');
    await page.locator('textarea[name="address"]').fill('42 Logistics Avenue, Bengaluru 560048');
    await page.getByRole('button',{name:/Review current prices/i}).click();
    await expect(page.locator('#main')).toContainText('₹',{timeout:10_000});

    tracker.assertNoErrors('product add-to-cart flow');
  });

  test('/track rejects invalid verification hints cleanly and displays masked booking milestones + PDF link for valid refs',async({page})=>{
    const tracker=attachStrictErrorListeners(page,{
      // Negative test intentionally triggers HTTP 404 from /api/public/track
      allowConsolePatterns:[/status of 404/i],
    });

    const res=await gotoReady(page,'/track');
    expect(res?.status()).toBe(200);

    await page.locator('input[name="referenceId"]').fill(bookingKey);
    await page.locator('input[name="verificationHint"]').fill('0000');
    await page.getByRole('button',{name:/Verify & Track/i}).click();
    await expect(page.locator('.sf-track-form-card [role="alert"]')).toContainText(/No matching booking or order found/i);

    await page.locator('input[name="verificationHint"]').fill('4821');
    await page.getByRole('button',{name:/Verify & Track/i}).click();
    await expect(page.locator('.sf-track-result-card')).toContainText(bookingKey);
    await expect(page.locator('.sf-track-result-card')).toContainText('Verified Paid');
    // Phone number is masked rather than exposing full 10-digit PII
    await expect(page.locator('.sf-track-result-card')).not.toContainText('9811104821');
    await expect(page.locator('a[href*="/api/public/track-receipt"]')).toBeVisible();

    tracker.assertNoErrors('/track lookup flow');
  });
});
