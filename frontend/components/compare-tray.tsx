'use client';

import {useEffect,useState} from 'react';
import dynamic from 'next/dynamic';
import {Check,Scale} from 'lucide-react';
import {pushToast} from './toast-provider';
import {readCompareItems} from '@frontend/lib/storefront-events';
import {
  COMPARE_EVENT_NAME,
  COMPARE_STORAGE_KEY,
  toggleCompareSelection,
  type StorefrontCompareItem,
} from '@shared/storefront-tools';

const CompareModalDock=dynamic(
  ()=>import('./compare-modal').then(m=>m.CompareModalDock),
  {ssr:false},
);

function persistCompare(items:StorefrontCompareItem[]) {
  try{localStorage.setItem(COMPARE_STORAGE_KEY,JSON.stringify(items));}catch{}
  window.dispatchEvent(new CustomEvent(COMPARE_EVENT_NAME));
}

export function CompareToggleButton({item}:{item:StorefrontCompareItem}) {
  const [selected,setSelected]=useState(false);

  useEffect(()=>{
    const sync=()=>{
      const list=readCompareItems();
      setSelected(list.some(x=>x.id===item.id&&x.kind===item.kind));
    };
    sync();
    window.addEventListener(COMPARE_EVENT_NAME,sync);
    window.addEventListener('storage',sync);
    return()=>{
      window.removeEventListener(COMPARE_EVENT_NAME,sync);
      window.removeEventListener('storage',sync);
    };
  },[item.id,item.kind]);

  function onToggle() {
    const current=readCompareItems();
    const res=toggleCompareSelection(current,item);
    if(res.limitReached){
      pushToast({title:'Compare limit reached',description:'Select up to 3 products or services to compare side-by-side.'});
      return;
    }
    persistCompare(res.items);
  }

  return <button
    type="button"
    aria-pressed={selected}
    className={'sf-compare-toggle'+(selected?' is-active':'')}
    onClick={onToggle}
  >
    {selected?<Check size={13} aria-hidden="true"/>:<Scale size={13} aria-hidden="true"/>}
    <span>{selected?'Compared':'Compare'}</span>
  </button>;
}

export function CompareTrayHost() {
  const [items,setItems]=useState<StorefrontCompareItem[]>([]);

  useEffect(()=>{
    const sync=()=>setItems(readCompareItems());
    sync();
    window.addEventListener(COMPARE_EVENT_NAME,sync);
    window.addEventListener('storage',sync);
    return()=>{
      window.removeEventListener(COMPARE_EVENT_NAME,sync);
      window.removeEventListener('storage',sync);
    };
  },[]);

  if(!items.length)return null;
  return <CompareModalDock items={items}/>;
}
