export const voiceLocales=['en-IN','hi-IN'] as const;
export type VoiceLocale=typeof voiceLocales[number];
export type VoicePreference=VoiceLocale|'auto';

export const voiceLabels:Record<VoicePreference,string>={
  auto:'Automatic · English & Hindi',
  'en-IN':'English (India)',
  'hi-IN':'हिन्दी / Hinglish',
};

export const isVoiceLocale=(value:unknown):value is VoiceLocale=>voiceLocales.some(locale=>locale===value);

const HINGLISH_PATTERN=/[\u0900-\u097f]|\b(?:namaste|namaskar|shukriya|dhanyawad|kitn[eaio]|kha?ali|jagah|daam|kimat|keemat|batao|bataiye|chahiye|chahie|hai|hain|hoon|agle|subah|kaise|kahan|kya|rupey|rupaye|mein|karo|karna|karni|dikhao|kholo|madad|godam|saman|saaman|mera|meri|mujhe|mahine|din|bhej|bhejo|book\s+karna|price\s+batao)\b/i;

export function detectSpokenLocale(message:string):VoiceLocale|undefined {
  if(!message.trim())return undefined;
  if(HINGLISH_PATTERN.test(message))return 'hi-IN';
  return undefined;
}

export function answerLocale(message:string,preference:VoicePreference='auto',detected?:VoiceLocale):VoiceLocale {
  if(preference!=='auto')return preference;
  const inferred=detectSpokenLocale(message);
  if(inferred)return inferred;
  if(detected)return detected;
  return 'en-IN';
}

export function assistantName(name?:string) {
  const saved=name?.trim();
  return saved&&saved!=='ZYNTEK Assistant'?saved:'Zeni';
}

export function assistantGreeting(name:string,locale:VoiceLocale) {
  return locale==='hi-IN'
    ?'नमस्ते, मैं ZYNTEK से '+name+' हूँ। मैं गोदाम स्टोरेज, प्रोडक्ट्स और ऑर्डर में आपकी क्या मदद कर सकती हूँ?'
    :'Hello, I’m '+name+' from ZYNTEK. How can I help with warehouses, products, or orders?';
}
