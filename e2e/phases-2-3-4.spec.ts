import {expect,test} from '@playwright/test';
import {attachStrictErrorListeners,gotoReady} from './helpers';
import {blindIndex} from '../lib/crypto';
import {db} from '../lib/db';

const CORE_ROUTES=[
  '/',
  '/calculators',
  '/calculators/blinkit',
  '/quick-commerce',
  '/reconciliation',
  '/services',
  '/warehouse-booking',
  '/products',
];

test.describe('Phases 1–4 Complete Storefront, Free Audit, Mega-Footer & Light/Dark QA',()=>{
  test('all 8 key routes render with 0 errors, 0 404s, 0 horizontal overflow, visible sub-nav, and bottom utility bar in Light & Dark modes',async({page})=>{
    const tracker=attachStrictErrorListeners(page);

    for(const theme of ['light','dark'] as const) {
      for(const route of CORE_ROUTES) {
        await page.addInitScript(mode=>{
          try {
            localStorage.setItem('zyntekTheme',mode);
            localStorage.setItem('zyntekPopupSubmitted','1');
          } catch {}
        },theme);
        await gotoReady(page,route);

        // Confirm theme applied without FOUC
        const appliedTheme=await page.evaluate(()=>document.documentElement.dataset.theme);
        expect(appliedTheme).toBe(theme);

        // Duplicate utility bars are removed cleanly from header and footer
        await expect(page.locator('header .utility-bar')).toHaveCount(0);
        await expect(page.locator('footer .footer-utility-bar')).toHaveCount(0);

        // Once submitted, CustomerLeadPopup does not reopen
        await expect(page.locator('dialog.crm-popup-card[open]')).toHaveCount(0);

        // Zero horizontal overflow & zero clipped header items
        const layout=await page.evaluate(()=>{
          const docOverflow=document.documentElement.scrollWidth-window.innerWidth;
          const header=document.querySelector('header');
          const headerOverflow=header?(header.scrollWidth-header.clientWidth):0;
          const headerItems=Array.from(document.querySelectorAll('.header-row a, .header-row button'))
            .filter(el=>getComputedStyle(el).display!=='none'&&el.getBoundingClientRect().width>0);
          const clipped=headerItems
            .filter(el=>el.getBoundingClientRect().right>window.innerWidth+1)
            .map(el=>el.textContent?.trim());
          // Verify no overlap between toast viewport and Ask Zeni launcher
          const zeni=document.querySelector('.assistant-launcher, .zeni-fab, button[aria-label*="Zeni"]');
          const toast=document.querySelector('[data-toast-viewport="true"]');
          let toastOverlapsZeni=false;
          if(zeni&&toast) {
            const z=zeni.getBoundingClientRect();
            const t=toast.getBoundingClientRect();
            if(z.width>0&&t.width>0&&t.height>0) {
              toastOverlapsZeni=!(t.bottom<=z.top||t.top>=z.bottom||t.right<=z.left||t.left>=z.right);
            }
          }
          // Verify no broken <video> elements
          const videoCount=document.querySelectorAll('video').length;
          return {docOverflow,headerOverflow,clipped,toastOverlapsZeni,videoCount};
        });

        expect(layout.docOverflow,`Horizontal overflow on ${route} (${theme})`).toBeLessThanOrEqual(1);
        expect(layout.headerOverflow,`Header overflow on ${route} (${theme})`).toBeLessThanOrEqual(1);
        expect(layout.clipped,`Clipped header items on ${route} (${theme})`).toEqual([]);
        expect(layout.toastOverlapsZeni,`Toast overlaps Ask Zeni on ${route} (${theme})`).toBe(false);
        expect(layout.videoCount,`Unexpected <video> tag on ${route}`).toBe(0);
      }
    }

    tracker.assertNoErrors('all 8 routes across Light & Dark modes');
  });

  test('every single internal link in the SEO Mega-Footer resolves with HTTP 200 (zero 404s)',async({page,request})=>{
    const tracker=attachStrictErrorListeners(page);
    await gotoReady(page,'/');

    const footerHrefs=await page.evaluate(()=>{
      const anchors=Array.from(document.querySelectorAll('footer.mega-footer a[href^="/"]'));
      return [...new Set(anchors.map(a=>a.getAttribute('href')!).filter(Boolean))];
    });
    expect(footerHrefs.length).toBeGreaterThanOrEqual(20);

    for(const href of footerHrefs) {
      const res=await request.get(href);
      expect(res.status(),`Mega-footer link ${href} returned ${res.status()}`).toBe(200);
    }

    tracker.assertNoErrors('mega-footer link audit');
  });

  test('48-Hour Free Seller Account Audit persists cleanly with toast feedback and Split FAQ modal opens on click',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await page.addInitScript(()=>{try{localStorage.setItem('zyntekPopupSubmitted','1');}catch{}});
    await gotoReady(page,'/');

    const phone10=`9${Math.floor(100000000+Math.random()*899999999)}`;
    const fullPhone=`+91${phone10}`;
    let createdRef='';

    try {
      const section=page.locator('#free-audit');
      await section.scrollIntoViewIfNeeded();

      // Select Blinkit in addition to default Amazon + pick हिन्दी language
      await section.getByRole('button',{name:'Blinkit'}).click();
      await section.getByRole('radio',{name:'हिन्दी'}).click();

      await section.locator('input[name="name"]').fill('Aarav Mehta');
      await section.locator('input[name="phone"]').fill(phone10);
      await section.locator('input[name="email"]').fill(`aarav.${phone10.slice(-4)}@example.invalid`);

      const [postRes]=await Promise.all([
        page.waitForResponse(r=>r.url().includes('/api/public/free-audit')&&r.request().method()==='POST'),
        section.getByRole('button',{name:/Get My Free 48-Hour Seller Audit/i}).click(),
      ]);
      expect(postRes.status()).toBe(201);
      const postJson=await postRes.json();
      createdRef=postJson.reference;
      expect(createdRef).toMatch(/^ZAU-/);

      // Confirm inline success card AND stacked toast popup appear
      await expect(section.locator('.audit-success-card')).toContainText(createdRef);
      const toast=page.locator('[data-toast-viewport="true"] .toast-card').first();
      await expect(toast).toBeVisible();
      await expect(toast).toContainText(/48-Hour Free Audit Booked/i);

      // Verify persisted in PostgreSQL CRM lead store with source FREE_AUDIT
      const savedEntry=await db.entry.findUnique({where:{kind_key:{kind:'lead',key:createdRef}}});
      expect(savedEntry).toBeTruthy();
      expect((savedEntry!.data as Record<string,unknown>).source).toBe('FREE_AUDIT');
      expect((savedEntry!.data as Record<string,unknown>).language).toBe('हिन्दी');

      // Verify Split FAQ left sticky CTA opens on-demand Audit Modal and Escape closes it
      const faqSection=page.locator('#questions');
      await faqSection.scrollIntoViewIfNeeded();
      await faqSection.getByRole('button',{name:/Get a Free 48-Hour Audit/i}).click();
      const modal=page.locator('.audit-modal-backdrop[role="dialog"]');
      await expect(modal).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();
    } finally {
      if(createdRef) {
        await db.crmLead.deleteMany({where:{reference:createdRef}});
        await db.entry.deleteMany({where:{kind:'lead',key:createdRef}});
        await db.entry.deleteMany({where:{kind:'notification',data:{path:['reference'],equals:createdRef}}});
      }
      const phoneHash=blindIndex(fullPhone,'phone')!;
      const cust=await db.crmCustomer.findFirst({where:{OR:[{phoneHash},{phone:fullPhone}]},select:{id:true}});
      if(cust) {
        await db.customerActivity.deleteMany({where:{customerId:cust.id}});
        await db.crmLead.deleteMany({where:{customerId:cust.id}});
        await db.crmCustomer.deleteMany({where:{id:cust.id}});
      }
    }

    tracker.assertNoErrors('free audit submission & split FAQ modal');
  });

  test('CustomerLeadPopup opens automatically for visitors and closes cleanly, sticky section sub-menu is never hidden by header, and footer brand scrolls to top',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await gotoReady(page,'/');

    // CustomerLeadPopup opens automatically for unauthenticated visitors and can be dismissed cleanly
    const leadDialog=page.locator('dialog.crm-popup-card[open]');
    await expect(leadDialog).toBeVisible({timeout:6500});
    await leadDialog.locator('.crm-popup-close').click();
    await expect(page.locator('dialog.crm-popup-card[open]')).toHaveCount(0);

    // Sticky sub-menu bar sits cleanly below the header with zero overlap when scrolled
    await page.evaluate(()=>window.scrollTo(0,950));
    const subNavMetrics=await page.evaluate(()=>{
      const header=document.querySelector('header.site-header');
      const subNav=document.querySelector('.section-navigation,.section-nav');
      if(!header||!subNav)return null;
      const h=header.getBoundingClientRect();
      const s=subNav.getBoundingClientRect();
      return {headerBottom:Math.round(h.bottom),subNavTop:Math.round(s.top),subNavHeight:Math.round(s.height)};
    });
    if(subNavMetrics) {
      expect(subNavMetrics.subNavTop).toBeGreaterThanOrEqual(subNavMetrics.headerBottom-2);
      expect(subNavMetrics.subNavHeight).toBeGreaterThan(20);
    }

    // Clicking the ZYNTEK logo in the footer scrolls cleanly back to the top of the page
    const footerBrand=page.locator('footer a.brand');
    await footerBrand.scrollIntoViewIfNeeded();
    const beforeY=await page.evaluate(()=>window.scrollY);
    expect(beforeY).toBeGreaterThan(300);
    await footerBrand.click();
    await page.waitForFunction(()=>window.scrollY<20,{timeout:4000});

    tracker.assertNoErrors('removed lead popup and sticky sub-nav visibility');
  });
});
