import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {createHmac,randomBytes} from 'node:crypto';
import {handle} from '@backend/api/api';
import {db,get,save} from '@backend/db/db';
import {signLocalSandboxPayment} from '@backend/commerce/razorpay-server';
import {asDate,emptyLayout,indiaDate,iso,newPosition,type Layout} from '@shared/space-shared';

const base=process.env.TEST_APP_URL??'http://localhost:3000';
const runId=randomBytes(4).toString('hex');
const warehouseKey=`conc-wh-${runId}`;
const slotKey=`conc-slot-${runId}`;
const start=iso(new Date(asDate(indiaDate()).getTime()+4*86400_000));
const end=iso(new Date(asDate(indiaDate()).getTime()+8*86400_000));
const createdEmails:string[]=[];
const createdBookingKeys:string[]=[];

async function setupFacility() {
  await save(db,'warehouse',warehouseKey,{
    title:`Concurrency Test Hub ${runId}`,
    description:'Isolated warehouse for database & payment concurrency tests.',
    open:true,
    published:true,
    previewOnly:false,
    address:'Concurrency Park, Sector 7, Bengaluru 560048',
    terms:'Concurrency test terms.',
    restrictions:'None.',
    arrival:'Gate 1.',
    contact:'ops@zyntek.in',
    openingHours:'08:00–20:00',
    minDays:1,
    maxDays:180,
    dailyArrivals:40,
    depositPercent:30,
    tax:18,
    handling:100,
    galleryMedia:['unique-warehouse-ranchi-hub'],
    addons:[],
  });
  await save(db,'slot',slotKey,{
    facility:warehouseKey,
    date:start,
    time:'10:00',
    capacity:40,
    published:true,
  });
  const layout:Layout={
    ...emptyLayout,
    width:720,
    height:420,
    areas:[{id:'z-a',kind:'zone',label:'Zone A',color:'#dde2fd',x:20,y:20,w:680,h:320,rotation:0}],
    units:['A-01','A-02','A-03','A-04'].map((code,idx)=>({
      ...newPosition(code,60+idx*130,80,'pallet'),
      zone:'Zone A',
      daily:120,
      monthly:2400,
      capacity:10,
      width:4,
      length:4,
      height:5,
      features:['Ground level'],
      state:'open' as const,
    })),
  };
  await db.warehouseLayout.upsert({
    where:{warehouse:warehouseKey},
    create:{warehouse:warehouseKey,draft:layout,published:layout,version:1,revision:1},
    update:{draft:layout,published:layout,version:1,revision:1},
  });
  await db.storagePosition.deleteMany({where:{warehouse:warehouseKey}});
  await db.storagePosition.createMany({
    data:layout.units.map(u=>({warehouse:warehouseKey,code:u.code,details:u})),
  });
}

async function registerCustomer(idx:number) {
  const email=`conc-${runId}-${idx}@example.invalid`;
  createdEmails.push(email);
  const ip=`198.51.100.${10+idx}`;
  const res=await fetch(`${base}/api/register`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':ip},
    body:JSON.stringify({name:`Race User ${idx}`,email,password:randomBytes(18).toString('hex')}),
  });
  assert.equal(res.status,200,await res.clone().text());
  const cookie=res.headers.get('set-cookie')!.split(';')[0];
  const user=await db.user.findUnique({where:{email},select:{id:true,email:true}});
  return {id:user!.id,email,cookie,ip};
}

after(async()=>{
  const bookings=await db.entry.findMany({where:{kind:'booking'},select:{key:true,data:true}});
  for(const b of bookings){
    if((b.data as Record<string,unknown>)?.facility===warehouseKey)createdBookingKeys.push(b.key);
  }
  await db.bookingQrRef.deleteMany({where:{warehouse:warehouseKey}}).catch(()=>{});
  await db.storageAllocation.deleteMany({where:{warehouse:warehouseKey}}).catch(()=>{});
  await db.warehouseSpaceHold.deleteMany({where:{warehouse:warehouseKey}}).catch(()=>{});
  await db.storagePosition.deleteMany({where:{warehouse:warehouseKey}}).catch(()=>{});
  await db.warehouseLayoutVersion.deleteMany({where:{warehouse:warehouseKey}}).catch(()=>{});
  await db.warehouseLayout.deleteMany({where:{warehouse:warehouseKey}}).catch(()=>{});
  await db.opsTask.deleteMany({where:{facility:warehouseKey}}).catch(()=>{});

  const userIds=(await db.user.findMany({where:{email:{in:createdEmails}},select:{id:true}})).map(u=>u.id);
  if(userIds.length){
    await db.workspaceMember.deleteMany({where:{userId:{in:userIds}}}).catch(()=>{});
    await db.workspace.deleteMany({where:{createdByUserId:{in:userIds}}}).catch(()=>{});
    await db.crmCustomer.deleteMany({where:{userId:{in:userIds}}}).catch(()=>{});
    await db.storageAllocation.deleteMany({where:{ownerId:{in:userIds}}}).catch(()=>{});
    await db.warehouseSpaceHold.deleteMany({where:{ownerId:{in:userIds}}}).catch(()=>{});
    await db.entry.deleteMany({where:{ownerId:{in:userIds}}}).catch(()=>{});
    await db.session.deleteMany({where:{userId:{in:userIds}}}).catch(()=>{});
    await db.user.deleteMany({where:{id:{in:userIds}}}).catch(()=>{});
  }
  const whEntries=await db.entry.findMany({where:{kind:{in:['warehouse','slot','booking','payment','provider-order','audit','notification']}},select:{id:true,key:true,data:true}});
  const delIds=whEntries
    .filter(row=>{
      const d=row.data as Record<string,unknown>;
      return row.key===warehouseKey
        ||d?.facility===warehouseKey
        ||d?.reference===warehouseKey
        ||createdBookingKeys.includes(row.key)
        ||createdBookingKeys.includes(String(d?.reference??''));
    })
    .map(row=>row.id);
  if(delIds.length)await db.entry.deleteMany({where:{id:{in:delIds}}}).catch(()=>{});
  await db.$disconnect();
});

test('database & payment concurrency stress suite',async t=>{
  await setupFacility();

  await t.test('1. simultaneous hold race (Promise.all x 8) lets strictly 1 succeed and 7 return 409',async()=>{
    const users=await Promise.all(Array.from({length:8},(_,i)=>registerCustomer(i+1)));
    const payload={selection:{start,end,billing:'daily',codes:['A-01'],count:0,weight:0,category:'Apparel'}};

    const responses=await Promise.all(users.map(u=>
      fetch(`${base}/api/warehouses/${warehouseKey}/hold`,{
        method:'POST',
        headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':u.ip,cookie:u.cookie},
        body:JSON.stringify(payload),
      }),
    ));

    const statuses=responses.map(r=>r.status);
    const okCount=statuses.filter(s=>s===200||s===201).length;
    const conflictCount=statuses.filter(s=>s===409).length;
    const serverErrorCount=statuses.filter(s=>s>=500).length;

    assert.equal(serverErrorCount,0,`Unexpected 500s during hold race: ${JSON.stringify(statuses)}`);
    assert.equal(okCount,1,`Expected exactly 1 winning hold, got ${okCount} (${JSON.stringify(statuses)})`);
    assert.equal(conflictCount,7,`Expected 7 clean 409 conflicts, got ${conflictCount} (${JSON.stringify(statuses)})`);

    const [activeHolds,activeAllocs]=await Promise.all([
      db.warehouseSpaceHold.count({where:{warehouse:warehouseKey,state:'held'}}),
      db.storageAllocation.count({where:{warehouse:warehouseKey,position:'A-01',kind:'hold'}}),
    ]);
    assert.equal(activeHolds,1);
    assert.equal(activeAllocs,1);
  });

  await t.test('2. PostgreSQL StorageAllocation exclusion constraint rejects parallel overlapping writes (23P01)',async()=>{
    const results=await Promise.allSettled(
      Array.from({length:6},(_,i)=>
        db.storageAllocation.create({
          data:{
            warehouse:warehouseKey,
            position:'A-02',
            start:asDate(start),
            end:asDate(end),
            kind:'reserved',
            note:`Parallel stress write ${i}`,
          },
        }),
      ),
    );

    const fulfilled=results.filter(r=>r.status==='fulfilled');
    const rejected=results.filter((r):r is PromiseRejectedResult=>r.status==='rejected');

    assert.equal(fulfilled.length,1,'Only 1 parallel StorageAllocation should commit');
    assert.equal(rejected.length,5,'All 5 overlapping writes must fail exclusion constraint');
    for(const r of rejected){
      assert.match(String(r.reason),/23P01|StorageAllocation_warehouse_position_daterange_excl|exclusion constraint/i);
    }
  });

  await t.test('3. concurrent razorpay-verify and webhook payment.captured are idempotent with strictly 1 allocation set & 1 payment',async()=>{
    const buyer=await registerCustomer(20);
    const holdRes=await fetch(`${base}/api/warehouses/${warehouseKey}/hold`,{
      method:'POST',
      headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':buyer.ip,cookie:buyer.cookie},
      body:JSON.stringify({selection:{start,end,billing:'daily',codes:['A-04'],count:0,weight:0,category:'Electronics'}}),
    });
    assert.equal(holdRes.status,200,await holdRes.clone().text());
    const hold=await holdRes.json() as {id:string};

    const priceRes=await fetch(`${base}/api/warehouses/holds/${hold.id}/price`,{
      method:'POST',
      headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':buyer.ip,cookie:buyer.cookie},
      body:JSON.stringify({addons:[],deposit:false,slot:slotKey}),
    });
    assert.equal(priceRes.status,200,await priceRes.clone().text());
    const priced=await priceRes.json() as {quote:{token:string;amount:number}};

    const orderRes=await fetch(`${base}/api/warehouses/bookings/razorpay-order`,{
      method:'POST',
      headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':buyer.ip,cookie:buyer.cookie},
      body:JSON.stringify({
        holdId:hold.id,
        token:priced.quote.token,
        review:{addons:[],deposit:false,slot:slotKey},
        customer:{
          name:'Idempotency Buyer',
          company:'Concurrency Retail LLP',
          email:buyer.email,
          phone:'9876500020',
          billingAddress:'12 Race Track Road, Bengaluru',
          category:'Electronics',
        },
      }),
    });
    assert.equal(orderRes.status,200,await orderRes.clone().text());
    const orderData=await orderRes.json() as {
      bookingKey:string;razorpayOrderId:string;amount:number;sandbox?:boolean;sandboxPaymentId?:string;sandboxSignature?:string;
    };
    createdBookingKeys.push(orderData.bookingKey);

    const payId=orderData.sandboxPaymentId??('pay_conc_'+randomBytes(6).toString('hex'));
    const verifySig=orderData.sandboxSignature??(
      orderData.sandbox===false&&process.env.RAZORPAY_KEY_SECRET
        ?createHmac('sha256',process.env.RAZORPAY_KEY_SECRET).update(`${orderData.razorpayOrderId}|${payId}`).digest('hex')
        :signLocalSandboxPayment(orderData.razorpayOrderId,payId)
    );

    // Fire verification endpoint and signed Razorpay webhook simultaneously via in-process handler + live route
    const oldWhSecret=process.env.RAZORPAY_WEBHOOK_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET='conc-webhook-secret-'+runId;
    const webhookBody=JSON.stringify({
      event:'payment.captured',
      payload:{
        payment:{
          entity:{
            id:payId,
            order_id:orderData.razorpayOrderId,
            amount:orderData.amount,
            currency:'INR',
            status:'captured',
            method:'sandbox',
          },
        },
      },
    });
    const webhookSig=createHmac('sha256',process.env.RAZORPAY_WEBHOOK_SECRET).update(webhookBody).digest('hex');

    try {
      const [verifyRes,webhookRes]=await Promise.all([
        fetch(`${base}/api/warehouses/bookings/razorpay-verify`,{
          method:'POST',
          headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':buyer.ip,cookie:buyer.cookie},
          body:JSON.stringify({
            bookingKey:orderData.bookingKey,
            razorpay_order_id:orderData.razorpayOrderId,
            razorpay_payment_id:payId,
            razorpay_signature:verifySig,
            method:'sandbox',
          }),
        }),
        handle(
          new Request(`${base}/api/webhook/razorpay`,{
            method:'POST',
            headers:{'x-razorpay-signature':webhookSig,'x-razorpay-event-id':`evt_conc_${payId}`},
            body:webhookBody,
          }),
          ['webhook','razorpay'],
        ),
      ]);

      assert.equal(verifyRes.status,200,await verifyRes.clone().text());
      assert.equal(webhookRes.status,200,await webhookRes.clone().text());

      const [booking,payment,allocs]=await Promise.all([
        get('booking',orderData.bookingKey),
        get('payment',payId),
        db.storageAllocation.findMany({where:{bookingKey:orderData.bookingKey,kind:'booking'}}),
      ]);
      assert.equal(booking?.status,'confirmed');
      assert.ok(payment,'Exactly one payment entry should be recorded');
      assert.equal(allocs.length,1,'Strictly 1 booking StorageAllocation row must exist');
    } finally {
      if(oldWhSecret===undefined)delete process.env.RAZORPAY_WEBHOOK_SECRET;
      else process.env.RAZORPAY_WEBHOOK_SECRET=oldWhSecret;
    }
  });

  await t.test('4. expired hold is rejected cleanly with 409 and creates no booking or allocation',async()=>{
    const buyer=await registerCustomer(30);
    const holdRes=await fetch(`${base}/api/warehouses/${warehouseKey}/hold`,{
      method:'POST',
      headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':buyer.ip,cookie:buyer.cookie},
      body:JSON.stringify({selection:{start,end,billing:'daily',codes:['A-03'],count:0,weight:0,category:'Books'}}),
    });
    assert.equal(holdRes.status,200,await holdRes.clone().text());
    const hold=await holdRes.json() as {id:string};

    const priceRes=await fetch(`${base}/api/warehouses/holds/${hold.id}/price`,{
      method:'POST',
      headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':buyer.ip,cookie:buyer.cookie},
      body:JSON.stringify({addons:[],deposit:false,slot:slotKey}),
    });
    assert.equal(priceRes.status,200,await priceRes.clone().text());
    const priced=await priceRes.json() as {quote:{token:string}};

    // Expire hold directly in PostgreSQL before checkout order creation
    await db.warehouseSpaceHold.update({
      where:{id:hold.id},
      data:{expiresAt:new Date(Date.now()-60_000)},
    });

    const expiredOrderRes=await fetch(`${base}/api/warehouses/bookings/razorpay-order`,{
      method:'POST',
      headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':buyer.ip,cookie:buyer.cookie},
      body:JSON.stringify({
        holdId:hold.id,
        token:priced.quote.token,
        review:{addons:[],deposit:false,slot:slotKey},
        customer:{
          name:'Expired Hold Buyer',
          company:'Late Checkout Pvt Ltd',
          email:buyer.email,
          phone:'9876500030',
          billingAddress:'88 Expired Lane, Bengaluru',
          category:'Books',
        },
      }),
    });
    assert.equal(expiredOrderRes.status,409);
    const errBody=await expiredOrderRes.json() as {error:string};
    assert.match(errBody.error,/expired/i);

    const remainingAlloc=await db.storageAllocation.count({where:{warehouse:warehouseKey,position:'A-03'}});
    assert.equal(remainingAlloc,0,'Expired hold allocations must be cleaned up cleanly');
  });
});
