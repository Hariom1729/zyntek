'use client';

import dynamic from 'next/dynamic';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowRight,Ellipsis,MessageCircle,Mic,MicOff,PhoneOff,Send,Volume2,VolumeX,X} from 'lucide-react';
import {track} from './interactive';
import {trackCrmActivity} from './crm-popup';
import {assistantGreeting,voiceLabels,voiceLocales,type VoiceLocale,type VoicePreference} from '../lib/assistant-language';
import {useAssistantVoice,type VoiceState} from './use-assistant-voice';

const Character=dynamic(()=>import('./zeni-character').then(module=>module.ZeniCharacter),{ssr:false});
type Config={name:string;voice:boolean;voiceReady:boolean;chatGreeting?:string;layoutPreview?:boolean;whatsapp?:string;suggestions:string[]};
type WarehouseContext={facility?:string;unit?:string;start?:string;end?:string;quantity?:number;intent?:string};
type ProductContext={product?:string;variant?:string;choices?:string[]};
type Breakdown={facility:string;unit:string;start:string;end:string;updatedAt:string}&Record<string,string|number|null>;
type Turn={message:string;answer:string;spoken:string;link?:string;action?:string;locale:VoiceLocale;conversation?:string;context?:WarehouseContext;
  productContext?:ProductContext;breakdown?:Breakdown;speech?:{expires:number;signature:string}};
type Extra={handoff?:boolean;contact?:string;facility?:string;unit?:string;start?:string;end?:string;quantity?:number};
const capacityLabels:Record<string,string>={available:'Available to book',usable:'Usable capacity',occupied:'Physically occupied',empty:'Physically empty',
  percentage:'Occupancy',reserved:'Reserved but empty',held:'Checkout holds',blocked:'Blocked'};
const actionLabels:Record<string,string>={booking:'Check booking',product:'View product',quote:'Request a quote',catalogue:'Browse products',page:'Open page'};
const statuses:Partial<Record<VoiceState,string>>={requesting:'Requesting microphone…',connecting:'Connecting…',listening:'Listening…',lookup:'Checking information…',
  speaking:'',reconnecting:'Reconnecting…',interrupted:'',ended:''};
const isUnavailable=(message:string)=>/could not be verified|पुष्टि नहीं कर सकी/i.test(message);

export function ChatbotWidget({config,inline=false}:{config:Config;inline?:boolean}) {
  const [open,setOpen]=useState(false),[mode,setMode]=useState<'talk'|'chat'>(config.voice?'talk':'chat');
  const [input,setInput]=useState(''),[history,setHistory]=useState<Turn[]>([]);
  const [preference,setPreference]=useState<VoicePreference>('auto'),[captions,setCaptions]=useState(false);
  const [handoff,setHandoff]=useState(false),[pending,setPending]=useState(false),[error,setError]=useState('');
  const [preview,setPreview]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLElement>(null),chatEnd=useRef<HTMLDivElement>(null),settings=useRef<HTMLDetailsElement>(null);
  const conversation=useRef<string|undefined>(undefined),warehouse=useRef<WarehouseContext>({}),product=useRef<ProductContext>({});
  const request=useRef<AbortController|null>(null),lastRequest=useRef<{message:string;extra:Extra}|null>(null);
  const latest=history.at(-1);
  const modeRef=useRef(mode);
  const voice=useAssistantVoice((message,locale)=>send(message,{},locale),cancelReply);
  const greetLocale=preference==='hi-IN'?'hi-IN':'en-IN';
  const canSend=(value:string)=>value.trim().length>=3||!!warehouse.current.intent&&/^\d+$/.test(value.trim());
  useEffect(()=>{if(open)panel.current?.focus({preventScroll:true});},[open]);
  useEffect(()=>{if(mode==='chat')chatEnd.current?.scrollIntoView({block:'nearest'});},[history,mode]);
  useEffect(()=>()=>request.current?.abort(),[]);

  function cancelReply() {
    const running=request.current;request.current=null;
    running?.abort();
    setPending(false);
  }
  function endTalk() {
    voice.end();cancelReply();setPreview(false);
  }
  function switchMode(next:'talk'|'chat') {
    if(modeRef.current==='talk')endTalk();
    if(settings.current)settings.current.open=false;
    voice.setError('');setError('');modeRef.current=next;setMode(next);
  }
  function close() {
    if(modeRef.current==='talk')endTalk();
    setOpen(false);setHandoff(false);
    trigger.current?.focus({preventScroll:true});
  }
  function send(message:string,extra:Extra={},detectedLocale?:VoiceLocale) {
    const question=message.trim();
    if(!canSend(question))return;
    const talk=modeRef.current==='talk';
    if(request.current&&!talk)return;
    cancelReply();
    const controller=new AbortController();
    request.current=controller;
    setInput('');setError('');voice.setError('');setPending(true);
    if(talk)voice.checking();
    if(!extra.handoff)lastRequest.current={message:question,extra};
    const valid=()=>request.current===controller&&!controller.signal.aborted;
    void (async()=>{
      try {
        const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
          signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]),body:JSON.stringify({
            message:question,conversation:conversation.current,warehouseContext:warehouse.current,productContext:product.current,
            mode:talk?'avatar':'text',audio:talk&&voice.isActive()&&voice.speakerEnabled(),streamVoice:true,locale:preference,detectedLocale,...extra,
          })});
        const result=await response.json() as Turn&{error?:string};
        if(!valid())return;
        if(!response.ok)throw new Error(result.error||'The assistant couldn’t check that information.');
        conversation.current=result.conversation;
        warehouse.current=result.context??warehouse.current;
        product.current=result.productContext??product.current;
        setHistory(rows=>[...rows,{...result,message:question}]);
        if(talk&&modeRef.current==='talk') {
          if(isUnavailable(result.answer))setError(result.answer);
          if(voice.speakerEnabled())void voice.speak({text:result.spoken,locale:result.locale,grant:result.speech});
          else voice.settle();
        }
      } catch(failure) {
        if(!valid())return;
        const storage=extra.facility||/warehouse|storage|pallet|carton|space|jagah|kh[a]*li|गोदाम|खाली/i.test(question);
        setError(storage?'Current warehouse availability could not be verified.':failure instanceof Error&&failure.message!=='Failed to fetch'?
          failure.message:'The assistant couldn’t connect.');
        if(talk)voice.settle();
      } finally {
        if(valid()){request.current=null;setPending(false);}
      }
    })();
  }
  function retry() {
    const last=lastRequest.current;
    if(last)send(last.message,last.extra);
  }
  function selectLanguage(value:VoicePreference) {
    setPreference(value);
    if(modeRef.current==='talk')endTalk();
  }
  function start(layout=false) {
    setError('');setPreview(layout);
    if(settings.current)settings.current.open=false;
    void voice.start(preference,config.name,config.voiceReady,layout);
  }
  function storageForm(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const fields=new FormData(event.currentTarget);
    send('Check warehouse storage',{facility:String(fields.get('facility')||'').trim()||undefined,unit:String(fields.get('unit')||'').trim()||undefined,
      start:String(fields.get('start')),end:String(fields.get('end')),quantity:Number(fields.get('quantity'))||undefined});
  }
  function handoffForm(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send('Please have the team contact me.',{handoff:true,contact:String(new FormData(event.currentTarget).get('contact'))});
    setHandoff(false);
  }
  const talk=mode==='talk';
  const opening=['requesting','connecting','reconnecting'].includes(voice.state);
  const notice=voice.error||error;
  const visibleCaption=captions&&voice.caption?voice.caption:'';
  const status=preview?'Layout preview · microphone off':visibleCaption||
    (voice.state==='listening'&&!voice.micOn?'Microphone muted':statuses[voice.state]);
  const action=latest?.link&&['booking','product','quote'].includes(latest.action??'')?latest:undefined;
  const breakdown=latest?.breakdown;
  return <div className={'assistant-dock'+(inline?' assistant-inline':'')}>
    {open&&<section ref={panel} tabIndex={-1} className={'assistant-panel zeni-panel '+(talk?'zeni-talk':'zeni-chat')}
      aria-label={config.name+' assistant'} onKeyDown={event=>{
        if(event.key==='Escape'){
          if(settings.current?.open){settings.current.open=false;settings.current.querySelector('summary')?.focus();}
          else close();
          event.stopPropagation();
        }
      }}>
      <header className="zeni-header">
        <div className="zeni-identity"><span>{config.name}</span><small>AI assistant</small></div>
        {config.voice&&<button type="button" className="zeni-switch" onClick={()=>switchMode(talk?'chat':'talk')}>
          {talk?<MessageCircle size={16}/>:<Mic size={16}/>} {talk?'Chat':'Talk'}
        </button>}
        <details ref={settings} className="zeni-settings">
          <summary aria-label="Assistant settings" title="Assistant settings"><Ellipsis size={21}/></summary>
          <div className="zeni-menu">
            <label>Reply language<select value={preference} onChange={event=>selectLanguage(event.target.value as VoicePreference)}>
              <option value="auto">{voiceLabels.auto}</option>{voiceLocales.map(locale=><option key={locale} value={locale}>{voiceLabels[locale]}</option>)}
            </select></label>
            <label className="zeni-caption-option"><input type="checkbox" checked={captions} onChange={event=>setCaptions(event.target.checked)}/> Live captions</label>
            {talk&&<button type="button" onClick={()=>switchMode('chat')}>Open transcript</button>}
            <button type="button" onClick={()=>{switchMode('chat');setHandoff(true);}}>Contact support</button>
            {config.whatsapp&&<a href={'https://wa.me/'+config.whatsapp}>WhatsApp support</a>}
            {talk&&config.layoutPreview&&!voice.active&&<button type="button" onClick={()=>start(true)}>Preview call layout</button>}
          </div>
        </details>
      </header>
      {talk?<div className="zeni-stage">
        <div className="zeni-stage-art"><Character state={voice.state} mouth={voice.mouth}/></div>
        <div className="zeni-stage-caption">
          {notice?<div role="alert" className="zeni-recovery"><p>{notice}</p>
            <button type="button" onClick={()=>error&&!voice.error&&lastRequest.current?retry():switchMode('chat')}>
              {error&&!voice.error&&lastRequest.current?'Try again':'Continue in Chat'}
            </button></div>:<p role="status" lang={visibleCaption?latest?.locale:undefined}>{status}</p>}
        </div>
        <div className="zeni-call-footer">
          {action&&!notice&&voice.state!=='lookup'&&<a className="zeni-next-action" href={action.link}>{actionLabels[action.action!]} <ArrowRight size={14}/></a>}
          {voice.active?<div className="zeni-call-pill" role="group" aria-label="Call controls">
            <button type="button" aria-label={voice.speakerOn?'Turn speaker off':'Turn speaker on'} title={voice.speakerOn?'Turn speaker off':'Turn speaker on'}
              data-muted={!voice.speakerOn} onClick={voice.toggleSpeaker}>{voice.speakerOn?<Volume2 size={20}/>:<VolumeX size={20}/>}</button>
            <button type="button" aria-label={voice.micOn?'Mute microphone':'Unmute microphone'} title={voice.micOn?'Mute microphone':'Unmute microphone'}
              data-muted={!voice.micOn} onClick={voice.toggleMic}>{voice.micOn?<Mic size={20}/>:<MicOff size={20}/>}</button>
            <button type="button" className="zeni-hangup" aria-label="End call" title="End call" onClick={endTalk}><PhoneOff size={21}/></button>
          </div>:opening?<button type="button" className="zeni-start secondary" onClick={endTalk}>Cancel</button>:
            <button type="button" className="zeni-start" onClick={()=>start()}><Mic size={18}/> Start conversation</button>}
        </div>
      </div>:<>
        <div className="zeni-transcript">
          <div className="chat-body" aria-live="polite">
            {!history.length&&<p className="assistant-message">{greetLocale==='en-IN'&&config.chatGreeting||assistantGreeting(config.name,greetLocale)}</p>}
            {!history.length&&<div className="suggestions">{config.suggestions.map(question=><button type="button" key={question} onClick={()=>send(question)}>{question}</button>)}</div>}
            {history.map((row,index)=><div className="chat-turn" key={index}>
              <p className="visitor-message">{row.message}</p>
              <p className="assistant-message" lang={row.locale}>{row.answer}{row.link&&<a className="text-link" href={row.link}>
                {actionLabels[row.action??'page']??actionLabels.page} <ArrowRight size={14}/></a>}</p>
            </div>)}
            {pending&&<p className="assistant-message typing" aria-label="Checking information"><i/><i/><i/></p>}
          </div>
          {breakdown&&<details className="assistant-breakdown">
            <summary>Warehouse figures</summary><strong>{breakdown.facility} · {breakdown.unit}</strong>
            <small>{breakdown.start} to {breakdown.end} · end date excluded</small>
            <dl>{Object.entries(capacityLabels).filter(([key])=>key in breakdown).map(([key,label])=><div key={key}><dt>{label}</dt>
              <dd>{breakdown[key]==null?'Unavailable':new Intl.NumberFormat('en-IN',{maximumFractionDigits:1}).format(Number(breakdown[key]))+(key==='percentage'?'%':'')}</dd></div>)}</dl>
            <small>Checked {new Date(breakdown.updatedAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})} IST</small>
          </details>}
          {error&&<p className="form-error" role="alert">{error}</p>}
          {(error||latest&&isUnavailable(latest.answer))&&lastRequest.current&&<div className="chat-controls"><button type="button" onClick={retry}>Try again</button></div>}
          {handoff&&<form className="chat-detail" onSubmit={handoffForm}><label>Reply email or phone<input name="contact" required/></label>
            <button className="button small">Open support ticket</button></form>}
          <details className="chat-detail"><summary>Check storage dates</summary><form onSubmit={storageForm}>
            <label>Facility name<input name="facility" defaultValue={warehouse.current.facility}/></label>
            <label>Storage unit<input name="unit" defaultValue={warehouse.current.unit}/></label>
            <div className="split"><label>Start<input name="start" type="date" defaultValue={warehouse.current.start} required/></label>
              <label>End<input name="end" type="date" defaultValue={warehouse.current.end} required/></label></div>
            <label>Quantity<input name="quantity" type="number" min="1" max="100000" defaultValue={warehouse.current.quantity}/></label>
            <button className="button small" disabled={pending}>Check storage</button>
          </form></details>
          <div ref={chatEnd}/>
        </div>
        <form className="chat-send" onSubmit={event=>{event.preventDefault();send(input);}}>
          <input aria-label="Message" placeholder="Ask a question…" value={input} onChange={event=>setInput(event.target.value)} maxLength={3000}/>
          <button type="submit" className="button small" aria-label="Send message" disabled={pending||!canSend(input)}><Send size={17}/></button>
        </form>
      </>}
    </section>}
    <button ref={trigger} type="button" className="assistant-trigger" aria-expanded={open} aria-label={open?'Close '+config.name+' assistant':'Open '+config.name+' assistant'} onClick={()=>{
      if(open)close();else{track('chat_open');trackCrmActivity('chatbot_opened');setOpen(true);}
    }}>{open?<X size={22}/>:<MessageCircle size={22}/>}<span>{open?'Close':'Ask '+config.name}</span></button>
  </div>;
}
