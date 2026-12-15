'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import type {SpeechRecognizer} from 'microsoft-cognitiveservices-speech-sdk';
import {answerLocale,assistantGreeting,isVoiceLocale,type VoiceLocale,type VoicePreference} from '@ml/analytics/assistant-language';
import {createSpeechLipSync,type MouthViseme} from '@ml/analytics/assistant-demos';
import {interruptSpeech,speakChunkedBrowser,type SpeechRate} from './assistant-voice-client';
import {playAssistantAudio,type Playback} from './assistant-audio';

export type VoiceState='idle'|'requesting'|'connecting'|'listening'|'lookup'|'speaking'|'reconnecting'|'interrupted'|'ended';
type Grant={expires:number;signature:string};
type Reply={text:string;locale:VoiceLocale;grant?:Grant;greeting?:boolean};

type BrowserSpeechResultItem={transcript?:string};
type BrowserSpeechResult={[index:number]:BrowserSpeechResultItem;isFinal?:boolean};
type BrowserSpeechEvent={resultIndex:number;results:ArrayLike<BrowserSpeechResult>};
type BrowserSpeechRecognition={
  continuous:boolean;
  interimResults:boolean;
  lang:string;
  onresult:((e:BrowserSpeechEvent)=>void)|null;
  onerror:((e:{error?:string})=>void)|null;
  onend:(()=>void)|null;
  start:()=>void;
  stop:()=>void;
};
type BrowserSpeechCtor=new()=>BrowserSpeechRecognition;

type Session={
  life:AbortController;
  audio?:AudioContext;
  stream?:MediaStream;
  micAudio?:AudioContext;
  micStream?:MediaStream;
  micRaf?:number;
  recognizer?:SpeechRecognizer;
  browserMode?:boolean;
  browserRec?:BrowserSpeechRecognition;
  browserRaf?:number;
  resumeTimer?:ReturnType<typeof setTimeout>;
  silenceTimer?:ReturnType<typeof setTimeout>;
  pendingInterim?:string;
  preference:VoicePreference;
  renew?:ReturnType<typeof setTimeout>;
  retry?:ReturnType<typeof setTimeout>;
  connectionDeadline?:ReturnType<typeof setTimeout>;
  farewell?:ReturnType<typeof setTimeout>;
  playback?:Playback;
  output?:AbortController;
  heard:boolean;
  replyText?:string;
};
type VoiceSessionToken={token:string;region:string;refreshAt:number;locales:VoiceLocale[]};
const denied='Microphone access was denied.';
const disconnected='Voice connection dropped.';
const generic='Voice could not start.';
const noVoice='Live microphone voice requires Chrome, Edge, or Safari — continue typing in Chat anytime.';
const stopMedia=(stream:MediaStream)=>stream.getTracks().forEach(track=>track.stop());

function getSpeechCtor():BrowserSpeechCtor|null {
  if(typeof window==='undefined')return null;
  const win=window as unknown as {SpeechRecognition?:BrowserSpeechCtor;webkitSpeechRecognition?:BrowserSpeechCtor};
  return win.SpeechRecognition??win.webkitSpeechRecognition??null;
}

async function voiceRequest(path:string,input:unknown,signal:AbortSignal) {
  const response=await fetch('/api/chat/'+path,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
    signal:AbortSignal.any([signal,AbortSignal.timeout(16000)]),
  });
  if(!response.ok) {
    const result=await response.json().catch(()=>null);
    throw new Error(result?.error??generic);
  }
  return response;
}

export function useAssistantVoice(
  onMessage:(message:string,locale?:VoiceLocale)=>void,
  onInterrupt:()=>void,
  speechRate:SpeechRate=1,
) {
  const [state,setState]=useState<VoiceState>('idle');
  const [caption,setCaption]=useState(''),[error,setError]=useState('');
  const [speakerOn,setSpeaker]=useState(true),[micOn,setMic]=useState(true);
  const [active,setActive]=useState(false);
  const session=useRef<Session|null>(null);
  const mouth=useRef(0);
  const viseme=useRef<MouthViseme|null>(null);
  const micBars=useRef<number[]>([0,0,0,0,0]);
  const stateRef=useRef<VoiceState>('idle'),speaker=useRef(true),microphone=useRef(true);
  const rateRef=useRef<SpeechRate>(speechRate);
  const onMessageRef=useRef(onMessage),onInterruptRef=useRef(onInterrupt);
  useEffect(()=>{
    onMessageRef.current=onMessage;
    onInterruptRef.current=onInterrupt;
    rateRef.current=speechRate;
  });

  const move=useCallback((next:VoiceState)=>{
    stateRef.current=next;setState(next);
  },[]);

  const stopMicMeter=useCallback((call:Session)=>{
    if(call.micRaf)cancelAnimationFrame(call.micRaf);
    call.micRaf=undefined;
    if(call.micStream){stopMedia(call.micStream);call.micStream=undefined;}
    if(call.micAudio&&call.micAudio.state!=='closed'){
      void call.micAudio.close().catch(()=>{});
    }
    call.micAudio=undefined;
    micBars.current=[0,0,0,0,0];
  },[]);

  const startMicMeter=useCallback(async(call:Session)=>{
    if(typeof window==='undefined'||typeof AudioContext==='undefined'||!navigator.mediaDevices?.getUserMedia)return;
    if(call.micStream)return;
    try {
      const stream=await navigator.mediaDevices.getUserMedia({
        audio:{echoCancellation:true,autoGainControl:true,noiseSuppression:true},
      });
      if(session.current!==call||call.life.signal.aborted){stopMedia(stream);return;}
      call.micStream=stream;
      const ctx=new AudioContext();
      call.micAudio=ctx;
      void ctx.resume().catch(()=>{});
      const source=ctx.createMediaStreamSource(stream);
      const analyser=ctx.createAnalyser();
      analyser.fftSize=256;
      analyser.smoothingTimeConstant=0.72;
      source.connect(analyser);
      const bins=new Uint8Array(analyser.frequencyBinCount);

      const sample=()=>{
        if(session.current!==call||call.life.signal.aborted)return;
        if(!microphone.current||stateRef.current!=='listening'){
          micBars.current=[0,0,0,0,0];
        } else {
          analyser.getByteFrequencyData(bins);
          // 5 speech-band buckets across bins 2..36
          const bands:[number,number][]=[[2,5],[6,10],[11,16],[17,24],[25,35]];
          micBars.current=bands.map(([a,b])=>{
            let sum=0;
            for(let i=a;i<=b;i++)sum+=bins[i]??0;
            const avg=sum/((b-a+1)*255);
            return Math.min(1,Math.max(0,(avg-0.04)*2.4));
          });
        }
        call.micRaf=requestAnimationFrame(sample);
      };
      call.micRaf=requestAnimationFrame(sample);
    } catch {
      // Headless browser or denied optional meter stream — skip silently without error
    }
  },[]);

  const stopAudio=useCallback((call:Session)=>{
    const output=call.output;call.output=undefined;output?.abort();
    call.replyText=undefined;
    call.playback?.stop();call.playback=undefined;
    if(call.browserRaf)cancelAnimationFrame(call.browserRaf);
    call.browserRaf=undefined;
    clearTimeout(call.resumeTimer);
    if(call.browserMode){
      interruptSpeech();
    }
    mouth.current=0;
    viseme.current='closed';
  },[]);

  const end=useCallback(()=>{
    const call=session.current;
    session.current=null;
    if(call) {
      call.life.abort();
      stopAudio(call);
      stopMicMeter(call);
      clearTimeout(call.renew);clearTimeout(call.retry);clearTimeout(call.connectionDeadline);
      clearTimeout(call.farewell);clearTimeout(call.resumeTimer);clearTimeout(call.silenceTimer);
      if(call.stream)stopMedia(call.stream);
      call.recognizer?.close();
      try{call.browserRec?.stop();}catch{}
      if(call.audio&&call.audio.state!=='closed')void call.audio.close().catch(()=>{});
    }
    setActive(false);setCaption('');move('ended');
  },[move,stopAudio,stopMicMeter]);
  useEffect(()=>end,[end]);

  const resumeListening=useCallback((call:Session,delayMs=400)=>{
    clearTimeout(call.resumeTimer);
    call.resumeTimer=setTimeout(()=>{
      if(session.current!==call||call.life.signal.aborted)return;
      if(stateRef.current==='speaking'||stateRef.current==='lookup')return;
      move('listening');
      setCaption('');
      if(call.browserMode&&microphone.current&&call.browserRec){
        try{call.browserRec.start();}catch{}
      }
    },delayMs);
  },[move]);

  async function speakBrowser(call:Session,reply:Reply,controller:AbortController) {
    const valid=()=>session.current===call&&call.output===controller&&!controller.signal.aborted;
    clearTimeout(call.silenceTimer);
    call.pendingInterim=undefined;
    try{call.browserRec?.stop();}catch{}
    move('speaking');
    setCaption(reply.text);

    const sync=createSpeechLipSync(reply.text);
    mouth.current=0;
    viseme.current='closed';

    let animStarted=false;
    const startAnim=()=>{
      if(animStarted||!valid())return;
      animStarted=true;
      sync.onStart(performance.now());
      const tick=(now:number)=>{
        if(!valid()){
          mouth.current=0;
          viseme.current='closed';
          return;
        }
        const frame=sync.sample(now);
        mouth.current=frame.level;
        viseme.current=frame.viseme;
        call.browserRaf=requestAnimationFrame(tick);
      };
      call.browserRaf=requestAnimationFrame(tick);
    };

    const result=await speakChunkedBrowser(reply.text,reply.locale,{
      signal:controller.signal,
      rate:rateRef.current,
      pauseMs:120,
      onStart:()=>{if(valid())startAnim();},
      onBoundary:(charIndex,charLength,chunkOffset)=>{
        if(!valid())return;
        if(!animStarted)startAnim();
        sync.onBoundary(chunkOffset+charIndex,charLength,performance.now());
      },
      onPause:()=>{
        sync.onPause();
        mouth.current=0;
        viseme.current='closed';
      },
      onResume:()=>sync.onResume(performance.now()),
      onEnd:()=>{
        sync.onEnd();
        if(call.browserRaf)cancelAnimationFrame(call.browserRaf);
        call.browserRaf=undefined;
        mouth.current=0;
        viseme.current='closed';
      },
    });

    // Headless or speechSynthesis unavailable fallback: animate lips cleanly for proportional reading time
    if(result.fallbackUsed&&valid()) {
      const wordCount=Math.max(4,reply.text.trim().split(/\s+/).length);
      const durationMs=Math.min(7000,Math.max(1800,Math.round((wordCount*320)/rateRef.current)));
      startAnim();
      await new Promise<void>(resolve=>{
        const timer=setTimeout(resolve,durationMs);
        controller.signal.addEventListener('abort',()=>{clearTimeout(timer);resolve();},{once:true});
      });
      sync.onEnd();
      if(call.browserRaf)cancelAnimationFrame(call.browserRaf);
      call.browserRaf=undefined;
      mouth.current=0;
      viseme.current='closed';
    }

    if(valid()){
      call.output=undefined;call.replyText=undefined;
      mouth.current=0;viseme.current='closed';
      resumeListening(call,400);
    }
  }

  async function speak(reply:Reply) {
    const call=session.current;
    if(!call||!speaker.current)return settle();
    if(call.browserMode){
      stopAudio(call);
      const controller=new AbortController();
      call.output=controller;
      call.replyText=reply.text;
      await speakBrowser(call,reply,controller);
      return;
    }
    if(!call.audio)return settle();
    if(!reply.grant&&!reply.greeting){setError(noVoice);return settle();}
    stopAudio(call);
    const controller=new AbortController();
    call.output=controller;
    call.replyText=reply.text;
    const valid=()=>session.current===call&&call.output===controller&&!controller.signal.aborted;
    try {
      const audio=await voiceRequest('speech',{locale:reply.locale,text:reply.text,...reply.grant,greeting:reply.greeting},controller.signal);
      if(!valid())return;
      await call.audio.resume();
      if(!valid())return;
      viseme.current=null;
      call.playback=playAssistantAudio(call.audio,audio,{
        signal:controller.signal,
        onPlaying:()=>{if(valid()){move('speaking');setCaption(reply.text);}},
        onMouth:value=>{if(valid())mouth.current=value;},
      });
      await call.playback.done;
    } catch(error) {
      if(valid())setError((error as Error).message==='Failed to fetch'?disconnected:'Spoken audio is unavailable.');
    } finally {
      if(valid()) {
        call.output=undefined;call.playback=undefined;call.replyText=undefined;
        mouth.current=0;resumeListening(call,400);
      }
    }
  }

  function settle() {
    const call=session.current;
    if(call){
      resumeListening(call,250);
    }
  }

  function checking() {
    const call=session.current;
    if(call){
      clearTimeout(call.silenceTimer);
      call.pendingInterim=undefined;
      move('lookup');
      setCaption('');
    }
  }

  /**
   * Instant barge-in: cancels Zeni's speech immediately, resets mouth to closed,
   * unmutes mic if needed, and resumes listening cleanly.
   */
  const interrupt=useCallback(()=>{
    const call=session.current;
    if(!call)return;
    stopAudio(call);
    onInterruptRef.current();
    if(!microphone.current){
      microphone.current=true;
      setMic(true);
      for(const track of call.stream?.getAudioTracks()??[])track.enabled=true;
      for(const track of call.micStream?.getAudioTracks()??[])track.enabled=true;
    }
    move('listening');
    setCaption('');
    if(call.browserMode&&call.browserRec){
      try{call.browserRec.start();}catch{}
    }
  },[move,stopAudio]);

  function recognizeNoise(call:Session,text:string) {
    if(session.current!==call||!microphone.current||!text)return false;
    const normalized=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu,'').trim();
    const current=normalized(text);
    if(!current||stateRef.current==='speaking'&&call.replyText&&normalized(call.replyText).includes(current))return false;
    if(call.output||stateRef.current==='speaking'||stateRef.current==='lookup') {
      stopAudio(call);
      onInterruptRef.current();
      move('interrupted');
      clearTimeout(call.farewell);
      call.farewell=setTimeout(()=>{if(session.current===call&&stateRef.current==='interrupted')move('listening');},150);
    }
    setCaption(text);
    return true;
  }

  function startBrowserVoice(preference:VoicePreference,name:string) {
    const SpeechCtor=getSpeechCtor();
    if(!SpeechCtor){setError(noVoice);return;}
    const call:Session={life:new AbortController(),heard:false,browserMode:true,preference};
    session.current=call;
    microphone.current=true;setMic(true);
    move('requesting');

    const locale:VoiceLocale=preference==='hi-IN'?'hi-IN':'en-IN';
    const rec=new SpeechCtor();
    rec.continuous=true;
    rec.interimResults=true;
    rec.lang=locale;
    call.browserRec=rec;

    const dispatchSpoken=(rawText:string)=>{
      clearTimeout(call.silenceTimer);
      call.pendingInterim=undefined;
      const trimmed=rawText.trim();
      if(!trimmed)return;
      if(!recognizeNoise(call,trimmed))return;
      const inferredLocale=answerLocale(trimmed,call.preference,locale);
      onMessageRef.current(trimmed,inferredLocale);
    };

    rec.onresult=(event)=>{
      if(session.current!==call||!microphone.current)return;
      let interim='',finalText='';
      for(let i=event.resultIndex;i<event.results.length;i++){
        const res=event.results[i];
        const txt=String(res[0]?.transcript??'').trim();
        if(!txt)continue;
        if(res.isFinal)finalText+=(finalText?' ':'')+txt;
        else interim+=(interim?' ':'')+txt;
      }
      if(interim){
        setCaption(interim);
        call.pendingInterim=interim;
        clearTimeout(call.silenceTimer);
        // Natural ~1.2s silence pause finalization if browser delays isFinal
        call.silenceTimer=setTimeout(()=>{
          if(session.current===call&&call.pendingInterim&&stateRef.current==='listening'){
            const flushed=call.pendingInterim;
            try{rec.stop();}catch{}
            dispatchSpoken(flushed);
          }
        },1200);
      }
      if(finalText){
        dispatchSpoken(finalText);
      }
    };
    rec.onerror=(event)=>{
      if(session.current!==call)return;
      if(event.error==='not-allowed'||event.error==='service-not-allowed'){
        end();setError(denied);
      } else if(event.error==='audio-capture'){
        end();setError('No microphone was found.');
      }
    };
    rec.onend=()=>{
      if(session.current!==call)return;
      if(microphone.current&&stateRef.current==='listening'){
        try{rec.start();}catch{}
      }
    };

    try{
      setActive(true);
      move('listening');
      rec.start();
      void startMicMeter(call);
      if(!call.heard){
        call.heard=true;
        void speak({text:assistantGreeting(name,locale),locale,greeting:true});
      }
    } catch {
      end();setError(generic);
    }
  }

  async function start(preference:VoicePreference,name:string,configured:boolean,preview=false) {
    if(session.current)return;
    setError('');setCaption('');
    if(preview) {
      microphone.current=true;setMic(true);
      session.current={life:new AbortController(),heard:false,preference};
      setActive(true);move('listening');return;
    }
    if(!configured){
      startBrowserVoice(preference,name);
      return;
    }
    if(!navigator.mediaDevices?.getUserMedia||typeof AudioContext==='undefined') {
      setError('Voice is unavailable in this browser.');return;
    }
    const call:Session={life:new AbortController(),heard:false,preference};
    session.current=call;
    microphone.current=true;setMic(true);
    move('requesting');
    try {
      call.audio=new AudioContext();
      void call.audio.resume().catch(()=>{});
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,autoGainControl:true,noiseSuppression:true}});
      if(session.current!==call){stopMedia(stream);return;}
      call.stream=stream;
      for(const track of stream.getAudioTracks())track.addEventListener('ended',()=>{
        if(session.current===call){end();setError('The microphone is no longer available.');}
      },{once:true,signal:call.life.signal});
    } catch(error) {
      if(session.current!==call)return;
      end();
      const reason=(error as DOMException).name;
      setError(reason==='NotAllowedError'||reason==='SecurityError'?denied:reason==='NotFoundError'?'No microphone was found.':generic);
      return;
    }

    const connect=async(reconnecting:boolean)=>{
      if(session.current!==call)return;
      move(reconnecting?'reconnecting':'connecting');
      clearTimeout(call.renew);clearTimeout(call.connectionDeadline);
      const previous=call.recognizer;call.recognizer=undefined;previous?.close();
      const failed=()=>{
        if(session.current!==call)return;
        clearTimeout(call.renew);clearTimeout(call.connectionDeadline);
        const closed=call.recognizer;call.recognizer=undefined;closed?.close();
        if(reconnecting){end();setError(disconnected);return;}
        stopAudio(call);onInterruptRef.current();move('reconnecting');setCaption('');
        clearTimeout(call.retry);
        call.retry=setTimeout(()=>{void connect(true);},700);
      };
      try {
        const token=async()=>await (await voiceRequest('voice-session',{},call.life.signal)).json() as VoiceSessionToken;
        const [sdk,access]=await Promise.all([import('microsoft-cognitiveservices-speech-sdk'),token()]);
        if(session.current!==call)return;
        const automatic=preference==='auto';
        const config=automatic?sdk.SpeechConfig.fromEndpoint(new URL('wss://'+access.region+'.stt.speech.microsoft.com/speech/universal/v2')):
          sdk.SpeechConfig.fromAuthorizationToken(access.token,access.region);
        config.authorizationToken=access.token;
        if(automatic)config.setProperty(sdk.PropertyId.SpeechServiceConnection_LanguageIdMode,'Continuous');
        else config.speechRecognitionLanguage=preference;
        const audio=sdk.AudioConfig.fromStreamInput(call.stream!);
        const recognizer=automatic?sdk.SpeechRecognizer.FromConfig(config,sdk.AutoDetectSourceLanguageConfig.fromLanguages(access.locales),audio):
          new sdk.SpeechRecognizer(config,audio);
        call.recognizer=recognizer;
        const phrases=sdk.PhraseListGrammar.fromRecognizer(recognizer);
        for(const phrase of ['ZYNTEK','Zeni','warehouse','pallet positions','cartons','गोदाम','खाली जगह','पैलेट'])phrases.addPhrase(phrase);
        const valid=()=>session.current===call&&call.recognizer===recognizer;
        const renew=(refreshAt:number)=>{
          call.renew=setTimeout(async()=>{
            try {
              const update=await token();
              if(valid()){recognizer.authorizationToken=update.token;renew(update.refreshAt);}
            } catch {if(valid())failed();}
          },Math.max(refreshAt-Date.now()-25000,30000));
        };
        recognizer.recognizing=(_sender,event)=>{
          if(valid())recognizeNoise(call,event.result.text.trim());
        };
        recognizer.recognized=(_sender,event)=>{
          if(!valid()||!microphone.current)return;
          const text=event.result.text.trim();
          if(event.result.reason!==sdk.ResultReason.RecognizedSpeech||!text){setCaption('');return;}
          if(!recognizeNoise(call,text))return;
          const identified=automatic?sdk.AutoDetectSourceLanguageResult.fromResult(event.result).language:preference;
          onMessageRef.current(text,isVoiceLocale(identified)?identified:undefined);
        };
        recognizer.canceled=()=>{if(valid())failed();};
        recognizer.sessionStopped=()=>{if(valid())failed();};
        call.connectionDeadline=setTimeout(()=>{if(valid())failed();},14000);
        recognizer.startContinuousRecognitionAsync(()=>{
          if(!valid())return;
          clearTimeout(call.connectionDeadline);
          setActive(true);move('listening');renew(access.refreshAt);
          if(!call.heard) {
            call.heard=true;
            const locale=preference==='hi-IN'?'hi-IN':'en-IN';
            void speak({text:assistantGreeting(name,locale),locale,greeting:true});
          }
        },()=>{if(valid())failed();});
      } catch(error) {
        if(session.current!==call)return;
        const message=(error as Error).message;
        if(/not configured|disabled/.test(message)){end();setError(noVoice);}
        else failed();
      }
    };
    await connect(false);
  }

  function toggleSpeaker() {
    speaker.current=!speaker.current;setSpeaker(speaker.current);
    if(!speaker.current&&session.current?.output) {
      stopAudio(session.current);settle();
    }
  }
  function toggleMic() {
    if(stateRef.current==='speaking'&&session.current){
      interrupt();
      return;
    }
    microphone.current=!microphone.current;setMic(microphone.current);
    for(const track of session.current?.stream?.getAudioTracks()??[])track.enabled=microphone.current;
    for(const track of session.current?.micStream?.getAudioTracks()??[])track.enabled=microphone.current;
    if(session.current?.browserMode&&session.current.browserRec){
      if(microphone.current){try{session.current.browserRec.start();}catch{}}
      else{try{session.current.browserRec.stop();}catch{}}
    }
    if(!microphone.current&&stateRef.current==='listening'){
      setCaption('');
      micBars.current=[0,0,0,0,0];
    }
  }

  return {
    state,caption,error,setError,active,speakerOn,micOn,mouth,viseme,micBars,
    start,end,speak,checking,settle,interrupt,toggleSpeaker,toggleMic,
    isActive:()=>Boolean(session.current?.stream||session.current?.browserMode),
    speakerEnabled:()=>speaker.current,
  };
}
