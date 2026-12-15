'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import {X} from 'lucide-react';
import {track} from './interactive';
import {trackCrmActivity} from './crm-popup';
import {ASK_ZENI_EVENT_NAME} from '@shared/storefront-tools';
import type {AssistantConfig} from './assistant-drawer';

const AssistantDrawer=dynamic(
  ()=>import('./assistant-drawer').then(m=>m.AssistantDrawer),
  {ssr:false},
);

export function ChatbotWidget({config,inline=false}:{config:AssistantConfig;inline?:boolean}) {
  const [activated,setActivated]=useState(false);
  const [open,setOpen]=useState(false);
  const [mode,setMode]=useState<'talk'|'chat'>(config.voice&&config.voiceReady?'talk':'chat');
  const [pendingPrompt,setPendingPrompt]=useState<string|null>(null);
  const [status,setStatus]=useState({speaking:false,listening:false});
  const trigger=useRef<HTMLButtonElement>(null);

  useEffect(()=>{
    const onAskZeni=(event:Event)=>{
      const prompt=((event as CustomEvent<{prompt?:string}>).detail?.prompt??'').trim();
      setMode('chat');
      setActivated(true);
      setOpen(true);
      if(prompt)setPendingPrompt(prompt);
      track('chat_open');
    };
    window.addEventListener(ASK_ZENI_EVENT_NAME,onAskZeni);
    return()=>window.removeEventListener(ASK_ZENI_EVENT_NAME,onAskZeni);
  },[]);

  const handleClose=useCallback(()=>{
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  },[]);

  const handlePromptConsumed=useCallback(()=>{
    setPendingPrompt(null);
  },[]);

  return <div className={'assistant-dock'+(inline?' assistant-inline':'')}>
    {activated&&<AssistantDrawer
      config={config}
      open={open}
      mode={mode}
      onModeChange={setMode}
      onClose={handleClose}
      pendingPrompt={pendingPrompt}
      onPromptConsumed={handlePromptConsumed}
      onStatusChange={setStatus}
    />}
    <button
      ref={trigger}
      type="button"
      className="assistant-trigger"
      aria-expanded={open}
      aria-label={open?'Close '+config.name+' assistant':'Open '+config.name+' assistant'}
      onClick={()=>{
        if(open){handleClose();return;}
        track('chat_open');
        trackCrmActivity('chatbot_opened');
        setActivated(true);
        setOpen(true);
      }}
    >
      {open?<X size={20}/>:<span className={'zeni-mini-avatar'+(status.speaking?' is-speaking':status.listening?' is-listening':'')} aria-hidden="true">
        <svg viewBox="0 0 32 32" width="24" height="24" className="zeni-mini-svg">
          <circle cx="16" cy="16" r="14" className="zeni-mini-bg"/>
          <path d="M8.5 27c1.4-4 4.2-6 7.5-6s6.1 2 7.5 6" className="zeni-suit"/>
          <circle cx="16" cy="13.2" r="6.2" className="zeni-skin"/>
          <path d="M9.8 12.6c.4-3.7 2.9-6 6.2-6s5.8 2.3 6.2 6c-1.5-1.5-3.6-2.2-6.2-2.2s-4.7.7-6.2 2.2z" className="zeni-hair"/>
          <circle cx="13.8" cy="13.4" r="1" className="zeni-eye-fill"/>
          <circle cx="18.2" cy="13.4" r="1" className="zeni-eye-fill"/>
          <path d="M14 16.3q2 1.4 4 0" fill="none" strokeWidth="1.4" strokeLinecap="round" className="zeni-mouth-line"/>
        </svg>
      </span>}
      <span>{open?'Close':'Ask '+config.name}</span>
    </button>
  </div>;
}
