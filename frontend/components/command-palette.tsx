'use client';

import {useCallback,useEffect,useState} from 'react';
import dynamic from 'next/dynamic';
import {Command,Search} from 'lucide-react';
import type {CommandItem} from '@frontend/lib/ui-helpers';

const CommandPaletteDialog=dynamic(
  ()=>import('./command-palette-dialog').then(m=>m.CommandPaletteDialog),
  {ssr:false},
);

export function CommandPalette({
  userRole,
  extraItems=[],
}:{
  userRole?:string;
  extraItems?:CommandItem[];
}) {
  const [activated,setActivated]=useState(false);
  const [open,setOpen]=useState(false);

  const openPalette=useCallback(()=>{
    setActivated(true);
    setOpen(true);
  },[]);

  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){
        event.preventDefault();
        setActivated(true);
        setOpen(prev=>!prev);
      }else if(event.key==='Escape'&&open){
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[open]);

  return <>
    <button type="button" className="cmdk-trigger desktop-cmdk" onClick={openPalette} aria-label="Open command search (Command K)">
      <Search size={14} aria-hidden="true"/>
      <span>Search…</span>
      <kbd><Command size={11} aria-hidden="true"/>K</kbd>
    </button>
    <button type="button" className="icon-btn mobile-cmdk" onClick={openPalette} aria-label="Search commands">
      <Search size={18}/>
    </button>
    {activated&&<CommandPaletteDialog open={open} onClose={()=>setOpen(false)} userRole={userRole} extraItems={extraItems}/>}
  </>;
}
