/**
 * Client-safe Browser Voice Engine (100% Free, Zero API Keys).
 * - Smart voice ranking for en-IN & hi-IN (Google/Apple/Microsoft neural voices first)
 * - Sentence-chunked Web Speech queue (prevents Chromium 15s utterance cutoff)
 * - Instant barge-in / interruptSpeech() helper
 * - Persisted language & speech rate preferences
 */
import type {VoiceLocale,VoicePreference} from '@ml/analytics/assistant-language';

export const SPEECH_RATES=[0.9,1,1.15] as const;
export type SpeechRate=typeof SPEECH_RATES[number];

export const VOICE_PREF_STORAGE_KEY='zyntekVoicePref';
export const VOICE_RATE_STORAGE_KEY='zyntekVoiceRate';

export function readStoredVoicePreference():VoicePreference {
  if(typeof window==='undefined')return 'auto';
  try {
    const val=localStorage.getItem(VOICE_PREF_STORAGE_KEY);
    if(val==='auto'||val==='en-IN'||val==='hi-IN')return val;
  } catch {}
  return 'auto';
}

export function writeStoredVoicePreference(pref:VoicePreference):void {
  if(typeof window==='undefined')return;
  try {localStorage.setItem(VOICE_PREF_STORAGE_KEY,pref);} catch {}
}

export function readStoredSpeechRate():SpeechRate {
  if(typeof window==='undefined')return 1;
  try {
    const raw=Number(localStorage.getItem(VOICE_RATE_STORAGE_KEY));
    if(raw===0.9||raw===1||raw===1.15)return raw;
  } catch {}
  return 1;
}

export function writeStoredSpeechRate(rate:SpeechRate):void {
  if(typeof window==='undefined')return;
  try {localStorage.setItem(VOICE_RATE_STORAGE_KEY,String(rate));} catch {}
}

export function nextSpeechRate(current:SpeechRate):SpeechRate {
  const idx=SPEECH_RATES.indexOf(current);
  return SPEECH_RATES[(idx+1)%SPEECH_RATES.length];
}

/**
 * Splits multi-sentence English & Hindi replies into clean short chunks
 * so Chromium's speechSynthesis never freezes or cuts off after ~15s.
 * Preserves decimals (e.g. 1,299.50) and abbreviations (Rs., Sq., Mr., Dr.).
 */
export function splitSpeechSentences(raw:string,maxChunkChars=180):string[] {
  const clean=raw
    .replace(/```[\s\S]*?```/g,' ')
    .replace(/https?:\/\/\S+/g,' ')
    .replace(/[*_`#>]+/g,' ')
    .replace(/\s+/g,' ')
    .trim();
  if(!clean)return [];

  // Protect decimals & common abbreviations before splitting
  const protectedText=clean
    .replace(/(\d)\.(\d)/g,'$1__DOT__$2')
    .replace(/\b(Rs|Sq|Mr|Mrs|Ms|Dr|St|No|Inc|Ltd|Pvt)\./gi,'$1__DOT__');

  const rawSentences=protectedText
    .split(/(?<=[.?!।])\s+/)
    .map(part=>part.replaceAll('__DOT__','.').trim())
    .filter(Boolean);

  const chunks:string[]=[];
  for(const sentence of rawSentences) {
    if(sentence.length<=maxChunkChars) {
      chunks.push(sentence);
      continue;
    }
    // Soft-split very long clauses on commas/semicolons/dashes
    const clauses=sentence.split(/(?<=[,;—–])\s+/).filter(Boolean);
    let buffer='';
    for(const clause of clauses) {
      const candidate=buffer?`${buffer} ${clause}`:clause;
      if(candidate.length<=maxChunkChars) {
        buffer=candidate;
      } else {
        if(buffer)chunks.push(buffer);
        if(clause.length<=maxChunkChars) {
          buffer=clause;
        } else {
          // Hard word wrap fallback
          const words=clause.split(/\s+/);
          let line='';
          for(const word of words) {
            const next=line?`${line} ${word}`:word;
            if(next.length<=maxChunkChars)line=next;
            else {
              if(line)chunks.push(line);
              line=word;
            }
          }
          buffer=line;
        }
      }
    }
    if(buffer)chunks.push(buffer);
  }
  return chunks;
}

export type VoiceCandidate={name:string;lang:string;localService?:boolean};

function voiceQualityScore(voice:VoiceCandidate,targetLocale:VoiceLocale):number {
  const lang=voice.lang.toLowerCase().replace('_','-');
  const name=voice.name.toLowerCase();
  const target=targetLocale.toLowerCase();
  const targetLang=target.slice(0,2);

  let score=0;
  if(lang===target)score+=100;
  else if(lang.startsWith(targetLang+'-'))score+=targetLocale==='en-IN'&&(lang==='en-gb'||lang==='en-us')?62:55;
  else if(lang===targetLang)score+=50;
  else return -100;

  // Prefer natural neural / Google / Apple / Microsoft Indian voices
  if(/neural|natural|online|enhanced|premium/.test(name))score+=42;
  if(/google/.test(name))score+=35;
  if(targetLocale==='hi-IN'&&/हिन्दी|hindi|lekha|swara|madhur|kiyara|kalpana/.test(name))score+=38;
  if(targetLocale==='en-IN'&&/india|neerja|prabhat|rishi|isha|veena|sangeeta|heera/.test(name))score+=38;
  if(targetLocale==='en-IN'&&/samantha|karen|serena|daniel|aria|jenny/.test(name))score+=18;
  if(/compact|espeak|festival|mbrola|robot/.test(name))score-=40;

  return score;
}

export function pickBestVoice<T extends VoiceCandidate>(voices:readonly T[],locale:VoiceLocale):T|undefined {
  let best:T|undefined;
  let bestScore=-Infinity;
  for(const voice of voices) {
    const score=voiceQualityScore(voice,locale);
    if(score>bestScore) {
      bestScore=score;
      best=voice;
    }
  }
  return bestScore>0?best:voices.find(v=>v.lang.toLowerCase().startsWith(locale.slice(0,2)));
}

export async function waitForBrowserVoices(timeoutMs=600):Promise<SpeechSynthesisVoice[]> {
  if(typeof window==='undefined'||!('speechSynthesis' in window))return [];
  const existing=window.speechSynthesis.getVoices();
  if(existing.length>0)return existing;
  return new Promise<SpeechSynthesisVoice[]>(resolve=>{
    let settled=false;
    const finish=()=>{
      if(settled)return;
      settled=true;
      try{window.speechSynthesis.removeEventListener('voiceschanged',onChange);}catch{}
      resolve(window.speechSynthesis.getVoices());
    };
    const onChange=()=>finish();
    try{window.speechSynthesis.addEventListener('voiceschanged',onChange,{once:true});}catch{}
    window.setTimeout(finish,timeoutMs);
  });
}

let activeQueueAbort:AbortController|null=null;

/**
 * Immediately clears any queued browser speech utterances and cancels speechSynthesis.
 */
export function interruptSpeech():void {
  if(activeQueueAbort) {
    activeQueueAbort.abort();
    activeQueueAbort=null;
  }
  if(typeof window!=='undefined'&&'speechSynthesis' in window) {
    try{window.speechSynthesis.cancel();}catch{}
  }
}

export type ChunkedSpeechCallbacks={
  signal?:AbortSignal;
  rate?:SpeechRate;
  pauseMs?:number;
  onChunkStart?:(chunk:string,index:number,total:number)=>void;
  onStart?:()=>void;
  onBoundary?:(charIndex:number,charLength:number|undefined,chunkOffset:number)=>void;
  onPause?:()=>void;
  onResume?:()=>void;
  onEnd?:()=>void;
};

/**
 * Speaks a reply via a sentence-chunked Web Speech queue with 120ms breath pauses
 * and smart Indian English / Hindi voice selection.
 */
export async function speakChunkedBrowser(
  text:string,
  locale:VoiceLocale,
  callbacks:ChunkedSpeechCallbacks={},
):Promise<{spoken:boolean;fallbackUsed:boolean}> {
  interruptSpeech();
  const chunks=splitSpeechSentences(text);
  if(!chunks.length) {
    callbacks.onEnd?.();
    return {spoken:false,fallbackUsed:false};
  }

  const localAbort=new AbortController();
  activeQueueAbort=localAbort;
  const aborted=()=>localAbort.signal.aborted||Boolean(callbacks.signal?.aborted);
  const onExternalAbort=()=>{localAbort.abort();};
  callbacks.signal?.addEventListener('abort',onExternalAbort,{once:true});

  const hasSynth=typeof window!=='undefined'&&'speechSynthesis' in window&&typeof SpeechSynthesisUtterance!=='undefined';
  if(!hasSynth) {
    callbacks.signal?.removeEventListener('abort',onExternalAbort);
    if(activeQueueAbort===localAbort)activeQueueAbort=null;
    return {spoken:false,fallbackUsed:true};
  }

  const voices=await waitForBrowserVoices(500);
  if(aborted()) {
    callbacks.signal?.removeEventListener('abort',onExternalAbort);
    if(activeQueueAbort===localAbort)activeQueueAbort=null;
    return {spoken:false,fallbackUsed:false};
  }

  const chosenVoice=pickBestVoice(voices,locale);
  const rate=callbacks.rate??1;
  const pauseMs=callbacks.pauseMs??120;
  let anyStarted=false;
  let runningOffset=0;

  try {
    for(let i=0;i<chunks.length;i++) {
      if(aborted())break;
      const chunk=chunks[i];
      const chunkOffset=runningOffset;
      runningOffset+=chunk.length+1;
      callbacks.onChunkStart?.(chunk,i,chunks.length);

      const ok=await new Promise<boolean>(resolve=>{
        let settled=false;
        let started=false;
        const finish=(didStart:boolean)=>{
          if(settled)return;
          settled=true;
          window.clearTimeout(startGuard);
          window.clearTimeout(maxGuard);
          resolve(didStart);
        };
        const onAbort=()=>{
          try{window.speechSynthesis.cancel();}catch{}
          finish(false);
        };
        localAbort.signal.addEventListener('abort',onAbort,{once:true});

        const utt=new SpeechSynthesisUtterance(chunk);
        utt.lang=chosenVoice?.lang||locale;
        utt.rate=rate;
        if(chosenVoice)utt.voice=chosenVoice;

        const wordCount=Math.max(3,chunk.split(/\s+/).length);
        const startGuard=window.setTimeout(()=>{
          if(!started&&!window.speechSynthesis.speaking&&!window.speechSynthesis.pending) {
            finish(false);
          }
        },850);
        const maxGuard=window.setTimeout(()=>finish(started),Math.max(8000,wordCount*900));

        utt.onstart=()=>{
          if(aborted()){finish(false);return;}
          started=true;
          if(!anyStarted) {
            anyStarted=true;
            callbacks.onStart?.();
          }
        };
        utt.onboundary=(event)=>{
          if(aborted())return;
          if(!started) {
            started=true;
            if(!anyStarted) {
              anyStarted=true;
              callbacks.onStart?.();
            }
          }
          callbacks.onBoundary?.(event.charIndex??0,event.charLength,chunkOffset);
        };
        utt.onpause=()=>callbacks.onPause?.();
        utt.onresume=()=>callbacks.onResume?.();
        utt.onend=()=>finish(true);
        utt.onerror=()=>finish(started);

        try {
          window.speechSynthesis.speak(utt);
        } catch {
          finish(false);
        }
      });

      if(!ok&&!anyStarted) {
        return {spoken:false,fallbackUsed:true};
      }
      if(i<chunks.length-1&&!aborted()&&pauseMs>0) {
        await new Promise<void>(resolve=>{
          const timer=window.setTimeout(resolve,pauseMs);
          localAbort.signal.addEventListener('abort',()=>{window.clearTimeout(timer);resolve();},{once:true});
        });
      }
    }
    return {spoken:anyStarted,fallbackUsed:!anyStarted};
  } finally {
    callbacks.signal?.removeEventListener('abort',onExternalAbort);
    if(activeQueueAbort===localAbort)activeQueueAbort=null;
    callbacks.onEnd?.();
  }
}
