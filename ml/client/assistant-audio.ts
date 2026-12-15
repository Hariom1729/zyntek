export type Playback={stop:()=>void;done:Promise<void>};

export function mouthLevel(samples:Uint8Array,previous:number) {
  let power=0;
  for(const value of samples)power+=((value-128)/128)**2;
  const target=Math.min(1,Math.max(0,Math.sqrt(power/samples.length)-.016)*5.1);
  const next=previous+(target-previous)*(target>previous?.62:.43);
  return next<.014?0:next;
}

type PlaybackOptions={onPlaying:()=>void;onMouth:(value:number)=>void;signal:AbortSignal};

export function playAssistantAudio(context:AudioContext,response:Response,{onPlaying,onMouth,signal}:PlaybackOptions):Playback {
  const analyser=context.createAnalyser();
  analyser.fftSize=512;
  analyser.connect(context.destination);
  const samples=new Uint8Array(analyser.fftSize);
  let cleaned=false,frame=0,level=0;
  let source:AudioBufferSourceNode|MediaElementAudioSourceNode|undefined,element:HTMLAudioElement|undefined,objectUrl:string|undefined;
  let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  let resolveDone:()=>void,rejectDone:(error:unknown)=>void;
  const done=new Promise<void>((resolve,reject)=>{resolveDone=resolve;rejectDone=reject;});
  function animate() {
    analyser.getByteTimeDomainData(samples);
    level=mouthLevel(samples,level);
    onMouth(level);
    frame=requestAnimationFrame(animate);
  }
  function finish(error?:unknown) {
    if(cleaned)return;
    cleaned=true;
    signal.removeEventListener('abort',stop);
    cancelAnimationFrame(frame);onMouth(0);
    if(element){element.pause();element.removeAttribute('src');element.load();}
    if(source&&'stop' in source)try{source.stop();}catch{}
    source?.disconnect();analyser.disconnect();
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    if(reader)void reader.cancel().catch(()=>{});
    if(error)rejectDone(error);else resolveDone();
  }
  const stop=()=>finish();
  signal.addEventListener('abort',stop,{once:true});

  async function buffered() {
    const bytes=await response.arrayBuffer();
    if(cleaned)return;
    const decoded=await context.decodeAudioData(bytes);
    if(cleaned)return;
    const bufferSource=context.createBufferSource();
    source=bufferSource;bufferSource.buffer=decoded;bufferSource.connect(analyser);
    bufferSource.onended=()=>finish();
    bufferSource.start();onPlaying();animate();
  }

  if(signal.aborted)stop();
  else if(typeof MediaSource==='undefined'||!MediaSource.isTypeSupported('audio/mpeg')||!response.body) {
    void buffered().catch(finish);
  } else {
    const media=new MediaSource(),audio=new Audio();
    element=audio;objectUrl=URL.createObjectURL(media);
    audio.preload='auto';audio.src=objectUrl;
    source=context.createMediaElementSource(audio);source.connect(analyser);
    audio.addEventListener('playing',()=>{if(!cleaned){onPlaying();cancelAnimationFrame(frame);animate();}});
    audio.addEventListener('waiting',()=>{cancelAnimationFrame(frame);level=0;onMouth(0);});
    audio.addEventListener('ended',()=>finish(),{once:true});
    audio.addEventListener('error',()=>finish(new Error('Playback failed.')),{once:true});
    media.addEventListener('sourceopen',()=>{
      if(cleaned)return;
      const append=async()=>{
        const buffer=media.addSourceBuffer('audio/mpeg');
        buffer.mode='sequence';
        reader=response.body!.getReader();
        for(;;) {
          const part=await reader.read();
          if(cleaned)return;
          if(part.done)break;
          await new Promise<void>((resolve,reject)=>{
            const events=new AbortController();
            const complete=(error?:unknown)=>{events.abort();signal.removeEventListener('abort',aborted);if(error)reject(error);else resolve();};
            const aborted=()=>complete();
            signal.addEventListener('abort',aborted,{once:true});
            buffer.addEventListener('updateend',()=>complete(),{once:true,signal:events.signal});
            buffer.addEventListener('error',()=>complete(new Error('Audio buffer failed.')),{once:true,signal:events.signal});
            try {buffer.appendBuffer(new Uint8Array(part.value));} catch(error) {complete(error);}
          });
        }
        if(!cleaned&&media.readyState==='open')media.endOfStream();
      };
      void audio.play().catch(finish);
      void append().catch(finish);
    },{once:true});
  }
  return {stop,done};
}
