import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {Problem} from '@backend/auth/auth';

export type RazorpayConfig={
  mode:'live'|'test';
  ready:boolean;
  keyId:string;
  sandboxAllowed:boolean;
};

export type RazorpayDiagnosticMode='LIVE'|'TEST'|'SANDBOX_FALLBACK';

export type RazorpayDiagnostics={
  mode:RazorpayDiagnosticMode;
  configuredMode:'live'|'test';
  ready:boolean;
  keyIdConfigured:boolean;
  keyIdMasked:string|null;
  keyPrefixValid:boolean;
  keySecretConfigured:boolean;
  webhookSecretConfigured:boolean;
  sandboxAllowed:boolean;
  isCloudProd:boolean;
  warnings:string[];
};

export type RazorpayConnectionTestResult={
  ok:boolean;
  mode:RazorpayDiagnosticMode;
  latencyMs:number;
  httpStatus?:number;
  message:string;
  diagnostics:RazorpayDiagnostics;
};

const LOCAL_SANDBOX_SECRET='zyntek-local-sandbox-hmac-key';

export function maskRazorpayKeyId(keyId:string):string|null {
  const trimmed=keyId.trim();
  if(!trimmed)return null;
  if(trimmed.length<=12)return `${trimmed.slice(0,4)}••••`;
  return `${trimmed.slice(0,10)}••••${trimmed.slice(-4)}`;
}

export function getRazorpayDiagnostics():RazorpayDiagnostics {
  const keyId=(process.env.RAZORPAY_KEY_ID??'').trim();
  const keySecret=(process.env.RAZORPAY_KEY_SECRET??'').trim();
  const webhookSecret=(process.env.RAZORPAY_WEBHOOK_SECRET??'').trim();
  const rawMode=(process.env.RAZORPAY_MODE??'').trim().toLowerCase();

  const inferredMode:'live'|'test'=rawMode==='live'
    ?'live'
    :rawMode==='test'
      ?'test'
      :keyId.startsWith('rzp_live_')
        ?'live'
        :'test';

  const expectedPrefix=inferredMode==='live'?'rzp_live_':'rzp_test_';
  const keyIdConfigured=Boolean(keyId);
  const keyPrefixValid=keyId.startsWith(expectedPrefix);
  const keySecretConfigured=Boolean(keySecret);
  const webhookSecretConfigured=Boolean(webhookSecret);
  const isCloudProd=Boolean(process.env.RENDER||process.env.VERCEL||process.env.FLY_APP_NAME||process.env.RAILWAY_ENVIRONMENT);
  const isLoopback=/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL??'');
  const webhookRequired=inferredMode==='live'&&isCloudProd;
  const ready=keyPrefixValid&&keySecretConfigured&&(!webhookRequired||webhookSecretConfigured);
  const sandboxAllowed=(process.env.NODE_ENV!=='production'||(isLoopback&&!isCloudProd))&&!ready&&process.env.ZYNTEK_DISABLE_SANDBOX!=='1';

  const warnings:string[]=[];
  if(!keyIdConfigured) {
    warnings.push('RAZORPAY_KEY_ID is not set.');
  } else if(!keyPrefixValid) {
    warnings.push(`RAZORPAY_KEY_ID does not start with "${expectedPrefix}" for RAZORPAY_MODE="${inferredMode}".`);
  }
  if(!keySecretConfigured)warnings.push('RAZORPAY_KEY_SECRET is not set.');
  if(!webhookSecretConfigured)warnings.push('RAZORPAY_WEBHOOK_SECRET is not set (required to verify /api/webhook/razorpay & /api/webhooks/razorpay).');
  if(!ready&&isCloudProd)warnings.push('Cloud production detected with incomplete Razorpay configuration; sandbox fallback is disabled.');

  const mode:RazorpayDiagnosticMode=ready
    ?(inferredMode==='live'?'LIVE':'TEST')
    :(keyPrefixValid&&keySecretConfigured?(inferredMode==='live'?'LIVE':'TEST'):'SANDBOX_FALLBACK');

  return {
    mode,
    configuredMode:inferredMode,
    ready,
    keyIdConfigured,
    keyIdMasked:maskRazorpayKeyId(keyId),
    keyPrefixValid,
    keySecretConfigured,
    webhookSecretConfigured,
    sandboxAllowed,
    isCloudProd,
    warnings,
  };
}

export function getRazorpayConfig():RazorpayConfig {
  const diag=getRazorpayDiagnostics();
  const keyId=(process.env.RAZORPAY_KEY_ID??'').trim();
  return {
    mode:diag.configuredMode,
    ready:diag.ready,
    keyId:diag.ready?keyId:'',
    sandboxAllowed:diag.sandboxAllowed,
  };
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

export async function razorpayApiRequest(
  path:string,
  body?:Record<string,unknown>,
  headers?:Record<string,string>,
  method?:'GET'|'POST'|'PATCH',
) {
  const {keyId,ready}=getRazorpayConfig();
  if(!ready)throw new Problem('Online payment is awaiting Razorpay configuration.',503);
  const httpMethod=method??(body?'POST':'GET');
  const response=await fetch('https://api.razorpay.com/v1/'+path,{
    method:httpMethod,
    headers:{
      Authorization:'Basic '+Buffer.from(keyId+':'+(process.env.RAZORPAY_KEY_SECRET??'').trim()).toString('base64'),
      'Content-Type':'application/json',
      ...headers,
    },
    body:body&&httpMethod!=='GET'?JSON.stringify(body):undefined,
    cache:'no-store',
    signal:AbortSignal.timeout(12000),
  });
  if(!response.ok) {
    const errBody=(await response.json().catch(()=>null)) as {error?:{description?:string}} | null;
    const desc=errBody?.error?.description;
    throw new Problem(desc?`Razorpay error: ${desc}`:'Razorpay could not complete this request. Please try again or contact support.',502);
  }
  return response.json();
}

export type RazorpayRouteTransport=(
  method:'POST'|'PATCH',
  path:string,
  body:Record<string,unknown>,
  headers?:Record<string,string>,
)=>Promise<Record<string,unknown>>;

let testRouteTransport:RazorpayRouteTransport|null=null;

export function setRouteAdapterForTests(transport:RazorpayRouteTransport|null) {
  testRouteTransport=transport;
}

export function isRazorpayRouteLiveEnabled():boolean {
  if(testRouteTransport)return true;
  const cfg=getRazorpayConfig();
  if(!cfg.ready)return false;
  return cfg.mode==='live'||process.env.RAZORPAY_ROUTE_ALLOW_TEST==='1';
}

async function routeRequest(
  method:'POST'|'PATCH',
  path:string,
  body:Record<string,unknown>,
  headers?:Record<string,string>,
):Promise<Record<string,unknown>> {
  if(testRouteTransport)return testRouteTransport(method,path,body,headers);
  if(!isRazorpayRouteLiveEnabled()) {
    throw new Problem('Razorpay Route is unavailable in the current environment; using Manual Ledger.',409);
  }
  return razorpayApiRequest(path,body,headers,method);
}

export async function createRouteTransfer(params:{
  paymentId:string;
  linkedAccountId:string;
  amountPaise:number;
  currency?:'INR';
  onHold?:boolean;
  onHoldUntilEpoch?:number;
  notes?:Record<string,string>;
  idempotencyKey?:string;
}):Promise<{id:string;status:string;onHold:boolean}> {
  const safeAmount=Math.max(100,Math.round(params.amountPaise));
  const transferPayload:Record<string,unknown>={
    account:params.linkedAccountId,
    amount:safeAmount,
    currency:params.currency??'INR',
    on_hold:params.onHold!==false,
    ...(params.onHold!==false&&params.onHoldUntilEpoch?{on_hold_until:params.onHoldUntilEpoch}:{}),
    ...(params.notes?{notes:params.notes}:{}),
  };
  const headers=params.idempotencyKey?{'X-Razorpay-Idempotency':params.idempotencyKey}:undefined;
  const res=await routeRequest(
    'POST',
    `payments/${encodeURIComponent(params.paymentId)}/transfers`,
    {transfers:[transferPayload]},
    headers,
  );
  const first=Array.isArray(res.items)?(res.items[0] as Record<string,unknown>|undefined):res;
  const transferId=String(first?.id??res.id??'');
  if(!transferId)throw new Problem('Razorpay Route did not return a transfer ID.',502);
  return {
    id:transferId,
    status:String(first?.status??'created'),
    onHold:Boolean(first?.on_hold??params.onHold!==false),
  };
}

export async function releaseRouteTransferHold(params:{transferId:string}):Promise<{id:string;onHold:boolean}> {
  const res=await routeRequest(
    'PATCH',
    `transfers/${encodeURIComponent(params.transferId)}`,
    {on_hold:false},
  );
  return {
    id:String(res.id??params.transferId),
    onHold:Boolean(res.on_hold??false),
  };
}

export async function reverseRouteTransfer(params:{
  transferId:string;
  amountPaise?:number;
  notes?:Record<string,string>;
}):Promise<{id:string;amount:number}> {
  const body:Record<string,unknown>={
    ...(params.amountPaise!=null?{amount:Math.max(100,Math.round(params.amountPaise))}:{}),
    ...(params.notes?{notes:params.notes}:{}),
  };
  const res=await routeRequest(
    'POST',
    `transfers/${encodeURIComponent(params.transferId)}/reversals`,
    body,
  );
  return {
    id:String(res.id??''),
    amount:Number(res.amount??params.amountPaise??0),
  };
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

export async function testRazorpayConnection():Promise<RazorpayConnectionTestResult> {
  const started=Date.now();
  const diagnostics=getRazorpayDiagnostics();
  const keyId=(process.env.RAZORPAY_KEY_ID??'').trim();
  const keySecret=(process.env.RAZORPAY_KEY_SECRET??'').trim();

  if(diagnostics.keyPrefixValid&&diagnostics.keySecretConfigured) {
    try {
      const response=await fetch('https://api.razorpay.com/v1/orders?count=1',{
        method:'GET',
        headers:{
          Authorization:'Basic '+Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
          'Content-Type':'application/json',
        },
        cache:'no-store',
        signal:AbortSignal.timeout(10000),
      });
      const latencyMs=Date.now()-started;
      if(response.ok) {
        return {
          ok:true,
          mode:diagnostics.mode,
          latencyMs,
          httpStatus:response.status,
          message:diagnostics.webhookSecretConfigured
            ?`Connected to Razorpay ${diagnostics.mode} API (HTTP ${response.status}). Webhook secret is configured.`
            :`Connected to Razorpay ${diagnostics.mode} API (HTTP ${response.status}), but RAZORPAY_WEBHOOK_SECRET is still missing.`,
          diagnostics,
        };
      }
      const errBody=(await response.json().catch(()=>null)) as {error?:{description?:string}} | null;
      return {
        ok:false,
        mode:diagnostics.mode,
        latencyMs,
        httpStatus:response.status,
        message:errBody?.error?.description
          ?`Razorpay API rejected credentials (HTTP ${response.status}): ${errBody.error.description}`
          :`Razorpay API returned HTTP ${response.status}. Verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.`,
        diagnostics,
      };
    } catch(err) {
      const cause=(err as {cause?:{code?:string;message?:string}} | null)?.cause;
      const detail=cause?.code||cause?.message||(err instanceof Error?err.message:'unknown error');
      return {
        ok:false,
        mode:diagnostics.mode,
        latencyMs:Date.now()-started,
        message:`Network error contacting Razorpay (${detail}).`,
        diagnostics,
      };
    }
  }

  if(diagnostics.sandboxAllowed) {
    const sampleOrder='order_sandbox_selftest';
    const samplePay='pay_sandbox_selftest';
    const sig=signLocalSandboxPayment(sampleOrder,samplePay);
    const validOk=verifyLocalSandboxPayment(sampleOrder,samplePay,sig);
    const tamperRejected=!verifyLocalSandboxPayment(sampleOrder,samplePay,sig.replace(/^./,sig[0]==='a'?'b':'a'));
    const ok=validOk&&tamperRejected;
    return {
      ok,
      mode:'SANDBOX_FALLBACK',
      latencyMs:Date.now()-started,
      message:ok
        ?'Local Signed Sandbox HMAC self-test passed. Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in .env to enable live Razorpay checkout.'
        :'Local sandbox HMAC self-test failed.',
      diagnostics,
    };
  }

  return {
    ok:false,
    mode:'SANDBOX_FALLBACK',
    latencyMs:Date.now()-started,
    message:'Razorpay keys are missing or invalid and local sandbox fallback is disabled in cloud production.',
    diagnostics,
  };
}
