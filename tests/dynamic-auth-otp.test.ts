import assert from 'node:assert/strict';
import {randomInt} from 'node:crypto';
import {after,test} from 'node:test';
import {blindIndex,hashAuthToken} from '@backend/db/crypto';
import {db} from '@backend/db/db';
import {
  normalizeIndianPhoneStrict,
  safeReturnTo,
  sendPhoneLoginOtp,
  startGoogleOAuth,
} from '@backend/auth/dynamic-auth';

const base=process.env.TEST_APP_URL??'http://127.0.0.1:3000';

const testPhones:string[]=[];
const testIps:string[]=[];

function freshPhone():string {
  const num=`9${String(randomInt(100000000,999999999))}`;
  const full=`+91${num}`;
  testPhones.push(full);
  return num;
}

function freshIp():string {
  const ip=`198.51.109.${randomInt(10,245)}`;
  testIps.push(ip);
  return ip;
}

after(async()=>{
  if(testPhones.length) {
    const phoneHashes=testPhones.map(p=>blindIndex(p,'phone')).filter((v):v is string=>Boolean(v));
    await db.authToken.deleteMany({where:{target:{in:[...testPhones,...phoneHashes]}}});
    await db.user.deleteMany({where:{OR:[{phoneHash:{in:phoneHashes}},{phone:{in:testPhones}}]}});
  }
  await db.rateLimit.deleteMany();
  await db.$disconnect();
});

test('phone normalization and safeReturnTo prevent invalid inputs and open redirects',()=>{
  assert.equal(normalizeIndianPhoneStrict('98765 43210'),'+919876543210');
  assert.equal(normalizeIndianPhoneStrict('+91-98765-43210'),'+919876543210');
  assert.equal(normalizeIndianPhoneStrict('09876543210'),'+919876543210');
  assert.throws(()=>normalizeIndianPhoneStrict('1234567890'),/valid 10-digit/i);
  assert.throws(()=>normalizeIndianPhoneStrict('98765'),/valid 10-digit/i);

  assert.equal(safeReturnTo('/warehouse-booking'),'/warehouse-booking');
  assert.equal(safeReturnTo('/products?page=2'),'/products?page=2');
  assert.equal(safeReturnTo('//evil.com'),'/');
  assert.equal(safeReturnTo('https://evil.com/phish'),'/');
  assert.equal(safeReturnTo('/\\evil.com'),'/');
  assert.equal(safeReturnTo('/javascript:alert(1)'),'/');
});

test('sendPhoneLoginOtp stores ONLY SHA-256 hash in DB, enforces cooldown, and hides devOtp in production',async()=>{
  const phone10=freshPhone();
  const fullPhone=`+91${phone10}`;
  const ip=freshIp();

  const res=await sendPhoneLoginOtp({phone:phone10},{ipAddress:ip});
  assert.equal(res.ok,true);
  assert.equal(res.phone,fullPhone);
  assert.ok(typeof res.devOtp==='string'&&/^\d{6}$/.test(res.devOtp),'dev/test mode should return 6-digit devOtp');

  // Verify DB stores keyed HMAC-SHA256 hash & blind-indexed target — NEVER plaintext OTP or raw phone
  const phoneHash=blindIndex(fullPhone,'phone')!;
  const row=await db.authToken.findFirst({
    where:{purpose:'PHONE_LOGIN_OTP',target:phoneHash,consumedAt:null},
    orderBy:{createdAt:'desc'},
  });
  assert.ok(row,'AuthToken row should exist');
  assert.notEqual(row!.tokenHash,res.devOtp);
  assert.ok(row!.tokenHash.startsWith('hmac-v1:'),'AuthToken.tokenHash must use keyed HMAC-SHA256');
  assert.equal(row!.tokenHash,hashAuthToken('PHONE_LOGIN_OTP',`${fullPhone}:${res.devOtp}`));
  assert.equal(row!.attempts,0);
  assert.equal(row!.maxAttempts,5);

  // Immediate resend hits 30s cooldown (429)
  await assert.rejects(
    ()=>sendPhoneLoginOtp({phone:phone10},{ipAddress:ip}),
    (err:unknown)=>Boolean(err&&typeof err==='object'&&(err as {status?:number}).status===429),
  );

  // Verify production mode NEVER returns devOtp
  const prodPhone10=freshPhone();
  const prodIp=freshIp();
  const prevEnv=process.env.NODE_ENV;
  try {
    (process.env as Record<string,string|undefined>).NODE_ENV='production';
    const prodRes=await sendPhoneLoginOtp({phone:prodPhone10},{ipAddress:prodIp});
    assert.equal(prodRes.ok,true);
    assert.equal('devOtp' in prodRes,false,'production must never expose devOtp');
  } finally {
    (process.env as Record<string,string|undefined>).NODE_ENV=prevEnv;
  }
});

test('HTTP Phone OTP flow: wrong guesses lock out at 5 attempts (429), valid OTP sets HttpOnly session cookie and updates /api/auth/me',async()=>{
  // 1. Confirm /api/auth/me reports unauthenticated before login
  const meBefore=await fetch(`${base}/api/auth/me`);
  assert.equal(meBefore.status,200);
  const meBeforeJson=await meBefore.json();
  assert.equal(meBeforeJson.authenticated,false);
  assert.equal(meBeforeJson.user,null);
  assert.equal(typeof meBeforeJson.providers?.googleConfigured,'boolean');

  // 2. HTTP send-otp succeeds & creates hashed token in DB
  const lockoutPhone=freshPhone();
  const lockoutIp=freshIp();
  const sendHttp=await fetch(`${base}/api/auth/phone/send-otp`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':lockoutIp},
    body:JSON.stringify({phone:lockoutPhone}),
  });
  assert.equal(sendHttp.status,200,await sendHttp.clone().text());
  const sendHttpJson=await sendHttp.json();
  assert.equal(sendHttpJson.ok,true);
  // Server running via `npm start` has NODE_ENV=production -> devOtp must NOT be leaked
  assert.equal(sendHttpJson.devOtp,undefined);

  // 3. Test 5-attempt lockout on wrong OTPs
  for(let attempt=1;attempt<=4;attempt++) {
    const bad=await fetch(`${base}/api/auth/phone/verify-otp`,{
      method:'POST',
      headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':lockoutIp},
      body:JSON.stringify({phone:lockoutPhone,otp:'000000'}),
    });
    assert.equal(bad.status,400,`attempt ${attempt} should return 400`);
    const badJson=await bad.json();
    assert.match(badJson.error,/attempt/i);
  }
  const fifthBad=await fetch(`${base}/api/auth/phone/verify-otp`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':lockoutIp},
    body:JSON.stringify({phone:lockoutPhone,otp:'000000'}),
  });
  assert.equal(fifthBad.status,429,'5th wrong OTP must lock out with 429');

  // 4. Happy-path OTP verification via HTTP
  const happyPhone=freshPhone();
  const happyIp=freshIp();
  const issued=await sendPhoneLoginOtp({phone:happyPhone},{ipAddress:happyIp});
  assert.ok(issued.devOtp);

  const verifyRes=await fetch(`${base}/api/auth/phone/verify-otp`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':happyIp},
    body:JSON.stringify({
      phone:happyPhone,
      otp:issued.devOtp,
      name:'Rohan Verma',
      returnTo:'/warehouse-booking',
    }),
  });
  assert.equal(verifyRes.status,200,await verifyRes.clone().text());
  const setCookie=verifyRes.headers.get('set-cookie')??'';
  assert.match(setCookie,/zyntek_session=/i);
  assert.match(setCookie,/HttpOnly/i);
  assert.match(setCookie,/SameSite=Lax/i);
  const cookieHeader=setCookie.split(';')[0];

  const verifyJson=await verifyRes.json();
  assert.equal(verifyJson.ok,true);
  assert.equal(verifyJson.user.name,'Rohan Verma');
  assert.equal(verifyJson.user.phone,`+91${happyPhone}`);
  assert.equal(verifyJson.user.role,'customer');
  assert.equal(verifyJson.redirectTo,'/warehouse-booking');

  // 5. Replay of same OTP must be rejected
  const replayRes=await fetch(`${base}/api/auth/phone/verify-otp`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json','x-forwarded-for':happyIp},
    body:JSON.stringify({phone:happyPhone,otp:issued.devOtp}),
  });
  assert.equal(replayRes.status,400,'replayed OTP must fail');

  // 6. /api/auth/me reflects authenticated phone user
  const meAfter=await fetch(`${base}/api/auth/me`,{headers:{cookie:cookieHeader}});
  assert.equal(meAfter.status,200);
  const meAfterJson=await meAfter.json();
  assert.equal(meAfterJson.authenticated,true);
  assert.equal(meAfterJson.user.phone,`+91${happyPhone}`);
  assert.equal(meAfterJson.user.name,'Rohan Verma');

  // 7. Logout clears session & /api/auth/me returns unauthenticated
  const logoutRes=await fetch(`${base}/api/logout`,{
    method:'POST',
    headers:{origin:base,'Content-Type':'application/json',cookie:cookieHeader},
    body:'{}',
  });
  assert.equal(logoutRes.status,200);
  const meLoggedOut=await fetch(`${base}/api/auth/me`,{headers:{cookie:cookieHeader}});
  const meLoggedOutJson=await meLoggedOut.json();
  assert.equal(meLoggedOutJson.authenticated,false);
});

test('GET /api/auth/google handles missing config gracefully (never 500) and validates returnTo',async()=>{
  const res=await fetch(`${base}/api/auth/google?returnTo=/warehouse-booking`,{redirect:'manual'});
  assert.equal(res.status,302);
  const loc=res.headers.get('location')??'';
  if(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET) {
    assert.match(loc,/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth/);
  } else {
    assert.match(loc,/\/login\?error=google_not_configured/);
    assert.match(loc,/returnTo=%2Fwarehouse-booking/);
  }

  // Unit check: with credentials configured, builds valid PKCE Google OAuth URL and rejects unsafe returnTo
  const prevId=process.env.GOOGLE_CLIENT_ID;
  const prevSecret=process.env.GOOGLE_CLIENT_SECRET;
  try {
    process.env.GOOGLE_CLIENT_ID='test-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET='test-client-secret';
    const oauthRes=await startGoogleOAuth(new Request('http://127.0.0.1:3000/api/auth/google?returnTo=https://evil.com'));
    assert.equal(oauthRes.status,302);
    const redirectUrl=new URL(oauthRes.headers.get('location')!);
    assert.equal(redirectUrl.origin,'https://accounts.google.com');
    assert.equal(redirectUrl.searchParams.get('code_challenge_method'),'S256');
    assert.ok(redirectUrl.searchParams.get('code_challenge'));
    assert.ok(redirectUrl.searchParams.get('state'));
    assert.match(oauthRes.headers.get('set-cookie')??'',/zyntek_google_oauth=/);
  } finally {
    if(prevId===undefined)delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID=prevId;
    if(prevSecret===undefined)delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET=prevSecret;
  }
});
