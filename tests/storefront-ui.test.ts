import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {test} from 'node:test';
import {
  BRAND_CASE_STUDIES,
  buildSavingsQuoteHref,
  calculate3plSavings,
  calculateFulfillmentBundle,
  filterSmartFaqs,
  FULFILLMENT_MODULES,
  mergeNetworkHubs,
  normalizeSmartFaqs,
  resolvePinCodeReach,
  toggleCompareSelection,
  WORKFLOW_COMPARISON_ROWS,
  type StorefrontCompareItem,
} from '@shared/storefront-tools';

test('pin-code reachability resolves metro, tier-1, regional and invalid pins cleanly',()=>{
  const facilities=[{key:'ranchi-layout-preview',title:'Ranchi Fulfillment Hub',mapped:true,openingHours:'08:00 - 18:00'}];

  const ranchi=resolvePinCodeReach('834001',facilities);
  assert.equal(ranchi.valid,true);
  assert.equal(ranchi.nearestHub.id,'ranchi');
  assert.equal(ranchi.nearestHub.mapped,true);
  assert.equal(ranchi.bookingHref,'/warehouse-booking/ranchi-layout-preview/map');
  assert.match(ranchi.transitWindow,/Same-day/i);

  const bengaluru=resolvePinCodeReach('560001',facilities);
  assert.equal(bengaluru.valid,true);
  assert.equal(bengaluru.nearestHub.id,'bengaluru');
  assert.match(bengaluru.distanceTier,/Same-City/);

  const pune=resolvePinCodeReach('411001',facilities);
  assert.equal(pune.valid,true);
  assert.equal(pune.nearestHub.id,'mumbai');

  const invalid=resolvePinCodeReach('9900',facilities);
  assert.equal(invalid.valid,false);
  assert.ok(invalid.error);

  const merged=mergeNetworkHubs(facilities);
  assert.equal(merged.length,6);
  assert.equal(merged[0].key,'ranchi-layout-preview');
});

test('3PL ROI calculator computes deterministic savings and quote query links',()=>{
  const small=calculate3plSavings({
    platforms:['Amazon'],
    monthlyOrders:500,
    cartons:50,
    returnRatePct:8,
  });
  const large=calculate3plSavings({
    platforms:['Amazon','Flipkart','Meesho','D2C Store'],
    monthlyOrders:6000,
    cartons:400,
    returnRatePct:12,
  });

  assert.ok(small.monthlySavingsInr>0);
  assert.equal(small.annualSavingsInr,small.monthlySavingsInr*12);
  assert.ok(large.monthlySavingsInr>small.monthlySavingsInr);
  assert.ok(large.hoursSavedPerWeek>small.hoursSavedPerWeek);

  const href=buildSavingsQuoteHref({platforms:['Amazon','Flipkart'],monthlyOrders:6000,cartons:400,returnRatePct:12},large);
  const url=new URL('https://example.com'+href);
  assert.equal(url.pathname,'/contact');
  assert.equal(url.searchParams.get('orders'),'6000');
  assert.equal(url.searchParams.get('cartons'),'400');
  assert.equal(url.searchParams.get('platforms'),'Amazon,Flipkart');
});

test('visual fulfillment bundle configurator computes GST and per-order fee accurately',()=>{
  const empty=calculateFulfillmentBundle([],1000);
  assert.equal(empty.selectedModules.length,0);
  assert.equal(empty.perOrderHandlingInr,0);
  assert.equal(empty.totalWithGstInr,0);

  const standard=calculateFulfillmentBundle(['inbound-qc','barcode-fnsku','marketplace-prep'],1500);
  assert.equal(standard.selectedModules.length,3);
  assert.ok(standard.perOrderHandlingInr>8);
  assert.equal(standard.gstRatePct,18);
  assert.equal(standard.totalWithGstInr,standard.estimatedMonthlyFeeInr+standard.gstAmountInr);
  assert.match(standard.lockBundleHref,/Inbound\+Receiving/);
  assert.equal(FULFILLMENT_MODULES.length,6);
});

test('comparator enforces max 3 items and cleanly toggles selections',()=>{
  const mk=(id:string):StorefrontCompareItem=>({
    id,kind:'product',title:`Item ${id}`,href:`/products/${id}`,category:'Packaging',
    priceLabel:'₹500',availabilityLabel:'In stock',imageSrc:'/photography/racks.webp',imageAlt:'Racks',specs:'Specs',highlights:[],
  });

  let state:StorefrontCompareItem[]=[];
  for(const k of ['a','b','c']){
    const r=toggleCompareSelection(state,mk(k));
    assert.equal(r.added,true);
    assert.equal(r.limitReached,false);
    state=r.items;
  }
  assert.equal(state.length,3);

  const fourth=toggleCompareSelection(state,mk('d'));
  assert.equal(fourth.added,false);
  assert.equal(fourth.limitReached,true);
  assert.equal(fourth.items.length,3);

  const removed=toggleCompareSelection(state,mk('b'));
  assert.equal(removed.added,false);
  assert.equal(removed.items.length,2);
});

test('smart FAQ topic classification, search filtering, case studies and workflow comparison assets are valid',()=>{
  const raw=[
    {key:'1',title:'How is warehouse GST pricing calculated?',answer:'Monthly rate plus 18% GST and refundable deposit.'},
    {key:'2',title:'Can I book Amazon FBA prep?',answer:'Yes, full marketplace prep and barcode labeling is supported.'},
    {key:'3',title:'How do refunds work for failed checkout?',answer:'Automatic Razorpay reversal within 5 business days.'},
  ];
  const normalized=normalizeSmartFaqs(raw);
  assert.equal(normalized[0].topic,'Pricing & GST');
  assert.equal(normalized[1].topic,'Marketplace Management');
  assert.equal(normalized[2].topic,'Payments & Refunds');

  assert.equal(filterSmartFaqs(normalized,'gst','All').length,1);
  assert.equal(filterSmartFaqs(normalized,'','Marketplace Management').length,1);
  assert.equal(filterSmartFaqs(normalized,'nonexistent query','All').length,0);

  assert.equal(WORKFLOW_COMPARISON_ROWS.length,5);
  assert.equal(BRAND_CASE_STUDIES.length,6);
  for(const study of BRAND_CASE_STUDIES){
    assert.ok(existsSync(join(process.cwd(),'public',study.imageSrc.replace(/^\//,''))),`Missing asset ${study.imageSrc}`);
  }

  // Enforce client-boundary hygiene on all new storefront modules
  const storefrontSrc=readFileSync(join(process.cwd(),'shared','storefront-tools.ts'),'utf8');
  assert.ok(!/from\s+['"](?:@backend\/|@ml\/server\/|@\/lib\/commerce|@\/lib\/auth|next\/headers)/.test(storefrontSrc));
  for(const file of ['hub-network-map.tsx','savings-calculator.tsx','fulfillment-configurator.tsx','quick-view-drawer.tsx','compare-tray.tsx','impact-wall.tsx','workflow-comparison.tsx','smart-faq.tsx']){
    const src=readFileSync(join(process.cwd(),'frontend','components',file),'utf8');
    assert.ok(/^['"]use client['"]/.test(src),`${file} must start with 'use client'`);
    assert.ok(!/from\s+['"](?:@backend\/|@ml\/server\/|@\/lib\/commerce|@\/lib\/auth|next\/headers)/.test(src),`${file} client boundary violation`);
  }
  void readdirSync;
});
