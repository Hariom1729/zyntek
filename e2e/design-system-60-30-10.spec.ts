import {expect,test,type Page} from '@playwright/test';
import {
  assertVisibleImagesHealthy,
  assertZeroHorizontalOverflow,
  attachStrictErrorListeners,
  cleanupE2EData,
  gotoReady,
  readLocalOwnerCredentials,
  registerViaApiInBrowser,
  resetE2ERateLimits,
} from './helpers';

const PUBLIC_DESIGN_ROUTES=['/','/services','/warehouses','/warehouse-booking','/products','/calculators'];

async function setTheme(page:Page,mode:'light'|'dark') {
  await page.mouse.move(0,0);
  await page.evaluate(theme=>{
    document.documentElement.dataset.theme=theme;
    localStorage.setItem('zyntekTheme',theme);
    localStorage.setItem('zyntekAdminTheme',theme);
    window.dispatchEvent(new CustomEvent('zyntek-theme-change',{detail:theme}));
  },mode);
  await page.waitForTimeout(220);
}

async function loginAsOwner(page:Page) {
  const creds=await readLocalOwnerCredentials();
  await gotoReady(page,'/login');
  const res=await page.evaluate(async payload=>{
    const r=await fetch('/api/login',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),
    });
    return {ok:r.ok,status:r.status};
  },creds);
  expect(res.ok,`Owner login failed (${res.status})`).toBe(true);
}

test.describe('60-30-10 Pearl White, Charcoal & Champagne Gold Design System Verification',()=>{
  test.beforeEach(async()=>{
    await resetE2ERateLimits();
  });

  test('all public routes enforce 60-30-10 Light Mode and strict monochrome Dark Mode with zero overflow and natural media',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    await page.addInitScript(()=>{try{localStorage.setItem('zyntekPopupSubmitted','1');}catch{}});

    for(const route of PUBLIC_DESIGN_ROUTES){
      const res=await gotoReady(page,route);
      expect(res?.status(),`HTTP 200 expected on ${route}`).toBe(200);
      await setTheme(page,'light');

      // 1. Light Mode computed tokens: #FAFAF7 canvas, #262626 charcoal footer, 3px card radius, 4px button radius, #C5A059 gold CTA w/ #171717 dark text
      await expect.poll(async()=>{
        return page.evaluate(()=>{
          const primaryBtn=Array.from(document.querySelectorAll('a.button:not(.secondary):not(.dark), button.button:not(.secondary):not(.dark)'))
            .find(el=>{
              const r=el.getBoundingClientRect();
              return r.width>0&&r.height>0&&getComputedStyle(el).display!=='none';
            });
          return {
            bodyBg:getComputedStyle(document.body).backgroundColor,
            btnBg:primaryBtn?getComputedStyle(primaryBtn).backgroundColor:'rgb(197, 160, 89)',
          };
        });
      },{timeout:4000}).toEqual({
        bodyBg:'rgb(250, 250, 247)',
        btnBg:'rgb(197, 160, 89)',
      });

      const lightAudit=await page.evaluate(()=>{
        const footer=document.querySelector('footer.footer');
        const footerBg=footer?getComputedStyle(footer).backgroundColor:null;
        const primaryBtn=Array.from(document.querySelectorAll('a.button:not(.secondary):not(.dark), button.button:not(.secondary):not(.dark)'))
          .find(el=>{
            const r=el.getBoundingClientRect();
            return r.width>0&&r.height>0&&getComputedStyle(el).display!=='none';
          });
        const btnStyle=primaryBtn?getComputedStyle(primaryBtn):null;
        const card=Array.from(document.querySelectorAll('.service-card,.product-card,.panel,.calc-platform-card'))
          .find(el=>{
            const r=el.getBoundingClientRect();
            return r.width>0&&r.height>0&&getComputedStyle(el).display!=='none';
          });
        const cardRadius=card?getComputedStyle(card).borderRadius:null;
        return {
          footerBg,
          btnBg:btnStyle?.backgroundColor??null,
          btnColor:btnStyle?.color??null,
          btnRadius:btnStyle?.borderRadius??null,
          cardRadius,
          decoPillCount:document.querySelectorAll(
            '.gallery-view-badge,.product-photo-count,.walkthrough-stage-badge,.live-preview-pill,.sf-tag-pill,.sf-map-chip,.billing-savings-pill,.calc-badge,.calc-platform-badges',
          ).length,
        };
      });

      expect(lightAudit.footerBg,`Charcoal #262626 footer required on ${route}`).toBe('rgb(38, 38, 38)');
      expect(lightAudit.decoPillCount,`Decorative pills/overlays must be removed on ${route}`).toBe(0);
      if(lightAudit.btnBg){
        expect(lightAudit.btnBg,`Champagne Gold #C5A059 primary CTA expected on ${route}`).toBe('rgb(197, 160, 89)');
        expect(lightAudit.btnColor,`Dark #171717 text on gold CTA required on ${route}`).toBe('rgb(23, 23, 23)');
        expect(lightAudit.btnRadius,`4px architectural button radius required on ${route}`).toBe('4px');
      }
      if(lightAudit.cardRadius){
        expect(lightAudit.cardRadius,`3px architectural card radius required on ${route}`).toBe('3px');
      }

      await assertZeroHorizontalOverflow(page,`${route} [light]`);
      await assertVisibleImagesHealthy(page,`${route} [light]`);

      // 2. Dark Mode computed tokens: strict monochrome canvas & #FFFFFF/#000000 CTA, zero colored/gold glows, filter: none media
      await setTheme(page,'dark');
      await expect.poll(async()=>{
        return page.evaluate(()=>{
          const bg=getComputedStyle(document.body).backgroundColor;
          const rgb=bg.match(/\d+/g)?.slice(0,3).map(Number)??[255,255,255];
          const primaryBtn=Array.from(document.querySelectorAll('a.button:not(.secondary):not(.dark), button.button:not(.secondary):not(.dark)'))
            .find(el=>{
              const r=el.getBoundingClientRect();
              return r.width>0&&r.height>0&&getComputedStyle(el).display!=='none';
            });
          const btnStyle=primaryBtn?getComputedStyle(primaryBtn):null;
          return {
            bodyDark:Math.max(...rgb)<=16&&Math.max(...rgb)-Math.min(...rgb)<=4,
            btnBg:btnStyle?.backgroundColor??'rgb(255, 255, 255)',
            btnColor:btnStyle?.color??'rgb(0, 0, 0)',
          };
        });
      },{timeout:4000}).toEqual({
        bodyDark:true,
        btnBg:'rgb(255, 255, 255)',
        btnColor:'rgb(0, 0, 0)',
      });

      const darkAudit=await page.evaluate(()=>{
        const badMedia=Array.from(document.querySelectorAll('img,video,canvas')).filter(el=>{
          const r=el.getBoundingClientRect();
          if(r.width<=0||r.height<=0)return false;
          const s=getComputedStyle(el);
          return s.display!=='none'&&(s.filter!=='none'||s.mixBlendMode!=='normal');
        }).length;
        return {badMedia};
      });

      expect(darkAudit.badMedia,`Natural media filter:none/mix-blend-mode:normal required in Dark Mode on ${route}`).toBe(0);
      await assertZeroHorizontalOverflow(page,`${route} [dark]`);
    }

    // 3. Verify refined neutral hover shadows on interactive cards (-2px lift) & zero hover lift on static containers (Desktop fine pointer)
    const vp=page.viewportSize();
    if((vp?.width??0)>=1024){
      await gotoReady(page,'/');
      const interactiveCard=page.locator('.featured-service-grid .layer-interactive').first();
      await interactiveCard.scrollIntoViewIfNeeded();

      // Light Mode hover check
      await setTheme(page,'light');
      const lightIdleShadow=await interactiveCard.evaluate(el=>getComputedStyle(el).boxShadow);
      await interactiveCard.hover();
      await page.waitForTimeout(260);
      const lightHoverMetrics=await interactiveCard.evaluate(el=>{
        const s=getComputedStyle(el);
        return {boxShadow:s.boxShadow,translate:s.translate};
      });
      expect(lightHoverMetrics.boxShadow).not.toBe(lightIdleShadow);
      expect(lightHoverMetrics.boxShadow).not.toBe('none');
      expect(lightHoverMetrics.boxShadow).not.toMatch(/197,\s*160,\s*89|79,\s*70,\s*229|99,\s*102,\s*241/i);
      expect(lightHoverMetrics.translate).toBe('0px -2px');

      // Static container check (must NOT lift on hover)
      const staticStatCard=page.locator('.steps .spotlight-card').first();
      if(await staticStatCard.count()>0){
        await staticStatCard.scrollIntoViewIfNeeded();
        await staticStatCard.hover();
        await page.waitForTimeout(220);
        const staticHover=await staticStatCard.evaluate(el=>({
          transform:getComputedStyle(el).transform,
          translate:getComputedStyle(el).translate,
        }));
        expect(staticHover.translate).toBe('none');
      }

      // Functional badge check on Homepage: product card preserves real .stock-indicator & hub card preserves .sf-live-badge
      const stockBadge=page.locator('.product-card .stock-indicator').first();
      await stockBadge.scrollIntoViewIfNeeded();
      await expect(stockBadge).toBeVisible();
      await page.locator('#storage').evaluate(el=>el.scrollIntoView({block:'end'}));
      await expect(page.locator('.sf-live-badge').first()).toBeVisible({timeout:10000});

      // Dark Mode hover check (monochrome shadow, -2px lift, zero glow)
      await interactiveCard.scrollIntoViewIfNeeded();
      await setTheme(page,'dark');
      const darkIdleShadow=await interactiveCard.evaluate(el=>getComputedStyle(el).boxShadow);
      await interactiveCard.hover();
      await page.waitForTimeout(260);
      const darkHoverMetrics=await interactiveCard.evaluate(el=>{
        const s=getComputedStyle(el);
        return {boxShadow:s.boxShadow,translate:s.translate,borderColor:s.borderColor};
      });
      expect(darkHoverMetrics.boxShadow).not.toBe(darkIdleShadow);
      expect(darkHoverMetrics.boxShadow).not.toBe('none');
      expect(darkHoverMetrics.boxShadow).not.toMatch(/197,\s*160,\s*89|79,\s*70,\s*229|99,\s*102,\s*241/i);
      expect(darkHoverMetrics.translate).toBe('0px -2px');
      expect(darkHoverMetrics.borderColor).toBe('rgb(68, 68, 68)');

      // /how-it-works static comparison cards (.sf-wc-card) remain strictly static (zero hover lift)
      await gotoReady(page,'/how-it-works');
      await setTheme(page,'light');
      const wcCard=page.locator('.sf-wc-card').first();
      await wcCard.scrollIntoViewIfNeeded();
      await expect.poll(()=>wcCard.evaluate(el=>getComputedStyle(el).transform),{timeout:3000}).toBe('none');
      await wcCard.hover();
      await page.waitForTimeout(220);
      const wcHover=await wcCard.evaluate(el=>({
        translate:getComputedStyle(el).translate,
        transform:getComputedStyle(el).transform,
      }));
      expect(wcHover.translate).toBe('none');
      expect(wcHover.transform).toBe('none');
      expect(await page.locator('.gallery-view-badge,.walkthrough-stage-badge,.product-photo-count,.live-preview-pill,.sf-tag-pill,.sf-map-chip,.calc-badge').count()).toBe(0);
    }

    tracker.assertNoErrors('public 60-30-10 design system sweep');
  });

  test('authenticated portals (/account, /seller, /admin, /admin/control-center) preserve 60-30-10 Light Mode and strict monochrome Dark Mode',async({page})=>{
    const tracker=attachStrictErrorListeners(page);
    const createdEmails:string[]=[];
    const createdIds:string[]=[];

    try {
      // Customer Portal (/account)
      await gotoReady(page,'/register');
      const cust=await registerViaApiInBrowser(page,{role:'customer',tag:'ds-cust'});
      createdEmails.push(cust.email);
      createdIds.push(cust.userId);

      const accRes=await gotoReady(page,'/account');
      expect(accRes?.status()).toBe(200);
      await setTheme(page,'light');
      await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).backgroundColor)).toBe('rgb(250, 250, 247)');
      await assertZeroHorizontalOverflow(page,'/account [light]');
      await setTheme(page,'dark');
      await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).backgroundColor)).toBe('rgb(5, 5, 5)');
      await assertZeroHorizontalOverflow(page,'/account [dark]');

      // Seller Portal (/seller)
      await gotoReady(page,'/register');
      const seller=await registerViaApiInBrowser(page,{role:'seller',tag:'ds-seller'});
      createdEmails.push(seller.email);
      createdIds.push(seller.userId);

      const selRes=await gotoReady(page,'/seller');
      expect(selRes?.status()).toBe(200);
      await setTheme(page,'light');
      await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).backgroundColor)).toBe('rgb(250, 250, 247)');
      await assertZeroHorizontalOverflow(page,'/seller [light]');
      await setTheme(page,'dark');
      await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).backgroundColor)).toBe('rgb(5, 5, 5)');
      await assertZeroHorizontalOverflow(page,'/seller [dark]');

      // Admin Dashboard (/admin) & Control Center (/admin/control-center)
      await loginAsOwner(page);
      for(const route of ['/admin','/admin/control-center']){
        const r=await gotoReady(page,route);
        expect(r?.status(),`HTTP 200 expected on ${route}`).toBe(200);
        await setTheme(page,'light');
        await expect.poll(()=>page.evaluate(()=>{
          const shell=document.querySelector('.ops-shell')??document.body;
          return getComputedStyle(shell).backgroundColor;
        })).toBe('rgb(250, 250, 247)');
        await assertZeroHorizontalOverflow(page,`${route} [light]`);

        await setTheme(page,'dark');
        await expect.poll(()=>page.evaluate(()=>{
          const shell=document.querySelector('.ops-shell')??document.body;
          return getComputedStyle(shell).backgroundColor;
        })).toBe('rgb(5, 5, 5)');
        await assertZeroHorizontalOverflow(page,`${route} [dark]`);
      }
    } finally {
      await cleanupE2EData({emails:createdEmails,ownerIds:createdIds});
    }

    tracker.assertNoErrors('authenticated portals 60-30-10 design system sweep');
  });
});
