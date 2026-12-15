'use client';

import {useCallback,useEffect,useState} from 'react';
import dynamic from 'next/dynamic';
import {Eye} from 'lucide-react';
import {openProductQuickView} from '@frontend/lib/storefront-events';
import {QUICK_VIEW_EVENT_NAME,type StorefrontCompareItem} from '@shared/storefront-tools';

const QuickViewModal=dynamic(
  ()=>import('./quick-view-modal').then(m=>m.QuickViewModal),
  {ssr:false},
);

export function ProductQuickViewTrigger({item}:{item:StorefrontCompareItem}) {
  return <button
    type="button"
    className="sf-quick-view-btn"
    aria-label={`Quick view ${item.title}`}
    onClick={()=>openProductQuickView(item)}
  >
    <Eye size={14} aria-hidden="true"/>
    <span>Quick View</span>
  </button>;
}

export function ProductQuickViewHost() {
  const [item,setItem]=useState<StorefrontCompareItem|null>(null);

  useEffect(()=>{
    const handler=(event:Event)=>{
      const detail=(event as CustomEvent<{item?:StorefrontCompareItem}>).detail;
      if(detail?.item)setItem(detail.item);
    };
    window.addEventListener(QUICK_VIEW_EVENT_NAME,handler);
    return()=>window.removeEventListener(QUICK_VIEW_EVENT_NAME,handler);
  },[]);

  const handleClose=useCallback(()=>setItem(null),[]);

  if(!item)return null;
  return <QuickViewModal item={item} onClose={handleClose}/>;
}
