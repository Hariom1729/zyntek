import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  buildBreakdownCopyText,
  calculatePlatformProfit,
  CALCULATOR_GROUPS,
  CALCULATOR_PLATFORMS,
  CALCULATOR_PLATFORM_SLUGS,
  CATEGORY_FEE_TABLE,
  computeMarketplaceShippingFee,
  formatCalculatorMoney,
  getCalculatorPlatform,
  getCategoryCommissionForPlatform,
  getPlatformsByGroup,
  searchCategories,
} from '@ml/analytics/seller-calculators';
import {PUBLIC_STATIC_SITEMAP_PATHS} from '@shared/seo-helpers';

test('registry exposes all 11 platforms across 3 groups and registers all routes in sitemap',()=>{
  assert.equal(CALCULATOR_GROUPS.length,3);
  assert.equal(CALCULATOR_PLATFORMS.length,11);
  assert.equal(getPlatformsByGroup('indian-ecommerce').length,6);
  assert.equal(getPlatformsByGroup('quick-commerce').length,3);
  assert.equal(getPlatformsByGroup('global-uae').length,2);

  const expectedSlugs=[
    'amazon-india','flipkart','meesho','jiomart','ebay','etsy',
    'blinkit','zepto','swiggy-instamart',
    'amazon-uae','noon-uae',
  ];
  assert.deepEqual([...CALCULATOR_PLATFORM_SLUGS],expectedSlugs);

  const sitemapSet=new Set<string>(PUBLIC_STATIC_SITEMAP_PATHS);
  assert.ok(sitemapSet.has('/calculators'));
  for(const slug of expectedSlugs) {
    assert.ok(sitemapSet.has(`/calculators/${slug}`),`missing /calculators/${slug} in sitemap`);
  }
});

test('40+ category fee table supports instant search and platform-aware auto-fill',()=>{
  assert.ok(CATEGORY_FEE_TABLE.length>=40,`expected >=40 categories, got ${CATEGORY_FEE_TABLE.length}`);

  const skincareMatches=searchCategories('skincare');
  assert.ok(skincareMatches.some(c=>c.id==='skincare-cosmetics'));

  const fashionMatches=searchCategories('fashion');
  assert.ok(fashionMatches.length>=5);

  // Auto-fill commission varies accurately by platform model
  assert.equal(getCategoryCommissionForPlatform('mobile-accessories','amazon-india'),17);
  assert.equal(getCategoryCommissionForPlatform('mobile-accessories','meesho'),0);
  assert.equal(getCategoryCommissionForPlatform('packaged-snacks','blinkit'),15);
  assert.equal(getCategoryCommissionForPlatform('skincare-cosmetics','noon-uae'),12);
  assert.equal(getCategoryCommissionForPlatform('handmade-crafts','etsy'),6.5);
});

test('Indian E-Commerce calculation engine computes referral, closing, shipping slabs, 18% GST, payout, profit and ROI',()=>{
  const amazon=getCalculatorPlatform('amazon-india')!;
  const local500=computeMarketplaceShippingFee(amazon,'local',500);
  const regional500=computeMarketplaceShippingFee(amazon,'regional',500);
  const national500=computeMarketplaceShippingFee(amazon,'national',500);
  const national1200=computeMarketplaceShippingFee(amazon,'national',1200);
  assert.ok(local500<regional500&&regional500<national500,'shipping tiers must increase Local < Regional < National');
  assert.equal(national1200,75+2*25,'1200g requires 3 slabs (base + 2 extra 500g slabs)');

  // Exact deterministic arithmetic check:
  // Selling Price 1000, Referral 15% = 150, Closing = 25, Shipping (National 500g) = 75
  // Fees Subtotal = 250; 18% GST = 45; Total Fees = 295; Estimated Payout = 705
  // Sourcing = 400, Packaging = 25 -> Net Profit = 280; Margin = 28%; ROI = 280 / 425 = 65.88%
  const res=calculatePlatformProfit('amazon-india',{
    sellingPrice:1000,
    sourcingCost:400,
    commissionPct:15,
    closingFee:25,
    shippingTier:'national',
    weightGrams:500,
    packagingStorageCost:25,
    taxRatePct:18,
  });

  assert.equal(res.currency,'INR');
  assert.equal(res.commissionFee,150);
  assert.equal(res.closingFee,25);
  assert.equal(res.shippingFee,75);
  assert.equal(res.feesSubtotal,250);
  assert.equal(res.taxOnFees,45);
  assert.equal(res.totalFees,295);
  assert.equal(res.estimatedPayout,705);
  assert.equal(res.netProfit,280);
  assert.equal(res.profitMarginPct,28);
  assert.equal(res.roiPct,65.88);
  assert.equal(res.isLoss,false);
  assert.ok(res.breakEvenPrice>0&&res.breakEvenPrice<1000);
});

test('Quick Commerce calculation engine computes commission, inwarding, storage, fulfillment and 18% GST accurately',()=>{
  // Selling Price 400, Commission 15% = 60, Inwarding 6, Storage 9, Fulfillment 25
  // Fees Subtotal = 100; 18% GST = 18; Total Fees = 118; Estimated Payout = 282
  // Sourcing = 150 -> Net Profit = 132; Margin = 33%; ROI = 88%
  const res=calculatePlatformProfit('blinkit',{
    sellingPrice:400,
    sourcingCost:150,
    commissionPct:15,
    inwardingFee:6,
    storageFee:9,
    fulfillmentFee:25,
    taxRatePct:18,
  });

  assert.equal(res.group,'quick-commerce');
  assert.equal(res.commissionFee,60);
  assert.equal(res.inwardingFee,6);
  assert.equal(res.storageFee,9);
  assert.equal(res.fulfillmentFee,25);
  assert.equal(res.feesSubtotal,100);
  assert.equal(res.taxOnFees,18);
  assert.equal(res.totalFees,118);
  assert.equal(res.estimatedPayout,282);
  assert.equal(res.netProfit,132);
  assert.equal(res.profitMarginPct,33);
  assert.equal(res.roiPct,88);
  assert.equal(res.isLoss,false);

  // Zepto & Swiggy Instamart also run cleanly with defaults
  for(const slug of ['zepto','swiggy-instamart'] as const) {
    const cfg=getCalculatorPlatform(slug)!;
    const out=calculatePlatformProfit(slug,cfg.defaults);
    assert.equal(out.currency,'INR');
    assert.equal(out.taxRatePct,18);
    assert.ok(Number.isFinite(out.netProfit));
  }
});

test('Global / UAE calculation engine computes AED pricing, referral, fulfillment, storage and 5% VAT accurately',()=>{
  // Selling Price 200 AED, Referral 10% = 20, Fulfillment 12, Storage 8
  // Fees Subtotal = 40; 5% VAT = 2; Total Fees = 42; Estimated Payout = 158
  // Sourcing = 79 -> Net Profit = 79; Margin = 39.5%; ROI = 100%
  const res=calculatePlatformProfit('amazon-uae',{
    sellingPrice:200,
    sourcingCost:79,
    commissionPct:10,
    fulfillmentFee:12,
    storageFee:8,
    taxRatePct:5,
  });

  assert.equal(res.group,'global-uae');
  assert.equal(res.currency,'AED');
  assert.equal(res.commissionFee,20);
  assert.equal(res.fulfillmentFee,12);
  assert.equal(res.storageFee,8);
  assert.equal(res.feesSubtotal,40);
  assert.equal(res.taxOnFees,2);
  assert.equal(res.totalFees,42);
  assert.equal(res.estimatedPayout,158);
  assert.equal(res.netProfit,79);
  assert.equal(res.profitMarginPct,39.5);
  assert.equal(res.roiPct,100);
  assert.equal(formatCalculatorMoney(res.netProfit,'AED'),'AED 79.00');

  const noon=getCalculatorPlatform('noon-uae')!;
  const noonOut=calculatePlatformProfit('noon-uae',noon.defaults);
  assert.equal(noonOut.currency,'AED');
  assert.equal(noonOut.taxRatePct,5);
});

test('edge inputs (zero, NaN, negative clamping) and negative margin / loss cases never produce NaN or Infinity',()=>{
  // Zero / NaN / negative inputs
  const zeroRes=calculatePlatformProfit('meesho',{
    sellingPrice:0,
    sourcingCost:0,
    commissionPct:Number.NaN,
    closingFee:-50,
    shippingTier:'local',
    weightGrams:0,
    packagingStorageCost:-10,
    taxRatePct:18,
  });
  assert.equal(zeroRes.sellingPrice,0);
  assert.equal(zeroRes.totalFees,0);
  assert.equal(zeroRes.estimatedPayout,0);
  assert.equal(zeroRes.netProfit,0);
  assert.equal(zeroRes.profitMarginPct,0);
  assert.equal(zeroRes.roiPct,0);
  assert.equal(zeroRes.isLoss,false);

  // Genuine negative margin / loss case
  const lossRes=calculatePlatformProfit('flipkart',{
    sellingPrice:300,
    sourcingCost:280,
    commissionPct:16,
    closingFee:28,
    shippingTier:'national',
    weightGrams:500,
    packagingStorageCost:20,
    taxRatePct:18,
  });
  assert.equal(lossRes.isLoss,true);
  assert.ok(lossRes.netProfit<0,'expected negative netProfit');
  assert.ok(lossRes.profitMarginPct<0,'expected negative profitMarginPct');
  assert.ok(lossRes.roiPct<0,'expected negative roiPct');
  assert.ok(formatCalculatorMoney(lossRes.netProfit,'INR').startsWith('−₹'));

  // Copy breakdown text contains key summary metrics
  const flipkart=getCalculatorPlatform('flipkart')!;
  const summary=buildBreakdownCopyText(flipkart,lossRes,'Men’s Apparel & Casual Wear');
  assert.match(summary,/Flipkart Profit & Fee Breakdown/);
  assert.match(summary,/Estimated Payout:/);
  assert.match(summary,/Net Profit:/);
  assert.match(summary,/ROI:/);
});
