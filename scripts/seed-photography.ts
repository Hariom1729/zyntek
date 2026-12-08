import {db} from '../lib/db';
import photos from '../lib/stock-photography.json';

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
}
