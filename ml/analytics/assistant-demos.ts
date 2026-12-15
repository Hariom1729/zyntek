import type {VoiceLocale} from './assistant-language';

export type DemoGestureCue='wave'|'explain'|'warehouse'|'pricing';
export type AvatarGesture='idle'|DemoGestureCue;
export type MouthViseme='closed'|'small'|'medium'|'wide'|'round';
export type AvatarMood='idle'|'listening'|'thinking'|'speaking';

export type VoiceDemoItem={
  id:string;
  label:string;
  languageTag:string;
  locale:VoiceLocale;
  userPrompt:string;
  assistantReply:string;
  audioSrc:string;
  gestureCue:DemoGestureCue;
};

export const VOICE_DEMOS:readonly VoiceDemoItem[]=[
  {
    id:'warehouse-availability',
    label:'Live Warehouse Availability',
    languageTag:'EN',
    locale:'en-IN',
    userPrompt:'Show available pallet slots in Bangalore',
    assistantReply:'I checked the Bangalore fulfillment hub for you. 14 pallet bays are currently open across Zones A and B. Clicking any vacant bay in the 3D map places an automatic 10-minute hold while you review GST pricing.',
    audioSrc:'/audio/demos/warehouse-availability.mp3',
    gestureCue:'warehouse',
  },
  {
    id:'pricing-gst',
    label:'Pricing & GST Breakdown',
    languageTag:'EN',
    locale:'en-IN',
    userPrompt:'How is warehouse pricing and GST calculated?',
    assistantReply:'Warehouse pricing combines your chosen bay daily or monthly rate with optional add-ons like pick and pack, labeling, and inbound inspection. Standard 18% GST is itemized clearly before payment, with flexible deposit options.',
    audioSrc:'/audio/demos/pricing-gst.mp3',
    gestureCue:'pricing',
  },
  {
    id:'marketplace-onboarding',
    label:'Marketplace Onboarding',
    languageTag:'EN',
    locale:'en-IN',
    userPrompt:'How do you manage Amazon and Flipkart accounts?',
    assistantReply:'ZYNTEK handles end-to-end seller onboarding, catalog listings, real-time stock sync across Amazon, Flipkart, Meesho, and Myntra, plus dedicated warehouse fulfillment and returns reconciliation.',
    audioSrc:'/audio/demos/marketplace-onboarding.mp3',
    gestureCue:'explain',
  },
  {
    id:'hinglish-demo',
    label:'Bilingual / Hinglish Demo',
    languageTag:'EN / HI',
    locale:'hi-IN',
    userPrompt:'Mujhe apne ecommerce stock ke liye storage book karna hai',
    assistantReply:'Bilkul! Aap interactive 3D warehouse map par live vacant pallet, rack, ya bin slots dekh kar turant book kar sakte hain. Har selected slot par 10-minute hold aur clear GST invoice milta hai — batayein kis city aur kitne units chahiye?',
    audioSrc:'/audio/demos/hinglish-demo.mp3',
    gestureCue:'wave',
  },
];

/**
 * Samples the 150Hz–3000Hz human vocal band from an FFT frequency buffer and returns normalized [0, 1] energy.
 */
export function vocalBandEnergy(frequencyData:Uint8Array,sampleRate=44100,fftSize=256):number {
  if(!frequencyData.length||sampleRate<=0||fftSize<=0)return 0;
  const binHz=sampleRate/fftSize;
  const startBin=Math.max(0,Math.floor(150/binHz));
  const endBin=Math.min(frequencyData.length-1,Math.ceil(3000/binHz));
  if(endBin<startBin)return 0;
  let sum=0;
  for(let i=startBin;i<=endBin;i++)sum+=frequencyData[i];
  const avg=sum/(endBin-startBin+1);
  // Normalize 0..255 frequency magnitude with subtle floor noise gate.
  return Math.min(1,Math.max(0,(avg-14)/135));
}

/**
 * Maps real-time amplitude (0..1) and speech articulation phase into 5 smooth mouth viseme states.
 */
export function amplitudeToViseme(level:number,phase=0):MouthViseme {
  if(level<0.07)return 'closed';
  if(level<0.24)return 'small';
  if(level<0.52)return Math.sin(phase*1.7)>0.42?'round':'medium';
  if(level<0.78)return Math.cos(phase*1.3)>0.55?'round':'wide';
  return 'wide';
}

/**
 * Infers the best contextual hand gesture cue from assistant message content.
 */
export function gestureForText(text:string):DemoGestureCue {
  const lower=text.toLowerCase();
  if(/price|pricing|gst|rate|deposit|rupee|₹|total|breakdown|quote/.test(lower))return 'pricing';
  if(/warehouse|slot|pallet|rack|bin|zone|map|floor|facility|bangalore|ranchi|stock/.test(lower))return 'warehouse';
  if(/hello|hi\b|welcome|namaste|bilkul|hey/.test(lower))return 'wave';
  return 'explain';
}

export type VisemeFrame={
  viseme:MouthViseme;
  energy:number;
  weight:number;
};

const OPEN_VOWELS=new Set(['a','\u093E','\u0905','\u0906','\u0910']);
const ROUND_VOWELS=new Set(['o','u','w','\u094B','\u094C','\u0941','\u0942','\u0909','\u090A','\u0913','\u0914']);
const FRONT_VOWELS=new Set(['e','i','y','\u0947','\u0948','\u093F','\u0940','\u0907','\u0908','\u090F']);
const BILABIALS=new Set(['p','b','m','\u092A','\u092B','\u092C','\u092D','\u092E']);
const DIGRAPHS:Record<string,VisemeFrame>={
  aa:{viseme:'wide',energy:0.9,weight:1.3},
  ah:{viseme:'wide',energy:0.88,weight:1.3},
  oo:{viseme:'round',energy:0.75,weight:1.25},
  ou:{viseme:'round',energy:0.72,weight:1.2},
  ow:{viseme:'round',energy:0.72,weight:1.2},
  ee:{viseme:'medium',energy:0.6,weight:1.1},
  ea:{viseme:'medium',energy:0.62,weight:1.1},
  ai:{viseme:'wide',energy:0.82,weight:1.2},
  ay:{viseme:'medium',energy:0.62,weight:1.1},
  ph:{viseme:'closed',energy:0.04,weight:0.55},
  bh:{viseme:'closed',energy:0.04,weight:0.55},
};

/**
 * Tokenizes a spoken word (English or Hindi/Hinglish) into realistic syllable-level viseme frames.
 */
export function wordToVisemeFrames(word:string):VisemeFrame[] {
  const clean=word.trim().toLowerCase().replace(/^[^a-z0-9\u0900-\u097f]+|[^a-z0-9\u0900-\u097f]+$/gi,'');
  if(!clean)return [];
  const raw:VisemeFrame[]=[];
  let hasOpen=false;

  for(let i=0;i<clean.length;i++){
    const two=clean.slice(i,i+2);
    if(DIGRAPHS[two]){
      const frame={...DIGRAPHS[two]};
      if(frame.viseme!=='closed'&&frame.viseme!=='small')hasOpen=true;
      raw.push(frame);
      i++;
      continue;
    }
    const ch=clean[i];
    if(BILABIALS.has(ch)){
      raw.push({viseme:'closed',energy:0.04,weight:0.55});
    }else if(OPEN_VOWELS.has(ch)){
      hasOpen=true;
      raw.push({viseme:'wide',energy:0.88,weight:1.3});
    }else if(ROUND_VOWELS.has(ch)){
      hasOpen=true;
      raw.push({viseme:'round',energy:0.72,weight:1.2});
    }else if(FRONT_VOWELS.has(ch)){
      hasOpen=true;
      raw.push({viseme:'medium',energy:0.58,weight:1.1});
    }else if(/[0-9]/.test(ch)){
      hasOpen=true;
      raw.push({viseme:'medium',energy:0.55,weight:1.0});
    }else{
      raw.push({viseme:'small',energy:0.24,weight:0.65});
    }
  }

  if(!hasOpen){
    raw.push({viseme:'small',energy:0.32,weight:0.9});
  }

  const collapsed:VisemeFrame[]=[];
  for(const frame of raw){
    const prev=collapsed[collapsed.length-1];
    if(prev&&prev.viseme===frame.viseme){
      prev.weight=Math.min(2.2,prev.weight+frame.weight*0.45);
      prev.energy=Math.max(prev.energy,frame.energy);
    }else{
      collapsed.push({...frame});
    }
  }
  return collapsed;
}

type WordSchedule={
  startedAt:number;
  durationMs:number;
  pauseAfterMs:number;
  frames:VisemeFrame[];
};

function pauseForTrailingPunctuation(trail:string):number {
  if(/[.?!\u0964]/.test(trail))return 320;
  if(/[,;:\u2014]/.test(trail))return 190;
  return 0;
}

function tokenizeWordsForFallback(text:string):Array<{word:string;frames:VisemeFrame[];durationMs:number;pauseAfterMs:number}> {
  const matches=text.matchAll(/([^\s.,!?;:\u0964\u2014]+)([.,!?;:\u0964\u2014]*)/g);
  const out:Array<{word:string;frames:VisemeFrame[];durationMs:number;pauseAfterMs:number}>=[];
  for(const m of matches){
    const word=m[1]??'';
    const trail=m[2]??'';
    const frames=wordToVisemeFrames(word);
    if(!frames.length)continue;
    const totalWeight=frames.reduce((s,f)=>s+f.weight,0);
    const durationMs=Math.min(460,Math.max(150,Math.round(totalWeight*95)));
    const pauseAfterMs=pauseForTrailingPunctuation(trail);
    out.push({word,frames,durationMs,pauseAfterMs});
  }
  return out;
}

function sampleWordFrames(frames:VisemeFrame[],progress:number):{level:number;viseme:MouthViseme} {
  if(!frames.length)return {level:0,viseme:'closed'};
  const clamped=Math.max(0,Math.min(0.9999,progress));
  const totalWeight=frames.reduce((s,f)=>s+f.weight,0);
  let target=clamped*totalWeight;
  for(const frame of frames){
    if(target<=frame.weight){
      const localProgress=target/Math.max(0.01,frame.weight);
      // Natural intra-phoneme attack and smooth release
      const envelope=0.55+0.45*Math.sin(localProgress*Math.PI);
      const level=Math.max(0,Math.min(1,frame.energy*envelope));
      return {level,viseme:frame.viseme};
    }
    target-=frame.weight;
  }
  const last=frames[frames.length-1];
  return {level:last.energy*0.7,viseme:last.viseme};
}

export type SpeechLipSyncController={
  onStart:(now?:number)=>void;
  onBoundary:(charIndex:number,charLength?:number,now?:number)=>void;
  onPause:()=>void;
  onResume:(now?:number)=>void;
  onEnd:()=>void;
  sample:(now?:number)=>{level:number;viseme:MouthViseme};
};

/**
 * Pure timing controller aligning mouth visemes to SpeechSynthesis lifecycle events
 * (`onstart` -> `onboundary` word boundaries -> punctuation pauses -> immediate close on `onend`).
 */
export function createSpeechLipSync(text:string):SpeechLipSyncController {
  let started=false;
  let paused=false;
  let ended=false;
  let boundaryDriven=false;
  let startedAt=0;
  let pausedAt=0;
  let lastBoundaryAt=0;
  let avgWordMs=280;
  let active:WordSchedule|null=null;

  const fallbackTokens=tokenizeWordsForFallback(text);

  function extractWordAt(charIndex:number,charLength?:number):{word:string;pauseAfterMs:number} {
    const safeIdx=Math.max(0,Math.min(text.length,charIndex));
    if(charLength&&charLength>0){
      const slice=text.slice(safeIdx,Math.min(text.length,safeIdx+charLength));
      const trail=text.slice(safeIdx+charLength,safeIdx+charLength+3);
      return {word:slice,pauseAfterMs:pauseForTrailingPunctuation(trail)};
    }
    const rest=text.slice(safeIdx);
    const match=rest.match(/^([^\s.,!?;:\u0964\u2014]+)([.,!?;:\u0964\u2014]*)/);
    if(match){
      return {word:match[1],pauseAfterMs:pauseForTrailingPunctuation(match[2]??'')};
    }
    return {word:'',pauseAfterMs:0};
  }

  return {
    onStart(now=performance.now()){
      started=true;
      paused=false;
      ended=false;
      startedAt=now;
      pausedAt=0;
    },
    onBoundary(charIndex:number,charLength?:number,now=performance.now()){
      if(ended)return;
      if(!started){
        started=true;
        startedAt=now;
      }
      boundaryDriven=true;
      if(lastBoundaryAt>0){
        const delta=now-lastBoundaryAt;
        if(delta>=80&&delta<=1200){
          const clampedDelta=Math.max(130,Math.min(520,delta));
          avgWordMs=avgWordMs*0.65+clampedDelta*0.35;
        }
      }
      lastBoundaryAt=now;
      const {word,pauseAfterMs}=extractWordAt(charIndex,charLength);
      const frames=wordToVisemeFrames(word);
      if(!frames.length){
        active=null;
        return;
      }
      const totalWeight=frames.reduce((s,f)=>s+f.weight,0);
      const weightedDuration=Math.round(Math.min(460,Math.max(150,avgWordMs*(0.55+totalWeight*0.18))));
      active={
        startedAt:now,
        durationMs:weightedDuration,
        pauseAfterMs,
        frames,
      };
    },
    onPause(){
      if(paused||ended)return;
      paused=true;
      pausedAt=performance.now();
    },
    onResume(now=performance.now()){
      if(!paused||ended)return;
      const shift=pausedAt?Math.max(0,now-pausedAt):0;
      paused=false;
      pausedAt=0;
      startedAt+=shift;
      if(lastBoundaryAt)lastBoundaryAt+=shift;
      if(active)active.startedAt+=shift;
    },
    onEnd(){
      ended=true;
      paused=false;
      active=null;
    },
    sample(now=performance.now()){
      if(!started||paused||ended)return {level:0,viseme:'closed'};

      if(boundaryDriven){
        if(!active)return {level:0,viseme:'closed'};
        const elapsed=now-active.startedAt;
        if(elapsed<0||elapsed>=active.durationMs){
          return {level:0,viseme:'closed'};
        }
        return sampleWordFrames(active.frames,elapsed/active.durationMs);
      }

      const sinceStart=Math.max(0,now-startedAt);
      if(!fallbackTokens.length)return {level:0,viseme:'closed'};

      if(sinceStart<260){
        const first=fallbackTokens[0];
        if(sinceStart>=first.durationMs)return {level:0,viseme:'closed'};
        return sampleWordFrames(first.frames,sinceStart/first.durationMs);
      }

      let cursor=0;
      for(const token of fallbackTokens){
        const stepGap=65+token.pauseAfterMs;
        if(sinceStart<cursor+token.durationMs){
          return sampleWordFrames(token.frames,(sinceStart-cursor)/token.durationMs);
        }
        cursor+=token.durationMs;
        if(sinceStart<cursor+stepGap){
          return {level:0,viseme:'closed'};
        }
        cursor+=stepGap;
      }
      return {level:0,viseme:'closed'};
    },
  };
}
