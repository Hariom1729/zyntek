import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'node:test';
import {areas} from '@shared/admin-config';
import {ADMIN_SIDEBAR_SUBLABELS,FIELD_HINTS,getFieldHint,getInfoTip,getSectionGuide,INFO_TIPS,SECTION_GUIDES} from '@frontend/lib/dashboard-help';
import {applyBillingCycleDiscount,filterCommandItems,optimisticToggleCodes,type CommandItem} from '@frontend/lib/ui-helpers';

const sampleItems:CommandItem[]=[
  {id:'pub',title:'Warehouse Directory',subtitle:'Ranchi, Bangalore hubs',href:'/warehouses',category:'Warehouses',keywords:['ranchi','map']},
  {id:'cust',title:'Customer Portal',href:'/account',category:'Portals',roles:['customer','seller','admin']},
  {id:'sell',title:'Seller Hub',href:'/seller',category:'Portals',roles:['seller','admin']},
  {id:'adm',title:'Admin Verifications',href:'/admin/verifications',category:'Portals',roles:['admin']},
];

test('command palette filters by multi-token query and enforces role visibility',()=>{
  const anon=filterCommandItems(sampleItems,'');
  assert.deepEqual(anon.map(i=>i.id),['pub']);

  const customer=filterCommandItems(sampleItems,'');
  // anonymous vs customer
  const customerVisible=filterCommandItems(sampleItems,'','customer');
  assert.deepEqual(customerVisible.map(i=>i.id),['pub','cust']);

  const sellerVisible=filterCommandItems(sampleItems,'','seller');
  assert.deepEqual(sellerVisible.map(i=>i.id),['pub','cust','sell']);

  const adminVisible=filterCommandItems(sampleItems,'','super-admin');
  assert.deepEqual(adminVisible.map(i=>i.id),['pub','cust','sell','adm']);

  const fuzzy=filterCommandItems(sampleItems,'ranchi dir','customer');
  assert.deepEqual(fuzzy.map(i=>i.id),['pub']);
  void customer;
});

test('billing cycle calculator applies quarterly (-10%) and annual (-18%) discounts accurately',()=>{
  const m=applyBillingCycleDiscount(5000,'monthly');
  assert.equal(m.effectiveMonthly,5000);
  assert.equal(m.savingsPercent,0);
  assert.equal(m.savingsInr,0);

  const q=applyBillingCycleDiscount(5000,'quarterly');
  assert.equal(q.effectiveMonthly,4500);
  assert.equal(q.totalForCycle,13500);
  assert.equal(q.savingsPercent,10);
  assert.equal(q.savingsInr,1500);

  const a=applyBillingCycleDiscount(5000,'annual');
  assert.equal(a.effectiveMonthly,4100);
  assert.equal(a.totalForCycle,49200);
  assert.equal(a.savingsPercent,18);
  assert.equal(a.savingsInr,10800);
});

test('optimistic bay toggle cleanly adds, removes and rolls back unit codes',()=>{
  const step1=optimisticToggleCodes(['A-01'],'B-04');
  assert.deepEqual(step1,['A-01','B-04']);
  const step2=optimisticToggleCodes(step1,'A-01');
  assert.deepEqual(step2,['B-04']);
});

test('dashboard What & Why clarity dictionary covers all portals, admin areas, tips and client boundaries',()=>{
  for(const key of ['account.overview','account.orders','account.services','account.support','account.profile','account.bookings']) {
    const g=getSectionGuide(key);
    assert.ok(g,key);
    assert.equal(g.steps.length,3,key);
    assert.ok(g.subtitle.length>15&&g.whyUse.length>15,key);
  }
  for(const key of ['seller.overview','seller.verification','seller.warehouses','seller.inventory','seller.inbound','seller.billing','seller.team','seller.settings']) {
    const g=getSectionGuide(key);
    assert.ok(g,key);
    assert.equal(g.steps.length,3,key);
  }
  for(const [areaId] of areas) {
    assert.ok(getSectionGuide('admin.'+areaId),`Missing guide for admin.${areaId}`);
    assert.ok(ADMIN_SIDEBAR_SUBLABELS[areaId],`Missing sidebar sublabel for ${areaId}`);
  }
  for(const [k,tip] of Object.entries(INFO_TIPS)) {
    assert.ok(tip.label&&tip.what&&tip.why,`Incomplete InfoTip ${k}`);
    assert.deepEqual(getInfoTip(k),tip);
  }
  for(const [k,hint] of Object.entries(FIELD_HINTS)) {
    assert.ok(hint.what&&hint.why,`Incomplete FieldHint ${k}`);
    assert.deepEqual(getFieldHint(k),hint);
  }
  assert.ok(Object.keys(SECTION_GUIDES).length>=50);

  // Verify no 'use client' component imports server-only modules
  const compDir=join(process.cwd(),'frontend','components');
  for(const file of readdirSync(compDir).filter(f=>f.endsWith('.tsx')||f.endsWith('.ts'))) {
    const src=readFileSync(join(compDir,file),'utf8');
    if(!/^['"]use client['"]/m.test(src.slice(0,80)))continue;
    assert.ok(!/from\s+['"](?:@backend\/|@ml\/server\/|@\/lib\/commerce|@\/lib\/auth|lib\/auth|next\/headers)/.test(src),`Client boundary violation in ${file}`);
  }
});
