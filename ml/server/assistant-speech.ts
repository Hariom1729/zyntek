import {createHmac,timingSafeEqual} from 'node:crypto';
import {Problem} from '@backend/auth/auth';
import {isVoiceLocale,type VoiceLocale,voiceLocales} from '@ml/analytics/assistant-language';

function credentials() {
  const key=process.env.ZYNTEK_SPEECH_KEY;
  const region=process.env.ZYNTEK_SPEECH_REGION;
  return key&&region&&/^[a-z0-9]+$/.test(region)?{key,region}:null;
}
export const speechConfigured=()=>!!credentials();
const notConfigured='Live voice is not configured. Continue in Chat.';
const unavailable='The voice service could not connect. Try again or continue in Chat.';
const voices:Record<VoiceLocale,string>={'hi-IN':'hi-IN-SwaraNeural','en-IN':'en-IN-NeerjaNeural'};
const escape=(text:string)=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export async function openAssistantAudio(text:string,locale:VoiceLocale,voiceName?:string,signal?:AbortSignal) {
  const config=credentials();
  if(!config)throw new Problem(notConfigured,503);
  const name=voiceName?.startsWith(locale+'-')&&/^[a-zA-Z-]+Neural$/.test(voiceName)?voiceName:voices[locale];
  const escaped=escape(text.slice(0,650));
  const body='<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="'+locale+'"><voice name="'+name+'">'+escaped+'</voice></speak>';
  const deadline=AbortSignal.timeout(12000);
  try {
    const response=await fetch('https://'+config.region+'.tts.speech.microsoft.com/cognitiveservices/v1',{
      method:'POST',headers:{
        'Ocp-Apim-Subscription-Key':config.key,'Content-Type':'application/ssml+xml','X-Microsoft-OutputFormat':'audio-24khz-48kbitrate-mono-mp3',
      },body,signal:signal?AbortSignal.any([signal,deadline]):deadline,cache:'no-store',
    });
    if(response.ok&&response.body)return response;
  } catch(error) {if(signal?.aborted)throw error;}
  throw new Problem(unavailable,503);
}
export async function assistantSpeech(text:string,locale:VoiceLocale='en-IN') {
  try {
    const response=await openAssistantAudio(text,locale);
    return {mp3:Buffer.from(await response.arrayBuffer()).toString('base64')};
  } catch {
    return {error:speechConfigured()?'Spoken replies could not connect. Your written conversation is intact.':notConfigured};
  }
}

let cachedToken:{region:string;key:string;refreshAt:number;token:string}|undefined;
let tokenRequest:Promise<{region:string;key:string;refreshAt:number;token:string}>|undefined;
export async function assistantVoiceSession() {
  const config=credentials();
  if(!config)throw new Problem(notConfigured,503);
  if(!cachedToken||cachedToken.key!==config.key||cachedToken.region!==config.region||cachedToken.refreshAt<Date.now()+120000) {
    tokenRequest??=(async()=>{
      const response=await fetch('https://'+config.region+'.api.cognitive.microsoft.com/sts/v1.0/issueToken',{
        method:'POST',headers:{'Ocp-Apim-Subscription-Key':config.key},signal:AbortSignal.timeout(6500),cache:'no-store',
      });
      if(!response.ok)throw new Error('Speech token request failed.');
      return {...config,token:await response.text(),refreshAt:Date.now()+7*60_000};
    })();
    try {cachedToken=await tokenRequest;}
    catch {throw new Problem(unavailable,503);}
    finally {tokenRequest=undefined;}
  }
  const {token,region,refreshAt}=cachedToken;
  return {token,region,refreshAt,locales:voiceLocales};
}
const signature=(text:string,locale:VoiceLocale,expires:number,owner:string)=>createHmac('sha256',credentials()!.key)
  .update(JSON.stringify(['zyntek-reply',text,locale,expires,owner])).digest();
export function signedSpeech(text:string,locale:VoiceLocale,owner='') {
  if(!speechConfigured())return undefined;
  const expires=Date.now()+60000;
  return {expires,signature:signature(text,locale,expires,owner).toString('hex')};
}
export function verifySpeech(text:string,locale:VoiceLocale,expires:number,token:string,owner='') {
  if(!speechConfigured())throw new Problem(notConfigured,503);
  if(!isVoiceLocale(locale)||expires<Date.now()||expires>Date.now()+60000||!/^[0-9a-f]{64}$/.test(token)||
    !timingSafeEqual(signature(text,locale,expires,owner),Buffer.from(token,'hex')))throw new Problem('Refresh the reply before playing it.',403);
}
