'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {createSpeechLipSync,vocalBandEnergy,type AvatarGesture,type DemoGestureCue,type MouthViseme} from '@ml/analytics/assistant-demos';
import type {VoiceLocale} from '@ml/analytics/assistant-language';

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
  const viseme=useRef<MouthViseme|null>(null);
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
    viseme.current=null;
    setActiveId(null);
    setStatus('idle');
    setGesture('idle');
  },[]);

  useEffect(()=>stop,[stop]);

  const startCadence=(item:PlayableReply,runId:number)=>{
    const wordCount=Math.max(6,item.text.trim().split(/\s+/).length);
    const safetyCeilingMs=Math.max(12000,wordCount*950);
    const fallbackMs=Math.max(2400,wordCount*360);
    const state:ActivePlayback={
      kind:'tts',
      item,
      raf:0,
      paused:false,
      elapsed:0,
      lastTick:performance.now(),
      totalDurationMs:safetyCeilingMs,
      spike:0,
    };
    sessionRef.current=state;
    setActiveId(item.id);
    setStatus('playing');
    setGesture(item.gestureCue);

    const sync=createSpeechLipSync(item.text);
    mouthLevel.current=0;
    viseme.current='closed';

    let ttsStarted=false;
    let fallbackMode=false;
    let fallbackStartedAt=0;
    let silenceSince=0;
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
        utterance.onstart=()=>{
          if(sessionRef.current!==state||runIdRef.current!==runId)return;
          ttsStarted=true;
          sync.onStart(performance.now());
        };
        utterance.onboundary=(event)=>{
          if(sessionRef.current!==state||runIdRef.current!==runId)return;
          const now=performance.now();
          if(!ttsStarted){
            ttsStarted=true;
            sync.onStart(now);
          }
          sync.onBoundary(event.charIndex??0,event.charLength,now);
        };
        utterance.onpause=()=>{
          sync.onPause();
          mouthLevel.current=0;
          viseme.current='closed';
        };
        utterance.onresume=()=>{
          sync.onResume(performance.now());
        };
        utterance.onend=()=>{
          if(ttsStarted&&sessionRef.current===state&&runIdRef.current===runId){
            sync.onEnd();
            mouthLevel.current=0;
            viseme.current='closed';
            stop();
          }
        };
        utterance.onerror=()=>{
          sync.onEnd();
          mouthLevel.current=0;
          viseme.current='closed';
          if(ttsStarted&&sessionRef.current===state&&runIdRef.current===runId)stop();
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
        const synth=typeof window!=='undefined'&&'speechSynthesis' in window?window.speechSynthesis:null;
        if(!ttsStarted){
          if(now-startedAt>650&&(!synth||(!synth.speaking&&!synth.pending))){
            ttsStarted=true;
            fallbackMode=true;
            fallbackStartedAt=now;
            sync.onStart(now);
          }
        } else {
          const frame=sync.sample(now);
          mouthLevel.current=frame.level;
          viseme.current=frame.viseme;

          if(fallbackMode&&now-fallbackStartedAt>=fallbackMs){
            stop();return;
          }
          if(!fallbackMode&&now-startedAt>1200&&synth&&!synth.speaking&&!synth.pending){
            if(!silenceSince)silenceSince=now;
            if(now-silenceSince>=250){stop();return;}
          }else{
            silenceSince=0;
          }
        }
        if(now-startedAt>=safetyCeilingMs){stop();return;}
      }else{
        mouthLevel.current=0;
        viseme.current='closed';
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
      viseme.current='closed';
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
    viseme,
    play,
    togglePause,
    toggleMute,
    stop,
  };
}
