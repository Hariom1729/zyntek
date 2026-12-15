'use client';

import {useState,type ReactNode} from 'react';
import Link from 'next/link';
import type {Visual} from '@shared/visuals';
import {ImageFrame} from './cinematic';
import {CurtainImage} from './motion-primitives';

export function ProductCardMediaLink({
  href,
  label,
  second,
  children,
}:{
  href:string;
  label:string;
  second?:Visual;
  children:ReactNode;
}) {
  const [activated,setActivated]=useState(false);
  return <Link
    href={href}
    className="product-image"
    aria-label={label}
    onPointerEnter={()=>{if(second&&!activated)setActivated(true);}}
    onFocus={()=>{if(second&&!activated)setActivated(true);}}
  >
    <CurtainImage
      className="product-parallax-frame"
      aspectRatio="1.65"
      overlay={second&&activated&&<span className="product-second-photo" aria-hidden="true"><ImageFrame image={{...second,alt:''}} sizes="(max-width: 650px) 94vw, 390px"/></span>}
    >
      {children}
    </CurtainImage>
  </Link>;
}
