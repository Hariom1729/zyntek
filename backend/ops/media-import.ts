import {z} from 'zod';
import {Problem} from '@backend/auth/auth';
import {createManagedMediaFromBuffer} from './media';
import {assertSafeRemoteUrl,isBlockedIp,safeRemoteRequest} from './ssrf';
import {DEFAULT_MAX_UPLOAD_BYTES,hasMatchingMagicBytes} from './upload-security';

export {isBlockedIp};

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

export async function assertSafeRemoteImageUrl(rawUrl:string):Promise<URL> {
  const clean=unwrapGoogleImageUrl(rawUrl);
  const {url}=await assertSafeRemoteUrl(clean,{
    allowHttp:false,
    allowUnresolvableTestDomain:false,
    label:'image URL',
  });
  return url;
}

function sniffImageMime(bytes:Buffer):string|null {
  for(const mime of ALLOWED_IMAGE_MIMES) {
    if(hasMatchingMagicBytes(bytes,mime,{allowAvif:true}))return mime;
  }
  return null;
}

export async function fetchRemoteImageBuffer(rawUrl:string):Promise<{buffer:Buffer;mime:string;resolvedUrl:string}> {
  const initialClean=unwrapGoogleImageUrl(rawUrl);
  const res=await safeRemoteRequest(initialClean,{
    method:'GET',
    timeoutMs:FETCH_TIMEOUT_MS,
    maxBytes:DEFAULT_MAX_UPLOAD_BYTES,
    maxRedirects:MAX_REDIRECTS,
    allowHttp:false,
    label:'image URL',
    headers:{
      'User-Agent':'ZYNTEK-ImageFetcher/1.0 (+https://zyntek.in)',
      'Accept':'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
    },
  });

  if(res.isRedirect) {
    throw new Problem('Remote image redirected too many times.',400);
  }
  if(!res.ok) {
    throw new Problem(`Could not fetch remote image (HTTP ${res.status||'error'}).`,400);
  }
  if(!res.body.length)throw new Problem('Remote image response was empty.',400);

  const mime=sniffImageMime(res.body);
  if(!mime) {
    throw new Problem('The remote URL did not return a valid JPEG, PNG, WebP, or AVIF image.',400);
  }
  return {buffer:res.body,mime,resolvedUrl:res.finalUrl};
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
