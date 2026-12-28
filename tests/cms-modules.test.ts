import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {db,save} from '@backend/db/db';
import {
  CMS_MODULE_KEYS,
  CMS_MODULE_SCHEMAS,
  DEFAULT_CMS_MODULES,
  cloneCmsModule,
  mergeCmsModule,
} from '@shared/cms-modules-shared';
import {
  getAllCmsModulesAdmin,
  getCmsModule,
  getCmsModules,
  resetCmsModule,
  saveCmsModule,
} from '@backend/admin/cms-modules';
import {evaluateMarketplaceReadiness} from '@ml/analytics/readiness-grader';
import {generateChecklistPdf,resolveChecklistPdfInput} from '@backend/admin/checklist-pdf';
import {bookDockAppointment} from '@backend/warehouse/logistics';
import {translateKey} from '@shared/storefront-i18n';
import {mergeNetworkHubs,resolvePinCodeReach} from '@shared/storefront-tools';
import {mergePlaybooksWithCms} from '@shared/playbooks-data';

const BASE_URL=process.env.TEST_BASE_URL||'http://127.0.0.1:3000';
const TEST_ACTOR={id:'test-admin-cms',email:'owner@zyntek.example',role:'super-admin'};

test('1. Zod schemas & partial-override fallback merging for all 8 CMS modules',()=>{
  for(const key of CMS_MODULE_KEYS) {
    const def=DEFAULT_CMS_MODULES[key];
    // Strict schema parse of default payload
    const parsed=CMS_MODULE_SCHEMAS[key].parse(def);
    assert.ok(parsed,`Default schema parse failed for ${key}`);

    // Null / malformed / empty object fall back cleanly to defaults
    assert.deepEqual(mergeCmsModule(key,null),def,`Null fallback failed for ${key}`);
    assert.deepEqual(mergeCmsModule(key,{}),def,`Empty object fallback failed for ${key}`);
    assert.deepEqual(mergeCmsModule(key,'invalid-payload'),def,`Malformed fallback failed for ${key}`);
  }

  // Partial override merges cleanly without losing sibling defaults
  const legacyHomeMedia=mergeCmsModule('home_media_walkthrough',{
    operationsSlides:DEFAULT_CMS_MODULES.home_media_walkthrough.operationsSlides,
    walkthroughSteps:DEFAULT_CMS_MODULES.home_media_walkthrough.walkthroughSteps,
  });
  assert.equal(legacyHomeMedia.heroSlides?.length,DEFAULT_CMS_MODULES.home_media_walkthrough.heroSlides?.length);

  const partialNav=mergeCmsModule('navigation_i18n',{
    i18nOverrides:{'nav.products':{en:'Commercial Supplies',hi:'व्यावसायिक सप्लाई'}},
  });
  assert.equal(partialNav.headerNav.length,DEFAULT_CMS_MODULES.navigation_i18n.headerNav.length);
  assert.equal(partialNav.footerColumns.length,DEFAULT_CMS_MODULES.navigation_i18n.footerColumns.length);
  assert.equal(
    translateKey('en','nav.products','Products',partialNav.i18nOverrides),
    'Commercial Supplies',
  );
  assert.equal(
    translateKey('hi','nav.products','Products',partialNav.i18nOverrides),
    'व्यावसायिक सप्लाई',
  );
  // Non-overridden key falls back cleanly
  assert.equal(
    translateKey('en','nav.home','Home',partialNav.i18nOverrides),
    'Home',
  );

  // Invalid URL scheme rejected by strict Zod schema
  assert.throws(()=>{
    CMS_MODULE_SCHEMAS.navigation_i18n.parse({
      ...DEFAULT_CMS_MODULES.navigation_i18n,
      headerNav:[{label:'Bad Link',href:'javascript:alert(1)',enabled:true}],
    });
  });

  // Hub pin-code reach respects custom hubs override
  const customHubs=cloneCmsModule(DEFAULT_CMS_MODULES.network_cases_workflow.hubs);
  customHubs[0].name='Ranchi Sovereign Flagship Hub';
  customHubs[0].cutoffTime='6:15 PM IST';
  const mergedHubs=mergeNetworkHubs([],customHubs);
  assert.equal(mergedHubs[0].name,'Ranchi Sovereign Flagship Hub');
  const reach=resolvePinCodeReach('834001',[],customHubs);
  assert.equal(reach.valid,true);
  assert.equal(reach.nearestHub.name,'Ranchi Sovereign Flagship Hub');
  assert.equal(reach.nearestHub.cutoffTime,'6:15 PM IST');
});

test('2. Save -> live loader propagation -> 1-click Reset -> AuditLog before/after diffs',async()=>{
  try {
    const editedCatalog=cloneCmsModule(DEFAULT_CMS_MODULES.marketplace_catalog);
    editedCatalog.quickCommercePlatforms[0].deliveryPromise='8-minute priority express';
    editedCatalog.impactCounters[0].value=28;

    const saved=await saveCmsModule(TEST_ACTOR,'marketplace_catalog',editedCatalog,{
      ipAddress:'127.0.0.1',
      requestId:'test-req-cms-1',
    });
    assert.equal(saved.isCustomized,true);
    assert.equal(saved.data.quickCommercePlatforms[0].deliveryPromise,'8-minute priority express');

    // Batched loader & single loader both return live DB override
    const [single,batched,adminList]=await Promise.all([
      getCmsModule('marketplace_catalog'),
      getCmsModules(['marketplace_catalog','tech_stack_leadership']),
      getAllCmsModulesAdmin(),
    ]);
    assert.equal(single.quickCommercePlatforms[0].deliveryPromise,'8-minute priority express');
    assert.equal(batched.marketplace_catalog.impactCounters[0].value,28);
    assert.equal(adminList.find(m=>m.key==='marketplace_catalog')?.isCustomized,true);

    // Check AuditLog recorded CMS_MODULE_UPDATED with beforeJson/afterJson
    const updateAudit=await db.auditLog.findFirst({
      where:{entityType:'cms_module',entityId:'marketplace_catalog',action:'CMS_MODULE_UPDATED'},
      orderBy:{createdAt:'desc'},
    });
    assert.ok(updateAudit,'Expected CMS_MODULE_UPDATED audit log');
    const afterData=updateAudit.afterJson as {quickCommercePlatforms:Array<{deliveryPromise:string}>};
    assert.equal(afterData.quickCommercePlatforms[0].deliveryPromise,'8-minute priority express');

    // 1-click Reset Section to Default
    const resetResult=await resetCmsModule(TEST_ACTOR,'marketplace_catalog',{
      ipAddress:'127.0.0.1',
      requestId:'test-req-cms-2',
    });
    assert.equal(resetResult.isCustomized,false);
    assert.equal(
      resetResult.data.quickCommercePlatforms[0].deliveryPromise,
      DEFAULT_CMS_MODULES.marketplace_catalog.quickCommercePlatforms[0].deliveryPromise,
    );

    const afterReset=await getCmsModule('marketplace_catalog');
    assert.equal(
      afterReset.quickCommercePlatforms[0].deliveryPromise,
      DEFAULT_CMS_MODULES.marketplace_catalog.quickCommercePlatforms[0].deliveryPromise,
    );

    // Check AuditLog recorded CMS_MODULE_RESET with previous customized state in beforeJson
    const resetAudit=await db.auditLog.findFirst({
      where:{entityType:'cms_module',entityId:'marketplace_catalog',action:'CMS_MODULE_RESET'},
      orderBy:{createdAt:'desc'},
    });
    assert.ok(resetAudit,'Expected CMS_MODULE_RESET audit log');
    const resetBefore=resetAudit.beforeJson as {quickCommercePlatforms:Array<{deliveryPromise:string}>};
    assert.equal(resetBefore.quickCommercePlatforms[0].deliveryPromise,'8-minute priority express');
  } finally {
    await resetCmsModule(TEST_ACTOR,'marketplace_catalog').catch(()=>{});
  }
});

test('3. Per-warehouse warehouse.docks precedence & dynamic dock_defaults timeSlots validation',async()=>{
  const whDefaultKey='test-wh-default-docks-'+randomUUID().slice(0,8);
  const whOverrideKey='test-wh-custom-docks-'+randomUUID().slice(0,8);
  const testDate='2027-06-15';
  const createdApptKeys:string[]=[];

  try {
    await save(db,'warehouse',whDefaultKey,{
      title:'Test Global Dock Warehouse',
      open:true,
      published:true,
      address:'Test Industrial Area, Ranchi',
    });
    await save(db,'warehouse',whOverrideKey,{
      title:'Test Custom Dock Warehouse',
      open:true,
      published:true,
      address:'Test Express Park, Ranchi',
      docks:['Custom Bay Alpha','Custom Bay Beta'],
    });

    // Customize global dock_defaults
    await saveCmsModule(TEST_ACTOR,'dock_defaults',{
      doors:['Global Gate X','Global Gate Y'],
      timeSlots:['09:00','10:00','11:00','20:30'],
      slotDurationMinutes:30,
    });

    // A. Global-default warehouse accepts Global Gate X at new 20:30 slot
    const appt1=await bookDockAppointment(
      {id:TEST_ACTOR.id,email:TEST_ACTOR.email,name:'Test Ops',isStaff:true},
      {
        warehouse:whDefaultKey,
        dock:'Global Gate X',
        date:testDate,
        startTime:'20:30',
        durationMinutes:30,
        direction:'inbound',
        vehicleNumber:'JH01TS1111',
      },
    );
    createdApptKeys.push(appt1.key);
    assert.equal(appt1.dock,'Global Gate X');
    assert.equal(appt1.startTime,'20:30');
    assert.equal(appt1.endTime,'21:00');

    // B. Global-default warehouse rejects slot NOT in dock_defaults.timeSlots (08:00 removed)
    await assert.rejects(
      ()=>bookDockAppointment(
        {id:TEST_ACTOR.id,email:TEST_ACTOR.email,name:'Test Ops',isStaff:true},
        {
          warehouse:whDefaultKey,
          dock:'Global Gate X',
          date:testDate,
          startTime:'08:00',
          durationMinutes:30,
          direction:'inbound',
          vehicleNumber:'JH01TS2222',
        },
      ),
      /time slot between/i,
    );

    // C. Per-warehouse warehouse.docks overrides dock_defaults.doors (precedence preserved!)
    const appt2=await bookDockAppointment(
      {id:TEST_ACTOR.id,email:TEST_ACTOR.email,name:'Test Ops',isStaff:true},
      {
        warehouse:whOverrideKey,
        dock:'Custom Bay Alpha',
        date:testDate,
        startTime:'10:00',
        durationMinutes:30,
        direction:'outbound',
        vehicleNumber:'JH01TS3333',
      },
    );
    createdApptKeys.push(appt2.key);
    assert.equal(appt2.dock,'Custom Bay Alpha');

    // D. Per-warehouse override rejects global door when warehouse.docks is explicitly set
    await assert.rejects(
      ()=>bookDockAppointment(
        {id:TEST_ACTOR.id,email:TEST_ACTOR.email,name:'Test Ops',isStaff:true},
        {
          warehouse:whOverrideKey,
          dock:'Global Gate X',
          date:testDate,
          startTime:'11:00',
          durationMinutes:30,
          direction:'inbound',
          vehicleNumber:'JH01TS4444',
        },
      ),
      /Invalid dock door.*Custom Bay Alpha/i,
    );
  } finally {
    await resetCmsModule(TEST_ACTOR,'dock_defaults').catch(()=>{});
    if(createdApptKeys.length) {
      await db.entry.deleteMany({where:{kind:'dock_appointment',key:{in:createdApptKeys}}}).catch(()=>{});
    }
    await db.entry.deleteMany({where:{kind:'warehouse',key:{in:[whDefaultKey,whOverrideKey]}}}).catch(()=>{});
  }
});

test('4. Weighted Readiness Grader math & dynamic Playbook slug checklist PDF generation',async()=>{
  // Weighted grader: heavily weight dispatchSla (60) vs 10 each for the other 4 (total 100)
  const customGrader=cloneCmsModule(DEFAULT_CMS_MODULES.readiness_grader);
  customGrader.pillars=customGrader.pillars.map(p=>({
    ...p,
    weight:p.id==='dispatchSla'?60:10,
  }));
  customGrader.tierThresholds={leaderMin:85,scalingMin:55};
  customGrader.tierSummaries.leader='Custom Leader Summary';
  customGrader.pillars[0].actionDetailTemplate='Custom audit for {{marketplaces}} channels.';

  const weightedRes=evaluateMarketplaceReadiness({
    marketplaces:['Amazon','Blinkit'],
    scores:{
      listingQuality:2,   // 2/5 of 10 = 4
      dispatchSla:5,      // 5/5 of 60 = 60
      rtoControl:5,       // 5/5 of 10 = 10
      adsRoas:5,          // 5/5 of 10 = 10
      warehouseSplit:5,   // 5/5 of 10 = 10  => Total = 94
    },
  },customGrader);

  assert.equal(weightedRes.totalScore,94);
  assert.equal(weightedRes.tier,'Marketplace Leader');
  assert.equal(weightedRes.tierSummary,'Custom Leader Summary');
  assert.equal(weightedRes.pillars.find(p=>p.id==='dispatchSla')?.maxScore,60);
  assert.equal(weightedRes.pillars.find(p=>p.id==='dispatchSla')?.score,60);
  assert.equal(
    weightedRes.pillars.find(p=>p.id==='listingQuality')?.actionDetail,
    'Custom audit for Amazon, Blinkit channels.',
  );

  // Dynamic Playbook slug checklist PDF resolution & rendering
  try {
    const editedPlaybooks=cloneCmsModule(DEFAULT_CMS_MODULES.seller_playbooks);
    editedPlaybooks.playbooks[0].checklistTitle='Custom Live DB Amazon FBA Checklist';
    editedPlaybooks.playbooks[0].checklist.push({
      id:'amz-custom-test',
      label:'Verify live DB custom SOP seal before dispatch',
      detail:'Injected via Site Modules CMS test.',
    });
    await saveCmsModule(TEST_ACTOR,'seller_playbooks',editedPlaybooks);

    const merged=mergePlaybooksWithCms([],{src:'/test.webp',alt:'test'},editedPlaybooks.playbooks);
    assert.equal(merged[0].checklistTitle,'Custom Live DB Amazon FBA Checklist');

    const resolvedInput=await resolveChecklistPdfInput({
      playbookSlug:editedPlaybooks.playbooks[0].slug,
      checkedIds:['amz-custom-test'],
    });
    assert.equal(resolvedInput.checklistTitle,'Custom Live DB Amazon FBA Checklist');
    const customItem=resolvedInput.items.find(i=>i.label.includes('live DB custom SOP seal'));
    assert.ok(customItem,'Expected custom checklist item resolved from DB');
    assert.equal(customItem.checked,true);

    const pdfBytes=await generateChecklistPdf({
      playbookSlug:editedPlaybooks.playbooks[0].slug,
      checkedIds:['amz-custom-test'],
    });
    assert.ok(pdfBytes.byteLength>1000,'Expected non-empty PDF buffer');
    assert.equal(Buffer.from(pdfBytes.slice(0,5)).toString('ascii'),'%PDF-');
  } finally {
    await resetCmsModule(TEST_ACTOR,'seller_playbooks').catch(()=>{});
  }
});

test('5. HTTP RBAC (401/403) & Cache-Control: private, no-store on /api/admin/cms-modules*',async t=>{
  // Verify server is reachable
  let reachable=false;
  try {
    const ping=await fetch(`${BASE_URL}/api/health`);
    reachable=ping.ok;
  } catch {
    reachable=false;
  }
  if(!reachable) {
    t.skip(`Local server not reachable at ${BASE_URL}`);
    return;
  }

  // A. Unauthenticated GET & POST -> 401 + private, no-store
  const unauthGet=await fetch(`${BASE_URL}/api/admin/cms-modules`);
  assert.equal(unauthGet.status,401);
  assert.match(unauthGet.headers.get('cache-control')??'',/no-store/i);

  const unauthPost=await fetch(`${BASE_URL}/api/admin/cms-modules/navigation_i18n`,{
    method:'POST',
    headers:{'Content-Type':'application/json','Origin':BASE_URL},
    body:JSON.stringify({data:DEFAULT_CMS_MODULES.navigation_i18n}),
  });
  assert.equal(unauthPost.status,401);
  assert.match(unauthPost.headers.get('cache-control')??'',/no-store/i);

  // B. Customer account -> 403 on GET & POST /api/admin/cms-modules*
  const email=`cms-rbac-${Date.now()}@zyntek.test`;
  const password='StrongPassword!2026';
  const reg=await fetch(`${BASE_URL}/api/register`,{
    method:'POST',
    headers:{'Content-Type':'application/json','Origin':BASE_URL},
    body:JSON.stringify({name:'CMS RBAC Tester',email,password,accountType:'customer'}),
  });
  assert.equal(reg.status,200);
  const cookieHeader=reg.headers.get('set-cookie')?.split(';')[0]??'';
  assert.ok(cookieHeader,'Expected session cookie');

  try {
    const custGet=await fetch(`${BASE_URL}/api/admin/cms-modules`,{
      headers:{Cookie:cookieHeader},
    });
    assert.equal(custGet.status,403);
    assert.match(custGet.headers.get('cache-control')??'',/no-store/i);

    const custPost=await fetch(`${BASE_URL}/api/admin/cms-modules/dock_defaults`,{
      method:'POST',
      headers:{'Content-Type':'application/json','Origin':BASE_URL,Cookie:cookieHeader},
      body:JSON.stringify({data:DEFAULT_CMS_MODULES.dock_defaults}),
    });
    assert.equal(custPost.status,403);

    // C. Promote to super-admin -> 200 on GET, save, reset + private, no-store
    await db.user.update({where:{email},data:{role:'super-admin'}});
    const adminGet=await fetch(`${BASE_URL}/api/admin/cms-modules`,{
      headers:{Cookie:cookieHeader},
    });
    assert.equal(adminGet.status,200);
    assert.match(adminGet.headers.get('cache-control')??'',/private,\s*no-store/i);
    const adminJson=await adminGet.json() as {modules:Array<{key:string}>};
    assert.equal(adminJson.modules.length,8);
  } finally {
    await db.user.deleteMany({where:{email}}).catch(()=>{});
  }
});
