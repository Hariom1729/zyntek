'use client';

import {useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useRouter} from 'next/navigation';
import {AnimatePresence,m} from 'framer-motion';
import {useSafeReducedMotion} from './motion-primitives';
import {ArrowRight,Moon,Package,Search,ShieldCheck,SlidersHorizontal,Sun,Warehouse,X} from 'lucide-react';
import {filterCommandItems,type CommandItem} from '@frontend/lib/ui-helpers';
import {applyThemeMode,useThemeMode} from './theme-toggle';

const BASE_ITEMS:CommandItem[]=[
  {id:'book-slot',title:'Book a Warehouse Slot',subtitle:'Open interactive 3D floor map & live availability',href:'/warehouse-booking',category:'Actions',keywords:['book','slot','storage','bay','map']},
  {id:'track-order',title:'Track Order / Booking',subtitle:'Check live dispatch or warehouse booking status with reference ID',href:'/track',category:'Actions',keywords:['track','order','booking','receipt','status','zb','zo']},
  {id:'warehouses',title:'Warehouse Directory',subtitle:'Explore ZYNTEK facilities across India',href:'/warehouses',category:'Warehouses',keywords:['ranchi','facility','hub']},
  {id:'svc-all',title:'All Ecommerce & 3PL Services',subtitle:'Marketplace account management, growth & fulfillment',href:'/services',category:'Services',keywords:['amazon','flipkart','meesho','myntra','jiomart']},
  {id:'svc-mp',title:'Marketplace Account Management',subtitle:'Catalogue listings, pricing sync & seller operations',href:'/marketplace-management',category:'Services',keywords:['amazon','flipkart','onboarding']},
  {id:'svc-growth',title:'Ecommerce Growth Services',subtitle:'Marketplace ads, conversion optimization & analytics',href:'/growth-services',category:'Services',keywords:['ads','ppc','growth']},
  {id:'svc-fulfill',title:'Fulfillment & Warehouse Operations',subtitle:'Pick & pack, barcode intake, dispatch & returns',href:'/fulfillment',category:'Services',keywords:['pick','pack','3pl','dispatch']},
  {id:'prd-all',title:'Product Catalogue',subtitle:'Packaging supplies, barcode hardware & equipment',href:'/products',category:'Products',keywords:['carton','sku','supplies']},
  {id:'tools-hub',title:'Free PDF Tools Suite (33 Tools)',subtitle:'Merge, split, compress, OCR, Word/Excel/PPTX, sign & redact locally',href:'/tools',category:'Actions',keywords:['pdf','merge','split','compress','ocr','sign','redact','tools']},
  {id:'tools-merge',title:'Merge PDF',subtitle:'Combine multiple PDFs purely in browser',href:'/tools/merge-pdf',category:'Actions',keywords:['pdf','merge','combine']},
  {id:'tools-compress',title:'Compress PDF',subtitle:'Shrink PDF file size across 3 presets locally',href:'/tools/compress-pdf',category:'Actions',keywords:['pdf','compress','shrink']},
  {id:'tools-sign',title:'Sign & Protect PDF',subtitle:'Draw signature or encrypt PDF with password locally',href:'/tools/sign-pdf',category:'Actions',keywords:['pdf','sign','protect','password']},
  {id:'tools-summarize',title:'Offline PDF Summarizer',subtitle:'Zero-API-key TF-IDF key-points extractor',href:'/tools/summarize-pdf',category:'Actions',keywords:['pdf','summarize','tf-idf','extract']},
  {id:'portal-cust',title:'Customer Portal (/account)',subtitle:'Orders, service requests & support tickets',href:'/account',category:'Portals',keywords:['account','orders','tickets'],roles:['customer','seller','admin']},
  {id:'portal-sell',title:'Seller Hub (/seller)',subtitle:'KYC verification, booked bays, ASNs & GST billing',href:'/seller',category:'Portals',keywords:['seller','kyc','asn','inventory'],roles:['seller','admin']},
  {id:'portal-admin',title:'Admin Control Center (/admin)',subtitle:'Operations overview, CRM, pricing & verifications',href:'/admin',category:'Portals',keywords:['admin','dashboard','ops'],roles:['admin']},
  {id:'portal-verif',title:'Admin Verifications Queue',subtitle:'Approve seller KYC, receive ASNs & scan QR passes',href:'/admin/verifications',category:'Portals',keywords:['verify','kyc','gate pass'],roles:['admin']},
  {id:'portal-cc',title:'Admin Website & Pricing Manager',subtitle:'Edit services, products & warehouse pricing',href:'/admin/control-center',category:'Portals',keywords:['pricing','gst','cms'],roles:['admin']},
  {id:'act-theme',title:'Toggle Light / Dark Theme',subtitle:'Switch between dimensional Light and monochrome Dark mode',action:'toggle-theme',category:'Actions',keywords:['dark','light','theme','mode']},
];

export function CommandPaletteDialog({
  open,
  onClose,
  userRole,
  extraItems=[],
}:{
  open:boolean;
  onClose:()=>void;
  userRole?:string;
  extraItems?:CommandItem[];
}) {
  const router=useRouter();
  const reduce=useSafeReducedMotion();
  const {theme}=useThemeMode();
  const [query,setQuery]=useState('');
  const [activeIndex,setActiveIndex]=useState(0);
  const inputRef=useRef<HTMLInputElement>(null);

  const allItems=useMemo(()=>[...extraItems,...BASE_ITEMS],[extraItems]);
  const results=useMemo(()=>filterCommandItems(allItems,query,userRole),[allItems,query,userRole]);

  useEffect(()=>{
    setActiveIndex(0);
  },[query,open]);

  useEffect(()=>{
    if(open)window.setTimeout(()=>inputRef.current?.focus(),25);
    else setQuery('');
  },[open]);

  function execute(item:CommandItem) {
    onClose();
    if(item.action==='toggle-theme'){
      applyThemeMode(theme==='dark'?'light':'dark');
      return;
    }
    if(item.href)router.push(item.href);
  }

  function iconFor(item:CommandItem) {
    if(item.action==='toggle-theme')return theme==='dark'?<Sun size={15}/>:<Moon size={15}/>;
    if(item.category==='Warehouses')return <Warehouse size={15}/>;
    if(item.category==='Products')return <Package size={15}/>;
    if(item.category==='Portals')return <ShieldCheck size={15}/>;
    return <SlidersHorizontal size={15}/>;
  }

  if(typeof document==='undefined')return null;

  return createPortal(<AnimatePresence>
    {open&&<m.div className="cmdk-backdrop"
      initial={reduce?false:{opacity:0}}
      animate={{opacity:1}}
      exit={{opacity:0}}
      transition={{duration:reduce?0:.16}}
      onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
      <m.div className="cmdk-dialog" role="dialog" aria-modal="true" aria-label="Quick command palette"
        initial={reduce?false:{opacity:0,y:-12,scale:.98}}
        animate={{opacity:1,y:0,scale:1}}
        exit={reduce?{opacity:0}:{opacity:0,y:-8,scale:.98}}
        transition={{duration:reduce?.05:.18}}>
        <div className="cmdk-input-row">
          <Search size={17} aria-hidden="true"/>
          <input ref={inputRef} value={query} onChange={e=>setQuery(e.target.value)}
            placeholder="Search warehouses, services, portals, or actions…"
            onKeyDown={e=>{
              if(e.key==='ArrowDown'){e.preventDefault();setActiveIndex(i=>results.length?(i+1)%results.length:0);}
              else if(e.key==='ArrowUp'){e.preventDefault();setActiveIndex(i=>results.length?(i-1+results.length)%results.length:0);}
              else if(e.key==='Enter'&&results[activeIndex]){e.preventDefault();execute(results[activeIndex]);}
            }}/>
          <button type="button" className="icon-btn" aria-label="Close search" onClick={onClose}><X size={16}/></button>
        </div>

        <div className="cmdk-results" role="listbox" aria-label="Command results">
          {!results.length?<p className="cmdk-empty">No matching routes or actions for &ldquo;{query}&rdquo;.</p>:
          results.map((item,idx)=>{
            const active=idx===activeIndex;
            return <button key={item.id} type="button" role="option" aria-selected={active}
              className={'cmdk-row'+(active?' is-active':'')}
              onMouseEnter={()=>setActiveIndex(idx)}
              onClick={()=>execute(item)}>
              <span className="cmdk-row-icon" aria-hidden="true">{iconFor(item)}</span>
              <span className="cmdk-row-copy">
                <strong>{item.title}</strong>
                {item.subtitle&&<small>{item.subtitle}</small>}
              </span>
              <span className="cmdk-row-tag">{item.category}</span>
              <ArrowRight size={14} className="cmdk-arrow" aria-hidden="true"/>
            </button>;
          })}
        </div>

        <div className="cmdk-foot">
          <span><kbd>↑↓</kbd> Navigate</span>
          <span><kbd>↵</kbd> Open</span>
          <span><kbd>ESC</kbd> Close</span>
        </div>
      </m.div>
    </m.div>}
  </AnimatePresence>,document.body);
}
