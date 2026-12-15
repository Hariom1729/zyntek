export type ScenePreferences={
  reducedMotion:boolean;
  saveData?:boolean;
  connection?:string;
  memory?:number;
  cores?:number;
};

export function canLoadWarehouseScene(preferences:ScenePreferences) {
  const {reducedMotion,saveData,connection,memory,cores}=preferences;
  return !reducedMotion&&!saveData&&!['slow-2g','2g','3g'].includes(connection??'')
    &&(memory??8)>4&&(cores||8)>4;
}

type WebGLProbe={
  getContext:(type:'webgl2',attributes:WebGLContextAttributes)=>{
    getExtension:(name:'WEBGL_lose_context')=>Pick<WEBGL_lose_context,'loseContext'>|null;
  }|null;
};

export function canInitializeWarehouseWebGL(canvas:WebGLProbe) {
  try {
    const context=canvas.getContext('webgl2',{failIfMajorPerformanceCaveat:true,powerPreference:'low-power'});
    if(!context)return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
