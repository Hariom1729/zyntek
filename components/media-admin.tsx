import {allowed} from '@/lib/auth';
import {list,type Row} from '@/lib/db';
import {isMediaAsset,mediaFields,mediaVisual} from '@/lib/media';
import {editable} from '@/lib/admin-config';
import {MediaLibrary} from './media-library';
import {GalleryEditor} from './gallery-editor';
const destinations=[
  ['settings','settings'],['product','products'],['service','services'],['warehouse','warehouses'],['blog','blog'],['testimonial','testimonials'],['chatbot','chatbot'],['profile','customers'],
];
export async function MediaAdmin({role,initialKey}:{role:string;initialKey?:string}) {
  const [images,...locations]=await Promise.all([list('media'),...destinations.map(async ([kind,page])=>await allowed(role,kind==='profile'?'customer':kind)?(await list(kind)).filter(row=>!row.archived).map(row=>({kind,page,row})):[])]);
  const targets=locations.flat();
  return <MediaLibrary initialKey={initialKey} targets={targets.map(({kind,row})=>({kind,key:row.key,title:row.title||row.name||(kind==='settings'?'Website settings':kind==='chatbot'?'Assistant settings':row.key)}))}
    initial={images.filter(asset=>isMediaAsset(asset)&&!asset.archived).map(asset=>({
      key:asset.key,title:asset.title,alt:asset.alt,caption:asset.caption,source:asset.source,folder:asset.folder,tags:asset.tags,published:asset.published,
      width:asset.width,height:asset.height,originalBytes:asset.originalBytes,desktopBytes:asset.desktopBytes,mobileBytes:asset.mobileBytes,
      desktopCrop:asset.desktopCrop,mobileCrop:asset.mobileCrop,visual:mediaVisual(asset,true),
      uses:targets.flatMap(({kind,row,page})=>mediaFields(editable,kind,row,asset.key).map(use=>({
        label:row.title?row.title+' · '+use.label:use.label,href:'/admin/'+page+(['settings','chatbot','profile'].includes(kind)?'':'?record='+encodeURIComponent(row.key)),
      }))),
    }))}/>;
}


export async function RecordGallery({row}:{row:Row}) {
  const available=(await list('media')).filter(asset=>!asset.archived&&isMediaAsset(asset)).map(asset=>({
    key:asset.key,title:asset.title,published:asset.published,image:mediaVisual(asset,true),
  }));
  const entries=new Map(available.map(asset=>[asset.key,asset]));
  const raw=row.kind==='warehouse'?row.galleryMedia:row.media;
  const keys:Array<string>=Array.isArray(raw)?raw:typeof raw==='string'?[raw]:[];
  const display=(key:string)=>entries.get(key)??{key,title:'Unavailable image',published:false};
  return <GalleryEditor kind={row.kind} reference={row.key} available={available} assigned={keys.map(display)}
    thumbnail={row.thumbnailMedia?display(row.thumbnailMedia):undefined}
    variants={row.variants?.map(({key,title,imageMedia}:Row)=>({key,title,imageMedia}))}/>;
}
