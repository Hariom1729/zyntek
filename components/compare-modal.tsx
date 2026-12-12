'use client';

import {useEffect,useRef,useState} from 'react';
import {AnimatePresence,motion} from 'framer-motion';
import {useSafeReducedMotion} from './motion-primitives';
import {ArrowRight,X} from 'lucide-react';
import Link from 'next/link';
import {
  COMPARE_EVENT_NAME,
  COMPARE_STORAGE_KEY,
  type StorefrontCompareItem,
} from '@/lib/storefront-tools';

function persistCompare(items:StorefrontCompareItem[]) {
  try{localStorage.setItem(COMPARE_STORAGE_KEY,JSON.stringify(items));}catch{}
  window.dispatchEvent(new CustomEvent(COMPARE_EVENT_NAME));
}

export function CompareModalDock({items}:{items:StorefrontCompareItem[]}) {
  const [modalOpen,setModalOpen]=useState(false);
  const reduce=useSafeReducedMotion();
  const closeRef=useRef<HTMLButtonElement>(null);

  useEffect(()=>{
    if(!modalOpen)return;
    closeRef.current?.focus();
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setModalOpen(false);};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[modalOpen]);

  return <>
    <AnimatePresence>
      {items.length>0&&(
        <motion.aside
          className="sf-compare-dock"
          aria-label="Selected comparison tray"
          initial={reduce?false:{y:24,opacity:0}}
          animate={{y:0,opacity:1}}
          exit={reduce?undefined:{y:24,opacity:0}}
          transition={{duration:0.18}}
        >
          <div className="sf-compare-thumbs">
            {items.map(it=>(
              <div key={it.kind+':'+it.id} className="sf-compare-chip">
                <img src={it.imageSrc} alt=""/>
                <span>{it.title}</span>
                <button
                  type="button"
                  aria-label={`Remove ${it.title} from comparison`}
                  onClick={()=>persistCompare(items.filter(x=>!(x.id===it.id&&x.kind===it.kind)))}
                >
                  <X size={12}/>
                </button>
              </div>
            ))}
          </div>
          <div className="sf-compare-dock-actions">
            <button type="button" className="button secondary small" onClick={()=>{persistCompare([]);setModalOpen(false);}}>
              Clear
            </button>
            <button type="button" className="button small tabular-nums" onClick={()=>setModalOpen(true)}>
              Compare Now ({items.length}/3)
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>

    <AnimatePresence>
      {modalOpen&&items.length>0&&(
        <motion.div
          className="sf-drawer-backdrop is-center"
          initial={reduce?false:{opacity:0}}
          animate={{opacity:1}}
          exit={reduce?undefined:{opacity:0}}
          onClick={e=>{if(e.target===e.currentTarget)setModalOpen(false);}}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Side-by-side comparison"
            tabIndex={-1}
            onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setModalOpen(false);}}}
            className="panel sf-compare-modal"
            initial={reduce?false:{scale:0.97,opacity:0}}
            animate={{scale:1,opacity:1}}
            exit={reduce?undefined:{scale:0.97,opacity:0}}
          >
            <header className="sf-compare-modal-head">
              <div>
                <small className="card-meta-inline">Side-by-Side Comparison</small>
                <h2>Compare selected items ({items.length})</h2>
              </div>
              <button ref={closeRef} type="button" className="icon-btn" aria-label="Close comparison modal" onClick={()=>setModalOpen(false)}>
                <X size={18}/>
              </button>
            </header>

            <div className="table-wrap sf-compare-table-wrap">
              <table className="sf-compare-table">
                <thead>
                  <tr>
                    <th>Feature</th>
                    {items.map(it=>(
                      <th key={it.kind+':'+it.id}>
                        <div className="sf-compare-col-head">
                          <img src={it.imageSrc} alt={it.imageAlt}/>
                          <strong>{it.title}</strong>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Category</th>
                    {items.map(it=><td key={it.kind+':'+it.id}>{it.category}</td>)}
                  </tr>
                  <tr>
                    <th>Price</th>
                    {items.map(it=><td key={it.kind+':'+it.id} className="tabular-nums"><strong>{it.priceLabel}</strong></td>)}
                  </tr>
                  <tr>
                    <th>Availability / SLA</th>
                    {items.map(it=><td key={it.kind+':'+it.id}>{it.availabilityLabel}</td>)}
                  </tr>
                  <tr>
                    <th>Specifications &amp; Deliverables</th>
                    {items.map(it=>(
                      <td key={it.kind+':'+it.id}>
                        <p>{it.specs}</p>
                        {it.highlights.length>0&&(
                          <ul className="sf-compare-bullets">
                            {it.highlights.map(h=><li key={h}>{h}</li>)}
                          </ul>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th>Next Step</th>
                    {items.map(it=>(
                      <td key={it.kind+':'+it.id}>
                        <div className="actions">
                          <Link href={it.href} className="button small" onClick={()=>setModalOpen(false)}>
                            Open Details <ArrowRight size={14}/>
                          </Link>
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  </>;
}
