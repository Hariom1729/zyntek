import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {db,get} from '../lib/db';
import {cropBox} from '../lib/media';
import {cataloguePhotos,decorateCatalogue} from '../lib/catalogue-media';
import type {Row} from '../lib/db';

const origin=process.env.TEST_APP_URL??'http://localhost:3000';
test('crop focal points stay within the image bounds',()=>{
  assert.deepEqual(cropBox(1600,1000,.8,{x:1,y:.5}),{width:800,height:1000,left:800,top:0});
  assert.deepEqual(cropBox(1000,2000,1.6,{x:.5,y:0}),{width:1000,height:625,left:0,top:0});
});

test('catalogue uses owned images before a relevant category photo and leaves unknown categories neutral',()=>{
  const category={src:'/fixture-electronics.webp',alt:'Headphones and a keyboard'};
  const actual={src:'/fixture-camera.webp',alt:'A compact camera'};
  const replacement={src:'/fixture-camera-side.webp',alt:'Side of the compact camera'};
  const assets=new Map([['stock-electronics',category],['actual-image',actual],['side-image',replacement]]);
  const item:Row={key:'camera',kind:'product',title:'Compact camera',category:'Electronics',ownerId:null,createdAt:'',updatedAt:''};
  assert.equal(cataloguePhotos(item,assets)[0]?.src,category.src);
  const uploaded={...item,media:['actual-image','side-image'],thumbnailMedia:'side-image'};
  assert.deepEqual(cataloguePhotos(uploaded,assets).map(photo=>photo.src),[actual.src,replacement.src]);
  assert.equal(cataloguePhotos(uploaded,assets)[0]?.fallback?.src,category.src);
  assert.equal(decorateCatalogue(uploaded,assets).thumbnail?.src,replacement.src);
  assert.equal(cataloguePhotos({...item,title:'Custom sample',category:''},assets).length,0);
});

test('admin can upload, crop, publish, assign, replace and hide responsive media',async()=>{
  const id='media-test-'+randomUUID(),email=id+'@example.invalid';
  const source=await readFile('public/editorial/catalogue.webp'),replacement=await readFile('public/editorial/fulfillment.webp');
  const headers={origin,'content-type':'application/json'};
  const json=async(path:string,data:unknown,cookie?:string)=>fetch(origin+'/api/'+path,{method:'POST',headers:{...headers,...(cookie?{cookie}:{})},body:JSON.stringify(data)});
  const revisions:string[]=[];
  let key:string|undefined;
  const imageKeys:string[]=[];
  try {
    const login=await json('register',{email,name:'Media fixture',password:randomUUID()});
    assert.equal(login.status,200,await login.clone().text());
    const cookie=login.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const metadata={title:'Photo fixture',alt:'Studio image of three kraft cartons',folder:'Fixture',tags:['catalogue'],caption:'Test caption',published:false};
    const upload=(metadata:unknown,file?:Buffer,target=key??'')=>{
      const form=new FormData();
      form.set('metadata',JSON.stringify(metadata));
      if(file)form.set('file',new Blob([new Uint8Array(file)],{type:'image/webp'}),'fixture.webp');
      return fetch(origin+'/api/media-library'+(target?'/'+target:''),{method:'POST',headers:{origin,cookie},body:form});
    };
    assert.equal((await upload(metadata,source)).status,403);
    await db.user.update({where:{email},data:{role:'super-admin'}});
    const created=await upload(metadata,source);
    assert.equal(created.status,201,await created.clone().text());
    const asset=await created.json();key=asset.key;
    imageKeys.push(asset.key);
    revisions.push(asset.revision);
    assert.ok(asset.originalBytes>0&&asset.desktopBytes>0&&asset.mobileBytes>0);
    const endpoint='/api/media-file/'+key;
    assert.equal((await fetch(origin+endpoint+'/desktop')).status,404);
    const preview=await fetch(origin+endpoint+'/source?preview=1',{headers:{cookie}});
    assert.equal(preview.status,200);
    assert.equal(preview.headers.get('cache-control'),'private, no-store');
    const update=await upload({...metadata,published:true,mobileCrop:{x:.9,y:.5}},replacement);
    assert.equal(update.status,200,await update.clone().text());
    const changed=await update.json();
    revisions.push(changed.revision);
    assert.notEqual(changed.revision,asset.revision);
    for(const variant of ['desktop','mobile']){
      const photo=await fetch(origin+endpoint+'/'+variant);
      assert.equal(photo.status,200);
      assert.equal(photo.headers.get('content-type'),'image/webp');
      assert.ok((await photo.arrayBuffer()).byteLength>0);
    }
    const product=await json('admin/product',{key:id,data:{title:'Media fixture product',sku:id,description:'A temporary validation product.',price:100,priceType:'fixed',stock:4,published:true,checkout:false,quotes:true,variants:[{key:'standard',title:'Standard',sku:id+'-standard',stock:4}]}},cookie);
    assert.equal(product.status,200);
    const assign=await json('media-library/assign/'+key,{kind:'product',reference:id},cookie);
    assert.equal(assign.status,200,await assign.clone().text());
    assert.deepEqual((await get('product',id))?.media,[key]);
    assert.match(await (await fetch(origin+'/products/'+id)).text(),/Studio image of three kraft cartons/);
    const secondUpload=await upload({...metadata,title:'Side photo',alt:'Boxes in a fulfillment centre',published:true},replacement,'');
    assert.equal(secondUpload.status,201,await secondUpload.clone().text());
    const second=await secondUpload.json();
    imageKeys.push(second.key);
    revisions.push(second.revision);
    const service=await json('admin/service',{key:id,data:{
      title:'Fixture order processing',description:'A temporary service used to verify gallery operations.',
      group:'fulfillment',priceType:'quote',published:true,
    }},cookie);
    assert.equal(service.status,200,await service.clone().text());
    for(const assetKey of [key,second.key]) {
      assert.equal((await json('media-library/assign/'+assetKey,{kind:'service',reference:id},cookie)).status,200);
    }
    assert.deepEqual((await get('service',id))?.media,[key,second.key]);
    assert.equal((await json('media-library/gallery',{kind:'service',reference:id,key:second.key,operation:'earlier'},cookie)).status,200);
    assert.deepEqual((await get('service',id))?.media,[second.key,key]);
    assert.equal((await json('media-library/assign/'+second.key,{kind:'product',reference:id,slot:'thumbnail'},cookie)).status,200);
    assert.equal((await get('product',id))?.thumbnailMedia,second.key);
    assert.equal((await json('media-library/assign/'+second.key,{kind:'product',reference:id,slot:'variant:standard'},cookie)).status,200);
    assert.equal((await get('product',id))?.variants[0].imageMedia,second.key);
    assert.equal((await json('media-library/gallery',{kind:'service',reference:id,key:second.key,operation:'remove'},cookie)).status,200);
    assert.deepEqual((await get('service',id))?.media,[key]);
    assert.equal((await json('media-library/archive/'+key,{},cookie)).status,200);
    assert.equal((await fetch(origin+endpoint+'/desktop')).status,404);
    assert.doesNotMatch(await (await fetch(origin+'/products/'+id)).text(),/Studio image of three kraft cartons/);
  } finally {
    await db.entry.deleteMany({where:{OR:[{key:id},...imageKeys.flatMap(key=>[{key},{kind:'audit',data:{path:['reference'],equals:key}}]),{kind:'audit',data:{path:['reference'],equals:id}}]}});
    await db.user.deleteMany({where:{email}});
    if(!process.env.S3_BUCKET)await Promise.all(revisions.flatMap(revision=>['desktop','mobile','original'].map(variant=>unlink((process.env.ZYNTEK_MEDIA_DIR||'data/media')+'/'+revision+'.'+variant).catch(()=>{}))));
    await db.$disconnect();
  }
});
