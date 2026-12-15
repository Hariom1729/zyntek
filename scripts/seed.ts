import { hashPassword } from '@backend/db/crypto';
import {db} from '@backend/db/db';
import {PRODUCT_GALLERY_MEDIA,PRODUCT_MEDIA_KEYS,WAREHOUSE_MEDIA_KEYS} from '@shared/media-manifest';
import {EXTENDED_CATALOG_PRODUCTS} from '@shared/product-catalog-seed';
import {settings,services,faqs} from '@shared/seed-data';
import {DEFAULT_SITE_CONFIG} from '@shared/site-config-shared';
import {asDate,emptyLayout,indiaDate,iso,newPosition,standardAddons,type Layout} from '@shared/space-shared';
import {seedPhotography} from './seed-photography';

const productMedia=(slug:string)=>(PRODUCT_GALLERY_MEDIA[slug]??[]).map(item=>item.mediaKey);
const productImages=(slug:string)=>(PRODUCT_GALLERY_MEDIA[slug]??[]).map(({url,alt,label})=>({url,alt,label}));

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
    media:productMedia('corrugated-shipping-cartons-50'),
    images:productImages('corrugated-shipping-cartons-50'),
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
    media:productMedia('thermal-shipping-labels-4x6'),
    images:productImages('thermal-shipping-labels-4x6'),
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
    media:productMedia('tamper-evident-courier-bags-200'),
    images:productImages('tamper-evident-courier-bags-200'),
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
    media:productMedia('wireless-warehouse-barcode-scanner'),
    images:productImages('wireless-warehouse-barcode-scanner'),
    variants:[],
  },
  ...EXTENDED_CATALOG_PRODUCTS.map(({photoTheme:_theme,packBadge:_badge,dimensionSpec:_dim,...product})=>({
    ...product,
    thumbnailMedia:PRODUCT_MEDIA_KEYS[product.key],
    media:productMedia(product.key),
    images:productImages(product.key),
  })),
];

async function seed() {
  const seedEntry=(kind:string,key:string,data:object)=>db.entry.upsert({where:{kind_key:{kind,key}},update:{},create:{kind,key,data}});
  await seedEntry('settings','website',settings);
  await seedEntry('settings','site_config',DEFAULT_SITE_CONFIG as unknown as object);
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
    const dataObj=entry.data&&typeof entry.data==='object'&&!Array.isArray(entry.data)?(entry.data as Record<string,unknown>):{};
    const currentThumb=dataObj.thumbnailMedia;
    const currentMedia=Array.isArray(dataObj.media)?dataObj.media:[];
    const currentImages=Array.isArray(dataObj.images)?dataObj.images:[];
    const isSeedManaged=!currentThumb||(typeof currentThumb==='string'&&(currentThumb.startsWith('stock-')||currentThumb.startsWith('unique-product-')));
    if(isSeedManaged&&(currentThumb!==product.thumbnailMedia||currentMedia.length<product.media.length||currentImages.length<product.images.length)) {
      await db.entry.update({
        where:{kind_key:{kind:'product',key:product.key}},
        data:{
          data:{
            ...dataObj,
            thumbnailMedia:product.thumbnailMedia,
            media:product.media,
            images:product.images,
          },
        },
      });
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
  const layoutCount=await db.warehouseLayout.count();
  if(layoutCount===0) {
    const warehouse='ranchi-layout-preview';
    const fixed=(increment:number)=>iso(new Date(asDate(indiaDate()).getTime()+increment*86400_000));
    await db.$transaction(async client=>{
      await client.entry.upsert({
        where:{kind_key:{kind:'warehouse',key:warehouse}},
        update:{},
        create:{
          kind:'warehouse',
          key:warehouse,
          data:{
            title:'Ranchi Fulfillment Hub',
            description:'Explore our mapped Ranchi fulfillment floor plan with pallet, bin and shelf positions, live availability, and instant Razorpay checkout.',
            open:true,
            published:true,
            previewOnly:false,
            address:'Plot 14, Kokar Industrial Area, Ranchi, Jharkhand 834001',
            terms:'Standard ZYNTEK storage agreement applies. Refundable security deposit and GST breakdown are shown before checkout.',
            restrictions:'Packaged non-hazardous e-commerce inventory only.',
            arrival:'Bring your digital QR Gate Pass and booking confirmation to Gate 1.',
            contact:'zyntekranchi@gmail.com',
            openingHours:'09:00–16:00',
            minDays:1,
            maxDays:180,
            dailyArrivals:8,
            depositPercent:30,
            tax:18,
            galleryMedia:['unique-warehouse-ranchi-hub'],
            addons:[...standardAddons],
          },
        },
      });
      const layout:Layout={...emptyLayout,width:910,height:570,units:[],areas:[
        {id:'north-zone',kind:'zone',label:'Zone A · Pallet storage',color:'#dde2fd',x:22,y:24,w:522,h:224,rotation:0},
        {id:'east-zone',kind:'zone',label:'Zone B · Small inventory',color:'#d9ebe6',x:568,y:24,w:319,h:224,rotation:0},
        {id:'aisle',kind:'aisle',label:'Main handling aisle',color:'#f0f0f4',x:22,y:265,w:865,h:62,rotation:0},
        {id:'south-zone',kind:'zone',label:'Zone C · Shelf storage',color:'#e7e3fa',x:22,y:344,w:522,h:197,rotation:0},
        {id:'loading',kind:'loading',label:'Loading / unloading',color:'#f4e7d4',x:568,y:344,w:319,h:96,rotation:0},
        {id:'entrance',kind:'entrance',label:'Warehouse entrance',color:'#dcdef8',x:568,y:458,w:193,h:83,rotation:0},
        {id:'emergency',kind:'emergency',label:'Emergency exit',color:'#f4d9dd',x:776,y:458,w:111,h:83,rotation:0},
      ]};
      for(let i=0;i<24;i++){
        const unit=newPosition('A-'+String(i+1).padStart(2,'0'),47+i%8*61,72+Math.floor(i/8)*55,'pallet');
        layout.units.push({...unit,zone:'Zone A',daily:95,monthly:2050,capacity:12,width:4,length:4.5,height:5,features:['Ground level access','Pallet handling'],state:i===10?'maintenance':i===11?'reserved':'open'});
      }
      for(let i=0;i<15;i++){
        const unit=newPosition('B-'+String(i+1).padStart(2,'0'),587+i%5*58,72+Math.floor(i/5)*55,'bin');
        layout.units.push({...unit,zone:'Zone B',daily:30,monthly:650,capacity:6,width:2.5,length:3,height:3,weight:80,features:['Small items'],state:i===9?'unavailable':'open'});
      }
      for(let i=0;i<16;i++){
        const unit=newPosition('C-'+String(i+1).padStart(2,'0'),47+i%8*61,390+Math.floor(i/8)*55,'shelf');
        layout.units.push({...unit,zone:'Zone C',daily:55,monthly:1150,capacity:8,width:3,length:4,height:4,weight:160,features:['Shelving'],state:i===7?'maintenance':'open'});
      }
      await client.warehouseLayout.create({data:{warehouse,draft:layout,published:layout,version:1,revision:1}});
      await client.warehouseLayoutVersion.create({data:{warehouse,version:1,design:layout,actorId:'seed'}});
      await client.storagePosition.createMany({data:layout.units.map(unit=>({warehouse,code:unit.code,details:unit}))});
      for(let i=1;i<=35;i++) {
        await client.entry.upsert({
          where:{kind_key:{kind:'slot',key:'preview-receiving-'+i}},
          update:{},
          create:{kind:'slot',key:'preview-receiving-'+i,data:{title:'Receiving appointment',facility:warehouse,date:fixed(i),time:'10:30',capacity:8,published:true}},
        });
      }
    },{timeout:60000});
  }
  const {ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    if(ADMIN_PASSWORD.length<12||Buffer.byteLength(ADMIN_PASSWORD)>128) throw Error('ADMIN_PASSWORD must be at least 12 characters and no more than 128 bytes.');
    const existing=await db.user.findUnique({where:{email:ADMIN_EMAIL.trim().toLowerCase()}});
    if(existing && existing.role!=='super-admin') throw Error('Admin email already belongs to another account.');
    if(!existing) await db.user.create({data:{email:ADMIN_EMAIL.trim().toLowerCase(),passwordHash:await hashPassword(ADMIN_PASSWORD),name:'ZYNTEK Owner',role:'super-admin'}});
  }
}
seed().finally(()=>db.$disconnect());
