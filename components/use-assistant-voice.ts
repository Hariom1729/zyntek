'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import type {SpeechRecognizer} from 'microsoft-cognitiveservices-speech-sdk';
import {assistantGreeting,isVoiceLocale,type VoiceLocale,type VoicePreference} from '../lib/assistant-language';
import {playAssistantAudio,type Playback} from './assistant-audio';

export type VoiceState='idle'|'requesting'|'connecting'|'listening'|'lookup'|'speaking'|'reconnecting'|'interrupted'|'ended';
type Grant={expires:number;signature:string};
type Reply={text:string;locale:VoiceLocale;grant?:Grant;greeting?:boolean};
type Session={
  life:AbortController; audio?:AudioContext; stream?:MediaStream; recognizer?:SpeechRecognizer; renew?:ReturnType<typeof setTimeout>;
  retry?:ReturnType<typeof setTimeout>; connectionDeadline?:ReturnType<typeof setTimeout>; farewell?:ReturnType<typeof setTimeout>;
  playback?:Playback; output?:AbortController; heard:boolean; replyText?:string;
};
type VoiceSessionToken={token:string;region:string;refreshAt:number;locales:VoiceLocale[]};
const denied='Microphone access was denied.';
const disconnected='Voice connection dropped.';
const generic='Voice could not start.';
const noVoice='Live voice is not configured.';
const stopMedia=(stream:MediaStream)=>stream.getTracks().forEach(track=>track.stop());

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

export function useAssistantVoice(onMessage:(message:string,locale?:VoiceLocale)=>void,onInterrupt:()=>void) {
  const [state,setState]=useState<VoiceState>('idle');
  const [caption,setCaption]=useState(''),[error,setError]=useState('');
  const [speakerOn,setSpeaker]=useState(true),[micOn,setMic]=useState(true);
  const [active,setActive]=useState(false);
  const session=useRef<Session|null>(null),mouth=useRef(0);
  const stateRef=useRef<VoiceState>('idle'),speaker=useRef(true),microphone=useRef(true);
  const onMessageRef=useRef(onMessage),onInterruptRef=useRef(onInterrupt);
  useEffect(()=>{onMessageRef.current=onMessage;onInterruptRef.current=onInterrupt;});
  const move=useCallback((next:VoiceState)=>{
    stateRef.current=next;setState(next);
  },[]);

  const stopAudio=useCallback((call:Session)=>{
    const output=call.output;call.output=undefined;output?.abort();
    call.replyText=undefined;
    call.playback?.stop();call.playback=undefined;
    mouth.current=0;
  },[]);
  const end=useCallback(()=>{
    const call=session.current;
    session.current=null;
    if(call) {
      call.life.abort();stopAudio(call);
      clearTimeout(call.renew);clearTimeout(call.retry);clearTimeout(call.connectionDeadline);clearTimeout(call.farewell);
      if(call.stream)stopMedia(call.stream);
      call.recognizer?.close();
      if(call.audio&&call.audio.state!=='closed')void call.audio.close().catch(()=>{});
    }
    setActive(false);setCaption('');move('ended');
  },[move,stopAudio]);
  useEffect(()=>end,[end]);

  async function speak(reply:Reply) {
    const call=session.current;
    if(!call||!call.audio||!speaker.current)return settle();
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
        mouth.current=0;move('listening');setCaption('');
      }
    }
  }

  function settle() {
    if(session.current){move('listening');setCaption('');}
  }
  function checking() {
    if(session.current){move('lookup');setCaption('');}
  }
  function recognizeNoise(call:Session,text:string) {
    if(session.current!==call||!microphone.current||!text)return false;
    const normalized=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu,'').trim();
    const current=normalized(text);
    // Headset-free calls can briefly pick up Zeni. Ignore an exact excerpt of the
    // current reply while continuing to accept different speech immediately.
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
  async function start(preference:VoicePreference,name:string,configured:boolean,preview=false) {
    if(session.current)return;
    setError('');setCaption('');
    if(preview) {
      microphone.current=true;setMic(true);
      session.current={life:new AbortController(),heard:false};
      setActive(true);move('listening');return;
    }
    if(!configured){setError(noVoice);return;}
    if(!navigator.mediaDevices?.getUserMedia||typeof AudioContext==='undefined') {
      setError('Voice is unavailable in this browser.');return;
    }
    const call:Session={life:new AbortController(),heard:false};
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
    microphone.current=!microphone.current;setMic(microphone.current);
    for(const track of session.current?.stream?.getAudioTracks()??[])track.enabled=microphone.current;
    if(!microphone.current&&stateRef.current==='listening')setCaption('');
  }
  return {state,caption,error,setError,active,speakerOn,micOn,mouth,start,end,speak,checking,settle,toggleSpeaker,toggleMic,
    isActive:()=>!!session.current?.stream,speakerEnabled:()=>speaker.current};
}
