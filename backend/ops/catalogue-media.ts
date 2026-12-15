import type {Row} from '@backend/db/db';
import {resolvedVisual} from './media';
import {visuals,type Visual} from '@shared/visuals';

const categoryPhotos:[
  theme:string,match:RegExp,
][]=[
  ['electronics',/electronic|headphone|speaker|keyboard|earbud|charger|gadget|mobile|computer|audio|camera|tablet/],
  ['fashion',/fashion|apparel|cloth|garment|shoe|footwear|shirt|dress|textile|saree/],
  ['beauty',/beauty|cosmetic|make.?up|skin.?care|serum|perfume/],
  ['grocery',/grocer|food|vegetable|produce|pantry|snack|grain|fruit|beverage/],
  ['home',/home|kitchen|crockery|ceramic|tableware|decor|furniture|household|bedding/],
  ['health',/health|medical|wellness|vitamin|pharma|thermometer|supplement/],
  ['personal-care',/personal.?care|toiletr|hygiene|soap|tooth|shampoo/],
  ['brand',/packag|carton|kraft|mail[ei]r|corrugat|cardboard|shipping box/],
  ['warehouse-supplies',/warehouse|pallet|hand truck|storage bin|rack|trolley/],
  ['ecommerce-accessories',/e.?commerce|label|tape|dispatch|logistics/],
];
const servicePhotos:[
  theme:string,match:RegExp,
][]=[
  ['fashion',/myntra|fashion|apparel/],
  ['grocery',/jiomart|grocer|pantry/],
  ['electronics',/amazon seller account management|electronics/],
  ['home',/flipkart seller|home/],
  ['ecommerce-accessories',/flipkart account|meesho/],
  ['inventory',/inventory|barcode/],
  ['stock',/stock/],
  ['pick',/pick and pack/],
  ['pack',/packing/],
  ['order-desk',/order processing/],
  ['dispatch',/dispatch|courier/],
  ['returns',/returns?/],
  ['quality',/inspection|quality check|consultation/],
  ['label',/label/],
  ['fulfillment',/fulfillment|fulfilment/],
  ['racks',/warehouse|storage/],
  ['listing',/listing|catalog/],
  ['advertising',/ppc|advertising|campaign/],
  ['compliance',/gst|compliance|tax/],
  ['brand',/brand registry/],
  ['international',/international|global|all online/],
  ['support',/support|account health/],
  ['growth',/strategy|launch/],
  ['marketplace',/marketplace|seller account|management/],
];

function themePhoto(assets:Map<string,Visual>,text:string,rules:typeof categoryPhotos) {
  const match=rules.find(([,pattern])=>pattern.test(text.toLowerCase()));
  return match?assets.get('stock-'+match[0]):undefined;
}

export function catalogueFallback(row:Row,assets:Map<string,Visual>):Visual|undefined {
  const assigned=resolvedVisual(assets,row.fallbackMedia);
  if(assigned)return assigned;
  if(row.kind==='product') {
    const illustration=themePhoto(assets,row.category??'',categoryPhotos)??themePhoto(assets,row.title??'',categoryPhotos);
    return illustration&&{...illustration,caption:'Category illustration'};
  }
  if(row.kind==='service') {
    return themePhoto(assets,row.title??'',servicePhotos)
      ??assets.get('stock-'+(row.group==='fulfillment'?'fulfillment':row.group==='growth-services'?'growth':'marketplace'))
      ??(row.group==='fulfillment'?visuals.fulfillment:visuals.marketplace);
  }
}

export function cataloguePhotos(row:Row,assets:Map<string,Visual>):Visual[] {
  const fallback=catalogueFallback(row,assets);
  const structuredRaw=Array.isArray(row.images)?row.images:[];
  const structuredByUrl=new Map<string,{alt?:string;label?:string}>();
  const structured:Visual[]=[];
  for(const item of structuredRaw) {
    if(!item||typeof item!=='object')continue;
    const url=typeof item.url==='string'?item.url.trim():'';
    if(!url||!(/^\/(?!\/)|^https:\/\//.test(url)))continue;
    const alt=typeof item.alt==='string'&&item.alt.trim()?item.alt.trim():String(row.title??'Product image');
    const label=typeof item.label==='string'&&item.label.trim()?item.label.trim():undefined;
    structuredByUrl.set(url,{alt,label});
    structured.push({src:url,alt,caption:label});
  }
  const rawKeys=Array.isArray(row.media)?row.media:row.media?[row.media]:[];
  const explicitImage=typeof row.imageMedia==='string'&&row.imageMedia.trim()?row.imageMedia.trim():'';
  const keys=explicitImage?[explicitImage,...rawKeys.filter((k:string)=>k!==explicitImage)]:rawKeys;
  const managed=keys.flatMap((key:string)=>{
    const asset=assets.get(key);
    if(!asset)return [];
    const meta=structuredByUrl.get(asset.src);
    return [{...asset,alt:meta?.alt||asset.alt,caption:meta?.label||asset.caption}];
  });
  const legacy=(row.gallery??[]).filter((source:unknown):source is string=>typeof source==='string'&&/^\/(?!\/)|^https:\/\//.test(source))
    .map((src:string,index:number)=>({src,alt:row.title+(index?' · image '+(index+1):'')}));
  const images:Visual[]=[...new Map([...managed,...structured,...legacy].map(image=>[image.src,image])).values()];
  return images.length?images.map(image=>({...image,fallback})):fallback?[fallback]:[];
}

export function decorateCatalogue(row:Row,assets:Map<string,Visual>):Row {
  const images=cataloguePhotos(row,assets);
  const primaryMediaKey=typeof row.imageMedia==='string'&&row.imageMedia.trim()?row.imageMedia.trim():row.thumbnailMedia;
  const thumbnail=resolvedVisual(assets,primaryMediaKey);
  return {...row,visuals:images,visual:images[0],thumbnail:thumbnail?{...thumbnail,fallback:images[0]}:images[0]};
}

const groupFallbackPools:Record<string,string[]>={
  'marketplace-management':['marketplace','ecommerce-accessories','fashion','electronics','grocery','home','order-desk','support','international'],
  'growth-services':['growth','advertising','listing','support','brand','compliance','international','order-desk','ecommerce-accessories','quality','beauty'],
  fulfillment:['racks','warehouse-supplies','inventory','pick','dispatch','returns','fulfillment','stock','pack','label','quality','order-desk'],
};

export function dedupeServiceVisuals(items:Row[],assets:Map<string,Visual>,usedSrcs:Iterable<string>=[]):Row[] {
  const used=new Set<string>(usedSrcs);
  const resolved=new Array<Visual|undefined>(items.length);

  // Pass 1: lock custom CMS images, explicit unique fallbackMedia, and unique direct keyword matches first
  items.forEach((item,idx)=>{
    const hasCustom=(typeof item.imageMedia==='string'&&!!item.imageMedia.trim())||!!item.thumbnailMedia||(Array.isArray(item.media)?item.media.length>0:!!item.media);
    if(hasCustom) {
      resolved[idx]=item.thumbnail;
      if(item.thumbnail?.src) used.add(item.thumbnail.src);
      return;
    }
    const explicitFallback=resolvedVisual(assets,item.fallbackMedia);
    if(explicitFallback&&!used.has(explicitFallback.src)) {
      resolved[idx]=explicitFallback;
      used.add(explicitFallback.src);
      return;
    }
    const slugMatch=themePhoto(assets,`${item.title??''} ${item.key??''}`,servicePhotos);
    if(slugMatch&&!used.has(slugMatch.src)) {
      resolved[idx]=slugMatch;
      used.add(slugMatch.src);
    }
  });

  const allStock=[...assets.entries()]
    .filter(([k])=>k.startsWith('stock-')||k.startsWith('unique-service-'))
    .map(([,v])=>v);

  // Pass 2: assign domain-matched fallbacks only for any remaining colliding items
  return items.map((item,idx)=>{
    if(resolved[idx]) {
      const v=resolved[idx]!;
      return v.src===item.thumbnail?.src?item:{...item,thumbnail:v,visual:v,visuals:[v]};
    }
    const current:Visual|undefined=item.thumbnail;
    const pool=(groupFallbackPools[item.group]??groupFallbackPools['marketplace-management'])
      .map(key=>assets.get('stock-'+key))
      .filter((v):v is Visual=>!!v);
    const chosen:Visual|undefined=current&&!used.has(current.src)?current
      :pool.find(v=>!used.has(v.src))
      ??allStock.find(v=>!used.has(v.src))
      ??current;
    if(chosen?.src) used.add(chosen.src);
    return chosen?{...item,thumbnail:chosen,visual:chosen,visuals:[chosen]}:item;
  });
}
