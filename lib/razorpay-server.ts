import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {Problem} from './auth';

export type RazorpayConfig={
  mode:'live'|'test';
  ready:boolean;
  keyId:string;
  sandboxAllowed:boolean;
};

const LOCAL_SANDBOX_SECRET='zyntek-local-sandbox-hmac-key';

export function getRazorpayConfig():RazorpayConfig {
  const mode=process.env.RAZORPAY_MODE==='live'?'live':'test';
  const keyId=process.env.RAZORPAY_KEY_ID??'';
  const keySecret=process.env.RAZORPAY_KEY_SECRET??'';
  const webhookSecret=process.env.RAZORPAY_WEBHOOK_SECRET??'';
  const ready=keyId.startsWith(mode==='live'?'rzp_live_':'rzp_test_')&&!!keySecret&&!!webhookSecret;
  const isCloudProd=Boolean(process.env.RENDER||process.env.VERCEL||process.env.FLY_APP_NAME||process.env.RAILWAY_ENVIRONMENT);
  const isLoopback=/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL??'');
  const sandboxAllowed=(process.env.NODE_ENV!=='production'||(isLoopback&&!isCloudProd))&&!ready&&process.env.ZYNTEK_DISABLE_SANDBOX!=='1';
  return {mode,ready,keyId:ready?keyId:'',sandboxAllowed};
}

export function verifyRazorpayHmac(payload:string,providedHex:string,secret:string|undefined):boolean {
  if(!secret||!/^[a-f0-9]{64}$/i.test(providedHex))return false;
  const expected=createHmac('sha256',secret).update(payload).digest('hex');
  const left=Buffer.from(expected,'hex');
  const right=Buffer.from(providedHex.toLowerCase(),'hex');
  return left.length===right.length&&timingSafeEqual(left,right);
}

export function assertRazorpayHmac(payload:string,providedHex:string,secret:string|undefined):void {
  if(!verifyRazorpayHmac(payload,providedHex,secret))throw new Problem('Invalid payment signature.',400);
}

export function signLocalSandboxPayment(orderId:string,paymentId:string):string {
  return createHmac('sha256',LOCAL_SANDBOX_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
}

export function verifyLocalSandboxPayment(orderId:string,paymentId:string,signature:string):boolean {
  return verifyRazorpayHmac(`${orderId}|${paymentId}`,signature,LOCAL_SANDBOX_SECRET);
}

export async function razorpayApiRequest(path:string,body?:Record<string,unknown>,headers?:Record<string,string>) {
  const {keyId,ready}=getRazorpayConfig();
  if(!ready)throw new Problem('Online payment is awaiting Razorpay configuration.',503);
  const response=await fetch('https://api.razorpay.com/v1/'+path,{
    method:body?'POST':'GET',
    headers:{
      Authorization:'Basic '+Buffer.from(keyId+':'+process.env.RAZORPAY_KEY_SECRET).toString('base64'),
      'Content-Type':'application/json',
      ...headers,
    },
    body:body?JSON.stringify(body):undefined,
    cache:'no-store',
    signal:AbortSignal.timeout(12000),
  });
  if(!response.ok)throw new Problem('Razorpay could not complete this request. Please try again or contact support.',502);
  return response.json();
}

export async function createRazorpayOrderApi(params:{
  amountPaise:number;
  receipt:string;
  notes:Record<string,string>;
}):Promise<{id:string;amount:number;currency:'INR';sandbox:boolean}> {
  const cfg=getRazorpayConfig();
  if(cfg.ready){
    const provider=await razorpayApiRequest('orders',{
      amount:params.amountPaise,
      currency:'INR',
      receipt:params.receipt,
      notes:params.notes,
    });
    return {id:String(provider.id),amount:params.amountPaise,currency:'INR',sandbox:false};
  }
  if(cfg.sandboxAllowed){
    return {
      id:'order_sandbox_'+randomUUID().replaceAll('-','').slice(0,14),
      amount:params.amountPaise,
      currency:'INR',
      sandbox:true,
    };
  }
  throw new Problem('Online payment is awaiting Razorpay configuration.',503);
}
