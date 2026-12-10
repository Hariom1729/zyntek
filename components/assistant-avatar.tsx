'use client';

import {useEffect,useState,type RefObject} from 'react';
import {motion} from 'framer-motion';
import {useSafeReducedMotion} from './motion-primitives';
import {amplitudeToViseme,type AvatarGesture,type AvatarMood,type MouthViseme} from '@/lib/assistant-demos';

export type AssistantAvatarProps={
  mood:AvatarMood;
  gesture:AvatarGesture;
  mouthLevelRef:RefObject<number>;
  visemeRef?:RefObject<MouthViseme|null>;
  compact?:boolean;
  statusLabel?:string;
};

const gestureSpring={type:'spring',stiffness:180,damping:20} as const;

export function AssistantMiniAvatar({speaking,listening}:{speaking:boolean;listening:boolean}) {
  const reduce=useSafeReducedMotion();
  return <span className={'zeni-mini-avatar'+(speaking?' is-speaking':listening?' is-listening':'')} aria-hidden="true">
    <svg viewBox="0 0 32 32" width="24" height="24" className="zeni-mini-svg">
      <circle cx="16" cy="16" r="14" className="zeni-mini-bg"/>
      <path d="M8.5 27c1.4-4 4.2-6 7.5-6s6.1 2 7.5 6" className="zeni-suit"/>
      <circle cx="16" cy="13.2" r="6.2" className="zeni-skin"/>
      <path d="M9.8 12.6c.4-3.7 2.9-6 6.2-6s5.8 2.3 6.2 6c-1.5-1.5-3.6-2.2-6.2-2.2s-4.7.7-6.2 2.2z" className="zeni-hair"/>
      <circle cx="13.8" cy="13.4" r="1" className="zeni-eye-fill"/>
      <circle cx="18.2" cy="13.4" r="1" className="zeni-eye-fill"/>
      {speaking&&!reduce?
        <motion.ellipse cx="16" cy="16.4" rx="1.8" className="zeni-mouth-interior"
          animate={{ry:[0.6,1.8,0.8,1.5,0.6]}} transition={{duration:0.42,repeat:Infinity}}/>:
        <path d="M14 16.3q2 1.4 4 0" fill="none" strokeWidth="1.4" strokeLinecap="round" className="zeni-mouth-line"/>}
    </svg>
  </span>;
}

function VisemeMouth({viseme,energy}:{viseme:MouthViseme;energy:number}) {
  if(viseme==='closed'){
    return <path d="M91 84.5q9 5.5 18 0" fill="none" strokeWidth="2.5" strokeLinecap="round" className="zeni-mouth-line"/>;
  }
  if(viseme==='small'){
    return <g>
      <ellipse cx="100" cy="84.5" rx="6.2" ry={2.2+energy*1.5} className="zeni-mouth-interior"/>
      <path d="M93.8 84.2q6.2 2.2 12.4 0" fill="none" strokeWidth="1.6" strokeLinecap="round" className="zeni-mouth-line"/>
    </g>;
  }
  if(viseme==='round'){
    return <g>
      <ellipse cx="100" cy="85.2" rx="4.9" ry={4.8+energy*1.8} className="zeni-mouth-interior"/>
      <ellipse cx="100" cy="87.8" rx="2.8" ry="1.4" className="zeni-tongue"/>
    </g>;
  }
  if(viseme==='wide'){
    return <g>
      <ellipse cx="100" cy="85.2" rx="8.6" ry={5.4+energy*2.2} className="zeni-mouth-interior"/>
      <path d="M93.5 81.8q6.5 1.3 13 0" fill="none" strokeWidth="1.8" strokeLinecap="round" className="zeni-teeth"/>
      <ellipse cx="100" cy="88.6" rx="4.4" ry="1.8" className="zeni-tongue"/>
    </g>;
  }
  // medium default conversational open vowel
  return <g>
    <ellipse cx="100" cy="84.8" rx="7.4" ry={3.8+energy*1.6} className="zeni-mouth-interior"/>
    <path d="M94.5 82.2q5.5 1 11 0" fill="none" strokeWidth="1.5" strokeLinecap="round" className="zeni-teeth"/>
  </g>;
}

export function AssistantAvatar({mood,gesture,mouthLevelRef,visemeRef,compact=false,statusLabel}:AssistantAvatarProps) {
  const reduce=useSafeReducedMotion();
  const [viseme,setViseme]=useState<MouthViseme>('closed');
  const [energy,setEnergy]=useState(0);
  const [blinking,setBlinking]=useState(false);

  // Sample mouth visemes/amplitude at 60fps during speech for expressive 5-state lip-sync
  useEffect(()=>{
    if(mood!=='speaking'){
      setViseme('closed');
      setEnergy(0);
      return;
    }
    let raf=0;
    const started=performance.now();
    const tick=(now:number)=>{
      const raw=Math.max(0,Math.min(1,mouthLevelRef.current??0));
      const directViseme=visemeRef?.current??null;
      const phase=(now-started)/120;
      const nextViseme:MouthViseme=directViseme??(raw<0.06?'closed':amplitudeToViseme(raw,phase));
      setEnergy(prev=>Math.abs(prev-raw)>0.02?raw:prev);
      setViseme(prev=>prev===nextViseme?prev:nextViseme);
      raf=requestAnimationFrame(tick);
    };
    raf=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(raf);
  },[mood,mouthLevelRef,visemeRef]);

  // Natural randomized eye blinking every 3–5 seconds
  useEffect(()=>{
    if(reduce)return;
    let waitTimer=0;
    let reopenTimer=0;
    const schedule=()=>{
      const nextDelay=3000+Math.random()*2000;
      waitTimer=window.setTimeout(()=>{
        setBlinking(true);
        reopenTimer=window.setTimeout(()=>{
          setBlinking(false);
          schedule();
        },145);
      },nextDelay);
    };
    schedule();
    return ()=>{
      window.clearTimeout(waitTimer);
      window.clearTimeout(reopenTimer);
    };
  },[reduce]);

  const effectiveGesture:AvatarGesture=reduce?'idle':gesture;
  const speakingPulse=mood==='speaking'?Math.min(1,energy)*8:0;

  // Contextual arm transforms (upper arm + forearm)
  const leftUpper=effectiveGesture==='wave'?{rotate:10}
    :effectiveGesture==='pricing'?{rotate:[12,24,12]}
    :effectiveGesture==='explain'?{rotate:[14,22+speakingPulse*0.5,14]}
    :effectiveGesture==='warehouse'?{rotate:8}
    :{rotate:6};

  const leftForearm=effectiveGesture==='pricing'?{rotate:[18,34,18]}
    :effectiveGesture==='explain'?{rotate:[20,38+speakingPulse,20]}
    :effectiveGesture==='warehouse'?{rotate:14}
    :{rotate:10};

  const rightUpper=effectiveGesture==='wave'?{rotate:-116}
    :effectiveGesture==='warehouse'?{rotate:-56}
    :effectiveGesture==='pricing'?{rotate:[-12,-24,-12]}
    :effectiveGesture==='explain'?{rotate:[-14,-24-speakingPulse*0.5,-14]}
    :{rotate:-6};

  const rightForearm=effectiveGesture==='wave'?{rotate:[-18,18,-18]}
    :effectiveGesture==='warehouse'?{rotate:-26}
    :effectiveGesture==='pricing'?{rotate:[-18,-34,-18]}
    :effectiveGesture==='explain'?{rotate:[-20,-38-speakingPulse,-20]}
    :{rotate:-10};

  const torsoAnimate=reduce?undefined:mood==='listening'
    ?{scale:1.02,y:-1.5,rotate:0}
    :mood==='thinking'
    ?{y:[0,-1.5,0],rotate:[-0.6,0.6,-0.6]}
    :{y:[0,-2.5,0],rotate:[-0.8,0.8,-0.8]};

  const torsoTransition=reduce?undefined:mood==='listening'
    ?{type:'spring' as const,stiffness:200,damping:22}
    :mood==='thinking'
    ?{duration:2.1,repeat:Infinity,ease:'easeInOut' as const}
    :{duration:3.6,repeat:Infinity,ease:'easeInOut' as const};

  const headAnimate=reduce?undefined:mood==='listening'
    ?{rotate:3,y:1}
    :mood==='thinking'
    ?{rotate:[-2,2,-2],y:[-1.5,1,-1.5]}
    :mood==='speaking'
    ?{rotate:[-1.2,1.2,-1.2],y:[0,-1.2,0]}
    :{rotate:[0,0.8,0,-0.8,0]};

  const headTransition=reduce?undefined:mood==='listening'
    ?{type:'spring' as const,stiffness:190,damping:20}
    :mood==='thinking'
    ?{duration:1.8,repeat:Infinity,ease:'easeInOut' as const}
    :mood==='speaking'
    ?{duration:1.4,repeat:Infinity,ease:'easeInOut' as const}
    :{duration:5.2,repeat:Infinity,ease:'easeInOut' as const};

  return <div className={'zeni-avatar-stage'+(compact?' is-compact':'')} data-mood={mood} data-gesture={gesture}>
    <div className="zeni-avatar-ring-wrap">
      {!reduce&&(mood==='listening'||mood==='speaking')&&<motion.span className="zeni-avatar-pulse" aria-hidden="true"
        animate={{scale:[1,1.08+energy*0.07,1],opacity:[0.45,0.85,0.45]}}
        transition={{duration:mood==='speaking'?0.75:1.6,repeat:Infinity,ease:'easeInOut'}}/>}
      <svg viewBox="0 0 200 170" className="zeni-avatar-svg" role="img"
        aria-label={statusLabel?`Zeni avatar (${statusLabel})`:'Zeni interactive assistant avatar'}>
        {/* Soft floor ground shadow */}
        <ellipse cx="100" cy="159" rx="52" ry="7" className="zeni-shadow-oval"/>

        <motion.g style={{transformOrigin:'100px 145px'}} animate={torsoAnimate} transition={torsoTransition}>
          {/* Articulated Left Arm */}
          <motion.g style={{transformOrigin:'66px 107px'}} animate={leftUpper} transition={
            effectiveGesture==='pricing'||effectiveGesture==='explain'?{duration:0.85,repeat:Infinity,ease:'easeInOut'}:gestureSpring
          }>
            <rect x="57" y="104" width="16" height="28" rx="8" className="zeni-suit-sleeve"/>
            <motion.g style={{transformOrigin:'65px 128px'}} animate={leftForearm} transition={
              effectiveGesture==='pricing'||effectiveGesture==='explain'?{duration:0.85,repeat:Infinity,ease:'easeInOut'}:gestureSpring
            }>
              <rect x="58" y="124" width="14" height="20" rx="7" className="zeni-suit-sleeve"/>
              <circle cx="65" cy="145" r="7.2" className="zeni-skin"/>
            </motion.g>
          </motion.g>

          {/* Articulated Right Arm */}
          <motion.g style={{transformOrigin:'134px 107px'}} animate={rightUpper} transition={
            effectiveGesture==='pricing'||effectiveGesture==='explain'?{duration:0.85,repeat:Infinity,ease:'easeInOut'}:gestureSpring
          }>
            <rect x="127" y="104" width="16" height="28" rx="8" className="zeni-suit-sleeve"/>
            <motion.g style={{transformOrigin:'135px 128px'}} animate={rightForearm} transition={
              effectiveGesture==='wave'?{duration:0.46,repeat:Infinity,ease:'easeInOut'}:
              effectiveGesture==='pricing'||effectiveGesture==='explain'?{duration:0.85,repeat:Infinity,ease:'easeInOut'}:gestureSpring
            }>
              <rect x="128" y="124" width="14" height="20" rx="7" className="zeni-suit-sleeve"/>
              <circle cx="135" cy="145" r="7.2" className="zeni-skin"/>
            </motion.g>
          </motion.g>

          {/* Torso / Blazer & Shirt */}
          <path d="M62 114c0-10 10-16 38-16s38 6 38 16v38c0 4-3 7-7 7H69c-4 0-7-3-7-7v-38z" className="zeni-suit"/>
          <path d="M86 98l14 23 14-23z" className="zeni-shirt"/>
          <path d="M84 99l16 25 16-25" fill="none" strokeWidth="2.5" strokeLinejoin="round" className="zeni-lapel"/>
          {/* Subtle ZYNTEK lapel badge */}
          <path d="M116 119l7 3.5-7 3.5-7-3.5 7-3.5z" className="zeni-emblem-fill"/>

          {/* Neck */}
          <rect x="92" y="88" width="16" height="14" rx="6" className="zeni-skin-shadow"/>

          {/* Head Group */}
          <motion.g style={{transformOrigin:'100px 88px'}} animate={headAnimate} transition={headTransition}>
            {/* Ears & Compact Wireless Headset */}
            <circle cx="67" cy="64" r="6.8" className="zeni-skin-shadow"/>
            <circle cx="133" cy="64" r="6.8" className="zeni-skin-shadow"/>
            <path d="M66 60c0-20 15-34 34-34s34 14 34 34" fill="none" strokeWidth="3" className="zeni-headset-band"/>
            <rect x="61.5" y="55" width="7" height="15" rx="3.5" className="zeni-headset-cup"/>
            <rect x="131.5" y="55" width="7" height="15" rx="3.5" className="zeni-headset-cup"/>
            <path d="M65 67q8 17 24 18" fill="none" strokeWidth="2.2" strokeLinecap="round" className="zeni-headset-mic"/>

            {/* Face */}
            <rect x="69" y="29" width="62" height="68" rx="31" className="zeni-skin"/>
            {/* Hair */}
            <path d="M68 58c1-19 14-31 32-31s31 12 32 31c-6-9-16-14-32-14s-26 5-32 14z" className="zeni-hair"/>

            {/* Expressive Eyebrows */}
            <path d={mood==='thinking'?'M80 48q5-4 10-1':'M80 49q5-2.5 10 0'} fill="none" strokeWidth="2.2" strokeLinecap="round" className="zeni-brow-line"/>
            <path d={mood==='thinking'?'M110 47q5-3 10 1':'M110 49q5-2.5 10 0'} fill="none" strokeWidth="2.2" strokeLinecap="round" className="zeni-brow-line"/>

            {/* Eyes with natural blinking and subtle thinking glance */}
            <g transform={mood==='thinking'?'translate(0,-1.5)':undefined}>
              {blinking?<>
                <path d="M80 60q5 2.5 10 0" fill="none" strokeWidth="2.2" strokeLinecap="round" className="zeni-eye-stroke"/>
                <path d="M110 60q5 2.5 10 0" fill="none" strokeWidth="2.2" strokeLinecap="round" className="zeni-eye-stroke"/>
              </>:<>
                <ellipse cx="85" cy="59.5" rx="4.4" ry="5" className="zeni-eye-fill"/>
                <ellipse cx="115" cy="59.5" rx="4.4" ry="5" className="zeni-eye-fill"/>
                <circle cx="86.5" cy="57.8" r="1.4" className="zeni-eye-glint"/>
                <circle cx="116.5" cy="57.8" r="1.4" className="zeni-eye-glint"/>
              </>}
            </g>

            {/* Subtle Blush & Nose */}
            <ellipse cx="78" cy="70" rx="5.2" ry="2.6" className="zeni-cheek-tint"/>
            <ellipse cx="122" cy="70" rx="5.2" ry="2.6" className="zeni-cheek-tint"/>
            <path d="M99 65q2 5 0 7" fill="none" strokeWidth="2" strokeLinecap="round" className="zeni-nose-line"/>

            {/* 5-State Audio-Driven Viseme Mouth */}
            <VisemeMouth viseme={viseme} energy={energy}/>
          </motion.g>
        </motion.g>
      </svg>
    </div>
  </div>;
}
