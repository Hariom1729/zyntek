import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {blindIndex,hashRateLimitKey} from '@backend/db/crypto';
import {db} from '@backend/db/db';
import {isPopupExcludedPath} from '@shared/crm-shared';

const base=process.env.TEST_APP_URL??'http://localhost:3000';
const tag='crm-'+randomBytes(4).toString('hex');
const testIp='198.51.100.'+(Math.floor(Math.random()*250)+1);
const createdEmails=new Set<string>();
const createdCustomerIds=new Set<string>();
const createdLeadRefs=new Set<string>();
const createdVisitorKeys=new Set<string>();
const challengeLimits=new Set<string>();
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');

const api=(path:string,body?:unknown,cookie?:string)=>fetch(base+'/api/'+path,{
  method:body===undefined?'GET':'POST',
  headers:{origin:base,'x-forwarded-for':testIp,'Content-Type':'application/json',...(cookie?{cookie}:{})},
  body:body===undefined?undefined:JSON.stringify(body),
});

async function register(suffix:string,role='customer') {
  const email=tag+'-'+suffix+'@example.invalid';
  createdEmails.add(email);
  const res=await api('register',{name:suffix,email,password:randomBytes(18).toString('hex')});
  assert.equal(res.status,200,await res.clone().text());
  const user=await db.user.update({where:{email},data:{role}});
  return {...user,cookie:res.headers.get('set-cookie')!.split(';')[0]};
}

async function getChallenge() {
  const response=await api('crm/popup-config');
  assert.equal(response.status,200);
  const cookie=response.headers.getSetCookie().find(value=>value.startsWith('zyntek_enquiry_visitor='))?.split(';')[0]??'';
  assert.ok(cookie);
  createdVisitorKeys.add(digest(cookie.split('=')[1]));
  const {challenge}=await response.json();
  assert.equal(challenge.mode,'local');
  const numbers=challenge.prompt.match(/\d+/g).map(Number);
  challengeLimits.add(digest('crm-challenge:'+challenge.token.split('.')[1]));
  return {cookie,token:challenge.token,answer:String(numbers[0]+numbers[1])};
}

test('enquiry entry points exclude map, payment and confirmation pages',()=>{
  for(const path of [
    '/warehouse-booking/ranchi-layout-preview/map','/warehouses/ranchi/map','/warehouse-booking/checkout',
    '/warehouse-booking/confirmation/ZB123','/checkout','/payment','/cart','/account/bookings','/admin/customers',
  ])assert.equal(isPopupExcludedPath(path),true,path);
  assert.equal(isPopupExcludedPath('/warehouse-booking'),false);
});

test('customer lead popup, duplicate prevention, activity tracking and admin CRM dashboard',async t=>{
  const [admin,customerUser]=await Promise.all([register('admin','super-admin'),register('customer','customer')]);
  const visitorId=randomUUID();
  const leadEmail=tag+'-lead@example.invalid';
  const leadPhone='98'+Math.floor(10000000+Math.random()*89999999).toString();

  const recordKey={kind_key:{kind:'crm-settings',key:'popup'}};
  const originalSettings=await db.entry.findUnique({where:recordKey});
  const valid={
    name:'Rohan Verma',email:leadEmail,phone:'+91 '+leadPhone,city:'Ranchi',state:'Jharkhand',
    service:'Warehouse storage',privacyAccepted:true,marketingConsent:true,
  };
  try {
    assert.equal((await api('crm/settings',{},admin.cookie)).status,200);
    await t.test('public popup config hides admin notification targets and tracks visitor activity',async()=>{
      const res=await api('crm/popup-config');
      assert.equal(res.status,200);
      const data=await res.json();
      assert.equal(data.submitted,false);
      assert.equal(data.settings.adminNotificationEmail,undefined);
      assert.equal(data.settings.whatsappNotificationNumber,undefined);

      const act1=await api('crm/activity',{event:'popup_opened',visitorId,pageUrl:'/'});
      assert.equal(act1.status,200);
      const act2=await api('crm/activity',{event:'service_viewed',visitorId,pageUrl:'/services/warehouse-storage'});
      assert.equal(act2.status,200);
    });

    let customerId='';
    await t.test('popup submission validates input, creates all CRM records, sets cookie and links activity',async()=>{
      const bad=await api('crm/popup-submit',{name:'Test User',email:leadEmail,phone:leadPhone,service:'Warehouse storage',privacyAccepted:false});
      assert.equal(bad.status,422);

      const honeypot=await api('crm/popup-submit',{name:'Spam Bot',email:leadEmail,phone:leadPhone,service:'Warehouse storage',privacyAccepted:true,website:'http://spam.invalid'});
      assert.equal(honeypot.status,400);

      assert.equal((await api('crm/popup-submit',{...valid,pincode:'83401'})).status,422);
      assert.equal((await api('crm/popup-submit',{...valid,phone:'1234567890'})).status,422);
      assert.equal((await api('crm/popup-submit',{...valid,marketingConsent:false})).status,422);
      assert.equal((await api('crm/popup-submit',valid)).status,422);
      const check=await getChallenge();
      const ok=await api('crm/popup-submit',{
        ...valid,
        whatsapp:leadPhone,
        company:'Verma Logistics Pvt Ltd',
        address:'Plot 14, Industrial Estate',
        pincode:'834001',
        gst:'20AAACV1234F1Z5',
        productCategory:'Electronics',
        skuCount:120,
        warehouseCapacity:'25 pallets',
        warehouseLocation:'Ranchi',
        language:'Hindi',
        monthlyOrders:850,
        message:'Need pallet storage from next month.',
        visitorId,
        pageUrl:'/warehouses',
        utmSource:'google',
        utmCampaign:'ranchi-launch',
        captchaToken:check.token,
        captchaAnswer:check.answer,
      },check.cookie);
      assert.equal(ok.status,201,await ok.clone().text());
      assert.deepEqual(Object.keys(await ok.json()),['message']);
      assert.match(ok.headers.getSetCookie().join(';'),/zyntek_popup_submitted=1/);

      const afterConfig=await api('crm/popup-config',undefined,check.cookie);
      assert.equal((await afterConfig.json()).submitted,true);

      const stored=await db.crmCustomer.findFirst({
        where:{emailHash:blindIndex(leadEmail,'email')!},
        include:{addresses:true,interests:true,leads:true,consents:true,activities:true},
      });
      assert.ok(stored);
      customerId=stored.id;
      createdCustomerIds.add(customerId);
      createdLeadRefs.add(stored.leads[0].reference);
      const queued=await db.entry.findFirst({where:{kind:'notification',data:{path:['reference'],equals:stored.leads[0].reference}}});
      assert.equal((queued?.data as {status?:string})?.status,'pending');
      assert.equal(stored.leads[0].warehouseLocation,'Ranchi');
      assert.equal(stored.leads[0].language,'Hindi');
      assert.equal(stored.leads[0].utmCampaign,'ranchi-launch');
      assert.equal(stored.addresses.length,1);
      assert.equal(stored.addresses[0].city,'Ranchi');
      assert.equal(stored.interests[0].service,'Warehouse storage');
      assert.equal(stored.consents[0].marketingConsent,true);
      assert.ok(stored.activities.some(a=>a.event==='popup_opened'));
      assert.ok(stored.activities.some(a=>a.event==='form_submitted'));
    });

    await t.test('duplicate email or phone never creates a second CrmCustomer record',async()=>{
      for(const email of [leadEmail.toUpperCase(),'unused-'+leadEmail]) {
        const dupCheck=await api('crm/popup-check',{email});
        assert.deepEqual(await dupCheck.json(),{ok:true});
      }
      const [phoneCheck,emailCheck]=await Promise.all([getChallenge(),getChallenge()]);
      const results=await Promise.all([
        api('crm/popup-submit',{
          ...valid,name:'Different name',email:'other-'+leadEmail,phone:leadPhone,
          captchaToken:phoneCheck.token,captchaAnswer:phoneCheck.answer,
        },phoneCheck.cookie),
        api('crm/popup-submit',{
          ...valid,name:'Different name',email:leadEmail.toUpperCase(),phone:'87'+leadPhone.slice(2),
          captchaToken:emailCheck.token,captchaAnswer:emailCheck.answer,
        },emailCheck.cookie),
      ]);
      for(const result of results) {
        assert.equal(result.status,201,await result.clone().text());
        assert.deepEqual(Object.keys(await result.json()),['message']);
      }
      const stored=await db.crmCustomer.findUnique({where:{id:customerId},include:{leads:true}});
      assert.equal(stored?.name,valid.name);
      assert.equal(stored?.leads.length,1);
      assert.equal(await db.crmCustomer.count({where:{emailHash:{in:[blindIndex(leadEmail,'email')!,blindIndex('other-'+leadEmail,'email')!]}}}),1);
    });

    await t.test('admin CRM dashboard, customer details, mutations, bulk actions and permissions work',async()=>{
      assert.equal((await api('crm/customers',undefined,customerUser.cookie)).status,403);
      assert.equal((await api('crm/customers/'+customerId,{action:'convert'},customerUser.cookie)).status,403);

      const listRes=await api('crm/customers',undefined,admin.cookie);
      assert.equal(listRes.status,200);
      const listData=await listRes.json();
      assert.ok(listData.rows.some((r:{id:string})=>r.id===customerId));

      assert.equal((await api('crm/customers/'+customerId,{action:'status',status:'qualified'},admin.cookie)).status,200);
      assert.equal((await api('crm/customers/'+customerId,{action:'assign',assignedTo:admin.email},admin.cookie)).status,200);
      assert.equal((await api('crm/customers/'+customerId,{action:'contact',contactKind:'call',note:'Discussed 25 pallets pricing'},admin.cookie)).status,200);
      assert.equal((await api('crm/customers/'+customerId,{action:'convert'},admin.cookie)).status,200);

      const detailRes=await api('crm/customers/'+customerId,undefined,admin.cookie);
      assert.equal(detailRes.status,200);
      const detail=await detailRes.json();
      assert.equal(detail.customer.customerType,'customer');
      assert.equal(detail.customer.leadStatus,'converted');
      assert.equal(detail.customer.assignedTo,admin.email);
      assert.ok(detail.customer.notes.length>=1);
      assert.ok(detail.customer.activities.some((a:{event:string})=>a.event==='customer_contacted'));

      const page=await fetch(base+'/admin/customers?record='+customerId,{headers:{cookie:admin.cookie}});
      assert.equal(page.status,200);
      assert.match(await page.text(),/Verma Logistics Pvt Ltd/);

      assert.equal((await api('crm/bulk',{ids:[customerId],action:'archive'},admin.cookie)).status,200);
      assert.equal((await db.crmCustomer.findUnique({where:{id:customerId}}))?.archived,true);
      assert.equal((await api('crm/customers/'+customerId,{action:'restore'},admin.cookie)).status,200);
      await db.user.update({where:{id:customerUser.id},data:{role:'support-agent'}});
      assert.equal((await api('crm/customers/'+customerId,{action:'delete'},customerUser.cookie)).status,403);
      assert.equal((await api('crm/settings',{},customerUser.cookie)).status,403);

      const settingsRes=await api('crm/settings',{
        enabled:true,delaySeconds:8,title:'Get a tailored warehouse & fulfillment plan',
        description:'Tell us about your inventory and fulfillment needs.',
        successMessage:'Thank you!',enabledFields:['name','email','phone','service','company','city'],
        requiredFields:['name','email','phone','service'],displayPages:['/','/warehouses'],
        adminNotificationEmail:'',whatsappNotificationNumber:'',duplicateRule:'update_customer_add_lead',
        followUpReminderDays:2,followUpReminderEnabled:true,
      },admin.cookie);
      assert.equal(settingsRes.status,200);

      assert.equal((await api('crm/customers/'+customerId,{action:'delete'},admin.cookie)).status,200);
      assert.equal(await db.crmCustomer.findUnique({where:{id:customerId}}),null);
      const reference=[...createdLeadRefs][0];
      assert.equal(await db.entry.count({where:{OR:[
        {kind:'lead',key:reference},{kind:'notification',data:{path:['reference'],equals:reference}},
      ]}}),0);
    });
  } finally {
    await db.crmCustomer.deleteMany({where:{id:{in:[...createdCustomerIds]}}});
    await db.customerActivity.deleteMany({where:{visitorId}});
    await db.rateLimit.deleteMany({where:{key:{in:[
      ...challengeLimits,
      ...['crm-popup','crm-check','crm-activity','request'].map(scope=>digest(scope+':'+testIp)),
      ...['crm-popup','crm-check','crm-activity','request'].map(scope=>hashRateLimitKey(scope+':'+testIp)),
    ]}}});
    for(const reference of createdLeadRefs) {
      await db.entry.deleteMany({where:{OR:[{kind:'lead',key:reference},{kind:'notification',data:{path:['reference'],equals:reference}}]}});
    }
    await db.entry.deleteMany({where:{kind:'crm-popup-submitted',key:{in:[...createdVisitorKeys]}}});
    if(admin.email)await db.entry.deleteMany({where:{kind:'audit',data:{path:['actor'],equals:admin.email}}});
    if(originalSettings)await db.entry.update({where:recordKey,data:{data:originalSettings.data!,ownerId:originalSettings.ownerId}});
    else await db.entry.deleteMany({where:{kind:'crm-settings',key:'popup',ownerId:admin.id}});
    await db.user.deleteMany({where:{email:{in:[...createdEmails]}}});
    await db.$disconnect();
  }
});
