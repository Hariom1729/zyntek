import {createHmac,randomBytes,randomInt} from 'node:crypto';
import {z} from 'zod';
import {equal,Problem,throttle} from './auth';

const localSecret=randomBytes(32);
const action='warehouse_enquiry';
const verifyUrl='https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type EnquiryChallenge=
  | {mode:'turnstile';siteKey:string;action:string}
  | {mode:'local';prompt:string;token:string}
  | {mode:'unavailable'};

function challengeConfig() {
  const hostname=new URL(process.env.APP_URL??'http://localhost:3000').hostname;
  const siteKey=process.env.TURNSTILE_SITE_KEY;
  const secret=process.env.TURNSTILE_SECRET_KEY;
  return {hostname,siteKey,secret,local:['localhost','127.0.0.1','[::1]'].includes(hostname)};
}

function sign(value:string,answer:string) {
  return createHmac('sha256',process.env.JOB_SECRET||localSecret).update(value+':'+answer).digest('hex');
}

export function enquiryChallenge(visitor:string):EnquiryChallenge {
  const {siteKey,secret,local}=challengeConfig();
  if(siteKey&&secret)return {mode:'turnstile',siteKey,action};
  if(!local)return {mode:'unavailable'};
  const first=randomInt(2,10),second=randomInt(1,10);
  const token=`${Date.now()+15*60_000}.${randomBytes(16).toString('hex')}`;
  return {mode:'local',prompt:`What is ${first} + ${second}?`,token:token+'.'+sign(token+visitor,String(first+second))};
}

export async function verifyEnquiryChallenge(input:{captchaToken?:string;captchaAnswer?:string},visitor:string) {
  const token=input.captchaToken??'';
  const {siteKey,secret,local,hostname}=challengeConfig();
  const invalid=new Problem('Complete the security check and try again.',422);
  if(siteKey&&secret) {
    if(!token)throw invalid;
    const result=await fetch(verifyUrl,{
      method:'POST',
      body:new URLSearchParams({secret,response:token}),
      signal:AbortSignal.timeout(6000),
    }).then(async response=>response.ok?response.json():null).catch(()=>null);
    if(!result)throw new Problem('The security check is temporarily unavailable. Please try again.',503);
    if(!result.success||result.action!==action||result.hostname!==hostname)throw invalid;
    return;
  }
  if(!local)throw new Problem('Online enquiries are temporarily unavailable. Please contact the team by email.',503);
  const match=/^(\d{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token);
  if(!match||Number(match[1])<Date.now()||!/^\d{1,2}$/.test(input.captchaAnswer??''))throw invalid;
  const payload=match[1]+'.'+match[2];
  if(!equal(match[3],sign(payload+visitor,input.captchaAnswer!)))throw invalid;
  await throttle('crm-challenge:'+match[2],1,15*60);
}

export const popupCaptchaSchema=z.object({
  captchaToken:z.string().max(2048).optional(),
  captchaAnswer:z.string().trim().max(8).optional(),
});
