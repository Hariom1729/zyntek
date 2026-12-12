import {cookies} from 'next/headers';
import {compare,hash} from 'bcryptjs';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {db,get} from './db';
import {isCloudProduction} from './env';
import {homePathForRole,isAdminRole,isSellerRole} from './portal-shared';
export const sessionName='zyntek_session';
const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
export const passwordPolicySchema=z.string()
  .min(8,'Password must be at least 8 characters.')
  .refine(v=>Buffer.byteLength(v)<=72,'Password must be 72 bytes or fewer.')
  .refine(v=>/[A-Za-z]/.test(v)&&/\d/.test(v),'Password must include at least one letter and one number.');
export async function currentSessionTokenHash():Promise<string|null> {
  const token=(await cookies()).get(sessionName)?.value;
  if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
  return sha(token);
}
export const roles:Record<string,string[]>={
  'super-admin':['*'],'operations-manager':['warehouse','slot','booking','order','customer','analytics'],
  'warehouse-manager':['warehouse','slot','booking'],'sales-manager':['lead','customer','coupon','analytics'],
  'content-manager':['service','product','category','faq','testimonial','blog','media','settings','seo'],
  'support-agent':['lead','ticket','chatbot','customer'],'finance-manager':['payment','booking','order','coupon','analytics'],
};
export class Problem extends Error {
  constructor(message:string,public status=400) {super(message);}
}
export async function user() {
  const token=(await cookies()).get(sessionName)?.value;
  if(!token||!/^[a-f0-9]{64}$/.test(token)) return null;
  const session=await db.session.findUnique({where:{tokenHash:sha(token)},include:{user:true}});
  const now=new Date();
  if(!session||session.revokedAt||session.expiresAt<=now) return null;
  if(now.getTime()-session.lastActiveAt.getTime()>60_000) {
    void db.session.updateMany({where:{tokenHash:session.tokenHash,revokedAt:null},data:{lastActiveAt:now}}).catch(()=>{});
  }
  const {id,name,email,phone,avatarUrl,authProvider,role,emailVerifiedAt,phoneVerifiedAt}=session.user;
  return {
    id,
    name,
    email:email??phone??'',
    rawEmail:email??null,
    phone:phone??null,
    avatarUrl:avatarUrl??null,
    authProvider:authProvider||'LOCAL',
    role,
    activeWorkspaceId:session.activeWorkspaceId??null,
    emailVerifiedAt:emailVerifiedAt?emailVerifiedAt.toISOString():null,
    phoneVerifiedAt:phoneVerifiedAt?phoneVerifiedAt.toISOString():null,
  };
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
  const sellerProfile=await db.sellerProfile.findUnique({where:{userId:actor.id}});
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
    await db.session.deleteMany({where:{tokenHash:sha(meta.previousToken)}});
  }
  const token=randomBytes(32).toString('hex');
  const expiresAt=new Date(Date.now()+7*86400_000);
  await db.session.create({
    data:{
      tokenHash:sha(token),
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
  const address=email.toLowerCase();
  const existing=await db.user.findUnique({where:{email:address}});
  const reg=typeof registerInput==='string'
    ?{name:registerInput,accountType:'customer' as const}
    :registerInput;
  if(reg?.name&&existing) throw new Problem('Account could not be created with this email.',409);
  const account=reg?.name
    ?await db.$transaction(async tx=>{
      const passwordHash=await hash(password,12);
      const role=reg.accountType==='seller'?'seller':'customer';
      const createdUser=await tx.user.create({
        data:{
          email:address,
          name:reg.name,
          role,
          passwordHash,
          emailVerifiedAt:null,
        },
      });
      if(role==='seller') {
        const cleanGstin=reg.gstin?.trim().toUpperCase()||null;
        await tx.sellerProfile.create({
          data:{
            userId:createdUser.id,
            businessName:reg.businessName?.trim()||reg.name,
            gstin:cleanGstin,
            warehouseCity:reg.warehouseCity?.trim()||null,
            verificationStatus:cleanGstin?'PENDING_REVIEW':'UNVERIFIED',
          },
        });
        const baseSlug=(reg.businessName?.trim()||reg.name||'seller')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g,'-')
          .replace(/^-|-$/g,'')
          .slice(0,36)||'seller';
        const ws=await tx.workspace.create({
          data:{
            name:reg.businessName?.trim()||reg.name,
            slug:`${baseSlug}-${createdUser.id.slice(0,6)}`,
            gstin:cleanGstin,
            billingEmail:address,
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
  if(!reg?.name && !await compare(password,account?.passwordHash??'$2b$12$AC5ZVOR9cTvS7lJ9KcvDt.PdfSlzGmV3ZMwmhsrVFksLDkPMlXX0u')) {
    throw new Problem('Check your email and password.',401);
  }
  if(!account) throw new Problem('Check your email and password.',401);
  return issueSessionForUser(account,meta);
}
export async function signOut() {
  const jar=await cookies(), token=jar.get(sessionName)?.value;
  if(token) await db.session.deleteMany({where:{tokenHash:sha(token)}});
  jar.delete(sessionName);
}
export function equal(a:string,b:string) {
  const left=Buffer.from(a),right=Buffer.from(b);
  return left.length===right.length&&timingSafeEqual(left,right);
}
export async function throttle(key:string,max:number,seconds:number) {
  const now=new Date(), end=new Date(Date.now()+seconds*1000);
  const rows=await db.$queryRaw<{count:number}[]>`
    INSERT INTO "RateLimit" ("key","count","expiresAt") VALUES (${sha(key)},1,${end})
    ON CONFLICT ("key") DO UPDATE SET
      "count"=CASE WHEN "RateLimit"."expiresAt"<=${now} THEN 1 ELSE "RateLimit"."count"+1 END,
      "expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=${now} THEN ${end} ELSE "RateLimit"."expiresAt" END
    RETURNING "count"`;
  if(rows[0].count>max) throw new Problem('Too many requests. Please try again later.',429);
}
