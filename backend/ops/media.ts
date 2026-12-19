import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import sharp from 'sharp';
sharp.concurrency(1);
sharp.cache(false);
import {GetObjectCommand,PutObjectCommand,DeleteObjectCommand,S3Client} from '@aws-sdk/client-s3';
import {z} from 'zod';
import {db,get,list,save,transaction,type Row,type RecordData} from '@backend/db/db';
import {allowed,permit,Problem,user} from '@backend/auth/auth';
import {ref} from '@backend/commerce/commerce';
import {revalidateStorefront} from '@backend/api/revalidate';
import {DEFAULT_MAX_UPLOAD_BYTES,validateUploadedFileBytes} from './upload-security';
import {type Visual,mediaKeyPattern,siteImageSlots} from '@shared/visuals';

const mediaTypes=['image/jpeg','image/png','image/webp','image/avif'];
const variants=['original','desktop','mobile'] as const;
type Variant=typeof variants[number];
const saveFolder=()=>process.env.ZYNTEK_MEDIA_DIR||join(process.cwd(),'data','media');
function resolveContainedPath(baseDir:string,rel:string):string {
  const root=resolve(baseDir);
  const clean=rel.replace(/^\/+/,'');
  const full=resolve(root,clean);
  if(!full.startsWith(root+sep))throw new Problem('Invalid file path.',404);
  return full;
}
const cropSchema=z.object({x:z.number().min(0).max(1),y:z.number().min(0).max(1)});
export const mediaMetadata=z.object({
  title:z.string().trim().min(1).max(150),alt:z.string().trim().min(1).max(250),caption:z.string().max(400).default(''),
  source:z.union([z.literal(''),z.url({protocol:/^https$/})]).optional(),
  folder:z.string().trim().max(80).default(''),tags:z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  published:z.boolean().default(false),desktopCrop:cropSchema.default({x:.5,y:.5}),mobileCrop:cropSchema.default({x:.5,y:.5}),
});
type Meta=z.infer<typeof mediaMetadata>;
function backend() {
  const {S3_BUCKET,S3_ACCESS_KEY_ID,S3_SECRET_ACCESS_KEY,S3_ENDPOINT,S3_REGION}=process.env;
  if(S3_BUCKET&&S3_ACCESS_KEY_ID&&S3_SECRET_ACCESS_KEY) return {
    mode:'s3' as const,
    bucket:S3_BUCKET,client:new S3Client({region:S3_REGION||'auto',endpoint:S3_ENDPOINT,forcePathStyle:!!S3_ENDPOINT,
      credentials:{accessKeyId:S3_ACCESS_KEY_ID,secretAccessKey:S3_SECRET_ACCESS_KEY}}),
  };
  const isLocal=process.env.NODE_ENV!=='production'||/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL??'');
  if(isLocal) return {mode:'fs' as const};
  return {mode:'db' as const};
}
async function object(verb:'get'|'put'|'delete',name:string,value?:Buffer,type?:string):Promise<Buffer|null> {
  if(!/^[a-z0-9-]+\.(?:original|desktop|mobile)$/.test(name)) throw new Problem('Invalid image version.',404);
  const target=backend();
  if(target.mode==='s3') {
    const Key='managed-media/'+name,Bucket=target.bucket;
    if(verb==='put') await target.client.send(new PutObjectCommand({Bucket,Key,Body:value,ContentType:type}));
    if(verb==='delete') await target.client.send(new DeleteObjectCommand({Bucket,Key}));
    if(verb==='get') {
      const result=await target.client.send(new GetObjectCommand({Bucket,Key}));
      return result.Body?Buffer.from(await result.Body.transformToByteArray()):null;
    }
  } else if(target.mode==='fs') {
    const folder=saveFolder(),path=resolveContainedPath(folder,name);
    if(verb==='put'){await mkdir(folder,{recursive:true,mode:0o700});await writeFile(path,value!,{mode:0o600});}
    if(verb==='delete')await unlink(path).catch(error=>{if(error.code!=='ENOENT')throw error;});
    if(verb==='get')return readFile(path);
  } else {
    if(verb==='put') {
      const payload={contentType:type??'application/octet-stream',base64:value!.toString('base64')};
      await db.entry.upsert({
        where:{kind_key:{kind:'media-blob',key:name}},
        update:{data:payload},
        create:{kind:'media-blob',key:name,data:payload},
      });
    } else if(verb==='delete') {
      await db.entry.deleteMany({where:{kind:'media-blob',key:name}});
    } else if(verb==='get') {
      const row=await db.entry.findUnique({where:{kind_key:{kind:'media-blob',key:name}},select:{data:true}});
      const b64=row?.data&&typeof row.data==='object'&&!Array.isArray(row.data)?(row.data as {base64?:unknown}).base64:undefined;
      return typeof b64==='string'?Buffer.from(b64,'base64'):null;
    }
  }
  return null;
}
export function cropBox(width:number,height:number,aspect:number,focus:{x:number;y:number}) {
  const cropWidth=Math.max(1,Math.min(width,Math.round(height*aspect)));
  const cropHeight=Math.max(1,Math.min(height,Math.round(width/aspect)));
  return {
    width:cropWidth,height:cropHeight,
    left:Math.max(0,Math.min(width-cropWidth,Math.round(focus.x*width-cropWidth/2))),
    top:Math.max(0,Math.min(height-cropHeight,Math.round(focus.y*height-cropHeight/2))),
  };
}
async function encode(original:Buffer,meta:Meta,mime?:string) {
  if(mime&&!mediaTypes.includes(mime)) throw new Problem('Choose a JPEG, PNG, WebP or AVIF image.');
  if(original.length>DEFAULT_MAX_UPLOAD_BYTES) throw new Problem('Images must be 10 MB or smaller.',413);
  if(mime) validateUploadedFileBytes(original,mime,{maxBytes:DEFAULT_MAX_UPLOAD_BYTES,allowAvif:true});
  try {
    const decoder=sharp(original,{limitInputPixels:36_000_000,failOn:'error'});
    const input=await decoder.metadata();
    if(!['jpeg','png','webp','heif'].includes(input.format??'')||(input.pages??1)!==1) throw Error('unsupported file');
    const normalized=await decoder.rotate().resize({width:2800,height:2800,fit:'inside',withoutEnlargement:true}).toBuffer({resolveWithObject:true});
    const transform=(name:'desktop'|'mobile',aspect:number,width:number)=>sharp(normalized.data)
      .extract(cropBox(normalized.info.width,normalized.info.height,aspect,meta[name==='desktop'?'desktopCrop':'mobileCrop']))
      .resize({width,withoutEnlargement:true}).webp({quality:name==='desktop'?82:80}).toBuffer({resolveWithObject:true});
    const [desktop,mobile]=await Promise.all([transform('desktop',16/10,1920),transform('mobile',4/5,900)]);
    return {desktop,mobile};
  } catch {throw new Problem('The file could not be decoded as a supported image.');}
}
function storageKey(revision:string,variant:Variant) {return revision+'.'+variant;}
async function removeRevision(revision?:string) {
  if(!revision)return;
  await Promise.allSettled(variants.map(variant=>object('delete',storageKey(revision,variant))));
}
function stockPath(value:unknown):value is string {
  return typeof value==='string'&&/^\/(?:photography\/[a-z-]+|images\/(?:categories|services|walkthrough|products|case-studies|warehouses)\/[a-z0-9-]+)\.webp$/.test(value);
}
export function isMediaAsset(asset:Row) {
  return !!asset.revision||stockPath(asset.staticPath);
}
function assetSource(asset:Row) {
  return asset.revision?object('get',storageKey(asset.revision,'original')):
    stockPath(asset.staticPath)?readFile(join(process.cwd(),'public',asset.staticPath)):null;
}
async function materialize(meta:Meta,previous:Row|null,file:File|null) {
  const changed=!!file||!previous||['desktopCrop','mobileCrop'].some(name=>JSON.stringify(previous[name])!==JSON.stringify(meta[name as 'desktopCrop'|'mobileCrop']));
  if(!changed)return null;
  if(!file&&(!previous||!isMediaAsset(previous))) throw new Problem('Choose an image to upload.');
  if(file&&file.size>DEFAULT_MAX_UPLOAD_BYTES)throw new Problem('Images must be 10 MB or smaller.',413);
  const original=file?Buffer.from(await file.arrayBuffer()):await assetSource(previous!);
  if(!original)throw new Problem('The original image could not be loaded.',404);
  const optimized=await encode(original,meta,file?.type||undefined);
  const revision=randomUUID();
  try {
    await object('put',storageKey(revision,'original'),original,'application/octet-stream');
    await Promise.all(Object.entries(optimized).map(([variant,value])=>object('put',storageKey(revision,variant as Variant),value.data,'image/webp')));
  } catch(error) {await removeRevision(revision);throw error;}
  return {revision,originalBytes:original.length,desktopBytes:optimized.desktop.data.length,mobileBytes:optimized.mobile.data.length,width:optimized.desktop.info.width,height:optimized.desktop.info.height};
}
async function mediaForm(request:Request) {
  const length=Number(request.headers.get('content-length')??0);
  if(length>11_000_000)throw new Problem('Images must be 10 MB or smaller.',413);
  if(!request.body)throw new Problem('Choose an image to upload.');
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];
  let bytes=0;
  for(;;) {
    const {done,value}=await reader.read();
    if(done)break;
    bytes+=value.length;
    if(bytes>11_000_000){await reader.cancel();throw new Problem('Images must be 10 MB or smaller.',413);}
    chunks.push(value);
  }
  return await new Response(Buffer.concat(chunks),{headers:{'content-type':request.headers.get('content-type')??''}}).formData();
}
export async function uploadWarehouseFloorPlan(request:Request,warehouse:string) {
  const actor=await permit('warehouse');
  const facility=await get('warehouse',warehouse);
  if(!facility)throw new Problem('Warehouse not found.',404);
  const fields=await mediaForm(request),file=fields.get('file');
  if(!(file instanceof File)||!file.size)throw new Problem('Choose a floor-plan file.');
  let image:File=file;
  if(file.type==='image/svg+xml'||file.name.toLowerCase().endsWith('.svg')) {
    if(file.size>500_000)throw new Problem('SVG floor plans must be 500 KB or smaller.');
    const svg=await file.text();
    // Only self-contained geometry and labels are accepted. Rasterize before storage.
    const types=new Set(['svg','g','rect','path','line','polyline','polygon','circle','ellipse','text','tspan','title','desc']);
    if(!/^\s*(?:<\?xml[^?]*\?>\s*)?<svg(?:\s|>)/i.test(svg)||
      /<!|<\?(?!xml\s)|url\s*\(|\bhref\s*=|\b(?:on[a-z]+|style|xml:base)\s*=|&(?:#|[a-z]+;)|@import/i.test(svg)||
      [...svg.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)].some(match=>!types.has(match[1])))throw new Problem('Use a self-contained SVG with geometry and text only. Links, scripts, styles and external assets are prohibited.');
    let bytes:Buffer;
    try{bytes=await sharp(Buffer.from(svg),{limitInputPixels:12_000_000}).resize({width:2200,height:1600,fit:'inside',withoutEnlargement:true}).png().toBuffer();}
    catch{throw new Problem('Could not rasterize this SVG. Try exporting it as PNG.');}
    image=new File([new Uint8Array(bytes)],file.name.replace(/\.svg$/i,'.png'),{type:'image/png'});
  }
  const body=new FormData();
  body.set('file',image);
  body.set('metadata',JSON.stringify({title:facility.title+' floor plan',alt:String(fields.get('alt')??facility.title+' floor plan'),folder:'Warehouse floor plans',tags:['floor-plan'],published:false}));
  const uploaded=await writeMedia(new Request(request.url,{method:'POST',body}),undefined,actor,warehouse);
  return {key:uploaded.key,title:uploaded.title,published:uploaded.published,visual:mediaVisual(uploaded,true),floorWarehouse:warehouse};
}
export async function writeMedia(request:Request,key?:string,warehouseActor?:Awaited<ReturnType<typeof permit>>,floorWarehouse?:string) {
  const actor=warehouseActor??await permit('media');
  if(key&&!mediaKeyPattern.test(key))throw new Problem('Invalid image ID.',404);
  const previous=key?await get('media',key):null;
  if(key&&(!previous||previous.archived||!isMediaAsset(previous))) throw new Problem('Image not found.',404);
  const fields=await mediaForm(request);
  const meta=mediaMetadata.parse(JSON.parse(String(fields.get('metadata')??'{}')));
  const selected=fields.get('file');
  const output=await materialize(meta,previous,selected instanceof File&&selected.size?selected:null);
  const id=key??randomUUID();
  const source=meta.source??(output&&selected instanceof File&&selected.size?'':previous?.source??'');
  let entry;
  try {
    entry=await transaction(async client=>{
      if(previous&&(await get('media',id,client))?.updatedAt!==previous.updatedAt) throw new Problem('This image changed. Refresh and try again.',409);
      const result=await save(client,'media',id,{...previous,...meta,...output,source,...(floorWarehouse?{floorWarehouse}:{})},previous?.ownerId??actor.id);
      await save(client,'audit',ref('ZA'),{actor:actor.email,action:previous?'update':'upload',target:'media',reference:id});
      return result;
    });
  }catch(error) {if(output)await removeRevision(output.revision);throw error;}
  if(output&&previous)await removeRevision(previous.revision);
  revalidateStorefront('media',id);
  return entry;
}

export async function createManagedMediaFromBuffer({
  actor,
  buffer,
  mime,
  title,
  alt,
  source='',
  folder='Products',
  tags=[],
  published=true,
}:{
  actor:{id:string;email:string};
  buffer:Buffer;
  mime?:string;
  title:string;
  alt?:string;
  source?:string;
  folder?:string;
  tags?:string[];
  published?:boolean;
}) {
  const cleanTitle=title.trim().slice(0,150)||'Product image';
  const cleanAlt=(alt??'').trim().slice(0,250)||cleanTitle;
  const meta=mediaMetadata.parse({
    title:cleanTitle,
    alt:cleanAlt,
    caption:'',
    source,
    folder:folder.trim().slice(0,80)||'Products',
    tags:tags.map(t=>t.trim()).filter(Boolean).slice(0,20),
    published,
  });
  const optimized=await encode(buffer,meta,mime);
  const revision=randomUUID();
  try {
    await object('put',storageKey(revision,'original'),buffer,'application/octet-stream');
    await Promise.all(Object.entries(optimized).map(([variant,value])=>object('put',storageKey(revision,variant as Variant),value.data,'image/webp')));
  } catch(error) {await removeRevision(revision);throw error;}
  const id=randomUUID();
  const payload={
    ...meta,
    revision,
    originalBytes:buffer.length,
    desktopBytes:optimized.desktop.data.length,
    mobileBytes:optimized.mobile.data.length,
    width:optimized.desktop.info.width,
    height:optimized.desktop.info.height,
  };
  let entry;
  try {
    entry=await transaction(async client=>{
      const result=await save(client,'media',id,payload,actor.id);
      await save(client,'audit',ref('ZA'),{actor:actor.email,action:'upload',target:'media',reference:id});
      return result;
    });
  } catch(error) {await removeRevision(revision);throw error;}
  revalidateStorefront('media',id);
  const visual=mediaVisual(entry,false);
  return {
    key:id,
    title:String(entry.title??cleanTitle),
    alt:String(entry.alt??cleanAlt),
    source:String(entry.source??''),
    folder:String(entry.folder??'Products'),
    published:Boolean(entry.published),
    width:Number(entry.width??optimized.desktop.info.width),
    height:Number(entry.height??optimized.desktop.info.height),
    revision:String(entry.revision??revision),
    visual,
    src:visual.src,
    mobile:visual.mobile,
  };
}

export async function uploadProductMedia(request:Request,actor:{id:string;email:string}) {
  const fields=await mediaForm(request);
  const file=fields.get('file');
  if(!(file instanceof File)||!file.size)throw new Problem('Choose an image file to upload.',400);
  if(file.size>DEFAULT_MAX_UPLOAD_BYTES)throw new Problem('Images must be 10 MB or smaller.',413);
  const baseName=file.name.replace(/\.[a-z0-9]{1,8}$/i,'').replace(/[-_]+/g,' ').trim();
  const rawTitle=String(fields.get('title')??'').trim()||baseName||'Product image';
  const rawAlt=String(fields.get('alt')??'').trim()||rawTitle;
  const rawFolder=String(fields.get('folder')??'').trim()||'Products';
  const buffer=Buffer.from(await file.arrayBuffer());
  return createManagedMediaFromBuffer({
    actor,
    buffer,
    mime:file.type||undefined,
    title:rawTitle,
    alt:rawAlt,
    folder:rawFolder,
    published:true,
  });
}
const galleryKinds=['product','service','warehouse'];
const thumbnailKinds=['product','service'];
function mediaKeys(value:unknown):string[] {
  return Array.isArray(value)?value.filter((key):key is string=>typeof key==='string'):typeof value==='string'?[value]:[];
}
const recordSlots:Record<string,string>={service:'media',product:'media',warehouse:'galleryMedia',blog:'media',testimonial:'imageMedia',chatbot:'avatarMedia',profile:'avatarMedia'};
export async function assignMedia(key:string,kind:string,reference:string,slot?:string) {
  const actor=await permit('media');
  const field=kind==='settings'?siteImageSlots.find(([name])=>name===slot)?.[0]
    :slot==='thumbnail'&&thumbnailKinds.includes(kind)?'thumbnailMedia':recordSlots[kind];
  if(!field)throw new Problem('Choose a supported image location.');
  await permit(kind==='profile'?'customer':kind);
  const res=await transaction(async client=>{
    const asset=await get('media',key,client),target=await get(kind,reference,client);
    if(!asset||asset.archived||!isMediaAsset(asset)||!target)throw new Problem('The image or its destination could not be found.',404);
    if(kind==='product'&&slot?.startsWith('variant:')){
      const variantKey=slot.slice('variant:'.length);
      if(!target.variants?.some((variant:Row)=>variant.key===variantKey))throw new Problem('Variant not found.',404);
      const variants=target.variants.map((variant:Row)=>variant.key===variantKey?{...variant,imageMedia:key}:variant);
      await save(client,kind,reference,{...target,variants},target.ownerId);
    } else {
      const value=galleryKinds.includes(kind)&&field!=='thumbnailMedia'
        ? [...new Set(slot==='cover'?[key,...mediaKeys(target[field])]:[...mediaKeys(target[field]),key])]
        : key;
      if(Array.isArray(value)&&value.length>30)throw new Problem('A gallery can contain up to 30 images.',422);
      await save(client,kind,reference,{...target,[field]:value},target.ownerId);
    }
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:'assign image',target:kind,reference,asset:key,field});
    return {ok:true};
  });
  revalidateStorefront('media',key);
  revalidateStorefront(kind,reference);
  return res;
}
export async function updateMediaGallery(raw:unknown) {
  const {kind,reference,key,operation}=z.object({
    kind:z.enum(['product','service','warehouse']),reference:z.string().min(1).max(120),
    key:z.string().regex(mediaKeyPattern),operation:z.enum(['cover','earlier','later','remove','remove-thumbnail']),
  }).parse(raw);
  const actor=await permit('media');
  await permit(kind);
  const res=await transaction(async client=>{
    const record=await get(kind,reference,client);
    if(!record||record.archived)throw new Problem('Record not found.',404);
    const field=recordSlots[kind];
    if(operation==='remove-thumbnail'){
      if(record.thumbnailMedia!==key)throw new Problem('Thumbnail changed. Reload the record.',409);
      await save(client,kind,reference,{...record,thumbnailMedia:null},record.ownerId);
    } else {
      const keys=mediaKeys(record[field]);
      const index=keys.indexOf(key);
      if(index<0)throw new Problem('Image is not assigned to this gallery.',404);
      keys.splice(index,1);
      if(operation!=='remove') {
        const position=operation==='cover'?0:operation==='earlier'?Math.max(0,index-1):Math.min(keys.length,index+1);
        keys.splice(position,0,key);
      }
      await save(client,kind,reference,{...record,[field]:keys},record.ownerId);
    }
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:operation+' gallery image',target:kind,reference,asset:key});
    return {ok:true};
  });
  revalidateStorefront('media',key);
  revalidateStorefront(kind,reference);
  return res;
}
export async function archiveMedia(key:string) {
  const actor=await permit('media');
  const res=await transaction(async client=>{
    const asset=await get('media',key,client);
    if(!asset||asset.archived)throw new Problem('Image not found.',404);
    await save(client,'media',key,{...asset,archived:true,published:false},asset.ownerId);
    await save(client,'audit',ref('ZA'),{actor:actor.email,action:'delete image',target:'media',reference:key});
    return {ok:true};
  });
  revalidateStorefront('media',key);
  return res;
}
export async function serveMedia(key:string,variant:string,preview:boolean) {
  if(!mediaKeyPattern.test(key)||!['desktop','mobile','source'].includes(variant)||(variant==='source'&&!preview))throw new Problem('Image not found.',404);
  const asset=await get('media',key);
  if(!asset||asset.archived||!isMediaAsset(asset))throw new Problem('Image not found.',404);
  if(!asset.published||preview) {
    const current=await user();
    const isOwner=!!current&&!!asset.ownerId&&asset.ownerId===current.id;
    if(!current||(!isOwner&&!await allowed(current.role,'media')&&!(asset.floorWarehouse&&await allowed(current.role,'warehouse'))))throw new Problem('Image not found.',404);
  }
  const file=await Promise.resolve(
    variant==='source'?assetSource(asset):
    asset.revision?object('get',storageKey(asset.revision,variant as Variant)):
    readFile(resolveContainedPath(join(process.cwd(),'public'),variant==='mobile'&&stockPath(asset.staticMobile)?asset.staticMobile:asset.staticPath)),
  ).catch(()=>null);
  const body=file&&variant==='source'?await sharp(file,{limitInputPixels:36_000_000}).rotate().resize({width:960,height:960,fit:'inside',withoutEnlargement:true}).webp({quality:76}).toBuffer():file;
  if(!body)throw new Problem('Image not found.',404);
  return new Response(new Uint8Array(body),{headers:{
    'Content-Type':'image/webp','X-Content-Type-Options':'nosniff',
    'Cache-Control':preview||!asset.published?'private, no-store':'public, max-age=60, s-maxage=300',
    'X-Robots-Tag':preview||!asset.published?'noindex':'index',
  }});
}
export function mediaVisual(asset:Row,preview=false):Visual {
  if(!asset.revision&&!preview&&stockPath(asset.staticPath)) {
    return {src:asset.staticPath,mobile:asset.staticMobile,alt:asset.alt,caption:asset.caption,managed:true};
  }
  const root='/api/media-file/'+asset.key+'/',suffix='?v='+(asset.revision??'stock')+(preview?'&preview=1':'');
  return {src:root+'desktop'+suffix,mobile:root+'mobile'+suffix,alt:asset.alt,caption:asset.caption,managed:true};
}
export async function publicMedia() {
  const assets=(await list('media')).filter(row=>row.published&&!row.archived&&isMediaAsset(row));
  return new Map(assets.map(asset=>[asset.key,mediaVisual(asset)]));
}
export function resolvedVisual(map:Map<string,Visual>,id:unknown,fallback?:Visual) {
  return typeof id==='string'?map.get(id)??fallback:fallback;
}
export function mediaFields(schemas:Record<string,RecordData>,kind:string,record:Row,key:string) {
  const fields=kind==='settings'?siteImageSlots.map(([name,label])=>[name,label]):recordSlots[kind]?[[recordSlots[kind],schemas[kind]?.title||record.title||kind],['thumbnailMedia','Thumbnail'],['fallbackMedia','Stock fallback']]:[];
  const uses=fields.flatMap(([field,label])=>{
    const raw=record[field];
    return raw===key||Array.isArray(raw)&&raw.includes(key)?[{field,label}]:[];
  });
  if(kind==='product'&&record.variants?.some((variant:Row)=>variant.imageMedia===key))uses.push({field:'variants',label:'Variant image'});
  return uses;
}
