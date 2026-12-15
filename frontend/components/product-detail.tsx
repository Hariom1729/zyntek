'use client';

import {useState,type ReactNode} from 'react';
import type {Visual} from '@shared/visuals';
import {ImageGallery} from './cinematic';
import {AnimatedCard} from './animated-card';
import {CartAdd} from './interactive';

type Variant={key:string;title:string;stock:number;sku:string;price?:number;image?:Visual};

export function ProductDetail({product,images,variants,minimum,price,checkout,quote,initialVariant,children}:{
  product:string;images:Visual[];variants:Variant[];minimum:number;price:number|null;
  checkout:boolean;initialVariant?:string;quote?:ReactNode;children:ReactNode;
}) {
  const [variant,setVariant]=useState(variants.find(item=>item.key===initialVariant)?.key??variants.find(item=>item.stock>=minimum)?.key??variants[0]?.key);
  const image=variants.find(item=>item.key===variant)?.image;
  const gallery=image?[image,...images.filter(photo=>photo.src!==image.src)]:images;
  return <section className="shell section two-col product-detail">
    <ImageGallery product images={gallery} key={image?.src??'default'}/>
    <AnimatedCard as="div" interactive={false} disableParallax className="prose purchase-panel">
      {children}
      <div className="actions">
        {checkout&&price!=null?<CartAdd product={product} variants={variants} minimum={minimum} basePrice={price} detail initialVariant={initialVariant} onVariantChange={setVariant}/>:
          quote&&<div className="catalogue-purchase">{quote}</div>}
      </div>
    </AnimatedCard>
  </section>;
}
