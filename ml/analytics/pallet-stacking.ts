export const STANDARD_PALLET_MM={
  length:1200,
  width:1000,
  deckHeight:150,
  defaultMaxStackHeight:1500,
} as const;

export type CartonPreset={
  id:string;
  label:string;
  lengthMm:number;
  widthMm:number;
  heightMm:number;
};

export const CARTON_PRESETS:readonly CartonPreset[]=[
  {id:'fba-master',label:'FBA Master Carton (400×300×250 mm)',lengthMm:400,widthMm:300,heightMm:250},
  {id:'parcel-medium',label:'3-Ply Parcel Box (300×220×150 mm)',lengthMm:300,widthMm:220,heightMm:150},
  {id:'parcel-large',label:'Heavy Kraft Carton (420×300×220 mm)',lengthMm:420,widthMm:300,heightMm:220},
  {id:'apparel-case',label:'Apparel Poly Case (500×400×250 mm)',lengthMm:500,widthMm:400,heightMm:250},
];

export type PalletStackInput={
  boxLengthMm:number;
  boxWidthMm:number;
  boxHeightMm:number;
  palletLengthMm?:number;
  palletWidthMm?:number;
  maxStackHeightMm?:number;
};

export type PalletStackResult={
  orientationDeg:0|90;
  cols:number;
  rows:number;
  unitsPerLayer:number;
  maxLayers:number;
  totalUnits:number;
  surfaceUtilizationPct:number;
  totalStackHeightMm:number;
  totalHeightWithPalletMm:number;
  boxFootprintMm:{length:number;width:number;height:number};
  palletMm:{length:number;width:number;deckHeight:number;maxStackHeight:number};
  fits:boolean;
};

function clampPositive(value:number,fallback:number,min=40,max=2400) {
  if(!Number.isFinite(value)||value<=0)return fallback;
  return Math.max(min,Math.min(max,Math.round(value)));
}

/**
 * Deterministic 2D layer + vertical stack packing calculator comparing 0° and 90° orientations
 * on a 1200 × 1000 mm ISO warehouse pallet up to configurable stack height.
 */
export function calculatePalletStack(input:PalletStackInput):PalletStackResult {
  const pL=clampPositive(input.palletLengthMm??STANDARD_PALLET_MM.length,STANDARD_PALLET_MM.length,600,2400);
  const pW=clampPositive(input.palletWidthMm??STANDARD_PALLET_MM.width,STANDARD_PALLET_MM.width,600,2400);
  const maxStackH=clampPositive(input.maxStackHeightMm??STANDARD_PALLET_MM.defaultMaxStackHeight,STANDARD_PALLET_MM.defaultMaxStackHeight,200,2800);

  const bL=clampPositive(input.boxLengthMm,400,50,2400);
  const bW=clampPositive(input.boxWidthMm,300,50,2400);
  const bH=clampPositive(input.boxHeightMm,250,40,2000);

  const cols0=Math.floor(pL/bL);
  const rows0=Math.floor(pW/bW);
  const perLayer0=cols0*rows0;

  const cols90=Math.floor(pL/bW);
  const rows90=Math.floor(pW/bL);
  const perLayer90=cols90*rows90;

  const use90=perLayer90>perLayer0;
  const orientationDeg:0|90=use90?90:0;
  const cols=use90?cols90:cols0;
  const rows=use90?rows90:rows0;
  const unitsPerLayer=use90?perLayer90:perLayer0;
  const placedLength=use90?bW:bL;
  const placedWidth=use90?bL:bW;

  const maxLayers=unitsPerLayer>0?Math.max(0,Math.floor(maxStackH/bH)):0;
  const totalUnits=unitsPerLayer*maxLayers;
  const usedArea=unitsPerLayer*placedLength*placedWidth;
  const surfaceUtilizationPct=Number(Math.min(100,(usedArea/(pL*pW))*100).toFixed(1));
  const totalStackHeightMm=maxLayers*bH;
  const totalHeightWithPalletMm=totalStackHeightMm+STANDARD_PALLET_MM.deckHeight;

  return {
    orientationDeg,
    cols,
    rows,
    unitsPerLayer,
    maxLayers,
    totalUnits,
    surfaceUtilizationPct,
    totalStackHeightMm,
    totalHeightWithPalletMm,
    boxFootprintMm:{length:placedLength,width:placedWidth,height:bH},
    palletMm:{
      length:pL,
      width:pW,
      deckHeight:STANDARD_PALLET_MM.deckHeight,
      maxStackHeight:maxStackH,
    },
    fits:totalUnits>0,
  };
}

export type StackedBoxInstance={
  x:number;
  y:number;
  z:number;
  layer:number;
};

/** Generates centered 3D instance offsets in meters above the pallet deck for WebGL InstancedMesh rendering. */
export function generateStackedBoxPositions(result:PalletStackResult,maxInstances=480):StackedBoxInstance[] {
  if(!result.fits)return [];
  const scale=0.001; // mm -> meters
  const bL=result.boxFootprintMm.length*scale;
  const bW=result.boxFootprintMm.width*scale;
  const bH=result.boxFootprintMm.height*scale;
  const gap=0.006;

  const totalSpanX=result.cols*bL;
  const totalSpanZ=result.rows*bW;
  const startX=-totalSpanX/2+bL/2;
  const startZ=-totalSpanZ/2+bW/2;
  const deckTopY=result.palletMm.deckHeight*scale;

  const out:StackedBoxInstance[]=[];
  for(let layer=0;layer<result.maxLayers;layer++) {
    for(let row=0;row<result.rows;row++) {
      for(let col=0;col<result.cols;col++) {
        if(out.length>=maxInstances)return out;
        out.push({
          x:Number((startX+col*bL).toFixed(4)),
          y:Number((deckTopY+bH/2+layer*(bH+gap*0.25)).toFixed(4)),
          z:Number((startZ+row*bW).toFixed(4)),
          layer,
        });
      }
    }
  }
  return out;
}

/** Extracts cm/mm carton dimensions from product spec strings such as "30 x 22 x 15 cm". */
export function parseCartonDimensionsFromSpec(spec?:string):{lengthMm:number;widthMm:number;heightMm:number}|null {
  if(!spec)return null;
  const match=spec.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(mm|cm)/i);
  if(!match)return null;
  const factor=match[4].toLowerCase()==='cm'?10:1;
  return {
    lengthMm:Math.round(Number(match[1])*factor),
    widthMm:Math.round(Number(match[2])*factor),
    heightMm:Math.round(Number(match[3])*factor),
  };
}
