import {expect,type Page} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {db,save} from '@backend/db/db';
import {asDate,emptyLayout,indiaDate,iso,newPosition,type Layout} from '@shared/space-shared';

try{process.loadEnvFile?.('.env');}catch{}

export type ErrorTracker={
  errors:string[];
  assertNoErrors:(context?:string)=>void;
};

export function attachStrictErrorListeners(
  page:Page,
  opts?:{
    allowConsolePatterns?:RegExp[];
    allowPageErrorPatterns?:RegExp[];
    allowStatus500Patterns?:RegExp[];
  },
):ErrorTracker {
  const errors:string[]=[];
  page.on('pageerror',err=>{
    const msg=err.message||String(err);
    if(opts?.allowPageErrorPatterns?.some(rx=>rx.test(msg)))return;
    errors.push(`pageerror: ${msg}`);
  });
  page.on('console',msg=>{
    const text=msg.text();
    const isHydration=/hydration|did not match|Text content does not match|There was an error while hydrating/i.test(text);
    if(msg.type()==='error'||isHydration){
      if(opts?.allowConsolePatterns?.some(rx=>rx.test(text)))return;
      // Headless Chromium may emit resource network error messages ONLY when test routes deliberately abort third-party scripts
      errors.push(`console.${msg.type()}: ${text}`);
    }
  });
  page.on('response',res=>{
    if(res.status()>=500){
      const url=res.url();
      if(opts?.allowStatus500Patterns?.some(rx=>rx.test(url)))return;
      errors.push(`HTTP ${res.status()} on ${url}`);
    }
  });

  return {
    errors,
    assertNoErrors(context=''){
      expect(errors,context?`Unexpected errors during ${context}`:'Unexpected page/console/500 errors').toEqual([]);
    },
  };
}

export async function waitForAppReady(page:Page) {
  await page.waitForFunction(
    ()=>!document.querySelector('[hidden][id^="S:"]')&&!document.querySelector('main[aria-busy="true"]'),
    null,
    {timeout:15_000},
  );
}

export async function gotoReady(page:Page,url:string) {
  const res=await page.goto(url,{waitUntil:'load'});
  await waitForAppReady(page);
  return res;
}

export async function assertZeroHorizontalOverflow(page:Page,context='') {
  const metrics=await page.evaluate(()=>({
    scrollWidth:document.documentElement.scrollWidth,
    innerWidth:window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow detected ${context?`on ${context} `:''}(scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth+1);
}

export async function assertVisibleImagesHealthy(page:Page,context='') {
  // Scroll down in viewport steps with paint yields so below-the-fold lazy images decode cleanly
  await page.evaluate(async()=>{
    const imgs=Array.from(document.querySelectorAll('img'));
    const maxY=Math.max(document.documentElement.scrollHeight,document.body.scrollHeight);
    const step=Math.max(360,Math.floor(window.innerHeight*0.75));
    for(let y=0;y<=maxY;y+=step){
      window.scrollTo({top:y,behavior:'instant'});
      await new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,90)));
    }
    for(const img of imgs){
      const style=getComputedStyle(img);
      const rect=img.getBoundingClientRect();
      if(style.display==='none'||style.visibility==='hidden'||rect.width<=0||rect.height<=0)continue;
      if(img.closest('[aria-hidden="true"]'))continue;
      if(!img.complete){
        img.scrollIntoView({block:'center',behavior:'instant'});
        await new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,90)));
      }
    }
    const deadline=Date.now()+5000;
    while(Date.now()<deadline){
      const pending=imgs.some(img=>{
        const style=getComputedStyle(img);
        const rect=img.getBoundingClientRect();
        if(style.display==='none'||style.visibility==='hidden'||rect.width<=0||rect.height<=0)return false;
        if(img.closest('[aria-hidden="true"]'))return false;
        return !img.complete;
      });
      if(!pending)break;
      await new Promise<void>(r=>setTimeout(r,100));
    }
    window.scrollTo({top:0,behavior:'instant'});
  });

  const results=await page.evaluate(()=>{
    const imgs=Array.from(document.querySelectorAll('img'));
    const bad:Array<{src:string;reason:string}>=[];
    let checked=0;
    for(const img of imgs){
      const style=getComputedStyle(img);
      const rect=img.getBoundingClientRect();
      if(style.display==='none'||style.visibility==='hidden'||rect.width<=0||rect.height<=0)continue;
      if(img.closest('[aria-hidden="true"]'))continue;
      checked++;
      if(!img.complete||img.naturalWidth<=0){
        bad.push({src:img.getAttribute('src')||'(no src)',reason:`complete=${img.complete}, naturalWidth=${img.naturalWidth}`});
        continue;
      }
      if(style.filter!=='none'){
        bad.push({src:img.getAttribute('src')||'',reason:`unexpected filter=${style.filter}`});
      }
      if(style.opacity!=='1'){
        // Allow offscreen CurtainImage reveal only if it isn't yet scrolled into view; visible ones inside viewport should be opacity 1 or transitioning
        const inView=rect.top<window.innerHeight&&rect.bottom>0;
        if(inView&&Number(style.opacity)<0.85){
          bad.push({src:img.getAttribute('src')||'',reason:`low in-viewport opacity=${style.opacity}`});
        }
      }
    }
    return {checked,bad};
  });
  expect(results.bad,`Broken or CSS-filtered images ${context?`on ${context}`:''}: ${JSON.stringify(results.bad)}`).toEqual([]);
}

export async function readLocalOwnerCredentials():Promise<{email:string;password:string}> {
  const raw=readFileSync(join(process.cwd(),'data','local-owner.txt'),'utf8');
  const email=raw.match(/^Email:\s*(.+)$/m)?.[1]?.trim()??'';
  const password=raw.match(/^Password:\s*(.+)$/m)?.[1]?.trim()??'';
  if(!email||!password)throw new Error('Could not read owner credentials from data/local-owner.txt');
  return {email,password};
}

export type SeededE2EFacility={
  warehouseKey:string;
  slotKey:string;
  start:string;
  end:string;
};

export async function createE2EBookedFacility(tag:string):Promise<SeededE2EFacility> {
  const warehouseKey=`e2e-wh-${tag}`.toLowerCase();
  const slotKey=`e2e-slot-${tag}`.toLowerCase();
  const startDate=iso(new Date(asDate(indiaDate()).getTime()+2*86400_000));
  const endDate=iso(new Date(asDate(indiaDate()).getTime()+5*86400_000));

  await save(db,'warehouse',warehouseKey,{
    title:`E2E Fulfillment Hub ${tag}`,
    description:'Temporary non-preview warehouse for Playwright checkout verification.',
    open:true,
    published:true,
    previewOnly:false,
    address:'E2E Logistics Park, Sector 4, Bengaluru 560048',
    terms:'Standard 3PL terms apply.',
    restrictions:'No hazardous materials.',
    arrival:'Report at Gate 1 with booking confirmation.',
    contact:'ops@zyntek.in',
    openingHours:'08:00–20:00',
    minDays:1,
    maxDays:180,
    dailyArrivals:20,
    depositPercent:30,
    tax:18,
    handling:150,
    galleryMedia:['unique-warehouse-ranchi-hub'],
    addons:[{key:'wrap',title:'Shrink Wrapping',price:120}],
  });

  await save(db,'slot',slotKey,{
    facility:warehouseKey,
    date:startDate,
    time:'10:00',
    capacity:10,
    published:true,
  });

  const layout:Layout={
    ...emptyLayout,
    width:720,
    height:420,
    areas:[
      {id:'zone-a',kind:'zone',label:'Zone A · Pallet bays',color:'#dde2fd',x:20,y:20,w:680,h:280,rotation:0},
      {id:'loading',kind:'loading',label:'Dock 1',color:'#f4e7d4',x:20,y:320,w:680,h:80,rotation:0},
    ],
    units:[
      {...newPosition('A-01',60,70,'pallet'),zone:'Zone A',daily:150,monthly:3200,capacity:10,width:4,length:4,height:5,features:['Ground level'],state:'open'},
      {...newPosition('A-02',180,70,'pallet'),zone:'Zone A',daily:150,monthly:3200,capacity:10,width:4,length:4,height:5,features:['Ground level'],state:'open'},
      {...newPosition('A-03',300,70,'pallet'),zone:'Zone A',daily:150,monthly:3200,capacity:10,width:4,length:4,height:5,features:['Ground level'],state:'open'},
      {...newPosition('A-04',420,70,'pallet'),zone:'Zone A',daily:150,monthly:3200,capacity:10,width:4,length:4,height:5,features:['Ground level'],state:'open'},
    ],
  };

  await db.warehouseLayout.upsert({
    where:{warehouse:warehouseKey},
    create:{warehouse:warehouseKey,draft:layout,published:layout,version:1,revision:1},
    update:{draft:layout,published:layout,version:1,revision:1},
  });
  await db.storagePosition.deleteMany({where:{warehouse:warehouseKey}});
  await db.storagePosition.createMany({
    data:layout.units.map(unit=>({warehouse:warehouseKey,code:unit.code,details:unit})),
  });

  return {warehouseKey,slotKey,start:startDate,end:endDate};
}

export async function resetE2ERateLimits() {
  await db.rateLimit.deleteMany({}).catch(()=>{});
}

export async function cleanupE2EData(opts:{warehouseKey?:string;emails?:string[];ownerIds?:string[]}={}) {
  await resetE2ERateLimits();
  if(opts.warehouseKey){
    const whBookings=await db.entry.findMany({where:{kind:'booking'},select:{key:true,data:true}});
    const bookingKeys=whBookings
      .filter(row=>(row.data as Record<string,unknown>)?.facility===opts.warehouseKey)
      .map(row=>row.key);
    await db.bookingQrRef.deleteMany({where:{warehouse:opts.warehouseKey}}).catch(()=>{});
    await db.storageAllocation.deleteMany({where:{warehouse:opts.warehouseKey}}).catch(()=>{});
    await db.warehouseSpaceHold.deleteMany({where:{warehouse:opts.warehouseKey}}).catch(()=>{});
    await db.storagePosition.deleteMany({where:{warehouse:opts.warehouseKey}}).catch(()=>{});
    await db.warehouseLayoutVersion.deleteMany({where:{warehouse:opts.warehouseKey}}).catch(()=>{});
    await db.warehouseLayout.deleteMany({where:{warehouse:opts.warehouseKey}}).catch(()=>{});
    await db.opsTask.deleteMany({where:{facility:opts.warehouseKey}}).catch(()=>{});
    if(bookingKeys.length){
      await db.entry.deleteMany({where:{kind:'booking',key:{in:bookingKeys}}}).catch(()=>{});
    }
    const entries=await db.entry.findMany({where:{kind:{in:['warehouse','slot','audit','notification','payment','provider-order']}},select:{id:true,key:true,kind:true,data:true}});
    const staleIds=entries
      .filter(e=>{
        const d=e.data as Record<string,unknown>;
        return e.key===opts.warehouseKey
          ||d?.facility===opts.warehouseKey
          ||d?.reference===opts.warehouseKey
          ||(typeof d?.reference==='string'&&bookingKeys.includes(d.reference))
          ||bookingKeys.includes(String(d?.reference??''));
      })
      .map(e=>e.id);
    if(staleIds.length){
      await db.entry.deleteMany({where:{id:{in:staleIds}}}).catch(()=>{});
    }
  }
  const userIds=new Set<string>(opts.ownerIds??[]);
  if(opts.emails?.length){
    const users=await db.user.findMany({where:{email:{in:opts.emails.map(e=>e.toLowerCase())}},select:{id:true}});
    users.forEach(u=>userIds.add(u.id));
  }
  const ids=[...userIds];
  if(ids.length){
    await db.workspaceMember.deleteMany({where:{userId:{in:ids}}}).catch(()=>{});
    await db.workspace.deleteMany({where:{createdByUserId:{in:ids}}}).catch(()=>{});
    await db.sellerProfile.deleteMany({where:{userId:{in:ids}}}).catch(()=>{});
    await db.crmCustomer.deleteMany({where:{userId:{in:ids}}}).catch(()=>{});
    await db.storageAllocation.deleteMany({where:{ownerId:{in:ids}}}).catch(()=>{});
    await db.warehouseSpaceHold.deleteMany({where:{ownerId:{in:ids}}}).catch(()=>{});
    await db.entry.deleteMany({where:{ownerId:{in:ids}}}).catch(()=>{});
    await db.session.deleteMany({where:{userId:{in:ids}}}).catch(()=>{});
    await db.user.deleteMany({where:{id:{in:ids}}}).catch(()=>{});
  }
}

export async function registerViaApiInBrowser(page:Page,opts:{role?:'customer'|'seller';tag:string}) {
  const email=`e2e-${opts.tag}-${randomBytes(4).toString('hex')}@example.invalid`;
  const password=randomBytes(16).toString('hex');
  const accountType=opts.role==='seller'?'seller':'customer';
  const result=await page.evaluate(async payload=>{
    const res=await fetch('/api/register',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),
    });
    const json=await res.json().catch(()=>null);
    return {ok:res.ok,status:res.status,json};
  },{
    name:`E2E ${accountType} ${opts.tag}`,
    email,
    password,
    accountType,
    ...(accountType==='seller'?{businessName:`E2E Seller ${opts.tag}`}:{}),
  });
  expect(result.ok,`Registration failed (${result.status}): ${JSON.stringify(result.json)}`).toBe(true);
  const user=await db.user.findUnique({where:{email},select:{id:true,role:true,email:true}});
  return {email,password,userId:user!.id,role:user!.role};
}
