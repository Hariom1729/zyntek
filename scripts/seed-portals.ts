import {randomUUID} from 'node:crypto';
import {hashPassword} from '@backend/db/crypto';
import {db} from '@backend/db/db';
import {encryptSellerProfileFields} from '@backend/db/pii';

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
      passwordHash:await hashPassword('ZyntekCust!2026'),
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
      passwordHash:await hashPassword('ZyntekSell!2026'),
      emailVerifiedAt:new Date(),
      phoneVerifiedAt:new Date(),
    },
    update:{role:'seller'},
  });

  const existingProf=await db.sellerProfile.findUnique({where:{userId:seller.id}});
  const profId=existingProf?.id??randomUUID();
  const encSeller=encryptSellerProfileFields(profId,{
    gstin:'20AABCH1234F1Z8',
    pan:'AABCH1234F',
    registeredAddress:'Plot 42, Kokar Industrial Area, Ranchi, Jharkhand 834001',
  });
  await db.sellerProfile.upsert({
    where:{userId:seller.id},
    create:{
      id:profId,
      userId:seller.id,
      businessName:'Horizon E-Commerce Brands Pvt Ltd',
      gstin:encSeller.gstin??null,
      gstinHash:encSeller.gstinHash??null,
      pan:encSeller.pan??null,
      panHash:encSeller.panHash??null,
      businessType:'Private Limited',
      registeredAddress:encSeller.registeredAddress??null,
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
