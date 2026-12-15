import {db} from '@backend/db/db';
import {UNIQUE_MANAGED_MEDIA} from '@shared/media-manifest';
import photos from '@shared/stock-photography.json';

export async function seedPhotography() {
  await Promise.all(photos.map(({key,...photo})=>db.entry.upsert({
    where:{kind_key:{kind:'media',key:'stock-'+key}},
    update:{},
    create:{kind:'media',key:'stock-'+key,data:{
      ...photo,
      caption:'Illustrative stock photography',
      folder:'Stock photography',
      tags:[key],
      published:true,
      desktopCrop:{x:.5,y:.5},
      mobileCrop:{x:.5,y:.5},
      staticPath:'/photography/'+key+'.webp',
      staticMobile:'/photography/'+key+'-mobile.webp',
    }},
  })));

  await Promise.all(UNIQUE_MANAGED_MEDIA.map(asset=>db.entry.upsert({
    where:{kind_key:{kind:'media',key:asset.key}},
    update:{
      data:{
        title:asset.title,
        alt:asset.alt,
        caption:'ZYNTEK curated visual',
        folder:asset.folder,
        tags:asset.tags,
        published:true,
        desktopCrop:{x:.5,y:.5},
        mobileCrop:{x:.5,y:.5},
        staticPath:asset.staticPath,
      },
    },
    create:{
      kind:'media',
      key:asset.key,
      data:{
        title:asset.title,
        alt:asset.alt,
        caption:'ZYNTEK curated visual',
        folder:asset.folder,
        tags:asset.tags,
        published:true,
        desktopCrop:{x:.5,y:.5},
        mobileCrop:{x:.5,y:.5},
        staticPath:asset.staticPath,
      },
    },
  })));
}
