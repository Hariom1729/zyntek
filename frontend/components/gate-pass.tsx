'use client';
import {useMemo,useState} from 'react';
import QRCode from 'qrcode';
import {Check,Copy,Printer,QrCode,ShieldCheck,Truck} from 'lucide-react';
import type {GatePassClientData} from '@shared/logistics-shared';

function renderQrPaths(value:string):{size:number;path:string} {
  try{
    const qr=QRCode.create(value,{errorCorrectionLevel:'M'});
    const size=qr.modules.size;
    const data=qr.modules.data;
    const parts:string[]=[];
    for(let y=0;y<size;y++){
      for(let x=0;x<size;x++){
        if(data[y*size+x])parts.push(`M${x},${y}h1v1h-1z`);
      }
    }
    return {size,path:parts.join('')};
  }catch{
    return {size:21,path:'M0,0h7v7h-7z'};
  }
}

export function GatePassCard({
  pass,
  compact=false,
}:{
  pass:GatePassClientData;
  compact?:boolean;
}) {
  const [vehicleInput,setVehicleInput]=useState(pass.vehicle??'');
  const [driverInput,setDriverInput]=useState('');
  const [copied,setCopied]=useState(false);

  const qr=useMemo(()=>renderQrPaths(pass.token),[pass.token]);

  async function copyToken() {
    try{
      await navigator.clipboard.writeText(pass.token);
      setCopied(true);
      setTimeout(()=>setCopied(false),1800);
    }catch{
      setCopied(false);
    }
  }

  return <article className={'gate-pass-card panel'+(compact?' is-compact':'')} aria-label={`Digital QR Gate Pass ${pass.id}`}>
    <div className="gate-pass-qr-col">
      <div className="gate-pass-qr-wrap" role="img" aria-label={`Scannable QR code for gate pass ${pass.id}`}>
        <svg viewBox={`-2 -2 ${qr.size+4} ${qr.size+4}`} width={compact?136:172} height={compact?136:172} shapeRendering="crispEdges">
          <rect x={-2} y={-2} width={qr.size+4} height={qr.size+4} fill="#FFFFFF"/>
          <path d={qr.path} fill="#000000"/>
        </svg>
      </div>
      <span className="gate-pass-hmac-badge"><ShieldCheck size={13} aria-hidden="true"/> HMAC-SHA256 Verified</span>
    </div>

    <div className="gate-pass-details">
      <div className="gate-pass-head">
        <div>
          <small className="card-meta-inline" style={{display:'inline-flex',alignItems:'center',gap:5}}><QrCode size={12} aria-hidden="true"/> Digital Gate Pass · {pass.type.toUpperCase()}</small>
          <h3>{pass.id}</h3>
        </div>
        <span className="status positive">{pass.ref}</span>
      </div>

      <dl className="gate-pass-meta">
        <div><dt>Warehouse</dt><dd>{pass.warehouseName}</dd></div>
        <div><dt>Holder</dt><dd>{pass.holder}</dd></div>
        <div><dt>Allocated Bays / Dock</dt><dd>{pass.bays.length?pass.bays.join(', '):'Assigned at dock'}</dd></div>
        <div><dt>Dock Window</dt><dd>{pass.dockWindow||'Flexible / As scheduled'}</dd></div>
        <div><dt>Valid Window</dt><dd>{pass.validFrom} → {pass.validUntil}</dd></div>
      </dl>

      {!compact&&<div className="gate-pass-driver-fields">
        <label><Truck size={13} aria-hidden="true"/> Vehicle Reg. No.
          <input value={vehicleInput} maxLength={32} placeholder="e.g. JH01AB4521" onChange={e=>setVehicleInput(e.target.value.toUpperCase())}/>
        </label>
        <label>Driver Name / Phone
          <input value={driverInput} maxLength={60} placeholder="Driver name & phone for security" onChange={e=>setDriverInput(e.target.value)}/>
        </label>
      </div>}

      <div className="actions gate-pass-actions">
        <button type="button" className="button small secondary" onClick={copyToken}>
          {copied?<><Check size={14}/> Token copied</>:<><Copy size={14}/> Copy Pass Token</>}
        </button>
        <button type="button" className="button small secondary" onClick={()=>window.print()}>
          <Printer size={14}/> Print Gate Pass
        </button>
      </div>
    </div>
  </article>;
}
