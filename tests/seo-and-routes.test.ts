import assert from 'node:assert/strict';
import test from 'node:test';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import robots from '../app/robots';
import sitemap from '../app/sitemap';
import {
  buildBaseCompanyGraph,
  buildProductJsonLd,
  buildServiceJsonLd,
  buildWarehouseJsonLd,
  isPrivateNoindexPath,
  PUBLIC_STATIC_SITEMAP_PATHS,
  ROBOTS_DISALLOW_PATHS,
  serializeJsonLd,
} from '@shared/seo-helpers';

function collectTsFiles(dir:string):string[] {
  const out:string[]=[];
  for(const entry of readdirSync(dir)) {
    const full=join(dir,entry);
    if(statSync(full).isDirectory())out.push(...collectTsFiles(full));
    else if(/\.(ts|tsx)$/.test(entry))out.push(full);
  }
  return out;
}

test('SEO helpers classify public vs private noindex paths accurately',()=>{
  for(const priv of ['/account','/account/bookings','/seller','/seller/billing','/admin','/admin/control-center','/login','/register','/cart','/checkout','/warehouse-booking/checkout','/warehouse-booking/confirmation/ZB-123']) {
    assert.equal(isPrivateNoindexPath(priv),true,`Expected ${priv} to be private noindex`);
  }
  for(const pub of ['/','/services','/services/warehouse-storage','/products','/products/kraft-box','/warehouses','/warehouse-booking','/warehouse-booking/ranchi-layout-preview/map','/track','/blog','/faq']) {
    assert.equal(isPrivateNoindexPath(pub),false,`Expected ${pub} to be indexable`);
  }
});

test('JSON-LD schema builders emit valid Schema.org graphs and escape HTML tags',()=>{
  const company=buildBaseCompanyGraph({brand:'ZYNTEK',email:'ops@zyntek.in',phone:'+91-9999999999',address:'Ranchi, India',baseUrl:'https://zyntek.example'});
  const service=buildServiceJsonLd({name:'Marketplace Account Management',description:'Amazon & Flipkart ops',path:'/services/mp',baseUrl:'https://zyntek.example'});
  const product=buildProductJsonLd({name:'Carton <script>',description:'Heavy box',sku:'SKU-1',path:'/products/box',images:['/images/products/box.webp'],price:449,inStock:true,baseUrl:'https://zyntek.example'});
  const warehouse=buildWarehouseJsonLd({name:'Ranchi Fulfillment Hub',description:'Main hub',path:'/warehouses/ranchi',address:'Ranchi, JH',telephone:'+91-9999999999',openingHours:'08:00-20:00',baseUrl:'https://zyntek.example'});

  const raw=serializeJsonLd([...company,service,product,warehouse]);
  assert.equal(raw.includes('<script>'),false,'Raw <script> tag must be escaped in JSON-LD');
  const parsed=JSON.parse(raw.replaceAll('\\u003c','<'));
  assert.equal(parsed['@context'],'https://schema.org');
  const types=parsed['@graph'].flatMap((n:Record<string,unknown>)=>Array.isArray(n['@type'])?n['@type']:[n['@type']]);
  assert.ok(types.includes('Organization'));
  assert.ok(types.includes('WebSite'));
  assert.ok(types.includes('Service'));
  assert.ok(types.includes('Product'));
  assert.ok(types.includes('LocalBusiness'));
  assert.equal(product.offers?.priceCurrency,'INR');
  assert.equal(product.offers?.availability,'https://schema.org/InStock');
});

test('robots.ts and sitemap.ts output valid crawl directives and live public URLs',async()=>{
  const r=robots();
  assert.ok(!Array.isArray(r.rules));
  const rule=Array.isArray(r.rules)?r.rules[0]:r.rules;
  assert.equal(rule.allow,'/');
  for(const p of ROBOTS_DISALLOW_PATHS) {
    assert.ok(Array.isArray(rule.disallow)&&rule.disallow.includes(p),`robots.txt missing disallow ${p}`);
  }
  assert.ok(typeof r.sitemap==='string'&&r.sitemap.endsWith('/sitemap.xml'));

  const entries=await sitemap();
  assert.ok(entries.length>=PUBLIC_STATIC_SITEMAP_PATHS.length);
  const paths=new Set(entries.map(item=>new URL(item.url).pathname));
  for(const expected of ['/','/services','/products','/warehouses','/warehouse-booking','/track','/blog']) {
    assert.ok(paths.has(expected),`sitemap missing ${expected}`);
  }
  for(const forbidden of ['/admin','/account','/seller','/login','/checkout','/warehouse-booking/checkout']) {
    assert.equal(paths.has(forbidden),false,`sitemap must exclude private route ${forbidden}`);
  }
});

test('zero "use client" components import server-only modules',()=>{
  const forbidden=/from\s+['"](@backend\/[^'"]+|@ml\/server\/[^'"]+|@\/lib\/commerce|@\/lib\/auth|@\/lib\/page-loaders|next\/headers|@prisma\/client|pdf-lib)['"]/;
  const roots=['frontend','ml/client','app'].filter(d=>{try{return statSync(d).isDirectory();}catch{return false;}});
  const violations:string[]=[];
  for(const root of roots) {
    for(const file of collectTsFiles(root)) {
      const src=readFileSync(file,'utf8');
      if(!/^\s*['"]use client['"]\s*;?/.test(src))continue;
      if(forbidden.test(src))violations.push(file);
    }
  }
  assert.deepEqual(violations,[]);
});
