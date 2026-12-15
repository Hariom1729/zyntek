import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {blindIndex} from '@backend/db/crypto';
import {db} from '@backend/db/db';
import {homePathForRole,isPathAllowedForRole} from '@shared/portal-shared';

const base=process.env.TEST_APP_URL??'http://localhost:3000';
const tag='portal-'+randomBytes(4).toString('hex');
const createdEmails=new Set<string>();
const createdEntryKeys=new Set<string>();

const api=(path:string,body?:unknown,cookie?:string)=>fetch(base+'/api/'+path,{
  method:body===undefined?'GET':'POST',
  headers:{origin:base,'Content-Type':'application/json',...(cookie?{cookie}:{})},
  body:body===undefined?undefined:JSON.stringify(body),
});

async function registerUser(suffix:string,payload:{accountType?:'customer'|'seller';businessName?:string;gstin?:string;warehouseCity?:string}={}) {
  const email=`${tag}-${suffix}@example.invalid`;
  createdEmails.add(email);
  const password=`Pass!${randomBytes(12).toString('hex')}`;
  const res=await api('register',{
    name:`${suffix} User`,
    email,
    password,
    ...payload,
  });
  assert.equal(res.status,200,await res.clone().text());
  const data=await res.json() as {role:string;home:string};
  const cookie=res.headers.get('set-cookie')!.split(';')[0];
  const user=await db.user.findUniqueOrThrow({where:{email}});
  return {user,email,password,cookie,data};
}

test('Three-Portal role helpers map home routes and guard paths deterministically',()=>{
  assert.equal(homePathForRole('customer'),'/account');
  assert.equal(homePathForRole('seller'),'/seller');
  assert.equal(homePathForRole('super-admin'),'/admin');
  assert.equal(homePathForRole('warehouse-manager'),'/admin');
  assert.equal(isPathAllowedForRole('/admin/users','customer'),false);
  assert.equal(isPathAllowedForRole('/seller/inventory','customer'),false);
  assert.equal(isPathAllowedForRole('/seller/inventory','seller'),true);
  assert.equal(isPathAllowedForRole('/admin/verifications','seller'),false);
  assert.equal(isPathAllowedForRole('/admin/verifications','operations-manager'),true);
});

test('Three-Portal registration, cross-role isolation, SSR redirects and Seller KYC verification lifecycle',async()=>{
  try{
    // 1. Register Customer, Seller, and Admin accounts
    const customer=await registerUser('cust',{accountType:'customer'});
    assert.equal(customer.data.role,'customer');
    assert.equal(customer.data.home,'/account');

    const seller=await registerUser('sell',{accountType:'seller',businessName:'Nimbus D2C Apparel',warehouseCity:'Ranchi'});
    assert.equal(seller.data.role,'seller');
    assert.equal(seller.data.home,'/seller');

    const sellerTwo=await registerUser('sell2',{accountType:'seller',businessName:'Second Seller Org'});
    const admin=await registerUser('adm',{accountType:'customer'});
    await db.user.update({where:{id:admin.user.id},data:{role:'super-admin'}});

    // 2. Role-aware login returns home target
    const sellerLogin=await api('login',{email:seller.email,password:seller.password});
    assert.equal(sellerLogin.status,200);
    const sellerLoginJson=await sellerLogin.json() as {role:string;home:string};
    assert.equal(sellerLoginJson.role,'seller');
    assert.equal(sellerLoginJson.home,'/seller');

    // 3. Cross-role API isolation (403 checks)
    assert.equal((await api('seller/overview',undefined,customer.cookie)).status,403);
    assert.equal((await api('seller/kyc',{businessName:'Sneaky'},customer.cookie)).status,403);
    assert.equal((await api('admin/verifications',undefined,customer.cookie)).status,403);
    assert.equal((await api('admin/verifications',undefined,seller.cookie)).status,403);
    assert.equal((await api('admin/users',undefined,seller.cookie)).status,403);

    // Unverified seller must get 403 on KYC-gated operational endpoints (/api/seller/asns, /api/seller/dispatches, /api/seller/docks)
    assert.equal((await api('seller/asns',{warehouse:'missing',bookingKey:'missing',cartonCount:1,expectedArrival:'2026-12-20',items:[{sku:'X',title:'Y',expectedQty:1}]},seller.cookie)).status,403);

    // 4. SSR Route Redirect Isolation (works across both 307 and Next.js Streaming NEXT_REDIRECT)
    const assertSsrRedirect=(res:Response,body:string,expectedPrefix:string)=>{
      if(res.status>=300&&res.status<400){
        assert.ok((res.headers.get('location')??'').startsWith(expectedPrefix));
      }else{
        assert.equal(res.status,200);
        assert.ok(body.includes('NEXT_REDIRECT')&&body.includes(expectedPrefix),`Expected NEXT_REDIRECT to ${expectedPrefix}`);
      }
    };
    const custOnSeller=await fetch(base+'/seller',{headers:{cookie:customer.cookie},redirect:'manual'});
    assertSsrRedirect(custOnSeller,await custOnSeller.text(),'/account?upgrade=seller');

    const sellerOnAdmin=await fetch(base+'/admin',{headers:{cookie:seller.cookie},redirect:'manual'});
    assertSsrRedirect(sellerOnAdmin,await sellerOnAdmin.text(),'/seller');

    const anonOnSeller=await fetch(base+'/seller/verification',{redirect:'manual'});
    assertSsrRedirect(anonOnSeller,await anonOnSeller.text(),'/login?next=');

    // 5. Seller submits KYC -> PENDING_REVIEW -> Admin rejects (needs notes) -> re-submit -> Admin approves (VERIFIED) + audit log
    const kycRes=await api('seller/kyc',{
      businessName:'Nimbus D2C Apparel Pvt Ltd',
      gstin:'20AAACN1234F1Z5',
      pan:'AAACN1234F',
      businessType:'Private Limited',
      registeredAddress:'12 Harmu Road, Ranchi, Jharkhand',
      marketplaces:['Amazon','Flipkart'],
      warehouseCity:'Ranchi',
    },seller.cookie);
    assert.equal(kycRes.status,200,await kycRes.clone().text());
    const kycJson=await kycRes.json() as {verificationStatus:string};
    assert.equal(kycJson.verificationStatus,'PENDING_REVIEW');

    // Reject without notes fails validation (400)
    assert.equal((await api(`admin/verifications/seller/${seller.user.id}`,{action:'REJECT'},admin.cookie)).status,400);

    // Reject with notes marks REJECTED
    const rejRes=await api(`admin/verifications/seller/${seller.user.id}`,{action:'REJECT',notes:'Upload clearer GST certificate.'},admin.cookie);
    assert.equal(rejRes.status,200,await rejRes.clone().text());
    assert.equal((await rejRes.json() as {verificationStatus:string}).verificationStatus,'REJECTED');

    // Resubmit -> Approve
    assert.equal((await api('seller/kyc',{
      businessName:'Nimbus D2C Apparel Pvt Ltd',
      gstin:'20AAACN1234F1Z5',
      businessType:'Private Limited',
      marketplaces:['Amazon'],
    },seller.cookie)).status,200);

    const appRes=await api(`admin/verifications/seller/${seller.user.id}`,{action:'APPROVE',notes:'GSTIN matched.'},admin.cookie);
    assert.equal(appRes.status,200,await appRes.clone().text());
    assert.equal((await appRes.json() as {verificationStatus:string}).verificationStatus,'VERIFIED');

    // Confirm audit log entry recorded for approval
    const auditLogs=await db.entry.findMany({where:{kind:'audit',data:{path:['reference'],equals:seller.user.id}}});
    assert.ok(auditLogs.some(l=>(l.data as {after?:string}).after==='VERIFIED'));

    // Cross-tenant isolation: Seller Two cannot see Seller One's profile or bookings in /api/seller/overview
    const s2Overview=await (await api('seller/overview',undefined,sellerTwo.cookie)).json() as {user:{id:string};sellerProfile:{userId:string}};
    assert.equal(s2Overview.user.id,sellerTwo.user.id);
    assert.equal(s2Overview.sellerProfile.userId,sellerTwo.user.id);

    // 6. Customer support ticket creation + reply + apply-seller upgrade
    const ticketRes=await api('account/tickets',{title:'Order question',description:'Where is my invoice?'},customer.cookie);
    assert.equal(ticketRes.status,201,await ticketRes.clone().text());
    const ticket=await ticketRes.json() as {key:string};
    createdEntryKeys.add(ticket.key);

    // Another customer cannot reply to ticket (404)
    assert.equal((await api(`account/tickets/${ticket.key}/reply`,{message:'Hijack'},sellerTwo.cookie)).status,404);
    const replyRes=await api(`account/tickets/${ticket.key}/reply`,{message:'Found it, thanks!'},customer.cookie);
    assert.equal(replyRes.status,200);

    // Customer applies to upgrade to Seller
    const upgradeRes=await api('account/apply-seller',{businessName:'Verma Retail Hub',businessType:'Proprietorship',warehouseCity:'Ranchi'},customer.cookie);
    assert.equal(upgradeRes.status,200,await upgradeRes.clone().text());
    const upgradeJson=await upgradeRes.json() as {role:string;home:string};
    assert.equal(upgradeJson.role,'seller');
    assert.equal(upgradeJson.home,'/seller');

    // Admin segmented users list sees updated seller & admin roles
    const usersRes=await api('admin/users',undefined,admin.cookie);
    assert.equal(usersRes.status,200);
    const usersList=await usersRes.json() as Array<{email:string;portalKind:string}>;
    assert.equal(usersList.find(u=>u.email===customer.email)?.portalKind,'seller');
    assert.equal(usersList.find(u=>u.email===admin.email)?.portalKind,'admin');
  }finally{
    const users=await db.user.findMany({where:{email:{in:[...createdEmails]}},select:{id:true,email:true}});
    const ids=users.map(u=>u.id);
    const emailHashes=[...createdEmails].map(e=>blindIndex(e,'email')).filter((v):v is string=>Boolean(v));
    await db.crmCustomer.deleteMany({where:{OR:[{userId:{in:ids}},{emailHash:{in:emailHashes}},{email:{in:[...createdEmails]}}]}});
    await db.entry.deleteMany({where:{OR:[{key:{in:[...createdEntryKeys]}},{ownerId:{in:ids}}]}});
    await db.sellerProfile.deleteMany({where:{userId:{in:ids}}});
    await db.user.deleteMany({where:{id:{in:ids}}});
    await db.$disconnect();
  }
});
