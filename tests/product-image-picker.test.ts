import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {test} from 'node:test';
import sharp from 'sharp';
import {db,get} from '@backend/db/db';
import {createSessionRecord,sessionName} from '@backend/auth/auth';
import {hashPassword} from '@backend/db/crypto';
import {assertSafeRemoteImageUrl,unwrapGoogleImageUrl} from '@backend/ops/media-import';

const origin=process.env.TEST_APP_URL??'http://localhost:3000';
const tag='media-test-'+randomBytes(4).toString('hex');

async function registerUser(name:string,opts:{accountType?:'customer'|'seller';role?:string}={}) {
  const email=`${tag}-${name}`.toLowerCase()+'@example.invalid';
  const role=opts.role??(opts.accountType==='seller'?'seller':'customer');
  const row=await db.user.create({
    data:{
      email,
      name,
      role,
      passwordHash:await hashPassword(`Pass!${randomBytes(12).toString('hex')}`),
    },
  });
  if(opts.accountType==='seller') {
    await db.sellerProfile.create({
      data:{
        userId:row.id,
        businessName:`${name} Business`,
        verificationStatus:'UNVERIFIED',
      },
    });
  }
  const sess=await createSessionRecord({id:row.id,role:row.role});
  return {user:row,email,cookie:`${sessionName}=${sess.token}`};
}

test('unwrapGoogleImageUrl extracts imgurl from Google imgres links and rejects unsafe schemes',()=>{
  assert.equal(
    unwrapGoogleImageUrl('https://www.google.com/imgres?imgurl=https%3A%2F%2Fcdn.example.com%2Fbox.jpg&imgrefurl=https%3A%2F%2Fexample.com'),
    'https://cdn.example.com/box.jpg',
  );
  assert.equal(
    unwrapGoogleImageUrl('https://cdn.example.com/direct.png'),
    'https://cdn.example.com/direct.png',
  );
  for(const bad of [
    '',
    'http://cdn.example.com/insecure.jpg',
    'javascript:alert(1)',
    'data:image/png;base64,iVBORw0KGgo=',
    'https://user:pass@cdn.example.com/a.jpg',
  ]) {
    assert.throws(()=>unwrapGoogleImageUrl(bad),/HTTPS|URL/i);
  }
});

test('assertSafeRemoteImageUrl blocks loopback, link-local, metadata, and RFC1918 private hosts',async()=>{
  for(const target of [
    'https://127.0.0.1/secret.png',
    'https://localhost/secret.png',
    'https://169.254.169.254/latest/meta-data/',
    'https://10.0.0.1/internal.png',
    'https://192.168.1.50/lan.png',
    'https://172.16.0.5/corp.png',
    'https://[::1]/loop.png',
    'http://example.com/non-tls.png',
  ]) {
    await assert.rejects(()=>assertSafeRemoteImageUrl(target),/security|HTTPS|resolve/i);
  }
});

test('Admin and Seller product image upload, WebP serving, Google search, SSRF block, and seller product isolation work end-to-end',async()=>{
  const createdUserEmails:string[]=[];
  const createdMediaKeys:string[]=[];
  const createdProductKeys:string[]=[];
  const createdRevisions:string[]=[];

  try {
    const admin=await registerUser('admin',{role:'super-admin'});
    const sellerA=await registerUser('sellerA',{accountType:'seller'});
    const sellerB=await registerUser('sellerB',{accountType:'seller'});
    const customer=await registerUser('customer',{accountType:'customer'});
    createdUserEmails.push(admin.email,sellerA.email,sellerB.email,customer.email);

    const pngBuffer=await sharp({
      create:{width:24,height:24,channels:3,background:{r:197,g:160,b:89}},
    }).png().toBuffer();

    // 1. Unauthenticated / customer upload & google-search must be rejected
    assert.equal((await fetch(origin+'/api/media/google-search?q=cartons')).status,401);
    assert.equal((await fetch(origin+'/api/media/google-search?q=cartons',{headers:{cookie:customer.cookie}})).status,403);

    // 2. Google search returns structured payload for Seller and Admin
    const gRes=await fetch(origin+'/api/media/google-search?q=shipping+cartons',{headers:{cookie:sellerA.cookie}});
    assert.equal(gRes.status,200,await gRes.clone().text());
    const gJson=await gRes.json() as {configured:boolean;googleImagesUrl:string;items:unknown[]};
    assert.equal(typeof gJson.configured,'boolean');
    assert.ok(gJson.googleImagesUrl.includes('tbm=isch')&&gJson.googleImagesUrl.includes('shipping'));
    assert.ok(Array.isArray(gJson.items));

    // 3. SSRF remote URL import is rejected over HTTP
    const ssrfRes=await fetch(origin+'/api/media/import-url',{
      method:'POST',
      headers:{'content-type':'application/json',origin,cookie:sellerA.cookie},
      body:JSON.stringify({url:'https://169.254.169.254/latest/meta-data'}),
    });
    assert.equal(ssrfRes.status,400);

    // 4. Seller multipart upload -> serves WebP cleanly via /api/media-file/:key/desktop
    const formA=new FormData();
    formA.set('file',new File([new Uint8Array(pngBuffer)],'kraft-box.png',{type:'image/png'}));
    formA.set('title','Kraft Carton Hero');
    formA.set('folder','Seller Products');
    const upSellerRes=await fetch(origin+'/api/media/upload',{
      method:'POST',
      headers:{origin,cookie:sellerA.cookie},
      body:formA,
    });
    assert.equal(upSellerRes.status,201,await upSellerRes.clone().text());
    const upSellerJson=await upSellerRes.json() as {key:string;src:string;revision:string;published:boolean};
    createdMediaKeys.push(upSellerJson.key);
    createdRevisions.push(upSellerJson.revision);
    assert.equal(upSellerJson.published,true);

    const serveRes=await fetch(origin+upSellerJson.src);
    assert.equal(serveRes.status,200);
    assert.equal(serveRes.headers.get('content-type'),'image/webp');

    // 5. Admin multipart upload
    const formAdmin=new FormData();
    formAdmin.set('file',new File([new Uint8Array(pngBuffer)],'admin-scanner.png',{type:'image/png'}));
    const upAdminRes=await fetch(origin+'/api/media/upload',{
      method:'POST',
      headers:{origin,cookie:admin.cookie},
      body:formAdmin,
    });
    assert.equal(upAdminRes.status,201,await upAdminRes.clone().text());
    const upAdminJson=await upAdminRes.json() as {key:string;revision:string};
    createdMediaKeys.push(upAdminJson.key);
    createdRevisions.push(upAdminJson.revision);

    // 6. Seller A creates product with Seller A's uploaded image; unverified seller forces draft (`published: false`)
    const prodCreateRes=await fetch(origin+'/api/seller/products',{
      method:'POST',
      headers:{'content-type':'application/json',origin,cookie:sellerA.cookie},
      body:JSON.stringify({
        data:{
          title:`${tag} Box 50`,
          sku:`SKU-${tag.toUpperCase()}`,
          category:'Packaging Supplies',
          priceType:'fixed',
          price:1299,
          stock:40,
          checkout:true,
          quotes:true,
          published:true, // should be forced false while unverified
          description:'Heavy duty corrugated cartons with uploaded photo',
          media:[upSellerJson.key],
          imageMedia:upSellerJson.key,
          thumbnailMedia:upSellerJson.key,
        },
      }),
    });
    assert.equal(prodCreateRes.status,200,await prodCreateRes.clone().text());
    const prodCreateJson=await prodCreateRes.json() as {key:string;verified:boolean;product:{key:string;published:boolean;media:string[]}};
    createdProductKeys.push(prodCreateJson.key);
    assert.equal(prodCreateJson.verified,false);
    assert.equal(prodCreateJson.product.published,false);
    assert.deepEqual(prodCreateJson.product.media,[upSellerJson.key]);

    // 7. Seller B cannot edit Seller A's product OR attach Seller A's media key (strict 403 isolation)
    const crossEditRes=await fetch(origin+'/api/seller/products',{
      method:'POST',
      headers:{'content-type':'application/json',origin,cookie:sellerB.cookie},
      body:JSON.stringify({
        key:prodCreateJson.key,
        data:{
          title:'Hijacked Title',
          sku:'HIJACK',
          priceType:'fixed',
          price:1,
          stock:1,
          checkout:true,
          quotes:true,
          published:false,
          description:'Hijack attempt',
        },
      }),
    });
    assert.equal(crossEditRes.status,403);

    const crossMediaRes=await fetch(origin+'/api/seller/products',{
      method:'POST',
      headers:{'content-type':'application/json',origin,cookie:sellerB.cookie},
      body:JSON.stringify({
        data:{
          title:`${tag} Seller B Unauthorized Image`,
          sku:'SB-01',
          priceType:'fixed',
          price:999,
          stock:5,
          checkout:true,
          quotes:true,
          published:false,
          description:'Trying to attach another seller image',
          media:[upSellerJson.key],
        },
      }),
    });
    assert.equal(crossMediaRes.status,403);

    // 8. Verified Seller A can publish live
    await db.sellerProfile.update({where:{userId:sellerA.user.id},data:{verificationStatus:'VERIFIED'}});
    const verifiedEditRes=await fetch(origin+'/api/seller/products',{
      method:'POST',
      headers:{'content-type':'application/json',origin,cookie:sellerA.cookie},
      body:JSON.stringify({
        key:prodCreateJson.key,
        data:{
          title:`${tag} Box 50 Verified`,
          sku:`SKU-${tag.toUpperCase()}`,
          category:'Packaging Supplies',
          priceType:'fixed',
          price:1199,
          stock:45,
          checkout:true,
          quotes:true,
          published:true,
          description:'Verified live corrugated cartons',
          media:[upSellerJson.key],
          imageMedia:upSellerJson.key,
          thumbnailMedia:upSellerJson.key,
        },
      }),
    });
    assert.equal(verifiedEditRes.status,200,await verifiedEditRes.clone().text());
    const savedProd=await get('product',prodCreateJson.key);
    assert.equal(savedProd?.published,true);
    assert.equal(savedProd?.price,1199);

    // 9. List seller products scoped strictly to Seller A
    const listA=await fetch(origin+'/api/seller/products',{headers:{cookie:sellerA.cookie}});
    assert.equal(listA.status,200);
    const listAJson=await listA.json() as {products:Array<{key:string}>;media:Array<{key:string}>;verified:boolean};
    assert.equal(listAJson.verified,true);
    assert.ok(listAJson.products.some(p=>p.key===prodCreateJson.key));
    assert.ok(listAJson.media.some(m=>m.key===upSellerJson.key));

    const listB=await fetch(origin+'/api/seller/products',{headers:{cookie:sellerB.cookie}});
    assert.equal(listB.status,200);
    const listBJson=await listB.json() as {products:Array<{key:string}>;media:Array<{key:string}>};
    assert.equal(listBJson.products.some(p=>p.key===prodCreateJson.key),false);
    assert.equal(listBJson.media.some(m=>m.key===upSellerJson.key),false);
  } finally {
    if(createdProductKeys.length)await db.entry.deleteMany({where:{kind:'product',key:{in:createdProductKeys}}});
    if(createdMediaKeys.length)await db.entry.deleteMany({where:{kind:'media',key:{in:createdMediaKeys}}});
    if(createdRevisions.length) {
      const blobKeys=createdRevisions.flatMap(rev=>['original','desktop','mobile'].map(v=>`${rev}.${v}`));
      await db.entry.deleteMany({where:{kind:'media-blob',key:{in:blobKeys}}});
      const dir=process.env.ZYNTEK_MEDIA_DIR||join(process.cwd(),'data','media');
      await Promise.allSettled(blobKeys.map(k=>unlink(join(dir,k))));
    }
    if(createdUserEmails.length) {
      for(const em of createdUserEmails) {
        await db.entry.deleteMany({where:{kind:'audit',data:{path:['actor'],equals:em}}});
      }
      await db.user.deleteMany({where:{email:{in:createdUserEmails}}});
    }
    await db.rateLimit.deleteMany({where:{key:{startsWith:'register:ip:'}}});
  }
});
