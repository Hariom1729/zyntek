'use client';
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Building2,Check,ChevronDown,Plus} from 'lucide-react';
import {WORKSPACE_ROLE_LABEL,type WorkspaceRole} from '@shared/saas-shared';
import {pushToast} from './toast-provider';

type WsSummary={
  id:string;
  name:string;
  slug:string;
  role:WorkspaceRole;
  gstin?:string|null;
};

export function WorkspaceSwitcher({
  defaultName,
  onSwitched,
}:{
  defaultName?:string;
  onSwitched?:()=>void;
}) {
  const router=useRouter();
  const [open,setOpen]=useState(false);
  const [activeId,setActiveId]=useState<string>('');
  const [list,setList]=useState<WsSummary[]>([]);
  const [creating,setCreating]=useState(false);
  const [newName,setNewName]=useState('');
  const [busy,setBusy]=useState(false);

  async function load() {
    const res=await fetch('/api/saas/workspaces',{cache:'no-store'});
    if(!res.ok)return;
    const data=await res.json();
    setList(data.workspaces??[]);
    setActiveId(data.activeWorkspaceId||data.workspaces?.[0]?.id||'');
  }

  useEffect(()=>{void load();},[]);

  async function switchTo(workspaceId:string) {
    if(workspaceId===activeId||busy) {setOpen(false);return;}
    setBusy(true);
    try {
      const res=await fetch('/api/saas/workspaces/switch',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({workspaceId}),
      });
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Could not switch workspace.');
      setActiveId(workspaceId);
      setOpen(false);
      // Clear previous workspace context & Zeni assistant state immediately
      try{
        sessionStorage.removeItem('zyntekWorkspaceCache');
        window.dispatchEvent(new CustomEvent('zyntek-workspace-switched',{detail:{workspaceId,name:data.workspace?.name}}));
      }catch{}
      pushToast({title:'Workspace switched',description:`Now viewing ${data.workspace?.name??'workspace'}.`,tone:'success'});
      onSwitched?.();
      router.refresh();
    } catch(err) {
      pushToast({title:'Workspace switch failed',description:(err as Error).message,tone:'error'});
    } finally {
      setBusy(false);
    }
  }

  async function createNew(e:React.FormEvent) {
    e.preventDefault();
    if(!newName.trim()||busy)return;
    setBusy(true);
    try {
      const res=await fetch('/api/saas/workspaces',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:newName.trim()}),
      });
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'Could not create workspace.');
      setNewName('');
      setCreating(false);
      setOpen(false);
      window.dispatchEvent(new CustomEvent('zyntek-workspace-switched',{detail:{workspaceId:data.id,name:data.name}}));
      await load();
      pushToast({title:'Workspace created',description:data.name,tone:'success'});
      router.refresh();
    } catch(err) {
      pushToast({title:'Could not create workspace',description:(err as Error).message,tone:'error'});
    } finally {
      setBusy(false);
    }
  }

  const current=list.find(w=>w.id===activeId)??list[0];
  if(!list.length&&!defaultName)return null;

  return <div className="ws-switcher" style={{position:'relative'}}>
    <button type="button" className="button secondary small ws-trigger" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>
      <Building2 size={14}/>
      <span>{current?.name??defaultName??'Workspace'}</span>
      <ChevronDown size={13}/>
    </button>
    {open&&<div className="panel ws-menu" style={{position:'absolute',top:'calc(100% + 6px)',left:0,zIndex:60,minWidth:265,padding:10,display:'grid',gap:6}}>
      <small className="card-meta-inline" style={{paddingInline:6}}>Active company workspace</small>
      {list.map(ws=>(
        <button key={ws.id} type="button" className={'ws-item'+(ws.id===current?.id?' is-active':'')}
          style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'7px 8px',borderRadius:8,textAlign:'left'}}
          onClick={()=>void switchTo(ws.id)}>
          <span><strong style={{display:'block',fontSize:'.86rem'}}>{ws.name}</strong><small className="muted">{WORKSPACE_ROLE_LABEL[ws.role]??ws.role}</small></span>
          {ws.id===current?.id&&<Check size={14}/>}
        </button>
      ))}
      <hr style={{border:0,borderTop:'1px solid var(--color-border, #E5E3DD)',margin:'4px 0'}}/>
      {!creating?(
        <button type="button" className="text-link" style={{padding:'4px 6px',fontSize:'.84rem'}} onClick={()=>setCreating(true)}>
          <Plus size={14}/> New company workspace
        </button>
      ):(
        <form onSubmit={createNew} style={{display:'grid',gap:6,padding:4}}>
          <input value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Company legal name" required minLength={2}/>
          <div style={{display:'flex',gap:6}}>
            <button className="button small" type="submit" disabled={busy}>Create</button>
            <button className="button secondary small" type="button" onClick={()=>setCreating(false)}>Cancel</button>
          </div>
        </form>
      )}
    </div>}
  </div>;
}
