import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {db,save} from '@backend/db/db';
import {dayInIndia,legacyCapacity} from '@backend/commerce/commerce';
import {emptyLayout,newPosition,asDate} from '@shared/space-shared';
import {assistantSpeech,assistantVoiceSession,signedSpeech,verifySpeech} from '@ml/server/assistant-speech';
import {amplitudeToViseme,createSpeechLipSync,gestureForText,vocalBandEnergy,VOICE_DEMOS,wordToVisemeFrames} from '@ml/analytics/assistant-demos';
import {mappedAvailability} from '@backend/warehouse/warehouse-spaces';
import {playAssistantAudio} from '@ml/client/assistant-audio';
import {requestAssistantCompletion} from '@backend/api/api';

const origin=process.env.TEST_APP_URL??'http://localhost:3000';

test('both modes read live mapped occupancy, receiving and the entire booking period',async()=>{
  const facility='assistant-'+randomUUID().slice(0,14);
  const start=dayInIndia(),tomorrow=dayInIndia(new Date(Date.now()+86400000)),end=dayInIndia(new Date(Date.now()+2*86400000));
  const email=facility+'@example.invalid';
  const fixtureAddress='198.51.100.'+(1+parseInt(facility.slice(10,12),16)%253);
  const api=async(path:string,body:unknown,cookie?:string)=>{
    const response=await fetch(origin+'/api/'+path,{method:'POST',headers:{
      origin,'Content-Type':'application/json','x-forwarded-for':fixtureAddress,...(cookie?{cookie}:{}),
    },body:JSON.stringify(body)});
    assert.ok(response.ok,await response.clone().text());
    return response;
  };
  let staffId:string|undefined;
  const booking='ZB-'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase(),slot=facility+'-slot';
  const warehouse={title:'Assistant Fixture Warehouse',address:'Fixture',published:true,open:true};
  const units=Array.from({length:100},(_,index)=>({...newPosition('A'+index,index%10*95,Math.floor(index/10)*55),type:'pallet' as const,w:65,h:40,daily:100}));
  try {
    const registered=await api('register',{name:'Assistant fixture',email,password:randomUUID()});
    const cookie=registered.headers.get('set-cookie')!.split(';')[0];
    staffId=(await db.user.update({where:{email},data:{role:'warehouse-manager'}})).id;
    await save(db,'warehouse',facility,warehouse);
    await api('warehouses/'+facility+'/layout',{action:'publish',revision:0,layout:{...emptyLayout,units}},cookie);
    const booked=units.slice(0,75);
    await save(db,'booking',booking,{mapped:true,facility,facilityName:'Assistant Fixture Warehouse',start,end,positionCodes:booked.map(unit=>unit.code),
      status:'confirmed',appointmentDate:tomorrow,slot},staffId);
    await db.storageAllocation.createMany({data:booked.map(unit=>({kind:'booking',warehouse:facility,position:unit.code,start:asDate(start),end:asDate(end),bookingKey:booking,ownerId:staffId}))});
    await db.warehouseInventory.createMany({data:booked.slice(0,60).map(unit=>({warehouse:facility,bookingKey:booking,position:unit.code,ownerId:staffId!,title:'Fixture carton',sku:'sample',received:1}))});
    await save(db,'slot',slot,{facility,date:tomorrow,time:'10:00',capacity:1,published:true});

    const ask=async(mode:string,extra:Record<string,unknown>={},auth:string|undefined=cookie)=>(
      await api('chat',{message:'What percentage of the warehouse is covered?',facility,mode,...extra},auth)
    ).json();
    function expectFigures(data:any,occupied:number,empty:number,reserved:number,available=25) {
      assert.deepEqual([data.breakdown.occupied,data.breakdown.empty,data.breakdown.reserved,data.breakdown.available],[occupied,empty,reserved,available]);
      assert.equal(data.breakdown.percentage,occupied);
      assert.ok(data.breakdown.updatedAt);
    }
    const first=await ask('text');
    expectFigures(first,60,40,15);
    const switched=await ask('avatar',{facility:undefined,message:'What percentage is it now?',warehouseContext:first.context,conversation:first.conversation});
    expectFigures(switched,60,40,15);
    assert.match(switched.spoken,/60 percent occupied/);
    assert.match((await ask('avatar',{message:'How much space is physically empty?'})).spoken,/40 Pallet positions are physically empty. 25 are available to book./);

    for(const unit of booked.slice(60,65))await api('warehouses/'+facility+'/inventory',{
      reference:booking,position:unit.code,sku:'sample',title:'Fixture carton',received:1,returned:0,dispatched:0,damaged:0,reorder:0,
    },cookie);
    for(const mode of ['text','avatar']){
      const answer=await ask(mode);
      expectFigures(answer,65,35,10);
      assert.match(answer.spoken,/65 percent occupied/);
    }

    const dashboard=(await mappedAvailability(facility,start,tomorrow,db,true)).capacity('pallet');
    assert.deepEqual([dashboard.occupied,dashboard.empty,dashboard.reserved,dashboard.available],[65,35,10,25]);
    assert.match((await ask('avatar',{message:'How much space is physically empty?'})).spoken,/35 Pallet positions are physically empty. 25 are available to book./);

    const guest=await (await api('chat',{message:'How much pallet space can I book?',facility,start,end,mode:'avatar'})).json();
    assert.equal(guest.breakdown.available,25);
    for(const field of ['occupied','percentage','reserved','held','blocked','usable','empty'])assert.equal(guest.breakdown[field],undefined);
    await save(db,'warehouse',facility,{...warehouse,assistantMetrics:['empty']});
    const hinglish=await (await api('chat',{message:'Kitni jagah khali hai?',facility,mode:'avatar',locale:'auto'})).json();
    assert.equal(hinglish.locale,'hi-IN');
    assert.equal(hinglish.breakdown.empty,35);
    assert.equal(hinglish.breakdown.occupied,undefined);
    assert.match(hinglish.spoken,/35 .*खाली/);
    const own=await ask('text',{message:'How much of my stored inventory is there?'});
    assert.match(own.answer,/Your recorded stock/);

    const receiving=await ask('avatar',{message:'Can I bring 12 cartons tomorrow morning?',start:tomorrow,end,quantity:12});
    assert.equal(receiving.breakdown.available,25);
    assert.match(receiving.answer,/no available drop-off appointment/);
    assert.equal(receiving.link,'');
    await save(db,'slot',slot,{facility,date:tomorrow,time:'10:00',capacity:2,published:true});
    const offered=await ask('text',{message:'Can I book 3 pallet positions?',start:tomorrow,end});
    const link=new URL(offered.link,origin);
    assert.equal(link.pathname,'/warehouse-booking');
    assert.deepEqual(['facility','start','end','type','quantity','billing'].map(key=>link.searchParams.get(key)),[facility,tomorrow,end,'pallet','3','custom']);
    const maintenance=units.slice(75).map(unit=>({kind:'maintenance',warehouse:facility,position:unit.code,start:asDate(tomorrow),end:asDate(end)}));
    await db.storageAllocation.createMany({data:maintenance.slice(0,17)});
    const tight=await ask('avatar',{message:'Can I book 12 pallet positions?',start,end});
    assert.equal(tight.breakdown.available,8);
    assert.match(tight.spoken,/Only 8 Pallet positions/);
    assert.equal(tight.link,'');
    await db.storageAllocation.createMany({data:maintenance.slice(17)});
    const nextFriday=await ask('avatar',{message:'Can I store 2 pallet positions from next Friday?'});
    assert.equal(new Date(nextFriday.context.start+'T00:00Z').getUTCDay(),5);
    assert.match(nextFriday.answer,/start date/);
    const multi=await ask('text',{message:'How much pallet space can I book?',start,end});
    assert.equal(multi.breakdown.available,0);
    const unavailable=await ask('avatar',{facility:facility+'-missing'});
    assert.match(unavailable.answer,/could not be verified/);
    await db.warehouseLayout.update({where:{warehouse:facility},data:{published:{unavailable:true}}});
    const failedLookup=await ask('avatar');
    assert.match(failedLookup.answer,/could not be verified/);
    assert.equal(failedLookup.breakdown,undefined);
  } finally {
    await db.warehouseInventory.deleteMany({where:{warehouse:facility}});
    await db.storageAllocation.deleteMany({where:{warehouse:facility}});
    await db.storagePosition.deleteMany({where:{warehouse:facility}});
    await db.warehouseLayout.deleteMany({where:{warehouse:facility}});
    await db.entry.deleteMany({where:{OR:[{key:{in:[facility,booking,slot]}},{kind:'audit',ownerId:staffId??'fixture-missing'},{kind:'conversation',ownerId:staffId??'fixture-missing'}]}});
    await db.user.deleteMany({where:{email}});
    await db.$disconnect();
  }
});

test('legacy check-in transfers capacity from reserved to physical occupancy',()=>{
  const start='2031-01-05',end='2031-01-07',now=Date.parse(start+'T05:00:00Z');
  const rows:any[]=[{start,end,status:'active',quantity:60,received:60,balance:60},{start,end,status:'confirmed',quantity:15,received:0,balance:0}];
  const before=legacyCapacity({start,end},rows,100,now);
  rows[1]={...rows[1],status:'active',received:5,balance:5};
  const after=legacyCapacity({start,end},rows,100,now);
  assert.deepEqual([before.occupied,before.empty,before.reserved,before.available],[60,40,15,25]);
  assert.deepEqual([after.occupied,after.empty,after.reserved,after.available],[65,35,10,25]);
  assert.equal(legacyCapacity({start,end},rows,100,now,['2031-01-06']).available,0);
});

test('speech provider receives the short reply as escaped SSML and voice failure stays recoverable',async()=>{
  const original=globalThis.fetch,key=process.env.ZYNTEK_SPEECH_KEY,region=process.env.ZYNTEK_SPEECH_REGION;
  process.env.ZYNTEK_SPEECH_KEY='fixture';process.env.ZYNTEK_SPEECH_REGION='centralindia';
  try{
    globalThis.fetch=async (url,init)=>{
      if(String(url).endsWith('/issueToken'))return new Response('short-lived-fixture-token');
      assert.match(String(url),/centralindia\.tts\.speech\.microsoft\.com/);
      assert.match(String(init?.body),/hi-IN-SwaraNeural.*65 &amp; 35/);
      return new Response(new Uint8Array([1,2,3]));
    };
    const access=await assistantVoiceSession();
    assert.deepEqual(access.locales,['en-IN','hi-IN']);
    assert.equal(access.token,'short-lived-fixture-token');
    assert.equal('key' in access,false);
    assert.deepEqual(await assistantSpeech('65 & 35','hi-IN'),{mp3:'AQID'});
    const signed=signedSpeech('65 & 35','hi-IN','owner')!;
    verifySpeech('65 & 35','hi-IN',signed.expires,signed.signature,'owner');
    assert.throws(()=>verifySpeech('different','hi-IN',signed.expires,signed.signature,'owner'));
    assert.throws(()=>verifySpeech('65 & 35','hi-IN',signed.expires,signed.signature,'other'));
    globalThis.fetch=async()=>new Response(null,{status:503});
    assert.match((await assistantSpeech('25 available')).error??'',/written conversation/);
  } finally {
    globalThis.fetch=original;
    if(key===undefined)delete process.env.ZYNTEK_SPEECH_KEY;else process.env.ZYNTEK_SPEECH_KEY=key;
    if(region===undefined)delete process.env.ZYNTEK_SPEECH_REGION;else process.env.ZYNTEK_SPEECH_REGION=region;
  }
});

test('Hindi and English share the published variant context and see admin price edits immediately',async()=>{
  const id='zeni-'+randomUUID().replaceAll('-','').slice(0,12);
  const email=id+'@example.invalid',address='203.0.113.'+(1+parseInt(id.slice(5,7),16)%253);
  let owner:string|undefined;
  async function post(path:string,body:unknown,cookie?:string) {
    const response=await fetch(origin+'/api/'+path,{method:'POST',headers:{
      origin,'Content-Type':'application/json','x-forwarded-for':address,...(cookie?{cookie}:{}),
    },body:JSON.stringify(body)});
    assert.ok(response.ok,await response.clone().text());
    return response;
  }
  const title='Zeni Test Organizer '+id.slice(-6);
  const data={title,description:'A reusable organizer with reinforced sides.',category:'Organizers',sku:id,stock:0,price:149,
    priceType:'fixed',checkout:true,quotes:true,published:true,variants:[{key:'small',title:'Small',sku:id+'-S',stock:12,price:149},
      {key:'large',title:'Large',sku:id+'-L',stock:5,price:299}]};
  try {
    const user=await post('register',{name:'Zeni catalogue test',email,password:randomUUID()});
    const cookie=user.headers.get('set-cookie')!.split(';')[0];
    owner=(await db.user.update({where:{email},data:{role:'super-admin'}})).id;
    await post('admin/product',{key:id,data},cookie);
    const hindi=await (await post('chat',{message:title+' का बड़ा वाला कितने का है?',mode:'text',locale:'auto'})).json();
    assert.equal(hindi.locale,'hi-IN');
    assert.equal(hindi.productContext.variant,'large');
    assert.match(hindi.answer,/299 रुपये/);
    assert.equal(hindi.link,'/products/'+id+'?variant=large');
    data.variants[1].price=349;
    await post('admin/product',{key:id,data},cookie);
    const english=await (await post('chat',{message:'How much is the large one now?',mode:'avatar',locale:'auto',productContext:hindi.productContext})).json();
    assert.equal(english.locale,'en-IN');
    assert.match(english.answer,/₹349/);
    assert.match(english.spoken,/349 rupees/);
    const stock=await (await post('chat',{message:'Is it in stock?',mode:'text',productContext:english.productContext})).json();
    assert.match(stock.answer,/5 units are currently available/);
    await post('admin/product',{key:id,data:{...data,checkout:false,priceType:'quote'}},cookie);
    assert.equal((await (await post('chat',{message:'What is the price of '+title+'?',mode:'avatar'})).json()).action,'quote');
    await post('admin/product',{key:id,data:{...data,published:false}},cookie);
    const hidden=await (await post('chat',{message:'What is the price of '+title+'?',mode:'text',productContext:english.productContext})).json();
    assert.notEqual(hidden.link,'/products/'+id+'?variant=large');
    assert.doesNotMatch(hidden.answer,/₹349/);
  } finally {
    await db.entry.deleteMany({where:{OR:[{kind:'product',key:id},{kind:'audit',ownerId:owner??'fixture-missing'}]}});
    await db.user.deleteMany({where:{email}});
    await db.$disconnect();
  }
});

test('mocked playback drives the mouth, settles in silence, and stops on interruption',async()=>{
  const oldFrame=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
  const frames=new Map<number,FrameRequestCallback>();
  let sequence=0,sample=162,started=false,stopped=false,level=0;
  globalThis.requestAnimationFrame=callback=>{frames.set(++sequence,callback);return sequence;};
  globalThis.cancelAnimationFrame=frame=>{frames.delete(frame);};
  const advance=()=>{for(const [id,callback] of Array.from(frames)){frames.delete(id);callback(0);}};
  const source={connect(){},disconnect(){},start(){started=true;},stop(){stopped=true;}};
  const context={
    destination:{},
    createAnalyser:()=>({fftSize:512,connect(){},disconnect(){},getByteTimeDomainData(samples:Uint8Array){samples.fill(sample);}}),
    createBufferSource:()=>source,
    decodeAudioData:async()=>({}),
  } as unknown as AudioContext;
  const stop=new AbortController();
  try {
    const playback=playAssistantAudio(context,new Response(new Uint8Array([1,2,3])),{
      signal:stop.signal,onPlaying:()=>assert.ok(started),onMouth:next=>{level=next;},
    });
    await new Promise<void>(resolve=>setImmediate(resolve));
    assert.ok(level>0);
    sample=128;
    for(let count=0;count<14;count++)advance();
    assert.equal(level,0);
    sample=166;advance();assert.ok(level>0);
    stop.abort();
    await playback.done;
    assert.ok(stopped);assert.equal(level,0);assert.equal(frames.size,0);
  } finally {
    globalThis.requestAnimationFrame=oldFrame;globalThis.cancelAnimationFrame=oldCancel;
  }
});

test('voice demos, vocal band FFT sampling and viseme mapping stay consistent',()=>{
  assert.equal(VOICE_DEMOS.length,4);
  assert.equal(new Set(VOICE_DEMOS.map(d=>d.id)).size,4);
  const low=new Uint8Array(128).fill(0);
  assert.equal(vocalBandEnergy(low,44100,256),0);
  const vocal=new Uint8Array(128).fill(180);
  assert.ok(vocalBandEnergy(vocal,44100,256)>0.7);
  assert.equal(amplitudeToViseme(0.02),'closed');
  assert.equal(amplitudeToViseme(0.15),'small');
  assert.equal(amplitudeToViseme(0.4,0),'medium');
  assert.equal(amplitudeToViseme(0.9),'wide');
  assert.equal(gestureForText('18% GST and deposit pricing'),'pricing');
  assert.equal(gestureForText('Available pallet racks in Bangalore'),'warehouse');
  assert.equal(gestureForText('Namaste and welcome to ZYNTEK'),'wave');
});

test('phoneme and boundary lip-sync stays closed until start, tracks spoken vowels, pauses between words, and stops immediately on end',()=>{
  const framesBook=wordToVisemeFrames('book');
  assert.equal(framesBook[0]?.viseme,'closed');
  assert.equal(framesBook.some(f=>f.viseme==='round'),true);

  const framesPark=wordToVisemeFrames('park');
  assert.equal(framesPark.some(f=>f.viseme==='wide'),true);

  const sync=createSpeechLipSync('Book bay, now.');
  assert.deepEqual(sync.sample(0),{level:0,viseme:'closed'});
  sync.onStart(100);
  sync.onBoundary(0,4,100); // 'Book'
  const bStart=sync.sample(110);
  assert.equal(bStart.viseme,'closed');
  const bMid=sync.sample(175);
  assert.equal(bMid.viseme,'round');
  assert.ok(bMid.level>0.4);
  // After active word finishes, mouth returns to closed rest gap before next word
  assert.deepEqual(sync.sample(500),{level:0,viseme:'closed'});

  // Immediately closes on pause and on end
  sync.onBoundary(5,3,600);
  assert.ok(sync.sample(660).level>0);
  sync.onPause();
  assert.deepEqual(sync.sample(670),{level:0,viseme:'closed'});
  sync.onResume(700);
  sync.onEnd();
  assert.deepEqual(sync.sample(710),{level:0,viseme:'closed'});
});

test('chat routes fallback open-ended questions through configurable OPENAI_BASE_URL',async()=>{
  const oldFetch=globalThis.fetch;
  const oldEnv={base:process.env.OPENAI_BASE_URL,key:process.env.OPENAI_API_KEY,model:process.env.OPENAI_MODEL};
  process.env.OPENAI_BASE_URL='http://127.0.0.1:8081/v1/';
  process.env.OPENAI_API_KEY='sk-gemini';
  process.env.OPENAI_MODEL='gemini-3.6-flash';
  let seenUrl='',seenAuth='',seenModel='';
  globalThis.fetch=(async(url,init)=>{
    seenUrl=String(url);
    seenAuth=String((init?.headers as Record<string,string>)?.Authorization??'');
    const body=JSON.parse(String(init?.body??'{}'));
    seenModel=String(body.model??'');
    return Response.json({choices:[{message:{content:'Hello from local gemini-web2api test mock!'}}]});
  }) as typeof fetch;
  try {
    const answer=await requestAssistantCompletion({
      systemPrompt:'You are Zeni, ZYNTEK AI assistant.',
      history:[{role:'user',content:'Hi'},{role:'assistant',content:'Hello!'}],
      message:'Explain your omnichannel onboarding process briefly',
      fallback:'Fallback reply',
    });
    assert.equal(seenUrl,'http://127.0.0.1:8081/v1/chat/completions');
    assert.equal(seenAuth,'Bearer sk-gemini');
    assert.equal(seenModel,'gemini-3.6-flash');
    assert.equal(answer,'Hello from local gemini-web2api test mock!');
  } finally {
    globalThis.fetch=oldFetch;
    if(oldEnv.base===undefined)delete process.env.OPENAI_BASE_URL; else process.env.OPENAI_BASE_URL=oldEnv.base;
    if(oldEnv.key===undefined)delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY=oldEnv.key;
    if(oldEnv.model===undefined)delete process.env.OPENAI_MODEL; else process.env.OPENAI_MODEL=oldEnv.model;
  }
});
