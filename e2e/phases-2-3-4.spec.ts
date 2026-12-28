import {expect,test} from '@playwright/test';
import {assertZeroHorizontalOverflow,attachStrictErrorListeners,gotoReady} from './helpers';
import {blindIndex} from '@backend/db/crypto';
import {db} from '@backend/db/db';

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

  test('CustomerLeadPopup opens automatically for visitors and closes cleanly, sticky header & anchor scroll-margin prevent overlap without section sub-menu, and footer brand scrolls to top',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await gotoReady(page,'/');

    // CustomerLeadPopup opens automatically for unauthenticated visitors and can be dismissed cleanly
    const leadDialog=page.locator('dialog.crm-popup-card[open]');
    await expect(leadDialog).toBeVisible({timeout:6500});
    await leadDialog.locator('.crm-popup-close').click();
    await expect(page.locator('dialog.crm-popup-card[open]')).toHaveCount(0);

    // Sticky section sub-menu is removed on /
    await expect(page.locator('.section-navigation, .section-nav')).toHaveCount(0);

    // Sticky site header stays pinned at top on scroll
    await page.evaluate(()=>window.scrollTo({top:950,behavior:'instant'}));
    const headerOnScroll=await page.evaluate(()=>{
      const header=document.querySelector('header.site-header');
      if(!header)return null;
      const r=header.getBoundingClientRect();
      return {top:Math.round(r.top),bottom:Math.round(r.bottom),height:Math.round(r.height)};
    });
    expect(headerOnScroll).not.toBeNull();
    expect(Math.abs(headerOnScroll!.top)).toBeLessThanOrEqual(1);
    expect(headerOnScroll!.height).toBeGreaterThanOrEqual(48);

    // Anchor-navigating to #services and #storage respects scroll-margin-top: 100px with zero header overlap
    for(const sectionId of ['services','storage'] as const) {
      const scrollMarginTop=await page.locator(`#${sectionId}`).evaluate(el=>getComputedStyle(el).scrollMarginTop);
      expect(scrollMarginTop,`#${sectionId} scroll-margin-top`).toBe('100px');

      await page.evaluate(id=>{window.location.hash=`#${id}`;},sectionId);
      await expect.poll(async()=>{
        return page.evaluate(id=>{
          const header=document.querySelector('header.site-header');
          const section=document.getElementById(id);
          const heading=section?.querySelector('h2');
          if(!header||!section||!heading)return null;
          const h=header.getBoundingClientRect();
          const s=section.getBoundingClientRect();
          const t=heading.getBoundingClientRect();
          return {
            headerPinned:Math.abs(h.top)<=1,
            sectionAligned:Math.abs(s.top-100)<=8,
            headingBelowHeader:t.top>=h.bottom&&t.top<window.innerHeight,
          };
        },sectionId);
      },{timeout:5000,message:`Anchor navigation to #${sectionId} must land cleanly below sticky header`}).toEqual({
        headerPinned:true,
        sectionAligned:true,
        headingBelowHeader:true,
      });
    }

    // Clicking the ZYNTEK logo in the footer scrolls cleanly back to the top of the page
    const footerBrand=page.locator('footer a.brand');
    await footerBrand.scrollIntoViewIfNeeded();
    const beforeY=await page.evaluate(()=>window.scrollY);
    expect(beforeY).toBeGreaterThan(300);
    await footerBrand.click();
    await page.waitForFunction(()=>window.scrollY<20,{timeout:4000});

    tracker.assertNoErrors('lead popup, sticky header anchor scroll-margin, and footer brand scroll-to-top');
  });

  test('homepage/services cleanup removes clutter, preserves /products compare tray, and maintains 4-column desktop CTA alignment',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await page.addInitScript(()=>{
      try {
        localStorage.setItem('zyntekPopupSubmitted','1');
        localStorage.removeItem('zyntekStorefrontCompare');
      } catch {}
    });

    const assertFourColRowCtaAlignment=async(
      gridSelector:string,
      cardSelector:string,
      ctaSelector:string,
      label:string,
    )=>{
      const grid=page.locator(gridSelector).first();
      await grid.scrollIntoViewIfNeeded();

      await expect.poll(async()=>{
        return page.evaluate(({gridSel,cardSel,ctaSel})=>{
          const container=document.querySelector(gridSel);
          if(!container)return {ready:false,reason:'missing-grid'};
          const cols=getComputedStyle(container).gridTemplateColumns.trim().split(/\s+/).length;
          const cards=Array.from(container.querySelectorAll(cardSel)).slice(0,4);
          if(cards.length<4)return {ready:false,reason:`only-${cards.length}-cards`,cols};
          const settled=cards.every(card=>{
            const style=getComputedStyle(card);
            if(Number.parseFloat(style.opacity)<0.99)return false;
            if(style.transform==='none')return true;
            const m=new DOMMatrix(style.transform);
            return Math.abs(m.m41)<=0.5&&Math.abs(m.m42)<=0.5&&Math.abs(m.m11-1)<=0.01&&Math.abs(m.m22-1)<=0.01;
          });
          if(!settled)return {ready:false,reason:'animating',cols};
          const ctaRects=cards.map(c=>c.querySelector(ctaSel)?.getBoundingClientRect()??null);
          if(ctaRects.some(r=>!r||r.height<=0))return {ready:false,reason:'missing-cta',cols};
          return {ready:true,cols};
        },{gridSel:gridSelector,cardSel:cardSelector,ctaSel:ctaSelector});
      },{timeout:5000,message:`Cards settled in 4-column row on ${label}`}).toEqual({ready:true,cols:4});

      const metrics=await page.evaluate(({gridSel,cardSel,ctaSel})=>{
        const container=document.querySelector(gridSel)!;
        const cards=Array.from(container.querySelectorAll(cardSel)).slice(0,4);
        const cardRects=cards.map(c=>c.getBoundingClientRect());
        const ctaRects=cards.map(c=>c.querySelector(ctaSel)!.getBoundingClientRect());
        const tops=cardRects.map(r=>r.top);
        const cardBottoms=cardRects.map(r=>r.bottom);
        const ctaBottoms=ctaRects.map(r=>r.bottom);
        return {
          topSpread:Math.max(...tops)-Math.min(...tops),
          cardBottomSpread:Math.max(...cardBottoms)-Math.min(...cardBottoms),
          ctaBottomSpread:Math.max(...ctaBottoms)-Math.min(...ctaBottoms),
        };
      },{gridSel:gridSelector,cardSel:cardSelector,ctaSel:ctaSelector});

      expect(metrics.topSpread,`Row-1 card tops misaligned on ${label}`).toBeLessThanOrEqual(2);
      expect(metrics.cardBottomSpread,`Row-1 card bottoms misaligned on ${label}`).toBeLessThanOrEqual(2);
      expect(metrics.ctaBottomSpread,`Row-1 card CTA bottoms misaligned on ${label}`).toBeLessThanOrEqual(2);
    };

    const isDesktop=(page.viewportSize()?.width??0)>=1200;

    // 1. Homepage (/) removals & single billing showcase + single Quick Commerce CTA
    await gotoReady(page,'/');
    await expect(page.locator('button.sf-compare-toggle')).toHaveCount(0);
    await expect(page.locator('.section-navigation, .section-nav')).toHaveCount(0);
    await expect(page.locator('.qc-home-pill-row')).toHaveCount(0);

    await expect(page.locator('.billing-cycle-showcase')).toHaveCount(1);
    await expect(page.locator('#services .billing-cycle-showcase')).toHaveCount(1);
    await expect(page.locator('#storage .billing-cycle-showcase')).toHaveCount(0);

    const qcStrip=page.locator('section[aria-labelledby="qc-home-title"]');
    await expect(qcStrip).toBeVisible();
    await expect(qcStrip.locator('a, button')).toHaveCount(1);
    await expect(qcStrip.getByRole('link',{name:/Explore Quick Commerce Hub/i})).toBeVisible();
    await expect(qcStrip.getByText(/Book Mother-Hub Bays/i)).toHaveCount(0);

    if(isDesktop) {
      await assertFourColRowCtaAlignment('#services .featured-service-grid','.service-card','.card-actions','/ #services');
      await assertFourColRowCtaAlignment('#products .service-grid','.product-card','.product-card-actions','/ #products');
    }
    await assertZeroHorizontalOverflow(page,'/');

    // 2. /services removes compare toggles & preserves 4-column desktop CTA alignment
    await gotoReady(page,'/services');
    await expect(page.locator('button.sf-compare-toggle')).toHaveCount(0);
    if(isDesktop) {
      await assertFourColRowCtaAlignment('.service-grid','.service-card','.card-actions','/services');
    }
    await assertZeroHorizontalOverflow(page,'/services');

    // 3. /products preserves Compare toggles and floating CompareTrayHost dock
    await gotoReady(page,'/products');
    const compareToggles=page.locator('button.sf-compare-toggle');
    expect(await compareToggles.count()).toBeGreaterThan(0);

    const compareDock=page.locator('aside.sf-compare-dock[aria-label="Selected comparison tray"]');
    await expect(compareDock).toHaveCount(0);

    const firstToggle=compareToggles.first();
    await firstToggle.scrollIntoViewIfNeeded();
    await firstToggle.click();

    await expect(firstToggle).toHaveAttribute('aria-pressed','true');
    await expect(firstToggle).toHaveClass(/is-active/);
    await expect(firstToggle).toContainText('Compared');
    await expect(compareDock).toBeVisible({timeout:8000});
    await expect(compareDock.locator('.sf-compare-chip')).toHaveCount(1);
    await expect(compareDock.getByRole('button',{name:/Compare Now \(1\/3\)/i})).toBeVisible();
    await assertZeroHorizontalOverflow(page,'/products with compare tray');

    await compareDock.getByRole('button',{name:/^Clear$/i}).click();
    await expect(compareDock).toHaveCount(0);
    await expect(firstToggle).toHaveAttribute('aria-pressed','false');

    tracker.assertNoErrors('storefront removals, /products compare tray, and desktop CTA alignment');
  });

  test('homepage full-width animated hero renders whole-image overlay copy, platform logos, no number/pause clutter, 3D switch, and animated slides',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await page.addInitScript(()=>{try{localStorage.setItem('zyntekPopupSubmitted','1');}catch{}});
    await gotoReady(page,'/');

    const hero=page.locator('section.cinematic-hero .hero-visual');
    await expect(hero).toBeVisible();

    // True full-width edge-to-edge hero image across viewport
    const layoutWidth=await page.evaluate(()=>document.documentElement.clientWidth);
    const heroBox=await hero.boundingBox();
    expect(heroBox).toBeTruthy();
    expect(Math.abs((heroBox?.width??0)-layoutWidth)).toBeLessThanOrEqual(2);

    // Strictly one H1 on / inside the hero overlay
    await expect(page.locator('h1')).toHaveCount(1);
    const h1=hero.locator('h1.hero-overlay-title');
    await expect(h1).toBeVisible();
    const slide1Title=await h1.textContent();
    expect((slide1Title??'').trim().length).toBeGreaterThan(10);

    // Zero slide counter number & zero Pause/Play button inside hero
    await expect(hero.locator('.hero-overlay-counter')).toHaveCount(0);
    await expect(hero.getByRole('button',{name:/Pause slideshow|Play slideshow/i})).toHaveCount(0);

    // Dual CTAs, Whole-image capability pillars, and Dynamic Animated Ecommerce Platform Marquee Strip present cleanly inside hero
    await expect(hero.locator('.hero-overlay-actions a.button').first()).toBeVisible();
    const pillarCards=hero.locator('.hero-overlay-pillar-card');
    await expect(pillarCards).toHaveCount(3);
    const slide1FirstPillar=await pillarCards.first().textContent();
    await expect(hero.locator('.hero-platform-strip')).toBeVisible();
    const stripLabel=hero.locator('.hero-platform-label');
    const slide1StripLabel=await stripLabel.textContent();
    expect(await hero.locator('.hero-platform-tile:not(.hero-platform-tile-clone)').count()).toBeGreaterThanOrEqual(7);

    // Animated full-bleed background photo slide visible
    const heroImg=hero.locator('.photo-slide:not([aria-hidden="true"]) img').first();
    await expect(heroImg).toBeVisible();
    const slide1Src=await heroImg.getAttribute('src');

    // Advance via Next button -> updates visible H1, right-side highlight copy, bottom marquee strip mode, and animated slide photo src
    await hero.getByRole('button',{name:'Next slide'}).click();
    await expect.poll(()=>h1.textContent(),{timeout:4000}).not.toBe(slide1Title);
    await expect.poll(()=>pillarCards.first().textContent(),{timeout:4000}).not.toBe(slide1FirstPillar);
    await expect.poll(()=>stripLabel.textContent(),{timeout:4000}).not.toBe(slide1StripLabel);
    const slide2Title=await h1.textContent();
    await expect.poll(
      ()=>hero.locator('.photo-slide:not([aria-hidden="true"]) img').first().getAttribute('src'),
      {timeout:4000},
    ).not.toBe(slide1Src);

    // Jump directly to slide 4 via dot indicator & return with keyboard ArrowLeft
    const dot4=hero.locator('.hero-overlay-dots > button').nth(3);
    await dot4.click();
    await expect(dot4).toHaveAttribute('aria-current','true');
    await expect.poll(()=>h1.textContent(),{timeout:4000}).not.toBe(slide2Title);

    await hero.locator('.homepage-slideshow-hero').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(hero.locator('.hero-overlay-dots > button').nth(2)).toHaveAttribute('aria-current','true');

    // Interactive 3D toggle (when WebGL is available in headless Chromium) mounts <canvas>, hides overlay, and restores Photo cleanly
    const view3dBtn=hero.getByRole('button',{name:'Show 3D view'});
    if(await view3dBtn.count()) {
      await view3dBtn.click();
      await expect(view3dBtn).toHaveAttribute('aria-pressed','true');
      await expect(hero.locator('.warehouse-hero-layer canvas')).toBeVisible({timeout:8000});
      await hero.getByRole('button',{name:'Show warehouse photo'}).click();
      await expect(hero.getByRole('button',{name:'Show warehouse photo'})).toHaveAttribute('aria-pressed','true');
      await expect(h1).toBeVisible();
    }

    await assertZeroHorizontalOverflow(page,'homepage animated hero overlay');
    tracker.assertNoErrors('homepage animated hero overlay E2E');
  });
});
