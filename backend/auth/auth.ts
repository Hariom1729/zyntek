import {cookies} from 'next/headers';
import {cache} from 'react';
import {randomBytes,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Problem} from '@shared/errors';
export {Problem};
import {
  blindIndex,
  hashPassword,
  hashRateLimitKey,
  hashSessionToken,
  safeEqual,
  sessionTokenHashCandidates,
  verifyPassword,
} from '@backend/db/crypto';
import {db,get} from '@backend/db/db';
import {isCloudProduction} from '@backend/ops/env';
import {
  decryptSellerProfile,
  decryptUserPhone,
  encryptSellerProfileFields,
  encryptWorkspacePiiFields,
} from '@backend/db/pii';
import {homePathForRole,isAdminRole,isSellerRole} from '@shared/portal-shared';

export const sessionName='zyntek_session';

export const passwordPolicySchema=z.string()
  .min(8,'Password must be at least 8 characters.')
  .refine(v=>Buffer.byteLength(v)<=128,'Password must be 128 bytes or fewer.')
  .refine(v=>/[A-Za-z]/.test(v)&&/\d/.test(v),'Password must include at least one letter and one number.');

export async function currentSessionTokenHash():Promise<string|null> {
  const token=(await cookies()).get(sessionName)?.value;
  if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
  const candidates=sessionTokenHashCandidates(token);
  const existing=await db.session.findFirst({
    where:{tokenHash:{in:candidates}},
    select:{tokenHash:true},
  });
  return existing?.tokenHash??candidates[0];
}

export const roles:Record<string,string[]>={
  'super-admin':['*'],'operations-manager':['warehouse','slot','booking','order','customer','analytics','employee','attendance'],
  'warehouse-manager':['warehouse','slot','booking','attendance'],'sales-manager':['lead','customer','coupon','analytics'],
  'content-manager':['service','product','category','faq','testimonial','blog','media','settings','seo'],
  'support-agent':['lead','ticket','chatbot','customer'],'finance-manager':['payment','booking','order','coupon','analytics'],
};

// Re-exported from @shared/errors above

const readSessionUser=cache(async()=>{
  const token=(await cookies()).get(sessionName)?.value;
  if(!token||!/^[a-f0-9]{64}$/.test(token)) return null;
  const session=await db.session.findFirst({
    where:{tokenHash:{in:sessionTokenHashCandidates(token)}},
    include:{user:true},
  });
  const now=new Date();
  if(!session||session.revokedAt||session.expiresAt<=now) return null;
  if(now.getTime()-session.lastActiveAt.getTime()>60_000) {
    void db.session.updateMany({where:{tokenHash:session.tokenHash,revokedAt:null},data:{lastActiveAt:now}}).catch(()=>{});
  }
  const {id,name,email,avatarUrl,authProvider,role,emailVerifiedAt,phoneVerifiedAt}=session.user;
  const decryptedPhone=decryptUserPhone(session.user);
  return {
    id,
    name,
    email:email??decryptedPhone??'',
    rawEmail:email??null,
    phone:decryptedPhone??null,
    avatarUrl:avatarUrl??null,
    authProvider:authProvider||'LOCAL',
    role,
    activeWorkspaceId:session.activeWorkspaceId??null,
    emailVerifiedAt:emailVerifiedAt?emailVerifiedAt.toISOString():null,
    phoneVerifiedAt:phoneVerifiedAt?phoneVerifiedAt.toISOString():null,
  };
});

export async function user() {
  return readSessionUser();
}

export async function requireUser() {
  const current=await user();
  if(!current) throw new Problem('Please sign in to continue.',401);
  return current;
}

export async function requireCustomerSession() {
  return requireUser();
}

export async function requireSellerSession(options:{requireVerified?:boolean}={}) {
  const actor=await requireUser();
  if(!isSellerRole(actor.role)&&!isAdminRole(actor.role)) {
    throw new Problem('Seller account access required.',403);
  }
  const rawProfile=await db.sellerProfile.findUnique({where:{userId:actor.id}});
  const sellerProfile=rawProfile?decryptSellerProfile(rawProfile):null;
  if(options.requireVerified&&!isAdminRole(actor.role)&&sellerProfile?.verificationStatus!=='VERIFIED') {
    throw new Problem('Complete Seller KYC verification before using this operational feature.',403);
  }
  return {user:actor,sellerProfile};
}

export async function requireAdminSession(permission?:string) {
  const actor=await requireUser();
  if(!isAdminRole(actor.role)) throw new Problem('Admin access required.',403);
  if(permission&&!await allowed(actor.role,permission)) throw new Problem('You do not have access to this area.',403);
  return actor;
}

export async function allowed(role:string,scope:string) {
  if(role==='super-admin') return true;
  if(!roles[role]) return false;
  const override=await get('role',role);
  return (override?.permissions??roles[role]).includes(scope);
}

export async function permit(scope:string) {
  const actor=await requireUser();
  if(!await allowed(actor.role,scope)) throw new Problem('You do not have access to this area.',403);
  return actor;
}

export function sessionCookieConfig(expiresAt:Date) {
  return {
    httpOnly:true,
    sameSite:'lax' as const,
    secure:isCloudProduction()||(process.env.APP_URL??process.env.NEXT_PUBLIC_SITE_URL??'').startsWith('https:'),
    path:'/',
    expires:expiresAt,
  };
}

export async function createSessionRecord(
  account:{id:string;role:string},
  meta?:{ipAddress?:string;userAgent?:string;previousToken?:string},
) {
  const firstMembership=await db.workspaceMember.findFirst({
    where:{userId:account.id,status:'ACTIVE'},
    orderBy:{createdAt:'asc'},
    select:{workspaceId:true},
  });
  if(meta?.previousToken) {
    await db.session.deleteMany({where:{tokenHash:{in:sessionTokenHashCandidates(meta.previousToken)}}});
  }
  const token=randomBytes(32).toString('hex');
  const expiresAt=new Date(Date.now()+7*86400_000);
  await db.session.create({
    data:{
      tokenHash:hashSessionToken(token),
      userId:account.id,
      activeWorkspaceId:firstMembership?.workspaceId??null,
      ipAddress:meta?.ipAddress?.slice(0,120)??null,
      userAgent:meta?.userAgent?.slice(0,300)??null,
      lastActiveAt:new Date(),
      expiresAt,
    },
  });
  return {
    token,
    expiresAt,
    role:account.role,
    home:homePathForRole(account.role),
    activeWorkspaceId:firstMembership?.workspaceId??null,
  };
}

export async function issueSessionForUser(
  account:{id:string;role:string},
  meta?:{ipAddress?:string;userAgent?:string},
) {
  const jar=await cookies();
  const previous=jar.get(sessionName)?.value;
  const created=await createSessionRecord(account,{...meta,previousToken:previous});
  jar.set(sessionName,created.token,sessionCookieConfig(created.expiresAt));
  return {role:created.role,home:created.home,activeWorkspaceId:created.activeWorkspaceId};
}

export type RegisterOptions=string|{
  name:string;
  accountType?:'customer'|'seller';
  businessName?:string;
  gstin?:string;
  warehouseCity?:string;
};

export async function signIn(
  email:string,
  password:string,
  registerInput?:RegisterOptions,
  meta?:{ipAddress?:string;userAgent?:string},
) {
  const address=email.trim().toLowerCase();
  const emailHash=blindIndex(address,'email')??address;
  const reg=typeof registerInput==='string'
    ?{name:registerInput,accountType:'customer' as const}
    :registerInput;

  if(!reg?.name) {
    const locked=await isThrottleExceeded(`login:fail:${emailHash}`,10);
    if(locked) {
      throw new Problem('Too many failed sign-in attempts. Please try again later.',429);
    }
  }

  const existing=await db.user.findUnique({where:{email:address}});
  if(reg?.name&&existing) throw new Problem('Account could not be created with this email.',409);

  const account=reg?.name
    ?await db.$transaction(async tx=>{
      const passwordHash=await hashPassword(password);
      const role=reg.accountType==='seller'?'seller':'customer';
      const userId=randomUUID();
      const createdUser=await tx.user.create({
        data:{
          id:userId,
          email:address,
          name:reg.name,
          role,
          passwordHash,
          emailVerifiedAt:null,
        },
      });
      if(role==='seller') {
        const cleanGstin=reg.gstin?.trim().toUpperCase()||null;
        const sellerProfileId=randomUUID();
        const encSeller=encryptSellerProfileFields(sellerProfileId,{gstin:cleanGstin});
        await tx.sellerProfile.create({
          data:{
            id:sellerProfileId,
            userId:createdUser.id,
            businessName:reg.businessName?.trim()||reg.name,
            gstin:encSeller.gstin??null,
            gstinHash:encSeller.gstinHash??null,
            warehouseCity:reg.warehouseCity?.trim()||null,
            verificationStatus:cleanGstin?'PENDING_REVIEW':'UNVERIFIED',
          },
        });
        const baseSlug=(reg.businessName?.trim()||reg.name||'seller')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g,'-')
          .replace(/^-|-$/g,'')
          .slice(0,36)||'seller';
        const workspaceId=randomUUID();
        const encWs=encryptWorkspacePiiFields(workspaceId,{gstin:cleanGstin,billingEmail:address});
        const ws=await tx.workspace.create({
          data:{
            id:workspaceId,
            name:reg.businessName?.trim()||reg.name,
            slug:`${baseSlug}-${createdUser.id.slice(0,6)}`,
            gstin:encWs.gstin??null,
            billingEmail:encWs.billingEmail??null,
            createdByUserId:createdUser.id,
          },
        });
        await tx.workspaceMember.create({
          data:{
            workspaceId:ws.id,
            userId:createdUser.id,
            role:'SELLER_OWNER',
            status:'ACTIVE',
          },
        });
      }
      return createdUser;
    })
    :existing;

  if(!reg?.name) {
    const check=await verifyPassword(password,account?.passwordHash);
    if(!account||!check.valid) {
      const failCount=await recordThrottleHit(`login:fail:${emailHash}`,900);
      if(failCount>=10) {
        throw new Problem('Too many failed sign-in attempts. Please try again later.',429);
      }
      throw new Problem('Check your email and password.',401);
    }
    await clearThrottleKey(`login:fail:${emailHash}`).catch(()=>{});
    if(check.needsRehash) {
      const upgradedHash=await hashPassword(password);
      await db.user.update({
        where:{id:account.id},
        data:{passwordHash:upgradedHash},
      });
    }
  }
  if(!account) throw new Problem('Check your email and password.',401);
  return issueSessionForUser(account,meta);
}

export async function signOut() {
  const jar=await cookies(), token=jar.get(sessionName)?.value;
  if(token) await db.session.deleteMany({where:{tokenHash:{in:sessionTokenHashCandidates(token)}}});
  jar.delete({name:sessionName,path:'/'});
}

export function equal(a:string,b:string) {
  return safeEqual(a,b);
}

export async function recordThrottleHit(key:string,seconds:number):Promise<number> {
  const now=new Date(), end=new Date(Date.now()+seconds*1000);
  const hashedKey=hashRateLimitKey(key);
  const rows=await db.$queryRaw<{count:number}[]>`
    INSERT INTO "RateLimit" ("key","count","expiresAt") VALUES (${hashedKey},1,${end})
    ON CONFLICT ("key") DO UPDATE SET
      "count"=CASE WHEN "RateLimit"."expiresAt"<=${now} THEN 1 ELSE "RateLimit"."count"+1 END,
      "expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=${now} THEN ${end} ELSE "RateLimit"."expiresAt" END
    RETURNING "count"`;
  return rows[0]?.count??1;
}

export async function isThrottleExceeded(key:string,max:number):Promise<boolean> {
  const row=await db.rateLimit.findUnique({where:{key:hashRateLimitKey(key)}});
  if(!row||row.expiresAt<=new Date()) return false;
  return row.count>=max;
}

export async function clearThrottleKey(key:string):Promise<void> {
  await db.rateLimit.deleteMany({where:{key:hashRateLimitKey(key)}});
}

export async function throttle(key:string,max:number,seconds:number) {
  const count=await recordThrottleHit(key,seconds);
  if(count>max) throw new Problem('Too many requests. Please try again later.',429);
}
