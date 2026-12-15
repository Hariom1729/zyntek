#!/usr/bin/env node
/**
 * ZYNTEK Razorpay Diagnostic CLI (`npm run check:razorpay`)
 *
 * Inspects env configuration, key prefixes, webhook secret readiness,
 * and verifies live Razorpay API connectivity (or local signed sandbox HMAC).
 */
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';

if(!process.env.__ZYNTEK_TSX_REEXEC) {
  const npx=process.platform==='win32'?'npx.cmd':'npx';
  const proxyEnv=(process.env.HTTPS_PROXY||process.env.https_proxy)?{NODE_USE_ENV_PROXY:'1'}:{};
  const result=spawnSync(npx,['tsx',import.meta.filename,...process.argv.slice(2)],{
    stdio:'inherit',
    env:{...process.env,...proxyEnv,__ZYNTEK_TSX_REEXEC:'1'},
  });
  process.exit(result.status??1);
}

function loadDotEnv() {
  const envPath=resolve(process.cwd(),'.env');
  if(!existsSync(envPath))return;
  const content=readFileSync(envPath,'utf8');
  for(const rawLine of content.split(/\r?\n/)) {
    const line=rawLine.trim();
    if(!line||line.startsWith('#'))continue;
    const eq=line.indexOf('=');
    if(eq<=0)continue;
    const key=line.slice(0,eq).trim();
    let value=line.slice(eq+1).trim();
    if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'"))) {
      value=value.slice(1,-1);
    }
    if(process.env[key]===undefined||process.env[key]==='') {
      process.env[key]=value;
    }
  }
}

loadDotEnv();

const {testRazorpayConnection}=await import('../backend/commerce/razorpay-server');

const result=await testRazorpayConnection();
const d=result.diagnostics;

console.log('\n╔══════════════════════════════════════════════════════════╗');
console.log('║          ZYNTEK Razorpay Payment Diagnostic             ║');
console.log('╚══════════════════════════════════════════════════════════╝');
console.log(`Mode:                   ${d.mode} (RAZORPAY_MODE=${d.configuredMode})`);
console.log(`Gateway Ready:          ${d.ready?'YES':'NO'}`);
console.log(`Key ID Configured:      ${d.keyIdConfigured?`YES (${d.keyIdMasked})`:'NO'}`);
console.log(`Key Prefix Valid:       ${d.keyPrefixValid?'YES':'NO'}`);
console.log(`Key Secret Configured:  ${d.keySecretConfigured?'YES':'NO'}`);
console.log(`Webhook Secret Set:     ${d.webhookSecretConfigured?'YES':'NO'}`);
console.log(`Local Sandbox Fallback: ${d.sandboxAllowed?'ENABLED (local dev only)':'DISABLED'}`);
console.log(`Webhook Endpoints:      /api/webhook/razorpay & /api/webhooks/razorpay`);
console.log(`Self-Test Result:       ${result.ok?'PASS':'FAIL'} (${result.latencyMs}ms)`);
console.log(`Details:                ${result.message}`);

if(d.warnings.length) {
  console.log('\nWarnings:');
  for(const w of d.warnings)console.log(`  - ${w}`);
}
console.log('');

process.exit(result.ok?0:1);
