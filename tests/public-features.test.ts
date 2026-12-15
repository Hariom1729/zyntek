import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {db,save} from '@backend/db/db';
import {generateChecklistPdf} from '@backend/admin/checklist-pdf';
import {calculatePalletStack,generateStackedBoxPositions,parseCartonDimensionsFromSpec} from '@ml/analytics/pallet-stacking';
import {buildGraderContactHref,evaluateMarketplaceReadiness} from '@ml/analytics/readiness-grader';
import {
  convertBetweenSpaceUnits,
  convertSqFtToUnit,
  formatRatePerSpaceUnit,
  formatSpaceArea,
  formatSpaceDimensions,
} from '@shared/space-shared';

const origin=process.env.TEST_APP_URL??'http://localhost:3000';

after(async()=>{
  await db.$disconnect();
});

test('POST /api/public/track verifies booking hints, masks PII, rejects bad hints, and streams PDF receipt',async()=>{
  const refKey='ZB-TRACK'+randomUUID().replaceAll('-','').slice(0,8).toUpperCase();
  const fullEmail=`track.${randomUUID().slice(0,6)}@example.invalid`;
  const fullPhone='9876543210';

  try {
    await save(db,'booking',refKey,{
      name:'Aarav Mehta',
      company:'Track Test Brand',
      email:fullEmail,
      phone:fullPhone,
      facility:'ranchi-layout-preview',
      facilityName:'Ranchi layout preview',
      receivingAddress:'Plot 14, Kokar Industrial Area, Ranchi',
      appointmentDate:'2026-12-20',
      time:'10:30',
      start:'2026-12-20',
      end:'2026-12-30',
      unitTitle:'Pallet bay',
      quantity:2,
      positionCodes:['A-01','A-02'],
      receipt:'ZR-TESTTRACK01',
      razorpayPaymentId:'pay_track123456',
      amount:450000,
      status:'confirmed',
      mapped:true,
    });

    // 1. Invalid hint fails cleanly with 404
    const badRes=await fetch(origin+'/api/public/track',{
      method:'POST',
      headers:{origin,'Content-Type':'application/json'},
      body:JSON.stringify({referenceId:refKey,verificationHint:'9999'}),
    });
    assert.equal(badRes.status,404);

    // 2. Valid last 4 phone digits lookup succeeds and masks full PII
    const phoneRes=await fetch(origin+'/api/public/track',{
      method:'POST',
      headers:{origin,'Content-Type':'application/json'},
      body:JSON.stringify({referenceId:refKey,verificationHint:'3210'}),
    });
    assert.equal(phoneRes.status,200);
    const phonePayload=await phoneRes.json();
    assert.equal(phonePayload.reference,refKey);
    assert.equal(phonePayload.type,'booking');
    assert.equal(phonePayload.verifiedPayment,true);
    assert.deepEqual(phonePayload.positionCodes,['A-01','A-02']);
    const rawJson=JSON.stringify(phonePayload);
    assert.ok(!rawJson.includes(fullEmail),'Full email must never appear in public tracking response');
    assert.ok(!rawJson.includes(fullPhone),'Full phone number must never appear in public tracking response');
    assert.ok(phonePayload.maskedCustomer.contact.endsWith('3210'));
    assert.ok(phonePayload.receiptDownloadUrl,'Confirmed booking should include signed receipt link');

    // 3. Valid email lookup also succeeds
    const emailRes=await fetch(origin+'/api/public/track',{
      method:'POST',
      headers:{origin,'Content-Type':'application/json'},
      body:JSON.stringify({referenceId:refKey.toLowerCase(),verificationHint:fullEmail.toUpperCase()}),
    });
    assert.equal(emailRes.status,200);

    // 4. Signed receipt download returns a real %PDF- file
    const pdfRes=await fetch(origin+phonePayload.receiptDownloadUrl);
    assert.equal(pdfRes.status,200);
    assert.equal(pdfRes.headers.get('content-type'),'application/pdf');
    const pdfBytes=Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBytes.subarray(0,5).toString(),'%PDF-');
  } finally {
    await db.entry.deleteMany({where:{kind:'booking',key:refKey}});
  }
});

test('evaluateMarketplaceReadiness computes deterministic 0-100 scores and top-3 lowest fixes',()=>{
  const low=evaluateMarketplaceReadiness({
    marketplaces:['Amazon','Flipkart'],
    scores:{
      listingQuality:2,
      dispatchSla:5,
      rtoControl:1,
      adsRoas:4,
      warehouseSplit:1,
    },
  });
  // (2+5+1+4+1) * 4 = 52 -> Scaling boundary
  assert.equal(low.totalScore,52);
  assert.equal(low.tier,'Scaling');
  assert.equal(low.topFixes.length,3);
  const topIds=low.topFixes.map(f=>f.id);
  assert.ok(topIds.includes('rtoControl'));
  assert.ok(topIds.includes('warehouseSplit'));
  assert.ok(topIds.includes('listingQuality'));
  const href=buildGraderContactHref(low,['Amazon','Flipkart']);
  assert.ok(href.includes('auditScore=52'));

  const leader=evaluateMarketplaceReadiness({
    marketplaces:['Amazon'],
    scores:{listingQuality:5,dispatchSla:5,rtoControl:4,adsRoas:4,warehouseSplit:5},
  });
  assert.equal(leader.totalScore,92);
  assert.equal(leader.tier,'Marketplace Leader');

  const foundation=evaluateMarketplaceReadiness({
    marketplaces:['Meesho'],
    scores:{listingQuality:1,dispatchSla:2,rtoControl:1,adsRoas:2,warehouseSplit:1},
  });
  assert.equal(foundation.totalScore,28);
  assert.equal(foundation.tier,'Foundation');
});

test('calculatePalletStack picks optimal 0° vs 90° orientation, layers, and 3D positions',()=>{
  // Box 380 × 550 mm on 1200 × 1000 mm pallet:
  // 0°: floor(1200/380)=3 * floor(1000/550)=1 -> 3 units
  // 90°: floor(1200/550)=2 * floor(1000/380)=2 -> 4 units (should choose 90°)
  const rotated=calculatePalletStack({
    boxLengthMm:380,
    boxWidthMm:550,
    boxHeightMm:300,
    maxStackHeightMm:1500,
  });
  assert.equal(rotated.orientationDeg,90);
  assert.equal(rotated.cols,2);
  assert.equal(rotated.rows,2);
  assert.equal(rotated.unitsPerLayer,4);
  assert.equal(rotated.maxLayers,5);
  assert.equal(rotated.totalUnits,20);
  assert.equal(rotated.totalStackHeightMm,1500);
  assert.equal(rotated.totalHeightWithPalletMm,1650);
  assert.ok(rotated.surfaceUtilizationPct>69&&rotated.surfaceUtilizationPct<71);

  const positions=generateStackedBoxPositions(rotated);
  assert.equal(positions.length,20);

  const parsed=parseCartonDimensionsFromSpec('Dimensions: 30 x 22 x 15 cm · Kraft');
  assert.deepEqual(parsed,{lengthMm:300,widthMm:220,heightMm:150});
});

test('space unit conversions accurately map Pallets <-> Sq. Ft. <-> Sq. M.',()=>{
  assert.equal(convertSqFtToUnit(16,'pallets'),1);
  assert.equal(convertSqFtToUnit(32,'pallets'),2);
  assert.equal(convertSqFtToUnit(100,'sqft'),100);
  assert.equal(convertSqFtToUnit(100,'sqm'),9.29);

  assert.equal(convertBetweenSpaceUnits(2,'pallets','sqft'),32);
  assert.equal(convertBetweenSpaceUnits(2,'pallets','sqm'),2.97);

  assert.equal(formatSpaceArea(16,'pallets',1),'1 pallet eq.');
  assert.equal(formatSpaceArea(16,'sqft'),'16 sq ft');
  assert.equal(formatSpaceArea(16,'sqm'),'1.49 sq m');

  assert.equal(formatSpaceDimensions(4,4,5,'sqft'),'4 × 4 × 5 ft');
  assert.equal(formatSpaceDimensions(4,4,5,'sqm'),'1.22 × 1.22 × 1.52 m');
  assert.ok(formatRatePerSpaceUnit(160000,16,'sqft').includes('100.00'));
});

test('generateChecklistPdf and POST /api/public/checklist-pdf return valid PDF bytes',async()=>{
  const payload={
    title:'Amazon FBA Inbound Prep & FNSKU Standards',
    topic:'Amazon',
    checklistTitle:'Amazon FBA Inbound Prep Checklist',
    items:[
      {label:'Print 300 DPI FNSKU stickers',detail:'Cover EAN barcodes completely',checked:true},
      {label:'Confirm carton weight <= 22.5 kg',checked:false},
    ],
  };

  const directBytes=await generateChecklistPdf(payload);
  assert.equal(Buffer.from(directBytes).subarray(0,5).toString(),'%PDF-');

  const res=await fetch(origin+'/api/public/checklist-pdf',{
    method:'POST',
    headers:{origin,'Content-Type':'application/json'},
    body:JSON.stringify(payload),
  });
  assert.equal(res.status,200);
  assert.equal(res.headers.get('content-type'),'application/pdf');
  const httpBytes=Buffer.from(await res.arrayBuffer());
  assert.equal(httpBytes.subarray(0,5).toString(),'%PDF-');
});
