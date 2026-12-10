'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  LOCALE_CHANGE_EVENT,
  LOCALE_STORAGE_KEY,
  translateKey,
  type StorefrontLocale,
  type TranslationKey,
} from '@/lib/storefront-i18n';

type LocaleContextValue={
  locale:StorefrontLocale;
  setLocale:(locale:StorefrontLocale)=>void;
  t:(key:TranslationKey,fallback?:string)=>string;
  mounted:boolean;
};

const LocaleContext=createContext<LocaleContextValue>({
  locale:'en',
  setLocale:()=>{},
  t:(key,fallback)=>translateKey('en',key,fallback),
  mounted:false,
});

function readStoredLocale():StorefrontLocale {
  try {
    const raw=localStorage.getItem(LOCALE_STORAGE_KEY);
    if(raw==='en'||raw==='hi')return raw;
  } catch { /* ignore storage restrictions */ }
  return 'en';
}

export function LocaleProvider({children}:{children:ReactNode}) {
  const [locale,setLocaleState]=useState<StorefrontLocale>('en');
  const [mounted,setMounted]=useState(false);

  useEffect(()=>{
    const stored=readStoredLocale();
    setLocaleState(stored);
    document.documentElement.lang=stored;
    setMounted(true);

    const onCustom=(event:Event)=>{
      const next=(event as CustomEvent<StorefrontLocale>).detail;
      if(next==='en'||next==='hi') {
        setLocaleState(next);
        document.documentElement.lang=next;
      }
    };
    const onStorage=(event:StorageEvent)=>{
      if(event.key===LOCALE_STORAGE_KEY) {
        const next=readStoredLocale();
        setLocaleState(next);
        document.documentElement.lang=next;
      }
    };

    window.addEventListener(LOCALE_CHANGE_EVENT,onCustom);
    window.addEventListener('storage',onStorage);
    return ()=>{
      window.removeEventListener(LOCALE_CHANGE_EVENT,onCustom);
      window.removeEventListener('storage',onStorage);
    };
  },[]);

  const setLocale=(next:StorefrontLocale)=>{
    setLocaleState(next);
    document.documentElement.lang=next;
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY,next);
    } catch { /* ignore storage restrictions */ }
    window.dispatchEvent(new CustomEvent(LOCALE_CHANGE_EVENT,{detail:next}));
  };

  const t=(key:TranslationKey,fallback?:string)=>translateKey(locale,key,fallback);

  return <LocaleContext.Provider value={{locale,setLocale,t,mounted}}>
    {children}
  </LocaleContext.Provider>;
}

export function useStorefrontLocale() {
  return useContext(LocaleContext);
}

export function LocaleToggle({
  variant='compact',
}:{
  variant?:'compact'|'menu-item';
}) {
  const {locale,setLocale,mounted}=useStorefrontLocale();
  const isHindi=mounted&&locale==='hi';
  const toggle=()=>setLocale(isHindi?'en':'hi');

  if(variant==='menu-item') {
    return <button
      type="button"
      className="sf-locale-menu-btn"
      onClick={toggle}
      aria-label={isHindi?'Switch storefront language to English':'स्टोरफ्रंट भाषा हिन्दी में बदलें'}
    >
      <span>Language · भाषा</span>
      <strong>{isHindi?'हिन्दी (HI)':'English (EN)'}</strong>
    </button>;
  }

  return <div className="sf-locale-toggle" role="group" aria-label="Language toggle">
    <button
      type="button"
      aria-pressed={!isHindi}
      className={!isHindi?'is-active':undefined}
      onClick={()=>setLocale('en')}
      title="English"
    >
      EN
    </button>
    <button
      type="button"
      aria-pressed={isHindi}
      className={isHindi?'is-active':undefined}
      onClick={()=>setLocale('hi')}
      title="हिन्दी"
    >
      हिं
    </button>
  </div>;
}

export function T({k,fallback}:{k:TranslationKey;fallback?:string}) {
  const {t}=useStorefrontLocale();
  return <>{t(k,fallback)}</>;
}
