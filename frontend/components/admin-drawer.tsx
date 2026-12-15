'use client';

import {useEffect,type ReactNode} from 'react';
import {ArrowUpRight,Lock,X} from 'lucide-react';

export type AdminDrawerProps={
  open:boolean;
  title:string;
  subtitle?:string;
  liveHref?:string;
  liveLabel?:string;
  isDirty:boolean;
  readOnly?:boolean;
  readOnlyReason?:string;
  onClose:()=>void;
  children:ReactNode;
  footer?:ReactNode;
};

export function AdminDrawer({
  open,
  title,
  subtitle,
  liveHref,
  liveLabel='View Live on Site',
  isDirty,
  readOnly=false,
  readOnlyReason='Read-only: your role does not allow editing this section.',
  onClose,
  children,
  footer,
}:AdminDrawerProps) {
  function attemptClose() {
    if(isDirty&&!window.confirm('You have unsaved changes. Discard them and close?'))return;
    onClose();
  }

  useEffect(()=>{
    if(!open)return;
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){
        e.preventDefault();
        if(isDirty&&!window.confirm('You have unsaved changes. Discard them and close?'))return;
        onClose();
      }
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[open,isDirty,onClose]);

  if(!open)return null;

  return <div className="cc-drawer-backdrop" role="presentation" onClick={e=>{if(e.target===e.currentTarget)attemptClose();}}>
    <aside className="cc-drawer" role="dialog" aria-modal="true" aria-label={title}>
      <header className="cc-drawer-head">
        <div className="cc-drawer-title">
          {subtitle&&<small className="card-meta-inline">{subtitle}</small>}
          <h2>{title}</h2>
        </div>
        <div className="cc-drawer-head-actions">
          {liveHref&&<a className="button secondary small" href={liveHref} target="_blank" rel="noopener noreferrer">
            {liveLabel} <ArrowUpRight size={14}/>
          </a>}
          <button type="button" className="icon-btn" aria-label="Close detail editor" onClick={attemptClose}>
            <X size={18}/>
          </button>
        </div>
      </header>
      <div className="cc-drawer-body">
        {readOnly&&<div className="cc-readonly-banner" role="status"><Lock size={14}/> <span>{readOnlyReason}</span></div>}
        {children}
      </div>
      {footer&&<footer className="cc-drawer-foot">{footer}</footer>}
    </aside>
  </div>;
}
