import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {createManagedMediaFromBuffer} from './media';
import {DEFAULT_MAX_UPLOAD_BYTES,hasMatchingMagicBytes} from './upload-security';

const ALLOWED_IMAGE_MIMES=['image/jpeg','image/png','image/webp','image/avif'] as const;
const MAX_REDIRECTS=3;
const FETCH_TIMEOUT_MS=8000;

export type GoogleImageResult={
  title:string;
  thumbnailUrl:string;
  imageUrl:string;
  width:number;
  height:number;
  sourceDomain:string;
  contextLink:string;
};

/**
 * Unwraps Google Images wrapper links (`https://www.google.com/imgres?imgurl=...`)
 * and rejects any non-HTTPS or credentialed URL.
 */
export function unwrapGoogleImageUrl(rawUrl:string):string {
  const trimmed=rawUrl.trim();
  if(!trimmed)throw new Problem('Enter an HTTPS image URL.',400);
  let parsed:URL;
  try{parsed=new URL(trimmed);}catch{throw new Problem('Enter a valid HTTPS image URL.',400);}

  if(/^(?:www\.)?google\.[a-z.]+$/i.test(parsed.hostname)&&parsed.pathname==='/imgres') {
    const imgurl=parsed.searchParams.get('imgurl');
    if(!imgurl)throw new Problem('Could not extract image URL from Google link.',400);
    try{parsed=new URL(imgurl);}catch{throw new Problem('Extracted Google image URL is invalid.',400);}
  }

  if(parsed.protocol!=='https:'||!parsed.hostname||parsed.username||parsed.password) {
    throw new Problem('Only clean HTTPS image URLs are supported.',400);
  }
  return parsed.toString();
}

function ipv4ToInt(ip:string):number|null {
  const parts=ip.split('.');
  if(parts.length!==4)return null;
  let value=0;
  for(const part of parts) {
    if(!/^\d+$/.test(part))return null;
    const n=Number(part);
    if(n<0||n>255)return null;
    value=(value<<8)|n;
  }
  return value>>>0;
}

function isBlockedIpv4(ip:string):boolean {
  const n=ipv4ToInt(ip);
  if(n===null)return true;
  const a=(n>>>24)&0xff;
  const b=(n>>>16)&0xff;
  if(a===0||a===10||a===127)return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if(a===100&&b>=64&&b<=127)return true; // 100.64.0.0/10 CGNAT
  if(a===169&&b===254)return true; // 169.254.0.0/16 link-local / cloud metadata
  if(a===172&&b>=16&&b<=31)return true; // 172.16.0.0/12
  if(a===192&&b===168)return true; // 192.168.0.0/16
  if(a===192&&b===0)return true; // 192.0.0.0/24 / TEST-NET-1
  if(a===198&&(b===18||b===19))return true; // 198.18.0.0/15 benchmark
  if(a>=224)return true; // multicast & reserved
  return false;
}

export function isBlockedIp(rawIp:string):boolean {
  const ip=rawIp.split('%')[0].toLowerCase().trim();
  const kind=isIP(ip);
  if(kind===4)return isBlockedIpv4(ip);
  if(kind===6) {
    if(ip==='::'||ip==='::1')return true;
    const v4Mapped=/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if(v4Mapped)return isBlockedIpv4(v4Mapped[1]);
    const v4MappedHex=/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if(v4MappedHex) {
      const hi=parseInt(v4MappedHex[1],16),lo=parseInt(v4MappedHex[2],16);
      return isBlockedIpv4(`${(hi>>8)&0xff}.${hi&0xff}.${(lo>>8)&0xff}.${lo&0xff}`);
    }
    const firstHextet=parseInt(ip.split(':')[0]||'0',16);
    if((firstHextet&0xfe00)===0xfc00)return true; // fc00::/7 unique local
    if((firstHextet&0xffc0)===0xfe80)return true; // fe80::/10 link-local
    if((firstHextet&0xff00)===0xff00)return true; // ff00::/8 multicast
    return false;
  }
  return true;
}

export async function assertSafeRemoteImageUrl(rawUrl:string):Promise<URL> {
  const clean=unwrapGoogleImageUrl(rawUrl);
  const parsed=new URL(clean);
  const host=parsed.hostname.toLowerCase().replace(/^\[|\]$/g,'');
  if(
    !host||
    host==='localhost'||
    host.endsWith('.localhost')||
    host.endsWith('.local')||
    host.endsWith('.internal')
  ) {
    throw new Problem('This image URL cannot be fetched for security reasons.',400);
  }
  if(isIP(host)) {
    if(isBlockedIp(host))throw new Problem('This image URL cannot be fetched for security reasons.',400);
    return parsed;
  }
  let records:Array<{address:string;family:number}>;
  try {
    records=await lookup(host,{all:true,verbatim:true});
  } catch {
    throw new Problem('Could not resolve image host.',400);
  }
  if(!records.length||records.some(r=>isBlockedIp(r.address))) {
    throw new Problem('This image URL cannot be fetched for security reasons.',400);
  }
  return parsed;
}

function sniffImageMime(bytes:Buffer):string|null {
  for(const mime of ALLOWED_IMAGE_MIMES) {
    if(hasMatchingMagicBytes(bytes,mime,{allowAvif:true}))return mime;
  }
  return null;
}

export async function fetchRemoteImageBuffer(rawUrl:string):Promise<{buffer:Buffer;mime:string;resolvedUrl:string}> {
  let currentUrl=(await assertSafeRemoteImageUrl(rawUrl)).toString();
  let res:Response|null=null;

  for(let hop=0;hop<=MAX_REDIRECTS;hop++) {
    res=await fetch(currentUrl,{
      method:'GET',
      redirect:'manual',
      signal:AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers:{
        'User-Agent':'ZYNTEK-ImageFetcher/1.0 (+https://zyntek.in)',
        'Accept':'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
      },
    });
    if(res.status>=300&&res.status<400) {
      const location=res.headers.get('location');
      await res.body?.cancel().catch(()=>{});
      if(!location)throw new Problem('Remote image redirect missing target location.',400);
      const nextRaw=new URL(location,currentUrl).toString();
      currentUrl=(await assertSafeRemoteImageUrl(nextRaw)).toString();
      continue;
    }
    break;
  }

  if(!res||!res.ok) {
    throw new Problem(`Could not fetch remote image (HTTP ${res?.status??'error'}).`,400);
  }

  const contentLength=Number(res.headers.get('content-length')??0);
  if(contentLength>DEFAULT_MAX_UPLOAD_BYTES) {
    await res.body?.cancel().catch(()=>{});
    throw new Problem('Remote image exceeds the 10 MB limit.',413);
  }

  if(!res.body)throw new Problem('Remote image response was empty.',400);
  const reader=res.body.getReader();
  const chunks:Uint8Array[]=[];
  let total=0;
  for(;;) {
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.length;
    if(total>DEFAULT_MAX_UPLOAD_BYTES) {
      await reader.cancel().catch(()=>{});
      throw new Problem('Remote image exceeds the 10 MB limit.',413);
    }
    chunks.push(value);
  }
  const buffer=Buffer.concat(chunks);
  const mime=sniffImageMime(buffer);
  if(!mime) {
    throw new Problem('The remote URL did not return a valid JPEG, PNG, WebP, or AVIF image.',400);
  }
  return {buffer,mime,resolvedUrl:currentUrl};
}

const importInputSchema=z.object({
  url:z.string().trim().min(8).max(2000),
  title:z.string().trim().max(150).optional(),
  alt:z.string().trim().max(250).optional(),
  folder:z.string().trim().max(80).optional(),
});

export async function importMediaFromUrl(actor:{id:string;email:string},rawInput:unknown) {
  const input=importInputSchema.parse(rawInput);
  const {buffer,mime,resolvedUrl}=await fetchRemoteImageBuffer(input.url);
  const urlObj=new URL(resolvedUrl);
  const segment=urlObj.pathname.split('/').filter(Boolean).pop()??'';
  const inferredName=decodeURIComponent(segment).replace(/\.[a-z0-9]{1,8}$/i,'').replace(/[-_]+/g,' ').trim();
  const title=(input.title||'').trim()||inferredName||'Imported product image';
  const alt=(input.alt||'').trim()||title;
  return createManagedMediaFromBuffer({
    actor,
    buffer,
    mime,
    title,
    alt,
    source:resolvedUrl,
    folder:input.folder||'Products',
    published:true,
  });
}

export async function searchGoogleImages(rawQuery:string,start=1) {
  const query=rawQuery.trim().slice(0,120);
  if(!query)throw new Problem('Enter a product name or keyword to search.',400);
  const googleImagesUrl='https://www.google.com/search?tbm=isch&q='+encodeURIComponent(query);
  const apiKey=process.env.GOOGLE_CSE_API_KEY?.trim();
  const cx=process.env.GOOGLE_CSE_CX?.trim();

  if(!apiKey||!cx) {
    return {
      configured:false,
      query,
      googleImagesUrl,
      items:[] as GoogleImageResult[],
    };
  }

  const safeStart=Math.max(1,Math.min(91,Math.round(Number(start)||1)));
  const endpoint=new URL('https://www.googleapis.com/customsearch/v1');
  endpoint.searchParams.set('key',apiKey);
  endpoint.searchParams.set('cx',cx);
  endpoint.searchParams.set('q',query);
  endpoint.searchParams.set('searchType','image');
  endpoint.searchParams.set('safe','active');
  endpoint.searchParams.set('num','8');
  endpoint.searchParams.set('start',String(safeStart));

  const res=await fetch(endpoint,{
    method:'GET',
    signal:AbortSignal.timeout(8000),
    headers:{Accept:'application/json'},
  });
  if(!res.ok) {
    return {
      configured:true,
      query,
      googleImagesUrl,
      error:`Google Image Search returned HTTP ${res.status}. You can still paste any Google image URL below.`,
      items:[] as GoogleImageResult[],
    };
  }

  const json=await res.json() as {
    items?:Array<{
      title?:string;
      link?:string;
      displayLink?:string;
      image?:{thumbnailLink?:string;width?:number;height?:number;contextLink?:string};
    }>;
  };
  const items:GoogleImageResult[]=(json.items??[])
    .filter(item=>typeof item.link==='string'&&/^https:\/\//i.test(item.link))
    .map(item=>({
      title:String(item.title??query).slice(0,140),
      thumbnailUrl:String(item.image?.thumbnailLink||item.link),
      imageUrl:String(item.link),
      width:Number(item.image?.width??0),
      height:Number(item.image?.height??0),
      sourceDomain:String(item.displayLink??''),
      contextLink:String(item.image?.contextLink??''),
    }));

  return {
    configured:true,
    query,
    googleImagesUrl,
    items,
  };
}
