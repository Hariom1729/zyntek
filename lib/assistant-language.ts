export const voiceLocales=['en-IN','hi-IN'] as const;
export type VoiceLocale=typeof voiceLocales[number];
export type VoicePreference=VoiceLocale|'auto';

export const voiceLabels:Record<VoicePreference,string>={auto:'Automatic · English & Hindi','en-IN':'English (India)','hi-IN':'हिन्दी / Hinglish'};
export const isVoiceLocale=(value:unknown):value is VoiceLocale=>voiceLocales.some(locale=>locale===value);
export function answerLocale(message:string,preference:VoicePreference='auto',detected?:VoiceLocale):VoiceLocale {
  if(preference!=='auto')return preference;
  if(/[\u0900-\u097f]|\b(?:kitn[eaio]|kha?ali|jagah|daam|kimat|keemat|batao|chahiye|hai|agle|subah|kaise|rupey|mein|karo|dikhao)\b/i.test(message))return 'hi-IN';
  if(detected)return detected;
  return 'en-IN';
}
export function assistantName(name?:string) {
  const saved=name?.trim();
  return saved&&saved!=='ZYNTEK Assistant'?saved:'Zeni';
}
export function assistantGreeting(name:string,locale:VoiceLocale) {
  return locale==='hi-IN'?'नमस्ते, मैं ZYNTEK से '+name+' हूँ। मैं आपकी क्या मदद कर सकती हूँ?':'Hello, I’m '+name+' from ZYNTEK. How can I help?';
}
