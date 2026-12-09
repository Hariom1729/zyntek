'use client';

import {useEffect,useRef,useState} from 'react';
import {AnimatePresence,motion,useReducedMotion} from 'framer-motion';
import {ArrowRight,ArrowUpRight,Check,Eye,ShoppingBag,X} from 'lucide-react';
import Link from 'next/link';
import {pushToast} from './toast-provider';
import {openProductQuickView,QUICK_VIEW_EVENT_NAME,type StorefrontCompareItem} from '@/lib/storefront-tools';

type CartItem={product:string;variant?:string;service?:boolean;quantity:number};

function inr(value:number) {
  return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(value);
}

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
  const [variantKey,setVariantKey]=useState('');
  const [added,setAdded]=useState(false);
  const reduce=useReducedMotion();
  const closeBtnRef=useRef<HTMLButtonElement>(null);
  const previousFocus=useRef<HTMLElement|null>(null);

  useEffect(()=>{
    const handler=(event:Event)=>{
      const detail=(event as CustomEvent<{item?:StorefrontCompareItem}>).detail;
      if(!detail?.item)return;
      previousFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
      const variants=detail.item.variants??[];
      const firstAvail=variants.find(v=>v.stock>=(detail.item?.minimum??1))??variants[0];
      setVariantKey(firstAvail?.key??'');
      setAdded(false);
      setItem(detail.item);
    };
    window.addEventListener(QUICK_VIEW_EVENT_NAME,handler);
    return()=>window.removeEventListener(QUICK_VIEW_EVENT_NAME,handler);
  },[]);

  useEffect(()=>{
    if(!item)return;
    closeBtnRef.current?.focus();
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){
        setItem(null);
        previousFocus.current?.focus();
      }
    };
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[item]);

  function close() {
    setItem(null);
    previousFocus.current?.focus();
  }

  function addToCart() {
    if(!item)return;
    const productKey=item.id;
    const min=item.minimum??1;
    const activeVar=item.variants?.find(v=>v.key===variantKey);
    let cart:CartItem[]=[];
    try{
      const parsed=JSON.parse(localStorage.getItem('zyntekCart')??'[]');
      cart=Array.isArray(parsed)?parsed:[];
    }catch{cart=[];}
    const existing=cart.find(row=>row.product===productKey&&!row.service&&row.variant===(variantKey||undefined));
    if(existing)existing.quantity+=min;
    else cart.push({product:productKey,variant:variantKey||undefined,service:false,quantity:min});
    localStorage.setItem('zyntekCart',JSON.stringify(cart));
    window.dispatchEvent(new CustomEvent('zyntek-cart-updated'));
    setAdded(true);
    pushToast({
      title:'Added to cart',
      description:activeVar?.title?`${item.title} (${activeVar.title})`:item.title,
      tone:'success',
      action:{label:'View Cart →',href:'/cart'},
    });
  }

  const activeVariant=item?.variants?.find(v=>v.key===variantKey);
  const displayPrice=activeVariant?.price??item?.unitPriceInr??null;
  const variantStock=activeVariant?activeVariant.stock:(item?.inStock?1:0);
  const canCheckout=Boolean(item?.checkout&&displayPrice!=null&&variantStock>=(item?.minimum??1));

  return <AnimatePresence>
    {item&&<motion.div
      className="sf-drawer-backdrop"
      initial={reduce?false:{opacity:0}}
      animate={{opacity:1}}
      exit={reduce?undefined:{opacity:0}}
      onClick={e=>{if(e.target===e.currentTarget)close();}}
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label={`Quick view: ${item.title}`}
        className="sf-qv-drawer"
        initial={reduce?false:{x:40,opacity:0}}
        animate={{x:0,opacity:1}}
        exit={reduce?undefined:{x:40,opacity:0}}
        transition={{duration:0.2}}
      >
        <header className="sf-qv-head">
          <div>
            <span className="kicker">{item.category||'Product'}</span>
            <h2>{item.title}</h2>
          </div>
          <button ref={closeBtnRef} type="button" className="icon-btn" aria-label="Close quick view" onClick={close}>
            <X size={18}/>
          </button>
        </header>

        <div className="sf-qv-body">
          <div className="sf-qv-photo">
            <img src={item.imageSrc} alt={item.imageAlt}/>
          </div>

          <div className="sf-qv-meta">
            <div className="sf-qv-price-row">
              <strong className="sf-qv-price tabular-nums">
                {displayPrice!=null?inr(displayPrice):item.priceLabel}
              </strong>
              {displayPrice!=null&&<small className="muted">incl. GST</small>}
            </div>

            <span className={'stock-indicator'+(item.inStock?' is-in-stock':'')}>
              <i aria-hidden="true"/> {item.availabilityLabel}
            </span>

            {item.variants&&item.variants.length>0&&(
              <label className="sf-qv-variants">
                Select variant
                <select value={variantKey} onChange={e=>{setVariantKey(e.target.value);setAdded(false);}}>
                  {item.variants.map(v=>(
                    <option key={v.key} value={v.key} disabled={v.stock<=0}>
                      {v.title}{v.price!=null?` — ${inr(v.price)}`:''}{v.stock<=0?' (Out of stock)':''}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="sf-qv-specs">
              <strong>Key specifications</strong>
              <p>{item.specs}</p>
              {item.highlights.length>0&&(
                <ul>
                  {item.highlights.map(h=><li key={h}>{h}</li>)}
                </ul>
              )}
            </div>
          </div>
        </div>

        <footer className="sf-qv-footer">
          {canCheckout?(
            <button type="button" className="button" onClick={addToCart}>
              {added?<><Check size={16}/> Added to Cart</>:<><ShoppingBag size={16}/> Add to Cart</>}
            </button>
          ):(
            <Link href={`/contact?service=${encodeURIComponent(item.title)}`} className="button" onClick={close}>
              Request Quote <ArrowRight size={16}/>
            </Link>
          )}
          <Link href={item.href} className="button secondary" onClick={close}>
            View Full Details <ArrowUpRight size={15}/>
          </Link>
        </footer>
      </motion.section>
    </motion.div>}
  </AnimatePresence>;
}
