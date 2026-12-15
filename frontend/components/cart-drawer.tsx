'use client';
import {useEffect,useState} from 'react';
import {ArrowRight,ShoppingBag} from 'lucide-react';
import {MobileSheet} from './mobile-sheet';

type CartItem={product:string;variant?:string;service?:boolean;quantity:number};

function readCartItems():CartItem[] {
  try{
    const parsed=JSON.parse(localStorage.getItem('zyntekCart')??'[]');
    return Array.isArray(parsed)?parsed:[];
  }catch{return [];}
}

export function CartPreviewTrigger() {
  const [items,setItems]=useState<CartItem[]>([]);
  const [open,setOpen]=useState(false);

  useEffect(()=>{
    const sync=()=>setItems(readCartItems());
    sync();
    window.addEventListener('zyntek-cart-updated',sync);
    window.addEventListener('storage',sync);
    return()=>{window.removeEventListener('zyntek-cart-updated',sync);window.removeEventListener('storage',sync);};
  },[]);

  const count=items.reduce((sum,it)=>sum+(it.quantity||0),0);

  return <>
    <button type="button" className="icon-btn header-cart-btn" aria-label={`Cart quick preview (${count} items)`} onClick={()=>setOpen(true)}>
      <ShoppingBag size={17} aria-hidden="true"/>
      {count>0&&<span className="header-cart-count">{count}</span>}
    </button>
    <MobileSheet open={open} onClose={()=>setOpen(false)} title={`Your Cart (${count})`}>
      {!items.length?<p className="muted">Your cart is empty. Browse packaging supplies, hardware, or fixed services.</p>:
      <div className="cart-sheet-list">
        {items.map(it=><div key={it.product+':'+(it.variant??'')} className="cart-sheet-row">
          <div>
            <strong>{it.product}</strong>
            {it.variant&&<small className="muted"> · Variant {it.variant}</small>}
          </div>
          <span className="tabular-cell">Qty {it.quantity}</span>
        </div>)}
        <div className="actions" style={{marginTop:12}}>
          <a href="/cart" className="button small secondary" onClick={()=>setOpen(false)}>Manage Cart</a>
          <a href="/checkout" className="button small" onClick={()=>setOpen(false)}>Checkout <ArrowRight size={14}/></a>
        </div>
      </div>}
    </MobileSheet>
  </>;
}
