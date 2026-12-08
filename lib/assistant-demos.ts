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
