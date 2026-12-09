import { hash } from 'bcryptjs';
import {db} from '../lib/db';
import {PRODUCT_MEDIA_KEYS,WAREHOUSE_MEDIA_KEYS} from '../lib/media-manifest';
import {settings,services,faqs} from '../lib/seed-data';
import {seedPhotography} from './seed-photography';

const sampleProducts=[
  {
    key:'corrugated-shipping-cartons-50',
    title:'3-Ply Corrugated Shipping Cartons (50 Pack)',
    category:'Packaging Supplies',
    sku:'ZYN-BOX-301',
    priceType:'fixed',
    price:1499,
    stock:120,
    minimum:1,
    tax:18,
    checkout:true,
    quotes:true,
    featured:true,
    published:true,
    sort:1,
    description:'Crush-resistant 3-ply kraft shipping cartons sized for Amazon Easy Ship, Flipkart, and Meesho parcel dispatches.',
    specifications:'Dimensions: 30 x 22 x 15 cm · 180 GSM Kraft Liner · 50 Flat-Packed Cartons per Bundle',
    benefits:['Edge-crush tested for automated conveyor sorting','Fast fold-and-seal flaps save packing station time','Clean natural kraft surface accepts barcode labels securely'],
    thumbnailMedia:PRODUCT_MEDIA_KEYS['corrugated-shipping-cartons-50'],
    media:[PRODUCT_MEDIA_KEYS['corrugated-shipping-cartons-50']],
    variants:[
      {key:'medium-50',title:'Medium (30×22×15 cm) · 50 Pack',sku:'ZYN-BOX-301M',stock:120,price:1499},
      {key:'large-50',title:'Large (42×30×22 cm) · 50 Pack',sku:'ZYN-BOX-301L',stock:85,price:2299},
    ],
  },
  {
    key:'thermal-shipping-labels-4x6',
    title:'Thermal 4×6 Shipping Label Roll (1,000 Labels)',
    category:'Labels & Barcodes',
    sku:'ZYN-LBL-406',
    priceType:'fixed',
    price:649,
    stock:240,
    minimum:1,
    tax:18,
    checkout:true,
    quotes:true,
    featured:true,
    published:true,
    sort:2,
    description:'Direct thermal smudge-proof 100×150 mm shipping and AWB labels compatible with Zebra, TSC, and Rugtek printers.',
    specifications:'Size: 4 × 6 inch (100×150 mm) · Direct Thermal · Permanent Freezer-Grade Adhesive · No Ribbon Required',
    benefits:['Crisp dark barcode print for instant hub scanning','Perforated tear lines prevent roll jamming during festive surges'],
    thumbnailMedia:PRODUCT_MEDIA_KEYS['thermal-shipping-labels-4x6'],
    media:[PRODUCT_MEDIA_KEYS['thermal-shipping-labels-4x6']],
    variants:[
      {key:'roll-1000',title:'1,000 Labels (1 Fanfold Pack)',sku:'ZYN-LBL-406-1K',stock:240,price:649},
      {key:'roll-4000',title:'4,000 Labels (4 Packs)',sku:'ZYN-LBL-406-4K',stock:90,price:2399},
    ],
  },
  {
    key:'tamper-evident-courier-bags-200',
    title:'Tamper-Evident POD Courier Polybags (200 Pack)',
    category:'Mailer Bags',
    sku:'ZYN-BAG-200',
    priceType:'fixed',
    price:899,
    stock:180,
    minimum:1,
    tax:18,
    checkout:true,
    quotes:true,
    featured:true,
    published:true,
    sort:3,
    description:'55-micron water-resistant mailer bags with integrated transparent POD pouch and void-seal strip.',
    specifications:'25 × 35 cm usable area + 4 cm flap · Integrated invoice jacket · Tear & moisture resistant',
    benefits:['Eliminates stray document loss during carrier handoffs','Permanent hot-melt glue strip shows tampering clearly'],
    thumbnailMedia:PRODUCT_MEDIA_KEYS['tamper-evident-courier-bags-200'],
    media:[PRODUCT_MEDIA_KEYS['tamper-evident-courier-bags-200']],
    variants:[],
  },
  {
    key:'wireless-warehouse-barcode-scanner',
    title:'2D Wireless Warehouse Barcode Scanner',
    category:'Warehouse Hardware',
    sku:'ZYN-SCN-210',
    priceType:'fixed',
    price:3499,
    salePrice:2999,
    stock:32,
    minimum:1,
    tax:18,
    checkout:true,
    quotes:true,
    featured:true,
    published:true,
    sort:4,
    description:'Fast 1D/2D QR & FNSKU wireless handheld scanner with USB dongle and 16-hour shift battery life.',
    specifications:'Reads 1D/2D/QR & Screen Barcodes · 2.4GHz Wireless + USB-C · 2,000 mAh Battery · Drop-tested 1.5m',
    benefits:['Scans damaged or curved parcel labels cleanly','Works immediately with ZYNTEK QR Check-In Desk & ASN portal'],
    thumbnailMedia:PRODUCT_MEDIA_KEYS['wireless-warehouse-barcode-scanner'],
    media:[PRODUCT_MEDIA_KEYS['wireless-warehouse-barcode-scanner']],
    variants:[],
  },
];

async function seed() {
  const seedEntry=(kind:string,key:string,data:object)=>db.entry.upsert({where:{kind_key:{kind,key}},update:{},create:{kind,key,data}});
  await seedEntry('settings','website',settings);
  await seedEntry('chatbot','settings',{name:'Zeni',welcome:'Hello, I’m Zeni from ZYNTEK. How can I help?',suggestions:['What services do you offer?','How do I book storage?','Connect me with the team'],voice:true,knowledge:[],retentionDays:30});
  await seedPhotography();
  await Promise.all(services.map(async service=>{
    const entry=await seedEntry('service',service.key,service);
    const currentFallback=entry.data&&typeof entry.data==='object'&&!Array.isArray(entry.data)?(entry.data as Record<string,unknown>).fallbackMedia:undefined;
    if(!currentFallback||(typeof currentFallback==='string'&&(currentFallback.startsWith('stock-')||currentFallback.startsWith('unique-service-'))&&currentFallback!==service.fallbackMedia)) {
      await db.$executeRaw`UPDATE "Entry"
        SET data=jsonb_set(data,'{fallbackMedia}',to_jsonb(${service.fallbackMedia}::text))
        WHERE kind='service' AND key=${service.key}`;
    }
  }));
  await Promise.all(faqs.map(([title,answer],index)=>seedEntry('faq',String(index),{title,answer,sort:index,published:true})));
  await Promise.all(sampleProducts.map(async product=>{
    const entry=await seedEntry('product',product.key,product);
    const currentThumb=entry.data&&typeof entry.data==='object'&&!Array.isArray(entry.data)?(entry.data as Record<string,unknown>).thumbnailMedia:undefined;
    if(!currentThumb||(typeof currentThumb==='string'&&(currentThumb.startsWith('stock-')||currentThumb.startsWith('unique-product-'))&&currentThumb!==product.thumbnailMedia)) {
      await db.$executeRaw`UPDATE "Entry"
        SET data=jsonb_set(jsonb_set(data,'{thumbnailMedia}',to_jsonb(${product.thumbnailMedia}::text)),'{media}',jsonb_build_array(${product.thumbnailMedia}::text))
        WHERE kind='product' AND key=${product.key}`;
    }
  }));
  await Promise.all(Object.entries(WAREHOUSE_MEDIA_KEYS).map(async([warehouseKey,mediaKey])=>{
    const existingWarehouse=await db.entry.findUnique({where:{kind_key:{kind:'warehouse',key:warehouseKey}}});
    if(!existingWarehouse||!existingWarehouse.data||typeof existingWarehouse.data!=='object'||Array.isArray(existingWarehouse.data))return;
    const gallery=(existingWarehouse.data as Record<string,unknown>).galleryMedia;
    if(!Array.isArray(gallery)||gallery.length===0) {
      await db.$executeRaw`UPDATE "Entry"
        SET data=jsonb_set(data,'{galleryMedia}',jsonb_build_array(${mediaKey}::text))
        WHERE kind='warehouse' AND key=${warehouseKey}`;
    }
  }));
  const {ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    if(ADMIN_PASSWORD.length<12||Buffer.byteLength(ADMIN_PASSWORD)>72) throw Error('ADMIN_PASSWORD must be at least 12 characters and no more than 72 bytes.');
    const existing=await db.user.findUnique({where:{email:ADMIN_EMAIL.trim().toLowerCase()}});
    if(existing && existing.role!=='super-admin') throw Error('Admin email already belongs to another account.');
    if(!existing) await db.user.create({data:{email:ADMIN_EMAIL.trim().toLowerCase(),passwordHash:await hash(ADMIN_PASSWORD,12),name:'ZYNTEK Owner',role:'super-admin'}});
  }
}
seed().finally(()=>db.$disconnect());
