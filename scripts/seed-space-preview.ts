import {db,save,transaction} from '@backend/db/db';
import {asDate,indiaDate,iso,newPosition,emptyLayout,standardAddons,type Layout} from '@shared/space-shared';

async function preview() {
  if(process.env.ALLOW_REMOTE_PREVIEW!=='1'&&!/^postgresql:\/\/zyntek:zyntek-local@127\.0\.0\.1:54329\/zyntek$/.test(process.env.DATABASE_URL??''))
    throw Error('Use this seed only with the local preview database.');
  const warehouse='ranchi-layout-preview';
  const fixed=(increment:number)=>iso(new Date(asDate(indiaDate()).getTime()+increment*86400_000));
  await db.$transaction(async client=>{
    const existing=await client.warehouseLayout.findUnique({where:{warehouse}});
    if(existing)return;
    await save(client,'warehouse',warehouse,{
      title:'Ranchi Fulfillment Hub',description:'Explore our mapped Ranchi fulfillment floor plan with pallet, bin and shelf positions, live availability, and instant Razorpay checkout.',
      open:true,published:true,previewOnly:false,address:'Plot 14, Kokar Industrial Area, Ranchi, Jharkhand 834001',terms:'Standard ZYNTEK storage agreement applies. Refundable security deposit and GST breakdown are shown before checkout.',
      restrictions:'Packaged non-hazardous e-commerce inventory only.',arrival:'Bring your digital QR Gate Pass and booking confirmation to Gate 1.',contact:'zyntekranchi@gmail.com',openingHours:'09:00–16:00',
      minDays:1,maxDays:180,dailyArrivals:8,depositPercent:30,tax:18,
      galleryMedia:['unique-warehouse-ranchi-hub'],
      addons:[...standardAddons],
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
    await client.warehouseLayoutVersion.create({data:{warehouse,version:1,design:layout,actorId:'local-demo-seed'}});
    await client.storagePosition.createMany({data:layout.units.map(unit=>({warehouse,code:unit.code,details:unit}))});
    await client.storageAllocation.createMany({data:['A-04','A-05','A-13','A-14','B-03','B-07','C-02','C-03'].map(position=>({
      warehouse,position,start:asDate(fixed(0)),end:asDate(fixed(22)),kind:'booking',note:'Illustrative occupied position in the local preview.',
    }))});
    for(let i=1;i<=35;i++)await save(client,'slot','preview-receiving-'+i,{title:'Demo receiving appointment',facility:warehouse,date:fixed(i),time:'10:30',capacity:8,published:true});
  },{timeout:60000});
  console.log('Local warehouse map preview: /warehouse-booking/ranchi-layout-preview/map');
}
preview().finally(()=>db.$disconnect());
