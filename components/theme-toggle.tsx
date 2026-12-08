'use client';

import {useEffect,useState} from 'react';
import {Moon,Sun} from 'lucide-react';

export type ThemeMode='light'|'dark';

export const THEME_STORAGE_KEY='zyntekTheme';
export const ADMIN_THEME_STORAGE_KEY='zyntekAdminTheme';
const THEME_EVENT='zyntek-theme-change';

export function readStoredTheme():ThemeMode|null {
  try {
    const primary=localStorage.getItem(THEME_STORAGE_KEY);
    if(primary==='dark'||primary==='light')return primary;
    const legacy=localStorage.getItem(ADMIN_THEME_STORAGE_KEY);
    if(legacy==='dark'||legacy==='light')return legacy;
  } catch { /* ignore storage restrictions */ }
  return null;
}

export function resolveTheme():ThemeMode {
  const stored=readStoredTheme();
  if(stored)return stored;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  } catch {
    return 'light';
  }
}

export function applyThemeMode(theme:ThemeMode,persist=true) {
  const root=document.documentElement;
  root.dataset.theme=theme;
  root.style.colorScheme=theme;
  if(persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY,theme);
      localStorage.setItem(ADMIN_THEME_STORAGE_KEY,theme);
    } catch { /* ignore storage restrictions */ }
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT,{detail:theme}));
}

export function useThemeMode() {
  const [mounted,setMounted]=useState(false);
  const [theme,setTheme]=useState<ThemeMode>('light');

  useEffect(()=>{
    const current=(document.documentElement.dataset.theme==='dark'||document.documentElement.dataset.theme==='light')
      ?document.documentElement.dataset.theme as ThemeMode
      :resolveTheme();
    document.documentElement.dataset.theme=current;
    document.documentElement.style.colorScheme=current;
    setTheme(current);
    setMounted(true);

    const onCustom=(event:Event)=>{
      const next=(event as CustomEvent<ThemeMode>).detail;
      if(next==='light'||next==='dark')setTheme(next);
    };
    const onStorage=(event:StorageEvent)=>{
      if(event.key===THEME_STORAGE_KEY||event.key===ADMIN_THEME_STORAGE_KEY) {
        const next=resolveTheme();
        document.documentElement.dataset.theme=next;
        document.documentElement.style.colorScheme=next;
        setTheme(next);
      }
    };
    const media=window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange=()=>{
      if(readStoredTheme())return;
      const next:ThemeMode=media.matches?'dark':'light';
      document.documentElement.dataset.theme=next;
      document.documentElement.style.colorScheme=next;
      setTheme(next);
    };

    window.addEventListener(THEME_EVENT,onCustom);
    window.addEventListener('storage',onStorage);
    media.addEventListener('change',onMediaChange);
    return ()=>{
      window.removeEventListener(THEME_EVENT,onCustom);
      window.removeEventListener('storage',onStorage);
      media.removeEventListener('change',onMediaChange);
    };
  },[]);

  const toggle=()=>{
    const next:ThemeMode=(document.documentElement.dataset.theme==='dark'?'light':'dark');
    applyThemeMode(next,true);
    setTheme(next);
  };

  return {mounted,theme,toggle};
}

export function ThemeToggle({variant='icon',className=''}:{variant?:'icon'|'menu-item';className?:string}) {
  const {mounted,theme,toggle}=useThemeMode();
  const label=mounted?(theme==='dark'?'Switch to light mode':'Switch to dark mode'):'Toggle color theme';

  if(variant==='menu-item') {
    return <button
      type="button"
      className={'theme-toggle-row '+className}
      aria-label={label}
      title={label}
      aria-pressed={mounted?theme==='dark':undefined}
      onClick={toggle}
    >
      <span className="theme-toggle-icons" aria-hidden="true">
        <Sun size={17} className="theme-icon theme-icon-sun"/>
        <Moon size={17} className="theme-icon theme-icon-moon"/>
      </span>
      <span>{mounted?(theme==='dark'?'Switch to light mode':'Switch to dark mode'):'Switch theme'}</span>
    </button>;
  }

  return <button
    type="button"
    className={'icon-btn theme-toggle '+className}
    aria-label={label}
    title={label}
    aria-pressed={mounted?theme==='dark':undefined}
    onClick={toggle}
  >
    <span className="theme-toggle-icons" aria-hidden="true">
      <Sun size={18} className="theme-icon theme-icon-sun"/>
      <Moon size={18} className="theme-icon theme-icon-moon"/>
    </span>
  </button>;
}
