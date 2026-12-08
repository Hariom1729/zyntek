'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {vocalBandEnergy,type AvatarGesture,type DemoGestureCue} from '@/lib/assistant-demos';
import type {VoiceLocale} from '@/lib/assistant-language';

export type PlaybackStatus='idle'|'playing'|'paused';

export type PlayableReply={
  id:string;
  text:string;
  locale:VoiceLocale;
  audioSrc?:string;
  gestureCue:DemoGestureCue;
};

type ActivePlayback={
  kind:'audio'|'tts';
  item:PlayableReply;
  audio?:HTMLAudioElement;
  ctx?:AudioContext;
  analyser?:AnalyserNode;
  source?:MediaElementAudioSourceNode;
  raf:number;
  paused:boolean;
  elapsed:number;
  lastTick:number;
  totalDurationMs:number;
  spike:number;
};

export function useVoiceDemoPlayer(availableAudio?:readonly string[]) {
  const [activeId,setActiveId]=useState<string|null>(null);
  const [status,setStatus]=useState<PlaybackStatus>('idle');
  const [gesture,setGesture]=useState<AvatarGesture>('idle');
  const [muted,setMuted]=useState(false);

  const mouthLevel=useRef(0);
  const mutedRef=useRef(false);
  const sessionRef=useRef<ActivePlayback|null>(null);
  const runIdRef=useRef(0);

  mutedRef.current=muted;

  const stop=useCallback(()=>{
    runIdRef.current+=1;
    const current=sessionRef.current;
    sessionRef.current=null;
    if(current){
      cancelAnimationFrame(current.raf);
      if(current.audio){
        current.audio.pause();
        current.audio.removeAttribute('src');
        current.audio.load();
      }
      current.source?.disconnect();
      current.analyser?.disconnect();
      if(current.ctx&&current.ctx.state!=='closed')void current.ctx.close().catch(()=>{});
    }
    if(typeof window!=='undefined'&&'speechSynthesis' in window){
      try{window.speechSynthesis.cancel();}catch{}
    }
    mouthLevel.current=0;
    setActiveId(null);
    setStatus('idle');
    setGesture('idle');
  },[]);

  useEffect(()=>stop,[stop]);

  const startCadence=(item:PlayableReply,runId:number)=>{
    const wordCount=Math.max(6,item.text.trim().split(/\s+/).length);
    const estimatedMs=Math.min(18000,Math.max(3200,wordCount*360));
    const state:ActivePlayback={
      kind:'tts',
      item,
      raf:0,
      paused:false,
      elapsed:0,
      lastTick:performance.now(),
      totalDurationMs:estimatedMs,
      spike:0.65,
    };
    sessionRef.current=state;
    setActiveId(item.id);
    setStatus('playing');
    setGesture(item.gestureCue);

    let ttsHandledEnd=false;
    const startedAt=performance.now();
    if(typeof window!=='undefined'&&'speechSynthesis' in window&&!mutedRef.current){
      try{
        window.speechSynthesis.cancel();
        const utterance=new SpeechSynthesisUtterance(item.text);
        utterance.lang=item.locale;
        utterance.rate=1;
        const voices=window.speechSynthesis.getVoices();
        const matched=voices.find(v=>v.lang.toLowerCase().startsWith(item.locale.toLowerCase()))
          ??voices.find(v=>v.lang.toLowerCase().startsWith(item.locale.slice(0,2)));
        if(matched)utterance.voice=matched;
        utterance.onboundary=()=>{
          if(sessionRef.current===state)state.spike=0.92;
        };
        utterance.onend=()=>{
          // Headless or voice-less browsers can fire `onend` in <200ms without speaking; keep cadence running when premature
          if(performance.now()-startedAt<1200||mutedRef.current)return;
          ttsHandledEnd=true;
          if(sessionRef.current===state&&runIdRef.current===runId)stop();
        };
        utterance.onerror=()=>{
          ttsHandledEnd=false;
        };
        window.speechSynthesis.speak(utterance);
      }catch{}
    }

    const animate=(now:number)=>{
      if(sessionRef.current!==state||runIdRef.current!==runId)return;
      const dt=Math.min(60,Math.max(0,now-state.lastTick));
      state.lastTick=now;
      if(!state.paused){
        state.elapsed+=dt;
        // Rhythmic conversational amplitude modulation across syllables and short pauses
        const syllabic=Math.abs(Math.sin(state.elapsed*0.011))*0.48+Math.abs(Math.sin(state.elapsed*0.023+0.9))*0.3;
        const phrasePause=Math.sin(state.elapsed*0.0022)>-0.78?1:0.12;
        state.spike=Math.max(0,state.spike-dt*0.0032);
        const target=Math.min(1,Math.max(0,(syllabic*phrasePause)+state.spike*0.45));
        mouthLevel.current=mouthLevel.current+(target-mouthLevel.current)*0.48;
      }else{
        mouthLevel.current=0;
      }
      if(!state.paused&&state.elapsed>=state.totalDurationMs&&!ttsHandledEnd){
        stop();
        return;
      }
      state.raf=requestAnimationFrame(animate);
    };
    state.raf=requestAnimationFrame(animate);
  };

  const play=useCallback(async(item:PlayableReply)=>{
    stop();
    const runId=runIdRef.current;
    setActiveId(item.id);
    setStatus('playing');
    setGesture(item.gestureCue);

    const canTryStaticAudio=!!item.audioSrc
      &&(availableAudio===undefined||availableAudio.includes(item.audioSrc))
      &&typeof window!=='undefined'&&typeof AudioContext!=='undefined';

    if(canTryStaticAudio&&item.audioSrc){
      try{
        const shouldProbe=availableAudio===undefined;
        const probe=shouldProbe?await fetch(item.audioSrc,{method:'HEAD',cache:'no-store'}):null;
        if(runIdRef.current!==runId)return;
        const type=probe?.headers.get('content-type')??'';
        if(!probe||(probe.ok&&(!type||type.startsWith('audio/')||type==='application/octet-stream'))){
          const audio=new Audio(item.audioSrc);
          audio.preload='auto';
          audio.muted=mutedRef.current;
          const ctx=new AudioContext();
          await ctx.resume().catch(()=>{});
          if(runIdRef.current!==runId){
            void ctx.close().catch(()=>{});
            return;
          }
          const analyser=ctx.createAnalyser();
          analyser.fftSize=256;
          const source=ctx.createMediaElementSource(audio);
          source.connect(analyser);
          analyser.connect(ctx.destination);
          const freqData=new Uint8Array(analyser.frequencyBinCount);

          const state:ActivePlayback={
            kind:'audio',item,audio,ctx,analyser,source,raf:0,paused:false,elapsed:0,lastTick:performance.now(),totalDurationMs:0,spike:0,
          };
          sessionRef.current=state;

          const tick=()=>{
            if(sessionRef.current!==state||runIdRef.current!==runId)return;
            if(!state.paused){
              analyser.getByteFrequencyData(freqData);
              const energy=vocalBandEnergy(freqData,ctx.sampleRate,analyser.fftSize);
              mouthLevel.current=mouthLevel.current+(energy-mouthLevel.current)*0.55;
            }else{
              mouthLevel.current=0;
            }
            state.raf=requestAnimationFrame(tick);
          };

          audio.addEventListener('ended',()=>{if(sessionRef.current===state)stop();},{once:true});
          audio.addEventListener('error',()=>{
            if(sessionRef.current===state){
              cancelAnimationFrame(state.raf);
              source.disconnect();analyser.disconnect();
              void ctx.close().catch(()=>{});
              startCadence(item,runId);
            }
          },{once:true});

          await audio.play();
          if(runIdRef.current!==runId)return;
          state.raf=requestAnimationFrame(tick);
          return;
        }
      }catch{
        // Fall through smoothly to SpeechSynthesis + synced cadence envelope
      }
    }

    if(runIdRef.current!==runId)return;
    startCadence(item,runId);
  },[availableAudio,stop]);

  const togglePause=useCallback((item:PlayableReply)=>{
    const current=sessionRef.current;
    if(!current||current.item.id!==item.id){
      void play(item);
      return;
    }
    if(current.paused){
      current.paused=false;
      current.lastTick=performance.now();
      setStatus('playing');
      setGesture(current.item.gestureCue);
      if(current.kind==='audio'&&current.audio){
        void current.ctx?.resume().catch(()=>{});
        void current.audio.play().catch(()=>{});
      }else if('speechSynthesis' in window){
        try{window.speechSynthesis.resume();}catch{}
      }
    }else{
      current.paused=true;
      mouthLevel.current=0;
      setStatus('paused');
      if(current.kind==='audio'&&current.audio){
        current.audio.pause();
      }else if('speechSynthesis' in window){
        try{window.speechSynthesis.pause();}catch{}
      }
    }
  },[play]);

  const toggleMute=useCallback(()=>{
    setMuted(prev=>{
      const next=!prev;
      mutedRef.current=next;
      const current=sessionRef.current;
      if(current?.kind==='audio'&&current.audio)current.audio.muted=next;
      if(next&&current?.kind==='tts'&&typeof window!=='undefined'&&'speechSynthesis' in window){
        try{window.speechSynthesis.cancel();}catch{}
      }
      return next;
    });
  },[]);

  return {
    activeId,
    status,
    gesture,
    muted,
    mouthLevel,
    play,
    togglePause,
    toggleMute,
    stop,
  };
}
