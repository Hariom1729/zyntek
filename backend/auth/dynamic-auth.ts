import {createHash,createHmac,randomBytes,randomInt,randomUUID} from 'node:crypto';
import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {z} from 'zod';
import {createSessionRecord,equal,issueSessionForUser,Problem,sessionCookieConfig,sessionName,throttle,user} from './auth';
import {
  authTokenHashCandidates,
  blindIndex,
  blindIndexCandidates,
  getOAuthStateSecret,
  hashAuthToken,
} from '@backend/db/crypto';
import {db} from '@backend/db/db';
import {isCloudProduction} from '@backend/ops/env';
import {logger} from '@backend/ops/logger';
import {getClientIp} from '@backend/ops/request-ip';
import {writeAuditLog} from '@backend/commerce/normalized-commerce';
import {decryptUserPhone,encryptUserPhoneFields,userPhoneLookupWhere} from '@backend/db/pii';
import {homePathForRole} from '@shared/portal-shared';
import {safeInternalRedirect} from '@shared/url-safety';

const OTP_PURPOSE='PHONE_LOGIN_OTP';
const OTP_TTL_MS=5*60_000;
const OTP_RESEND_COOLDOWN_MS=30_000;
const OTP_MAX_ATTEMPTS=5;
const OAUTH_COOKIE='zyntek_google_oauth';

function signCookiePayload(payload:string):string {
  const sig=createHmac('sha256',getOAuthStateSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyCookiePayload(raw:string|undefined):string|null {
  if(!raw)return null;
  const dot=raw.lastIndexOf('.');
  if(dot<=0)return null;
  const payload=raw.slice(0,dot);
  const sig=raw.slice(dot+1);
  const expected=createHmac('sha256',getOAuthStateSecret()).update(payload).digest('base64url');
  return equal(sig,expected)?payload:null;
}

export function normalizeIndianPhoneStrict(raw:string):string {
  const cleaned=raw.replace(/[\s\-().]/g,'');
  let digits=cleaned;
  if(digits.startsWith('+91'))digits=digits.slice(3);
  else if(digits.startsWith('91')&&digits.length===12)digits=digits.slice(2);
  else if(digits.startsWith('0')&&digits.length===11)digits=digits.slice(1);
  if(!/^[6-9]\d{9}$/.test(digits)) {
    throw new Problem('Enter a valid 10-digit Indian mobile number.',400);
  }
  return `+91${digits}`;
}

export function maskPhoneNumber(phone:string):string {
  const clean=phone.replace(/\s+/g,'');
  if(clean.length<6)return clean;
  return `${clean.slice(0,3)} ••••• ${clean.slice(-4)}`;
}

export function safeReturnTo(raw:string|null|undefined,fallback='/'):string {
  const value=(raw??'').trim();
  if(!value||value.length>240||/^\/[a-z]+:/i.test(value))return fallback;
  return safeInternalRedirect(value,fallback);
}

export interface GoogleOAuthUserInfo {
  sub?:string;
  email?:string;
  email_verified?:boolean;
  name?:string;
  picture?:string;
}

export function assertVerifiedGoogleProfile(profile:GoogleOAuthUserInfo):{
  sub:string;
  cleanEmail:string;
  displayName:string;
  avatarUrl:string|null;
} {
  if(!profile.sub||!profile.email) {
    throw new Problem('Google account profile is incomplete.',400);
  }
  if(profile.email_verified!==true) {
    throw new Problem('Google account email is not verified.',403);
  }
  const cleanEmail=profile.email.trim().toLowerCase();
  return {
    sub:profile.sub,
    cleanEmail,
    displayName:profile.name?.trim()||cleanEmail.split('@')[0]||'ZYNTEK Member',
    avatarUrl:profile.picture?.trim()||null,
  };
}

function appendQueryParam(path:string,key:string,value:string):string {
  const [base,hash='']=path.split('#');
  const sep=base.includes('?')?'&':'?';
  return `${base}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}${hash?`#${hash}`:''}`;
}

export function getSiteOrigin(req:Request):string {
  const configured=(process.env.NEXT_PUBLIC_SITE_URL||process.env.APP_URL||'').trim().replace(/\/+$/,'');
  if(configured&&/^https?:\/\//i.test(configured))return configured;
  return new URL(req.url).origin;
}

export function isGoogleOAuthConfigured():boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim()&&process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function isSmsOtpConfigured():boolean {
  return Boolean(
    (process.env.MSG91_AUTH_KEY?.trim()&&process.env.MSG91_OTP_TEMPLATE_ID?.trim())
    ||process.env.FAST2SMS_API_KEY?.trim()
    ||(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()&&process.env.WHATSAPP_ACCESS_TOKEN?.trim()),
  );
}

async function dispatchPhoneOtp(phone:string,otp:string):Promise<'msg91'|'fast2sms'|'whatsapp'|'dev_console'> {
  const digits10=phone.replace(/^\+91/,'');
  const digits12=`91${digits10}`;

  if(process.env.MSG91_AUTH_KEY?.trim()&&process.env.MSG91_OTP_TEMPLATE_ID?.trim()) {
    const res=await fetch('https://control.msg91.com/api/v5/otp',{
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        authkey:process.env.MSG91_AUTH_KEY.trim(),
      },
      body:JSON.stringify({
        template_id:process.env.MSG91_OTP_TEMPLATE_ID.trim(),
        mobile:digits12,
        otp,
      }),
      signal:AbortSignal.timeout(8000),
    });
    if(res.ok)return 'msg91';
  }

  if(process.env.FAST2SMS_API_KEY?.trim()) {
    const res=await fetch('https://www.fast2sms.com/dev/bulkV2',{
      method:'POST',
      headers:{
        authorization:process.env.FAST2SMS_API_KEY.trim(),
        'Content-Type':'application/json',
      },
      body:JSON.stringify({
        route:'otp',
        variables_values:otp,
        numbers:digits10,
      }),
      signal:AbortSignal.timeout(8000),
    });
    if(res.ok)return 'fast2sms';
  }

  if(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()&&process.env.WHATSAPP_ACCESS_TOKEN?.trim()) {
    const res=await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID.trim())}/messages`,{
      method:'POST',
      headers:{
        Authorization:`Bearer ${process.env.WHATSAPP_ACCESS_TOKEN.trim()}`,
        'Content-Type':'application/json',
      },
      body:JSON.stringify({
        messaging_product:'whatsapp',
        to:digits12,
        type:'text',
        text:{body:`Your ZYNTEK verification code is ${otp}. Valid for 5 minutes. Do not share this code.`},
      }),
      signal:AbortSignal.timeout(8000),
    });
    if(res.ok)return 'whatsapp';
  }

  if(!isCloudProduction()&&process.env.NODE_ENV!=='production') {
    console.info(`[ZYNTEK DEV OTP] ${maskPhoneNumber(phone)}: ${otp}`);
  }
  return 'dev_console';
}

export async function sendPhoneLoginOtp(
  raw:unknown,
  meta:{ipAddress?:string;requestId?:string}={},
) {
  const input=z.object({
    phone:z.string().trim().min(10,'Enter a 10-digit Indian mobile number.').max(20),
  }).parse(raw);

  const phone=normalizeIndianPhoneStrict(input.phone);
  const phoneHash=blindIndex(phone,'phone')!;
  const targetCandidates=[...new Set([...blindIndexCandidates(phone,'phone'),phone])];
  const ip=meta.ipAddress||'local';

  // Enforce max 5 OTP sends per 15 minutes per IP and per phone number
  await throttle(`phone-otp:ip:${ip}`,5,900);
  await throttle(`phone-otp:num:${phoneHash}`,5,900);

  const now=new Date();
  const cooldownCutoff=new Date(now.getTime()-OTP_RESEND_COOLDOWN_MS);
  const recent=await db.authToken.findFirst({
    where:{
      purpose:OTP_PURPOSE,
      target:{in:targetCandidates},
      createdAt:{gt:cooldownCutoff},
    },
    orderBy:{createdAt:'desc'},
    select:{createdAt:true},
  });
  if(recent) {
    const waitSeconds=Math.max(1,Math.ceil((recent.createdAt.getTime()+OTP_RESEND_COOLDOWN_MS-now.getTime())/1000));
    throw new Problem(`Please wait ${waitSeconds}s before requesting another OTP.`,429);
  }

  const otp=String(randomInt(100000,1000000));
  const tokenHash=hashAuthToken(OTP_PURPOSE,`${phone}:${otp}`);
  const expiresAt=new Date(now.getTime()+OTP_TTL_MS);

  await db.$transaction(async tx=>{
    // Invalidate all prior active OTPs for this phone
    await tx.authToken.updateMany({
      where:{purpose:OTP_PURPOSE,target:{in:targetCandidates},consumedAt:null},
      data:{consumedAt:now},
    });
    // Clear any historical duplicate hash before creating fresh record
    await tx.authToken.deleteMany({where:{tokenHash}});
    await tx.authToken.create({
      data:{
        userId:null,
        purpose:OTP_PURPOSE,
        tokenHash,
        target:phoneHash,
        attempts:0,
        maxAttempts:OTP_MAX_ATTEMPTS,
        expiresAt,
      },
    });
  });

  const delivery=await dispatchPhoneOtp(phone,otp).catch(()=>'dev_console' as const);
  const isDevMode=process.env.NODE_ENV!=='production';

  return {
    ok:true,
    phone,
    maskedPhone:maskPhoneNumber(phone),
    expiresInSeconds:Math.round(OTP_TTL_MS/1000),
    resendCooldownSeconds:Math.round(OTP_RESEND_COOLDOWN_MS/1000),
    delivery,
    message:isDevMode
      ?`Verification code generated for ${maskPhoneNumber(phone)}.`
      :`We sent a 6-digit verification code to ${maskPhoneNumber(phone)}.`,
    ...(isDevMode?{devOtp:otp}:{}),
  };
}

export async function verifyPhoneLoginOtp(
  raw:unknown,
  meta:{ipAddress?:string;userAgent?:string;requestId?:string}={},
) {
  const input=z.object({
    phone:z.string().trim().min(10).max(20),
    otp:z.string().trim().regex(/^\d{6}$/,'Enter the 6-digit OTP sent to your phone.'),
    name:z.string().trim().max(120).optional(),
    returnTo:z.string().trim().max(240).optional(),
  }).parse(raw);

  const phone=normalizeIndianPhoneStrict(input.phone);
  const phoneHash=blindIndex(phone,'phone')!;
  const targetCandidates=[...new Set([...blindIndexCandidates(phone,'phone'),phone])];
  const ip=meta.ipAddress||'local';
  await throttle(`phone-otp-verify:ip:${ip}`,20,900);
  await throttle(`phone-otp-verify:num:${phoneHash}`,10,900);

  const now=new Date();

  const tokenRow=await db.authToken.findFirst({
    where:{
      purpose:OTP_PURPOSE,
      target:{in:targetCandidates},
      consumedAt:null,
      expiresAt:{gt:now},
    },
    orderBy:{createdAt:'desc'},
  });

  if(!tokenRow) {
    throw new Problem('OTP has expired or was not found. Request a fresh 6-digit code.',400);
  }

  if(tokenRow.attempts>=tokenRow.maxAttempts) {
    await db.authToken.updateMany({where:{id:tokenRow.id,consumedAt:null},data:{consumedAt:now}});
    throw new Problem('Too many incorrect OTP attempts. Please request a new code.',429);
  }

  const candidateHashes=authTokenHashCandidates(OTP_PURPOSE,`${phone}:${input.otp}`,`${phone}:${input.otp}`);
  if(!candidateHashes.some(h=>equal(h,tokenRow.tokenHash))) {
    const updated=await db.authToken.update({
      where:{id:tokenRow.id},
      data:{attempts:{increment:1}},
      select:{attempts:true,maxAttempts:true},
    });
    if(updated.attempts>=updated.maxAttempts) {
      await db.authToken.updateMany({where:{id:tokenRow.id,consumedAt:null},data:{consumedAt:now}});
      throw new Problem('Too many incorrect OTP attempts. Please request a new code.',429);
    }
    const left=updated.maxAttempts-updated.attempts;
    throw new Problem(`Invalid OTP. ${left} attempt${left===1?'':'s'} remaining.`,400);
  }

  const cleanName=input.name?.trim()||'';

  const account=await db.$transaction(async tx=>{
    const claimed=await tx.authToken.updateMany({
      where:{id:tokenRow.id,consumedAt:null,expiresAt:{gt:now}},
      data:{consumedAt:now},
    });
    if(claimed.count!==1) {
      throw new Problem('This OTP has already been used. Request a new code.',400);
    }

    const existing=await tx.user.findFirst({where:userPhoneLookupWhere(phone)});
    let userRow;
    if(existing) {
      const encPhone=encryptUserPhoneFields(existing.id,phone);
      userRow=await tx.user.update({
        where:{id:existing.id},
        data:{
          phone:encPhone.phone,
          phoneHash:encPhone.phoneHash,
          phoneVerifiedAt:now,
          ...(cleanName&&(!existing.name||existing.name.startsWith('ZYNTEK User'))?{name:cleanName}:{}),
        },
      });
    } else {
      const userId=randomUUID();
      const encPhone=encryptUserPhoneFields(userId,phone);
      userRow=await tx.user.create({
        data:{
          id:userId,
          phone:encPhone.phone,
          phoneHash:encPhone.phoneHash,
          name:cleanName||`ZYNTEK User ${phone.slice(-4)}`,
          role:'customer',
          authProvider:'PHONE',
          phoneVerifiedAt:now,
        },
      });
    }

    await writeAuditLog(tx,{
      actorUserId:userRow.id,
      actorEmail:userRow.email??maskPhoneNumber(phone),
      actorRole:userRow.role,
      action:'PHONE_OTP_LOGIN',
      entityType:'user',
      entityId:userRow.id,
      ipAddress:meta.ipAddress,
      requestId:meta.requestId,
      afterJson:{phone:maskPhoneNumber(phone),createdNew:!existing},
    });

    return userRow;
  });

  const session=await issueSessionForUser(account,{
    ipAddress:meta.ipAddress,
    userAgent:meta.userAgent,
  });

  const redirectTo=safeReturnTo(input.returnTo,session.home);
  const decryptedPhone=decryptUserPhone(account);

  return {
    ok:true,
    user:{
      id:account.id,
      name:account.name,
      email:account.email,
      phone:decryptedPhone,
      role:account.role,
      avatarUrl:account.avatarUrl,
      authProvider:account.authProvider,
      home:session.home,
    },
    redirectTo,
  };
}

export async function startGoogleOAuth(req:Request):Promise<NextResponse> {
  const url=new URL(req.url);
  const origin=getSiteOrigin(req);
  const returnTo=safeReturnTo(url.searchParams.get('returnTo'),'/');

  const clientId=process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret=process.env.GOOGLE_CLIENT_SECRET?.trim();
  if(!clientId||!clientSecret) {
    const fallback=new URL('/login',origin);
    fallback.searchParams.set('error','google_not_configured');
    if(returnTo&&returnTo!=='/')fallback.searchParams.set('returnTo',returnTo);
    return NextResponse.redirect(fallback,302);
  }

  const state=randomBytes(24).toString('hex');
  const codeVerifier=randomBytes(48).toString('base64url');
  const codeChallenge=createHash('sha256').update(codeVerifier).digest('base64url');

  const cookieData=Buffer.from(JSON.stringify({state,codeVerifier,returnTo}),'utf8').toString('base64url');
  const signed=signCookiePayload(cookieData);

  const authUrl=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id',clientId);
  authUrl.searchParams.set('redirect_uri',`${origin}/api/auth/google/callback`);
  authUrl.searchParams.set('response_type','code');
  authUrl.searchParams.set('scope','openid email profile');
  authUrl.searchParams.set('state',state);
  authUrl.searchParams.set('code_challenge',codeChallenge);
  authUrl.searchParams.set('code_challenge_method','S256');
  authUrl.searchParams.set('prompt','select_account');

  const res=NextResponse.redirect(authUrl.toString(),302);
  res.cookies.set(OAUTH_COOKIE,signed,{
    httpOnly:true,
    sameSite:'lax',
    secure:isCloudProduction()||origin.startsWith('https:'),
    path:'/',
    maxAge:600,
  });
  return res;
}

export async function handleGoogleOAuthCallback(req:Request):Promise<NextResponse> {
  const url=new URL(req.url);
  const origin=getSiteOrigin(req);
  const clearAndRedirect=(errorCode:string,detail?:string)=>{
    if(detail)logger.warn('auth.google.oauth_error',{errorCode,detail});
    const dest=new URL('/login',origin);
    dest.searchParams.set('error',errorCode);
    const res=NextResponse.redirect(dest,302);
    res.cookies.delete({name:OAUTH_COOKIE,path:'/'});
    return res;
  };

  if(url.searchParams.get('error')) {
    return clearAndRedirect('google_cancelled');
  }

  const clientId=process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret=process.env.GOOGLE_CLIENT_SECRET?.trim();
  if(!clientId||!clientSecret) {
    return clearAndRedirect('google_not_configured');
  }

  const code=url.searchParams.get('code')?.trim();
  const returnedState=url.searchParams.get('state')?.trim();
  const jar=await cookies();
  const rawCookie=jar.get(OAUTH_COOKIE)?.value;
  const verifiedPayload=verifyCookiePayload(rawCookie);

  if(!code||!returnedState||!verifiedPayload) {
    return clearAndRedirect('google_state_invalid',`code=${Boolean(code)} state=${Boolean(returnedState)} cookie=${Boolean(rawCookie)} verified=${Boolean(verifiedPayload)}`);
  }

  let parsed:{state:string;codeVerifier:string;returnTo:string};
  try {
    parsed=JSON.parse(Buffer.from(verifiedPayload,'base64url').toString('utf8')) as {
      state:string;
      codeVerifier:string;
      returnTo:string;
    };
  } catch {
    return clearAndRedirect('google_state_invalid');
  }

  if(!parsed.state||!equal(returnedState,parsed.state)) {
    return clearAndRedirect('google_state_invalid');
  }

  const tokenRes=await fetch('https://oauth2.googleapis.com/token',{
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({
      code,
      client_id:clientId,
      client_secret:clientSecret,
      redirect_uri:`${origin}/api/auth/google/callback`,
      grant_type:'authorization_code',
      code_verifier:parsed.codeVerifier,
    }),
    signal:AbortSignal.timeout(10000),
  }).catch(()=>null);

  if(!tokenRes||!tokenRes.ok) {
    const errBody=tokenRes?await tokenRes.text().catch(()=>''):'network_error';
    return clearAndRedirect('google_token_failed',`status=${tokenRes?.status??0} body=${errBody.slice(0,220)}`);
  }

  const tokenData=(await tokenRes.json().catch(()=>({}))) as {access_token?:string};
  if(!tokenData.access_token) {
    return clearAndRedirect('google_token_failed','missing access_token in Google token response');
  }

  let profileRes=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{
    headers:{Authorization:`Bearer ${tokenData.access_token}`},
    signal:AbortSignal.timeout(10000),
  }).catch(()=>null);

  if(!profileRes||!profileRes.ok) {
    profileRes=await fetch('https://www.googleapis.com/oauth2/v3/userinfo',{
      headers:{Authorization:`Bearer ${tokenData.access_token}`},
      signal:AbortSignal.timeout(10000),
    }).catch(()=>null);
  }

  if(!profileRes||!profileRes.ok) {
    return clearAndRedirect('google_profile_failed',`status=${profileRes?.status??0}`);
  }

  const profile=(await profileRes.json().catch(()=>({}))) as GoogleOAuthUserInfo;

  let verifiedProfile:ReturnType<typeof assertVerifiedGoogleProfile>;
  try {
    verifiedProfile=assertVerifiedGoogleProfile(profile);
  } catch {
    if(profile.email&&profile.email_verified!==true) {
      logger.warn('auth.google.unverified_email_blocked',{sub:Boolean(profile.sub)});
      return clearAndRedirect('google_email_unverified');
    }
    return clearAndRedirect('google_profile_failed');
  }

  const {sub:googleSub,cleanEmail,displayName,avatarUrl}=verifiedProfile;
  const now=new Date();

  const account=await db.$transaction(async tx=>{
    let existing=await tx.user.findUnique({where:{googleId:googleSub}});
    if(!existing) {
      existing=await tx.user.findUnique({where:{email:cleanEmail}});
    }
    let userRow;
    if(existing) {
      userRow=await tx.user.update({
        where:{id:existing.id},
        data:{
          googleId:googleSub,
          avatarUrl:avatarUrl??existing.avatarUrl,
          emailVerifiedAt:existing.emailVerifiedAt??now,
          ...(existing.name?{}:{name:displayName}),
        },
      });
    } else {
      userRow=await tx.user.create({
        data:{
          email:cleanEmail,
          googleId:googleSub,
          avatarUrl,
          name:displayName,
          role:'customer',
          authProvider:'GOOGLE',
          emailVerifiedAt:now,
        },
      });
    }

    await writeAuditLog(tx,{
      actorUserId:userRow.id,
      actorEmail:userRow.email,
      actorRole:userRow.role,
      action:'GOOGLE_OAUTH_LOGIN',
      entityType:'user',
      entityId:userRow.id,
      afterJson:{linkedExisting:Boolean(existing)},
    });

    return userRow;
  });

  const previousToken=jar.get(sessionName)?.value;
  const ip=getClientIp(req);
  const ua=req.headers.get('user-agent')??undefined;
  const created=await createSessionRecord(account,{ipAddress:ip,userAgent:ua,previousToken});

  const targetPath=safeReturnTo(parsed.returnTo,created.home);
  const destination=new URL(appendQueryParam(targetPath,'auth','welcome'),origin);
  const res=NextResponse.redirect(destination,302);
  res.cookies.set(sessionName,created.token,sessionCookieConfig(created.expiresAt));
  res.cookies.delete({name:OAUTH_COOKIE,path:'/'});
  return res;
}

export async function getAuthMeSnapshot() {
  const current=await user();
  return {
    authenticated:Boolean(current),
    user:current
      ?{
        id:current.id,
        name:current.name,
        email:current.rawEmail,
        phone:current.phone,
        displayContact:current.rawEmail||current.phone||current.email,
        role:current.role,
        avatarUrl:current.avatarUrl,
        authProvider:current.authProvider,
        home:homePathForRole(current.role),
      }
      :null,
    providers:{
      googleConfigured:isGoogleOAuthConfigured(),
      smsConfigured:isSmsOtpConfigured(),
    },
  };
}
