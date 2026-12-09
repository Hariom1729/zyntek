'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {AnimatePresence,motion,useReducedMotion,type PanInfo} from 'framer-motion';
import {X} from 'lucide-react';

export function MobileSheet({
  open,
  onClose,
  title,
  children,
}:{
  open:boolean;
  onClose:()=>void;
  title:string;
  children:ReactNode;
}) {
  const reduce=useReducedMotion();
  const [mounted,setMounted]=useState(false);

  useEffect(()=>{setMounted(true);},[]);

  useEffect(()=>{
    if(!open)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[open,onClose]);

  function handleDragEnd(_event:MouseEvent|TouchEvent|PointerEvent,info:PanInfo) {
    if(info.offset.y>90||info.velocity.y>420){
      onClose();
    }
  }

  if(!mounted)return null;

  return createPortal(<AnimatePresence>
    {open&&<motion.div className="mobile-sheet-backdrop"
      initial={reduce?false:{opacity:0}}
      animate={{opacity:1}}
      exit={{opacity:0}}
      transition={{duration:reduce?0:.18}}
      onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
      <motion.section className="mobile-sheet-panel" role="dialog" aria-modal="true" aria-label={title}
        drag={reduce?false:'y'}
        dragConstraints={{top:0}}
        dragElastic={{top:0,bottom:0.35}}
        onDragEnd={handleDragEnd}
        initial={reduce?false:{y:'100%'}}
        animate={{y:0}}
        exit={reduce?{opacity:0}:{y:'100%'}}
        transition={{type:'spring',stiffness:380,damping:34}}>
        <div className="mobile-sheet-handle" aria-hidden="true"><span/></div>
        <div className="mobile-sheet-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" aria-label={'Close '+title} onClick={onClose}><X size={18}/></button>
        </div>
        <div className="mobile-sheet-body">{children}</div>
      </motion.section>
    </motion.div>}
  </AnimatePresence>,document.body);
}
