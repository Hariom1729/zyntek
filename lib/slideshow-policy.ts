export const SLIDE_INTERVAL_MS=5500;

export function wrapSlide(index:number,count:number) {
  return count>0?((index%count)+count)%count:0;
}

export function canAutoAdvance({
  playing,active,visible,reducedMotion,hovered,focused,loading,count,
}:{
  playing:boolean;active:boolean;visible:boolean;reducedMotion:boolean;
  hovered:boolean;focused:boolean;loading:boolean;count:number;
}) {
  return playing&&active&&visible&&!reducedMotion&&!hovered&&!focused&&!loading&&count>1;
}
