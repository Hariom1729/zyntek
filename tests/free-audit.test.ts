import assert from 'node:assert/strict';
import {randomInt} from 'node:crypto';
import {after,test} from 'node:test';
import {blindIndex} from '@backend/db/crypto';
import {db} from '@backend/db/db';
import {freeAuditSubmissionSchema,normalizeAuditIndianPhone} from '@shared/free-audit-shared';
import {submitFreeAuditLead} from '@backend/admin/crm';

const base=process.env.TEST_APP_URL??'http://127.0.0.1:3000';
const createdRefs:string[]=[];
const createdPhones:string[]=[];

function freshPhone10():string {
  const p=`9${String(randomInt(100000000,999999999))}`;
  createdPhones.push(`+91${p}`);
  return p;
}

after(async()=>{
  if(createdRefs.length) {
    await db.crmLead.deleteMany({where:{reference:{in:createdRefs}}});
    await db.entry.deleteMany({where:{kind:'lead',key:{in:createdRefs}}});
    for(const r of createdRefs) {
      await db.entry.deleteMany({where:{kind:'notification',data:{path:['reference'],equals:r}}});
    }
  }
  if(createdPhones.length) {
    const phoneHashes=createdPhones.map(p=>blindIndex(p,'phone')).filter((v):v is string=>Boolean(v));
    const custs=await db.crmCustomer.findMany({where:{OR:[{phoneHash:{in:phoneHashes}},{phone:{in:createdPhones}}]},select:{id:true}});
    const ids=custs.map(c=>c.id);
    if(ids.length) {
      await db.customerActivity.deleteMany({where:{customerId:{in:ids}}});
      await db.crmLead.deleteMany({where:{customerId:{in:ids}}});
      await db.crmCustomer.deleteMany({where:{id:{in:ids}}});
    }
  }
  await db.rateLimit.deleteMany();
  await db.$disconnect();
});

test('free audit shared validator normalizes Indian +91 numbers and rejects invalid payloads',()=>{
  assert.equal(normalizeAuditIndianPhone('9876543210'),'+919876543210');
  assert.equal(normalizeAuditIndianPhone('+91 98765-43210'),'+919876543210');
  assert.equal(normalizeAuditIndianPhone('1234567890'),null);
  assert.equal(normalizeAuditIndianPhone('999'),null);

  const badPhone=freeAuditSubmissionSchema.safeParse({
    name:'Test Seller',
    phone:'12345',
    marketplaces:['Amazon'],
    language:'English',
  });
  assert.equal(badPhone.success,false);

  const noMarketplace=freeAuditSubmissionSchema.safeParse({
    name:'Test Seller',
    phone:'9876543210',
    marketplaces:[],
    language:'हिन्दी',
  });
  assert.equal(noMarketplace.success,false);
});

test('submitFreeAuditLead persists valid CRM records and silently drops honeypot bots',async()=>{
  // 1. Honeypot spam submission must silently return filtered:true and create 0 DB rows
  const spamPhone=freshPhone10();
  const spamRes=await submitFreeAuditLead({
    name:'Spam Bot',
    phone:spamPhone,
    marketplaces:['Amazon'],
    language:'English',
    website_url:'https://spam-link.example',
  },{ip:'198.51.100.77'});
  assert.equal(spamRes.ok,true);
  assert.equal(spamRes.filtered,true);
  const spamCust=await db.crmCustomer.findFirst({where:{OR:[{phoneHash:blindIndex(`+91${spamPhone}`,'phone')!},{phone:`+91${spamPhone}`}]}});
  assert.equal(spamCust,null,'honeypot submission must not create CrmCustomer');

  // 2. Valid submission persists CrmCustomer, CrmLead, Entry(kind=lead, source=FREE_AUDIT)
  const phone=freshPhone10();
  const valid=await submitFreeAuditLead({
    name:'Meera Kulkarni',
    phone,
    email:`meera.${phone.slice(-4)}@example.invalid`,
    marketplaces:['Amazon','Blinkit','Zepto'],
    language:'मराठी',
    auditType:'Quick Commerce Readiness Audit',
    pageUrl:'/quick-commerce',
  },{ip:'198.51.100.78'});
  assert.equal(valid.ok,true);
  assert.equal(valid.filtered,false);
  assert.ok(valid.reference.startsWith('ZAU-'));
  createdRefs.push(valid.reference);

  const crmLead=await db.crmLead.findUnique({where:{reference:valid.reference}});
  assert.ok(crmLead,'CrmLead must be created');
  assert.equal(crmLead!.language,'मराठी');
  assert.equal(crmLead!.trafficSource,'FREE_AUDIT');

  const entry=await db.entry.findUnique({where:{kind_key:{kind:'lead',key:valid.reference}}});
  assert.ok(entry,'Entry lead must be created for /admin visibility');
  const data=entry!.data as Record<string,unknown>;
  assert.equal(data.source,'FREE_AUDIT');
  assert.equal(data.language,'मराठी');
  assert.deepEqual(data.marketplaces,['Amazon','Blinkit','Zepto']);
});

test('POST /api/public/free-audit HTTP endpoint validates 400 errors, filters honeypot, and persists 201 leads',async()=>{
  const ip=`198.51.108.${randomInt(20,240)}`;

  // Invalid phone returns 400
  const badRes=await fetch(`${base}/api/public/free-audit`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':ip},
    body:JSON.stringify({
      name:'Bad Phone',
      phone:'11111',
      marketplaces:['Flipkart'],
      language:'English',
    }),
  });
  assert.equal(badRes.status,400);

  // Honeypot returns 200 silently
  const botPhone=freshPhone10();
  const botRes=await fetch(`${base}/api/public/free-audit`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':ip},
    body:JSON.stringify({
      name:'Bot User',
      phone:botPhone,
      marketplaces:['Amazon'],
      language:'English',
      website_url:'http://evil-bot.example',
    }),
  });
  assert.equal(botRes.status,200);
  const botJson=await botRes.json();
  assert.equal(botJson.filtered,true);
  assert.equal(await db.crmCustomer.findFirst({where:{OR:[{phoneHash:blindIndex(`+91${botPhone}`,'phone')!},{phone:`+91${botPhone}`}]}}),null);

  // Valid lead returns 201 and saves to PostgreSQL
  const goodPhone=freshPhone10();
  const okRes=await fetch(`${base}/api/public/free-audit`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':ip},
    body:JSON.stringify({
      name:'Karthik Iyer',
      phone:goodPhone,
      marketplaces:['Amazon','Flipkart','Swiggy Instamart'],
      language:'தமிழ்',
      auditType:'Fee & Settlement Reconciliation Audit',
      pageUrl:'/reconciliation',
    }),
  });
  assert.equal(okRes.status,201,await okRes.clone().text());
  const okJson=await okRes.json();
  assert.equal(okJson.ok,true);
  assert.equal(okJson.language,'தமிழ்');
  createdRefs.push(okJson.reference);

  const savedLead=await db.entry.findUnique({where:{kind_key:{kind:'lead',key:okJson.reference}}});
  assert.ok(savedLead);
  assert.equal((savedLead!.data as Record<string,unknown>).source,'FREE_AUDIT');
});
