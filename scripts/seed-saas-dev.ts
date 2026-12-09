import {hash} from 'bcryptjs';
import {PrismaClient} from '@prisma/client';
import {ensureBookingQrRef} from '../lib/receiving';

const db=new PrismaClient();

async function main() {
  if(process.env.NODE_ENV==='production'&&process.env.ALLOW_DEV_SEED!=='1') {
    throw new Error('Refusing to run dev SaaS fixtures in production without ALLOW_DEV_SEED=1.');
  }

  const passwordHash=await hash('ZyntekSell!2026',12);

  // 1. Ensure Seller A (owner), Seller A Ops, Seller A Finance, Seller B
  const sellerA=await db.user.upsert({
    where:{email:'seller@zyntek.in'},
    create:{email:'seller@zyntek.in',name:'Alpha Seller Owner',role:'seller',passwordHash,emailVerifiedAt:new Date()},
    update:{role:'seller'},
  });
  const sellerAOps=await db.user.upsert({
    where:{email:'ops.alpha@zyntek.in'},
    create:{email:'ops.alpha@zyntek.in',name:'Alpha Ops Lead',role:'seller',passwordHash,emailVerifiedAt:new Date()},
    update:{},
  });
  const sellerAFin=await db.user.upsert({
    where:{email:'finance.alpha@zyntek.in'},
    create:{email:'finance.alpha@zyntek.in',name:'Alpha Finance Lead',role:'seller',passwordHash,emailVerifiedAt:new Date()},
    update:{},
  });
  const sellerB=await db.user.upsert({
    where:{email:'beta@zyntek.in'},
    create:{email:'beta@zyntek.in',name:'Beta Seller Owner',role:'seller',passwordHash,emailVerifiedAt:new Date()},
    update:{role:'seller'},
  });

  // 2. Workspaces & Memberships (Seller A belongs to both Alpha Brands & Alpha Secondary to test Workspace Switcher!)
  const wsAlpha=await db.workspace.upsert({
    where:{slug:'alpha-brands-dev'},
    create:{name:'Alpha Brands Pvt Ltd',slug:'alpha-brands-dev',gstin:'20AABCA1234F1Z5',billingEmail:sellerA.email,createdByUserId:sellerA.id},
    update:{name:'Alpha Brands Pvt Ltd'},
  });
  const wsAlpha2=await db.workspace.upsert({
    where:{slug:'alpha-exports-dev'},
    create:{name:'Alpha Exports Division',slug:'alpha-exports-dev',gstin:'20AABCA1234F2Z4',billingEmail:sellerA.email,createdByUserId:sellerA.id},
    update:{name:'Alpha Exports Division'},
  });
  const wsBeta=await db.workspace.upsert({
    where:{slug:'beta-retail-dev'},
    create:{name:'Beta Retail LLP',slug:'beta-retail-dev',gstin:'27AABCB9876K1Z2',billingEmail:sellerB.email,createdByUserId:sellerB.id},
    update:{name:'Beta Retail LLP'},
  });

  await db.workspaceMember.upsert({where:{workspaceId_userId:{workspaceId:wsAlpha.id,userId:sellerA.id}},create:{workspaceId:wsAlpha.id,userId:sellerA.id,role:'SELLER_OWNER',status:'ACTIVE'},update:{role:'SELLER_OWNER',status:'ACTIVE'}});
  await db.workspaceMember.upsert({where:{workspaceId_userId:{workspaceId:wsAlpha2.id,userId:sellerA.id}},create:{workspaceId:wsAlpha2.id,userId:sellerA.id,role:'SELLER_OWNER',status:'ACTIVE'},update:{role:'SELLER_OWNER',status:'ACTIVE'}});
  await db.workspaceMember.upsert({where:{workspaceId_userId:{workspaceId:wsAlpha.id,userId:sellerAOps.id}},create:{workspaceId:wsAlpha.id,userId:sellerAOps.id,role:'SELLER_OPS',status:'ACTIVE'},update:{role:'SELLER_OPS',status:'ACTIVE'}});
  await db.workspaceMember.upsert({where:{workspaceId_userId:{workspaceId:wsAlpha.id,userId:sellerAFin.id}},create:{workspaceId:wsAlpha.id,userId:sellerAFin.id,role:'SELLER_FINANCE',status:'ACTIVE'},update:{role:'SELLER_FINANCE',status:'ACTIVE'}});
  await db.workspaceMember.upsert({where:{workspaceId_userId:{workspaceId:wsBeta.id,userId:sellerB.id}},create:{workspaceId:wsBeta.id,userId:sellerB.id,role:'SELLER_OWNER',status:'ACTIVE'},update:{role:'SELLER_OWNER',status:'ACTIVE'}});

  // 3. Subscription Plans & Facility Rate Policy
  const starter=await db.subscriptionPlan.upsert({
    where:{code:'starter'},
    create:{code:'starter',name:'Starter 3PL',billingPeriod:'MONTHLY',pricePaise:199900,includedPalletDays:30,includedCartonsHandled:50,includedOrdersDispatched:30,overagePalletDayPaise:1500,overageCartonPaise:1200,overageOrderPaise:2000,active:true},
    update:{active:true},
  });
  await db.subscriptionPlan.upsert({
    where:{code:'growth'},
    create:{code:'growth',name:'Growth SaaS',billingPeriod:'MONTHLY',pricePaise:499900,includedPalletDays:120,includedCartonsHandled:250,includedOrdersDispatched:150,overagePalletDayPaise:1200,overageCartonPaise:1000,overageOrderPaise:1500,active:true},
    update:{active:true},
  });
  const now=new Date();
  await db.workspaceSubscription.upsert({
    where:{workspaceId:wsAlpha.id},
    create:{workspaceId:wsAlpha.id,planId:starter.id,status:'ACTIVE',autoDebitEnabled:false,currentPeriodStart:new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)),currentPeriodEnd:new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,0))},
    update:{},
  });

  await db.facilityRatePolicy.upsert({
    where:{warehouse:'ranchi-layout-preview'},
    create:{warehouse:'ranchi-layout-preview',timezone:'Asia/Kolkata',storageBillingBasis:'RESERVED',palletDayRatePaise:1000,cartonHandlingPaise:1500,orderDispatchPaise:2500,partialDayRule:'CEIL_FULL_DAY'},
    update:{},
  });

  // 4. Grant staff access for demo admin if present
  const adminUser=await db.user.findUnique({where:{email:'admin@zyntek.in'}});
  if(adminUser) {
    await db.staffFacilityAccess.upsert({
      where:{userId_warehouse:{userId:adminUser.id,warehouse:'ranchi-layout-preview'}},
      create:{userId:adminUser.id,warehouse:'ranchi-layout-preview'},
      update:{},
    });
  }

  // 5. Demo booking & partial 8/10 receipt in Alpha Brands for Zeni briefing
  const todayStr=new Date().toISOString().slice(0,10);
  const in2Days=new Date(Date.now()+2*86400_000).toISOString().slice(0,10);
  const demoKey='ZB-SAASDEV01';
  await db.entry.upsert({
    where:{kind_key:{kind:'booking',key:demoKey}},
    create:{
      kind:'booking',
      key:demoKey,
      ownerId:sellerA.id,
      data:{
        facility:'ranchi-layout-preview',
        facilityName:'Ranchi Fulfillment Hub',
        workspaceId:wsAlpha.id,
        company:'Alpha Brands Pvt Ltd',
        description:'10 Cartons Apparel Launch Stock',
        positionCodes:['A-01'],
        start:todayStr,
        end:in2Days,
        quantity:10,
        received:8,
        balance:8,
        days:2,
        total:20000,
        amount:10000,
        status:'active',
        mapped:true,
        appointmentDate:todayStr,
        time:'10:00',
        acceptedBillingPolicy:{storageBillingBasis:'RESERVED',palletDayRatePaise:1000,timezone:'Asia/Kolkata',partialDayRule:'CEIL_FULL_DAY',acceptedAt:now.toISOString()},
      },
    },
    update:{},
  });
  await ensureBookingQrRef(demoKey,'ranchi-layout-preview',wsAlpha.id,db);

  const devReceipt=await db.goodsReceipt.upsert({
    where:{idempotencyKey:'dev-seed-rcpt-01'},
    create:{
      receiptNumber:'GRN-DEV00001',
      bookingKey:demoKey,
      warehouse:'ranchi-layout-preview',
      workspaceId:wsAlpha.id,
      idempotencyKey:'dev-seed-rcpt-01',
      expectedQty:10,
      receivedQty:8,
      damagedQty:0,
      discrepancyNote:'8 of 10 cartons arrived in first truck',
      storageLocation:'Zone A · A-01',
      items:[{sku:'ALPHA-TEE-01',title:'Alpha Cotton Tee',expectedQty:10,receivedQty:8,damagedQty:0,position:'A-01'}],
      staffUserId:adminUser?.id??sellerA.id,
      staffEmail:adminUser?.email??'admin@zyntek.in',
    },
    update:{},
  });

  await db.opsTask.upsert({
    where:{dedupeKey:`discrepancy:${demoKey}`},
    create:{
      dedupeKey:`discrepancy:${demoKey}`,
      facility:'ranchi-layout-preview',
      workspaceId:wsAlpha.id,
      bookingKey:demoKey,
      receiptId:devReceipt.id,
      category:'DISCREPANCY',
      title:'Review 2 missing cartons',
      issue:'8 of 10 expected received (2 missing) on GRN-DEV00001.',
      dueAt:new Date(Date.now()+86400_000),
      status:'OPEN',
      nextActionLabel:'Review receipt',
      nextActionHref:`/seller/warehouses?receipt=${devReceipt.id}`,
    },
    update:{},
  });

  console.log('Seeded ZYNTEK Multi-Tenant SaaS dev fixtures cleanly:');
  console.log(`- Alpha Workspace: ${wsAlpha.name} (${wsAlpha.id})`);
  console.log(`- Beta Workspace:  ${wsBeta.name} (${wsBeta.id})`);
  console.log(`- Demo Booking:    ${demoKey}`);
}

main()
  .catch(err=>{console.error(err);process.exit(1);})
  .finally(async()=>{await db.$disconnect();});
