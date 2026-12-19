'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {m} from 'framer-motion';
import {useSafeReducedMotion} from './motion-primitives';
import {ArrowRight,Captions,Ellipsis,Gauge,Mic,MicOff,PhoneOff,Send,Volume2,VolumeX} from 'lucide-react';
import {track} from './interactive';
import {assistantGreeting,voiceLabels,voiceLocales,type VoiceLocale,type VoicePreference} from '@ml/analytics/assistant-language';
import {
  nextSpeechRate,
  readStoredSpeechRate,
  readStoredVoicePreference,
  writeStoredSpeechRate,
  writeStoredVoicePreference,
  type SpeechRate,
} from '@ml/client/assistant-voice-client';
import {LOCALE_CHANGE_EVENT,localeToVoiceLocale,type StorefrontLocale} from '@shared/storefront-i18n';
import {useStorefrontLocale} from './locale-context';
import {isSafeInternalPath} from '@shared/url-safety';
import {gestureForText,type AvatarGesture,type AvatarMood} from '@ml/analytics/assistant-demos';
import {AssistantAvatar,AssistantMiniAvatar} from './assistant-avatar';
import {useVoiceDemoPlayer} from '@ml/client/use-demo-player';
import {useAssistantVoice,type VoiceState} from '@ml/client/use-assistant-voice';

export type AssistantConfig={
  name:string;
  voice:boolean;
  voiceReady:boolean;
  chatGreeting?:string;
  layoutPreview?:boolean;
  whatsapp?:string;
  suggestions:string[];
};

type WarehouseContext={facility?:string;unit?:string;start?:string;end?:string;quantity?:number;intent?:string};
type ProductContext={product?:string;variant?:string;choices?:string[]};
type Breakdown={facility:string;unit:string;start:string;end:string;updatedAt:string}&Record<string,string|number|null>;
type UiAction=
  | {type:'NAVIGATE';path:string;label?:string}
  | {type:'TOGGLE_THEME';theme:'light'|'dark'}
  | {type:'OPEN_WHATSAPP';url:string};

type Turn={
  id?:string;message:string;answer:string;spoken:string;link?:string;action?:string;
  actions?:{label:string;href:string}[];uiAction?:UiAction;locale:VoiceLocale;conversation?:string;
  context?:WarehouseContext;productContext?:ProductContext;breakdown?:Breakdown;
  speech?:{expires:number;signature:string};
};
type Extra={handoff?:boolean;contact?:string;facility?:string;unit?:string;start?:string;end?:string;quantity?:number};

const capacityLabels:Record<string,string>={
  available:'Available to book',usable:'Usable capacity',occupied:'Physically occupied',
  empty:'Physically empty',percentage:'Occupancy',reserved:'Reserved but empty',held:'Checkout holds',blocked:'Blocked',
};
const actionLabels:Record<string,string>={booking:'Check booking',product:'View product',quote:'Request a quote',catalogue:'Browse products',page:'Open page'};
const liveStatuses:Partial<Record<VoiceState,string>>={
  requesting:'Requesting mic…',connecting:'Connecting…',listening:'Listening…',lookup:'Checking…',
  speaking:'Speaking…',reconnecting:'Reconnecting…',interrupted:'Listening…',ended:'Tap mic to speak',
};
const isUnavailable=(message:string)=>/could not be verified|पुष्टि नहीं कर सकी/i.test(message);

function LiveMicWaveform({barsRef,active}:{barsRef:React.RefObject<number[]>;active:boolean}) {
  const reduce=useSafeReducedMotion();
  const [levels,setLevels]=useState<number[]>([0.16,0.16,0.16,0.16,0.16]);

  useEffect(()=>{
    if(!active||reduce){
      setLevels([0.16,0.16,0.16,0.16,0.16]);
      return;
    }
    let raf=0;
    const started=performance.now();
    const tick=(now:number)=>{
      const raw=barsRef.current??[0,0,0,0,0];
      const hasSignal=raw.some(v=>v>0.04);
      const next=raw.map((v,i)=>{
        if(hasSignal)return Math.max(0.18,Math.min(1,0.18+v*0.82));
        // Subtle calm ambient pulse while mic is live and waiting for speech
        const wave=0.22+0.12*Math.sin((now-started)/360+i*0.9);
        return wave;
      });
      setLevels(next);
      raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[active,reduce,barsRef]);

  return <div className={'zeni-mic-wave'+(active?' is-live':'')} aria-hidden="true">
    {levels.map((lvl,i)=>(
      <span key={i} style={{transform:`scaleY(${lvl.toFixed(3)})`}}/>
    ))}
  </div>;
}

export function AssistantDrawer({
  config,
  open,
  mode,
  onModeChange,
  onClose,
  pendingPrompt,
  onPromptConsumed,
  onStatusChange,
}:{
  config:AssistantConfig;
  open:boolean;
  mode:'talk'|'chat';
  onModeChange:(next:'talk'|'chat')=>void;
  onClose:()=>void;
  pendingPrompt:string|null;
  onPromptConsumed:()=>void;
  onStatusChange?:(status:{speaking:boolean;listening:boolean})=>void;
}) {
  const router=useRouter();
  const reduce=useSafeReducedMotion();
  const [input,setInput]=useState('');
  const [history,setHistory]=useState<Turn[]>([]);
  const [preference,setPreference]=useState<VoicePreference>('auto');
  const [speechRate,setSpeechRate]=useState<SpeechRate>(1);
  const [captions,setCaptions]=useState(true);
  const {locale:storefrontLocale,mounted:localeMounted}=useStorefrontLocale();
  const [handoff,setHandoff]=useState(false);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  const [preview,setPreview]=useState(false);
  const [dictating,setDictating]=useState(false);
  const [welcomeWave,setWelcomeWave]=useState(false);
  const dictRec=useRef<{stop:()=>void}|null>(null);
  const panel=useRef<HTMLElement>(null);
  const chatEnd=useRef<HTMLDivElement>(null);
  const settings=useRef<HTMLDetailsElement>(null);
  const conversation=useRef<string|undefined>(undefined);
  const warehouse=useRef<WarehouseContext>({});
  const product=useRef<ProductContext>({});
  const historyRef=useRef<Turn[]>([]);
  historyRef.current=history;
  const request=useRef<AbortController|null>(null);
  const lastRequest=useRef<{message:string;extra:Extra}|null>(null);
  const latest=history.at(-1);
  const modeRef=useRef(mode);
  modeRef.current=mode;
  const voice=useAssistantVoice((message,locale)=>send(message,{},locale),cancelReply,speechRate);
  const chatSpeaker=useVoiceDemoPlayer([]);
  const sendRef=useRef<(message:string,extra?:Extra)=>void>(()=>{});
  sendRef.current=(msg,extra)=>send(msg,extra);
  const greetLocale=preference==='hi-IN'?'hi-IN':'en-IN';
  const canSend=(value:string)=>value.trim().length>=1;

  useEffect(()=>{
    const savedPref=readStoredVoicePreference();
    const savedRate=readStoredSpeechRate();
    setPreference(savedPref);
    setSpeechRate(savedRate);
  },[]);

  useEffect(()=>{
    if(!localeMounted)return;
    const saved=readStoredVoicePreference();
    if(saved==='auto')setPreference(localeToVoiceLocale(storefrontLocale));
  },[storefrontLocale,localeMounted]);

  useEffect(()=>{
    const onLocaleChanged=(event:Event)=>{
      const next=(event as CustomEvent<StorefrontLocale>).detail;
      if(next==='en'||next==='hi')setPreference(localeToVoiceLocale(next));
    };
    window.addEventListener(LOCALE_CHANGE_EVENT,onLocaleChanged);
    return ()=>window.removeEventListener(LOCALE_CHANGE_EVENT,onLocaleChanged);
  },[]);

  useEffect(()=>{
    if(!open)return;
    panel.current?.focus({preventScroll:true});
    setWelcomeWave(true);
    const timer=window.setTimeout(()=>setWelcomeWave(false),1800);
    return ()=>window.clearTimeout(timer);
  },[open]);

  useEffect(()=>{
    if(!open||!pendingPrompt)return;
    const prompt=pendingPrompt.trim();
    onPromptConsumed();
    if(prompt){
      window.setTimeout(()=>sendRef.current(prompt),40);
    }
  },[open,pendingPrompt,onPromptConsumed]);

  useEffect(()=>{if(mode==='chat')chatEnd.current?.scrollIntoView({block:'nearest'});},[history,mode]);

  useEffect(()=>{
    const onWorkspaceSwitched=()=>{
      request.current?.abort();
      request.current=null;
      voice.end();
      chatSpeaker.stop();
      setHistory([]);
      setPending(false);
      setError('');
      conversation.current=undefined;
      warehouse.current={};
      product.current={};
      lastRequest.current=null;
    };
    window.addEventListener('zyntek-workspace-switched',onWorkspaceSwitched);
    return ()=>window.removeEventListener('zyntek-workspace-switched',onWorkspaceSwitched);
  },[chatSpeaker.stop]);

  useEffect(()=>()=>{request.current?.abort();chatSpeaker.stop();try{dictRec.current?.stop();}catch{}},[chatSpeaker.stop]);

  useEffect(()=>{
    if(!open){
      chatSpeaker.stop();
      if(modeRef.current==='talk'){voice.end();cancelReply();setPreview(false);}
      setHandoff(false);
    }
  },[open,chatSpeaker.stop]);

  const isChatSpeaking=chatSpeaker.status==='playing';
  const isSpeaking=isChatSpeaking||voice.state==='speaking';
  const isListening=voice.state==='listening';

  useEffect(()=>{
    onStatusChange?.({speaking:isSpeaking,listening:isListening});
  },[isSpeaking,isListening,onStatusChange]);

  function cancelReply() {
    const running=request.current;request.current=null;
    running?.abort();
    setPending(false);
  }
  function endTalk() {
    voice.end();chatSpeaker.stop();cancelReply();setPreview(false);
  }
  function switchMode(next:'talk'|'chat') {
    if(modeRef.current==='talk'&&next!=='talk')endTalk();
    if(settings.current)settings.current.open=false;
    voice.setError('');setError('');modeRef.current=next;onModeChange(next);
  }
  function close() {
    chatSpeaker.stop();
    if(modeRef.current==='talk')endTalk();
    setHandoff(false);
    onClose();
  }
  function toggleHeaderMute() {
    chatSpeaker.toggleMute();
    if(voice.active)voice.toggleSpeaker();
  }
  function executeUiAction(uiAction?:UiAction) {
    if(!uiAction)return;
    if(uiAction.type==='TOGGLE_THEME') {
      try {
        document.documentElement.dataset.theme=uiAction.theme;
        localStorage.setItem('zyntekTheme',uiAction.theme);
        window.dispatchEvent(new CustomEvent('zyntek-theme-changed',{detail:uiAction.theme}));
      } catch {}
      return;
    }
    if(uiAction.type==='NAVIGATE'&&isSafeInternalPath(uiAction.path)) {
      window.setTimeout(()=>router.push(uiAction.path),550);
      return;
    }
    if(uiAction.type==='OPEN_WHATSAPP'&&uiAction.url.startsWith('https://wa.me/')) {
      window.open(uiAction.url,'_blank','noopener,noreferrer');
    }
  }

  function send(message:string,extra:Extra={},detectedLocale?:VoiceLocale,speakBack=false) {
    const question=message.trim();
    if(!canSend(question))return;
    chatSpeaker.stop();
    const talk=modeRef.current==='talk';
    if(request.current&&!talk)return;
    cancelReply();
    const controller=new AbortController();
    request.current=controller;
    setInput('');setError('');voice.setError('');setPending(true);
    if(talk)voice.checking();
    if(!extra.handoff)lastRequest.current={message:question,extra};
    const valid=()=>request.current===controller&&!controller.signal.aborted;
    const recentTurns=historyRef.current.slice(-6).flatMap(row=>[
      {role:'user' as const,text:row.message.slice(0,400)},
      {role:'assistant' as const,text:row.answer.slice(0,400)},
    ]).slice(-12);
    void (async()=>{
      try {
        const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
          signal:AbortSignal.any([controller.signal,AbortSignal.timeout(35000)]),body:JSON.stringify({
            message:question,conversation:conversation.current,warehouseContext:warehouse.current,productContext:product.current,
            history:recentTurns,
            mode:talk?'avatar':'text',audio:talk&&voice.isActive()&&voice.speakerEnabled(),streamVoice:true,locale:preference,detectedLocale,...extra,
          })});
        const result=await response.json() as Turn&{error?:string};
        if(!valid())return;
        if(!response.ok)throw new Error(result.error||'The assistant couldn’t check that information.');
        conversation.current=result.conversation;
        warehouse.current=result.context??warehouse.current;
        product.current=result.productContext??product.current;
        const turnId=`turn-${Date.now()}`;
        setHistory(rows=>[...rows,{...result,id:turnId,message:question}]);
        if(result.uiAction)executeUiAction(result.uiAction);
        if(talk&&modeRef.current==='talk') {
          if(isUnavailable(result.answer))setError(result.answer);
          if(voice.speakerEnabled())void voice.speak({text:result.spoken,locale:result.locale,grant:result.speech});
          else voice.settle();
        } else if(speakBack&&!chatSpeaker.muted) {
          void chatSpeaker.play({
            id:turnId,
            text:result.spoken||result.answer,
            locale:result.locale,
            gestureCue:gestureForText(result.answer),
          });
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
  function toggleChatDictation() {
    if(dictating){
      try{dictRec.current?.stop();}catch{}
      dictRec.current=null;setDictating(false);
      return;
    }
    const win=typeof window!=='undefined'?(window as unknown as {SpeechRecognition?:any;webkitSpeechRecognition?:any}):null;
    const SpeechCtor=win?.SpeechRecognition??win?.webkitSpeechRecognition;
    if(!SpeechCtor){
      setError('Microphone voice input requires Chrome, Edge, or Safari.');
      return;
    }
    setError('');
    chatSpeaker.stop();
    const rec=new SpeechCtor();
    rec.continuous=false;
    rec.interimResults=true;
    rec.lang=greetLocale;
    dictRec.current=rec;
    let spoken='';
    rec.onresult=(event:any)=>{
      let text='';
      for(let i=event.resultIndex;i<event.results.length;i++){
        text+=String(event.results[i][0]?.transcript??'');
      }
      spoken=text.trim();
      if(spoken)setInput(spoken);
      if(event.results[event.results.length-1]?.isFinal&&spoken){
        setDictating(false);
        dictRec.current=null;
        send(spoken,{},greetLocale,true);
      }
    };
    rec.onerror=(event:any)=>{
      setDictating(false);dictRec.current=null;
      if(event.error==='not-allowed'||event.error==='service-not-allowed') setError('Microphone access was denied.');
    };
    rec.onend=()=>{
      setDictating(false);dictRec.current=null;
    };
    setDictating(true);
    try{rec.start();}catch{setDictating(false);dictRec.current=null;}
  }

  function retry() {
    const last=lastRequest.current;
    if(last)send(last.message,last.extra);
  }
  function selectLanguage(value:VoicePreference) {
    setPreference(value);
    writeStoredVoicePreference(value);
    if(modeRef.current==='talk'&&voice.active){
      endTalk();
      window.setTimeout(()=>void voice.start(value,config.name,config.voiceReady,false),80);
    }
  }
  function cycleSpeechRate() {
    const next=nextSpeechRate(speechRate);
    setSpeechRate(next);
    writeStoredSpeechRate(next);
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

  if(!open)return null;

  const talk=mode==='talk';
  const opening=['requesting','connecting','reconnecting'].includes(voice.state);
  const notice=voice.error||error;
  const action=latest?.link&&['booking','product','quote'].includes(latest.action??'')?latest:undefined;
  const breakdown=latest?.breakdown;

  const avatarMood:AvatarMood=isSpeaking?'speaking'
    :(pending||voice.state==='lookup'||opening)?'thinking'
    :(voice.state==='listening'||dictating||input.trim().length>0)?'listening'
    :'idle';
  const avatarGesture:AvatarGesture=isChatSpeaking?chatSpeaker.gesture
    :voice.state==='speaking'?gestureForText(latest?.answer??'')
    :welcomeWave?'wave'
    :'idle';
  const activeMouthRef=isChatSpeaking?chatSpeaker.mouthLevel:voice.mouth;
  const activeVisemeRef=isChatSpeaking?chatSpeaker.viseme:voice.viseme;
  const isMuted=chatSpeaker.muted||(voice.active&&!voice.speakerOn);

  const liveStatusText=preview?'Preview mode · Mic off'
    :opening?'Connecting…'
    :voice.state==='speaking'?'Speaking…'
    :(voice.state==='lookup'||pending)?'Checking…'
    :voice.active&&!voice.micOn?'Microphone muted'
    :voice.active&&voice.state==='listening'?'Listening…'
    :(liveStatuses[voice.state]||'Tap mic to speak');

  const liveCaptionText=captions
    ?(voice.caption||(voice.state==='speaking'?(latest?.spoken||latest?.answer):'')||'')
    :'';

  function handleLiveMicClick() {
    if(opening)return;
    if(voice.active){
      voice.toggleMic();
    }else{
      start();
    }
  }

  function handleEndCall() {
    endTalk();
    switchMode('chat');
  }

  return <section ref={panel} tabIndex={-1} className={'assistant-panel zeni-panel '+(talk?'zeni-talk':'zeni-chat')}
    aria-label={config.name+' assistant'} onKeyDown={event=>{
      if(event.key==='Escape'){
        if(settings.current?.open){settings.current.open=false;settings.current.querySelector('summary')?.focus();}
        else close();
        event.stopPropagation();
      } else if(event.key===' '&&talk&&voice.state==='speaking'&&!(event.target instanceof HTMLInputElement)&&!(event.target instanceof HTMLTextAreaElement)&&!(event.target instanceof HTMLButtonElement)){
        event.preventDefault();
        voice.interrupt();
      }
    }}>
    <header className="zeni-header">
      <div className="zeni-header-top">
        <div className="zeni-identity">
          <AssistantMiniAvatar speaking={isSpeaking} listening={voice.state==='listening'}/>
          <div className="zeni-identity-copy">
            <span>{config.name}</span>
            <small>AI assistant</small>
          </div>
        </div>
        <div className="zeni-header-actions">
          <button type="button" className="zeni-mute-btn" aria-label={isMuted?'Unmute Zeni voice':'Mute Zeni voice'}
            title={isMuted?'Unmute voice':'Mute voice'} aria-pressed={isMuted} onClick={toggleHeaderMute}>
            {isMuted?<VolumeX size={16}/>:<Volume2 size={16}/>}
          </button>
          <details ref={settings} className="zeni-settings">
            <summary aria-label="Assistant settings" title="Assistant settings"><Ellipsis size={20}/></summary>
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
        </div>
      </div>
      {config.voice&&<div className="zeni-mode-tabs" role="tablist" aria-label="Assistant mode">
        <button type="button" role="tab" aria-selected={!talk} className={'zeni-mode-tab'+(!talk?' is-active':'')} onClick={()=>switchMode('chat')}>
          {!talk&&(reduce?<span className="zeni-mode-pill" aria-hidden="true"/>:<m.span layoutId="zeni-mode-pill" className="zeni-mode-pill" transition={{type:'spring',stiffness:420,damping:34}} aria-hidden="true"/>)}
          <span className="zeni-mode-label">Chat</span>
        </button>
        <button type="button" role="tab" aria-selected={talk} className={'zeni-mode-tab'+(talk?' is-active':'')} onClick={()=>switchMode('talk')}>
          {talk&&(reduce?<span className="zeni-mode-pill" aria-hidden="true"/>:<m.span layoutId="zeni-mode-pill" className="zeni-mode-pill" transition={{type:'spring',stiffness:420,damping:34}} aria-hidden="true"/>)}
          <span className="zeni-mode-label"><Mic size={14} aria-hidden="true"/> Live Conversation</span>
        </button>
      </div>}
    </header>

    {talk?<div className="zeni-stage">
      <div className="zeni-stage-top">
        <span className={'zeni-live-status'+(voice.active&&voice.micOn?' is-live':'')} role="status">
          <i className="zeni-live-dot" aria-hidden="true"/>
          {liveStatusText}
        </span>
        <div className="zeni-live-tools" role="group" aria-label="Voice preferences">
          <div className="zeni-lang-pills" role="group" aria-label="Voice language">
            {([['auto','Auto'],['en-IN','EN'],['hi-IN','हिं']] as [VoicePreference,string][]).map(([val,lbl])=>(
              <button key={val} type="button" className={preference===val?'is-active':undefined}
                aria-pressed={preference===val} onClick={()=>selectLanguage(val)}>{lbl}</button>
            ))}
          </div>
          <button type="button" className="zeni-tool-pill tabular-nums" title="Cycle speech speed"
            aria-label={`Speech speed ${speechRate}x`} onClick={cycleSpeechRate}>
            <Gauge size={12} aria-hidden="true"/> {speechRate}×
          </button>
          <button type="button" className={'zeni-tool-pill'+(captions?' is-active':'')} title="Toggle live captions"
            aria-label={captions?'Hide live captions':'Show live captions'} aria-pressed={captions}
            onClick={()=>setCaptions(c=>!c)}>
            <Captions size={12} aria-hidden="true"/> CC
          </button>
        </div>
      </div>

      <div
        className={'zeni-stage-art'+(voice.state==='speaking'?' is-interruptible':'')}
        onClick={()=>{if(voice.state==='speaking')voice.interrupt();}}
        title={voice.state==='speaking'?'Tap to interrupt Zeni and speak':undefined}
      >
        <AssistantAvatar mood={avatarMood} gesture={avatarGesture} mouthLevelRef={activeMouthRef} visemeRef={activeVisemeRef} statusLabel={liveStatusText}/>
        <LiveMicWaveform barsRef={voice.micBars} active={voice.active&&voice.micOn&&voice.state==='listening'}/>
      </div>

      <div className="zeni-stage-caption">
        {notice?<div role="alert" className="zeni-recovery"><p>{notice}</p>
          <button type="button" onClick={()=>error&&!voice.error&&lastRequest.current?retry():switchMode('chat')}>
            {error&&!voice.error&&lastRequest.current?'Try again':'Continue in Chat'}
          </button></div>
          :liveCaptionText?<p role="status" lang={latest?.locale}>{liveCaptionText}</p>
          :<p className="zeni-caption-hint">{voice.state==='speaking'?'Tap Zeni or press Space anytime to interrupt.':voice.active?'Speak naturally in English or Hindi about storage, products, or orders.':'Tap the microphone below to start hands-free voice.'}</p>}
      </div>

      <div className="zeni-call-footer">
        {action&&!notice&&voice.state!=='lookup'&&<a className="zeni-next-action" href={action.link}>{actionLabels[action.action!]} <ArrowRight size={14}/></a>}
        <div className="zeni-call-pill" role="group" aria-label="Call controls">
          <button type="button"
            aria-label={voice.speakerOn?'Mute speaker':'Unmute speaker'}
            title={voice.speakerOn?'Mute speaker':'Unmute speaker'}
            data-muted={!voice.speakerOn}
            onClick={voice.toggleSpeaker}>
            {voice.speakerOn?<Volume2 size={20}/>:<VolumeX size={20}/>}
          </button>
          <button type="button"
            aria-label={!voice.active?'Start microphone':voice.micOn?'Mute microphone':'Unmute microphone'}
            title={!voice.active?'Tap mic to speak':voice.micOn?'Mute microphone':'Unmute microphone'}
            data-active={voice.active&&voice.micOn}
            data-muted={voice.active&&!voice.micOn}
            disabled={opening}
            onClick={handleLiveMicClick}>
            {voice.active&&!voice.micOn?<MicOff size={20}/>:<Mic size={20}/>}
          </button>
          <button type="button"
            className="zeni-hangup"
            aria-label="End call"
            title="End call"
            onClick={handleEndCall}>
            <PhoneOff size={20}/>
          </button>
        </div>
      </div>
    </div>:<>
      <div className="zeni-chat-avatar-banner">
        <AssistantAvatar mood={avatarMood} gesture={avatarGesture} mouthLevelRef={activeMouthRef} visemeRef={activeVisemeRef} compact statusLabel={avatarMood}/>
        <div className="zeni-chat-avatar-meta">
          {avatarMood!=='idle'&&<span className="zeni-avatar-status">{avatarMood==='speaking'?'Speaking':avatarMood==='thinking'?'Thinking':'Listening'}</span>}
          <small>Ask about warehouses, pricing &amp; orders</small>
        </div>
      </div>
      <div className="zeni-transcript">
        <div className="chat-body" aria-live="polite">
          {!history.length&&<div className="zeni-msg-row">
            <AssistantMiniAvatar speaking={false} listening={false}/>
            <p className="assistant-message">{greetLocale==='en-IN'&&config.chatGreeting||assistantGreeting(config.name,greetLocale)}</p>
          </div>}
          {!history.length&&<div className="suggestions">{config.suggestions.map(question=><button type="button" key={question} onClick={()=>send(question)}>{question}</button>)}</div>}
          {history.map((row,index)=>{
            const turnId=row.id??`turn-${index}`;
            return <div className="chat-turn" key={turnId}>
              <p className="visitor-message">{row.message}</p>
              <div className="zeni-msg-row">
                <AssistantMiniAvatar speaking={isChatSpeaking&&chatSpeaker.activeId===turnId} listening={false}/>
                <div className="assistant-message" lang={row.locale}>
                  <p>{row.answer}</p>
                  {row.actions&&row.actions.length>0?<div className="zeni-briefing-actions">
                    {row.actions.slice(0,2).map(act=><a key={act.href+act.label} className="button small secondary" href={act.href}>{act.label} <ArrowRight size={13}/></a>)}
                  </div>:row.link&&<a className="text-link" href={row.link}>
                    {actionLabels[row.action??'page']??actionLabels.page} <ArrowRight size={14}/></a>}
                </div>
              </div>
            </div>;
          })}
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
        <button type="button" className={'zeni-chat-mic'+(dictating?' is-recording':'')}
          aria-label={dictating?'Stop voice input':'Speak your question'} aria-pressed={dictating}
          title={dictating?'Stop listening':'Speak your question'} onClick={toggleChatDictation}>
          {dictating?<MicOff size={16}/>:<Mic size={16}/>}
        </button>
        <input aria-label="Message" placeholder={dictating?'Listening…':'Ask a question…'} value={input} onChange={event=>setInput(event.target.value)} maxLength={3000}/>
        <button type="submit" className="button small" aria-label="Send message" disabled={pending||!canSend(input)}><Send size={17}/></button>
      </form>
    </>}
  </section>;
}
