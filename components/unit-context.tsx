'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {motion} from 'framer-motion';
import {useSafeReducedMotion} from './motion-primitives';
import {
  SPACE_UNIT_STORAGE_KEY,
  spaceDisplayUnitLabels,
  type SpaceDisplayUnit,
} from '@/lib/space-shared';

const UNIT_CHANGE_EVENT='zyntek-space-unit-changed';
const UNITS:readonly SpaceDisplayUnit[]=['pallets','sqft','sqm'];

type SpaceUnitContextValue={
  unit:SpaceDisplayUnit;
  setUnit:(unit:SpaceDisplayUnit)=>void;
  mounted:boolean;
};

const SpaceUnitContext=createContext<SpaceUnitContextValue>({
  unit:'pallets',
  setUnit:()=>{},
  mounted:false,
});

function readStoredUnit():SpaceDisplayUnit {
  try {
    const raw=localStorage.getItem(SPACE_UNIT_STORAGE_KEY);
    if(raw==='pallets'||raw==='sqft'||raw==='sqm')return raw;
  } catch { /* ignore storage restrictions */ }
  return 'pallets';
}

export function SpaceUnitProvider({children}:{children:ReactNode}) {
  const [unit,setUnitState]=useState<SpaceDisplayUnit>('pallets');
  const [mounted,setMounted]=useState(false);

  useEffect(()=>{
    setUnitState(readStoredUnit());
    setMounted(true);

    const onCustom=(event:Event)=>{
      const next=(event as CustomEvent<SpaceDisplayUnit>).detail;
      if(next==='pallets'||next==='sqft'||next==='sqm')setUnitState(next);
    };
    const onStorage=(event:StorageEvent)=>{
      if(event.key===SPACE_UNIT_STORAGE_KEY)setUnitState(readStoredUnit());
    };

    window.addEventListener(UNIT_CHANGE_EVENT,onCustom);
    window.addEventListener('storage',onStorage);
    return ()=>{
      window.removeEventListener(UNIT_CHANGE_EVENT,onCustom);
      window.removeEventListener('storage',onStorage);
    };
  },[]);

  const setUnit=(next:SpaceDisplayUnit)=>{
    setUnitState(next);
    try {
      localStorage.setItem(SPACE_UNIT_STORAGE_KEY,next);
    } catch { /* ignore storage restrictions */ }
    window.dispatchEvent(new CustomEvent(UNIT_CHANGE_EVENT,{detail:next}));
  };

  return <SpaceUnitContext.Provider value={{unit,setUnit,mounted}}>
    {children}
  </SpaceUnitContext.Provider>;
}

export function useSpaceUnit() {
  return useContext(SpaceUnitContext);
}

export function SpaceUnitSwitcher({
  compact=false,
  layoutId='space-unit-pill',
  label='Display units',
}:{
  compact?:boolean;
  layoutId?:string;
  label?:string;
}) {
  const {unit,setUnit}=useSpaceUnit();
  const reduce=useSafeReducedMotion();

  return <div className={'sf-unit-switcher-wrap'+(compact?' is-compact':'')}>
    {label&&<span className="sf-unit-switcher-label">{label}</span>}
    <div className="sf-unit-switcher" role="group" aria-label={label||'Space display unit'}>
      {UNITS.map(option=>{
        const active=unit===option;
        return <button
          key={option}
          type="button"
          aria-pressed={active}
          className={'sf-unit-pill-btn'+(active?' is-active':'')}
          onClick={()=>setUnit(option)}
        >
          {active&&!reduce&&(
            <motion.span
              layoutId={layoutId}
              className="sf-unit-pill-bg"
              transition={{type:'spring',stiffness:420,damping:32}}
            />
          )}
          <span className="sf-unit-pill-text">{spaceDisplayUnitLabels[option]}</span>
        </button>;
      })}
    </div>
  </div>;
}
