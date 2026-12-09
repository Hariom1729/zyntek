import {hash} from 'bcryptjs';
import {db} from '../lib/db';

async function main() {
  if(!/^postgresql:\/\/zyntek:zyntek-local@127\.0\.0\.1:54329\/zyntek$/.test(process.env.DATABASE_URL??'')) {
    throw new Error('seed:portals is intended for the local preview database (127.0.0.1:54329) only.');
  }

  const custEmail='customer@zyntek.in';
  const sellEmail='seller@zyntek.in';

  const customer=await db.user.upsert({
    where:{email:custEmail},
    create:{
      email:custEmail,
      name:'Rohan Verma',
      role:'customer',
      passwordHash:await hash('ZyntekCust!2026',12),
      emailVerifiedAt:new Date(),
    },
    update:{role:'customer'},
  });

  const seller=await db.user.upsert({
    where:{email:sellEmail},
    create:{
      email:sellEmail,
      name:'Priya Sharma',
      role:'seller',
      passwordHash:await hash('ZyntekSell!2026',12),
      emailVerifiedAt:new Date(),
      phoneVerifiedAt:new Date(),
    },
    update:{role:'seller'},
  });

  await db.sellerProfile.upsert({
    where:{userId:seller.id},
    create:{
      userId:seller.id,
      businessName:'Horizon E-Commerce Brands Pvt Ltd',
      gstin:'20AABCH1234F1Z8',
      pan:'AABCH1234F',
      businessType:'Private Limited',
      registeredAddress:'Plot 42, Kokar Industrial Area, Ranchi, Jharkhand 834001',
      marketplaces:['Amazon','Flipkart','Myntra'],
      warehouseCity:'Ranchi',
      verificationStatus:'VERIFIED',
      verifiedAt:new Date(),
      verificationNotes:'Verified local demo seller account.',
    },
    update:{verificationStatus:'VERIFIED'},
  });

  console.log('Seeded local portal demo accounts:',customer.email,'(customer),',seller.email,'(verified seller)');
}

main().finally(()=>db.$disconnect());
