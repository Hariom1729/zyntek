'use client';
import {useMemo,useState} from 'react';
import Link from 'next/link';
import {motion} from 'framer-motion';
import {ArrowUpRight,CheckCircle2,Search,ShieldCheck,Store,UserCheck,Users} from 'lucide-react';
import {roleLabel,SELLER_STATUS_LABEL,STAFF_ROLES,type SellerVerificationStatus} from '@/lib/portal-shared';
import {post} from './interactive';
import {InfoTip} from './dashboard-clarity';

export type SegmentedUserRow={
  id:string;
  name:string;
  email:string;
  role:string;
  portalKind:'customer'|'seller'|'admin';
  emailVerified:boolean;
  phoneVerified:boolean;
  createdAt:string;
  businessName:string|null;
  gstin:string|null;
  verificationStatus:SellerVerificationStatus|null;
  crmCustomerId:string|null;
  bookingsCount:number;
  ordersCount:number;
};

export function AdminUsersView({
  initialUsers,
  canEditRoles,
}:{
  initialUsers:SegmentedUserRow[];
  canEditRoles:boolean;
}) {
  const [users,setUsers]=useState(initialUsers);
  const [tab,setTab]=useState<'all'|'customer'|'seller'|'admin'>('all');
  const [search,setSearch]=useState('');
  const [busyEmail,setBusyEmail]=useState('');
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');

  const counts=useMemo(()=>({
    all:users.length,
    customer:users.filter(u=>u.portalKind==='customer').length,
    seller:users.filter(u=>u.portalKind==='seller').length,
    admin:users.filter(u=>u.portalKind==='admin').length,
  }),[users]);

  const filtered=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return users.filter(u=>{
      if(tab!=='all'&&u.portalKind!==tab)return false;
      if(!q)return true;
      return [u.name,u.email,u.role,u.businessName??'',u.gstin??''].some(v=>v.toLowerCase().includes(q));
    });
  },[users,tab,search]);

  async function updateRole(email:string,nextRole:string) {
    setBusyEmail(email);setError('');setNotice('');
    try{
      await post('admin/users/role',{email,role:nextRole});
      const portalKind=nextRole==='seller'?'seller':nextRole==='customer'?'customer':'admin';
      setUsers(cur=>cur.map(u=>u.email===email?{...u,role:nextRole,portalKind}:u));
      setNotice(`Updated ${email} role to ${nextRole}.`);
    }catch(err){
      setError((err as Error).message);
    }finally{
      setBusyEmail('');
    }
  }

  return <div className="portal-grid">
    <div className="seller-ops-tabs" role="tablist" aria-label="User portal segments">
      {([['all','All Users ('+counts.all+')',Users],['customer','Customers ('+counts.customer+')',UserCheck],['seller','Sellers ('+counts.seller+')',Store],['admin','Admin & Staff ('+counts.admin+')',ShieldCheck]] as const).map(([id,label,Icon])=>{
        const active=tab===id;
        return <button key={id} type="button" role="tab" aria-selected={active} className={'glide-tab'+(active?' is-active':'')} onClick={()=>setTab(id)}>
          {active&&<motion.span layoutId="admin-users-pill" className="glide-pill" transition={{type:'spring',stiffness:420,damping:32}}/>}
          <span className="glide-label"><Icon size={15}/> {label}</span>
        </button>;
      })}
    </div>

    <div className="seller-ops-toolbar">
      <label className="ops-search"><Search size={15}/><span className="sr-only">Search users</span>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name, email, business, or GSTIN"/>
      </label>
    </div>

    {notice&&<p className="notice" role="status"><CheckCircle2 size={15}/> {notice}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}

    <div className="table-wrap panel"><table>
      <thead><tr><th>Account</th><th>Portal &amp; Role <InfoTip tipKey="admin.rbac.audit"/></th><th>Business / KYC <InfoTip tipKey="seller.kycStatus"/></th><th>Activity</th><th>Actions</th></tr></thead>
      <tbody>{filtered.map(u=><tr key={u.id}>
        <td><strong>{u.name}</strong><br/><small className="muted">{u.email}</small></td>
        <td><span className="portal-role-badge">{roleLabel(u.role)}</span></td>
        <td>
          {u.businessName?<><strong>{u.businessName}</strong><br/><small className="muted">{u.gstin||'No GSTIN'} · {u.verificationStatus?SELLER_STATUS_LABEL[u.verificationStatus]:'Unverified'}</small></>:
            <small className="muted">{u.emailVerified?'Email verified':'Standard account'}</small>}
        </td>
        <td className="tabular-cell">{u.ordersCount} orders · {u.bookingsCount} bookings</td>
        <td><div className="actions">
          {u.crmCustomerId&&<Link className="text-link" href={'/admin/customers?record='+encodeURIComponent(u.crmCustomerId)}>CRM <ArrowUpRight size={13}/></Link>}
          {canEditRoles&&u.role!=='super-admin'&&<select aria-label={`Role for ${u.email}`} value={u.role} disabled={busyEmail===u.email}
            onChange={e=>void updateRole(u.email,e.target.value)} style={{width:'auto',minWidth:150}}>
            <option value="customer">customer</option>
            <option value="seller">seller</option>
            {STAFF_ROLES.filter(r=>r!=='super-admin').map(r=><option key={r} value={r}>{r}</option>)}
          </select>}
        </div></td>
      </tr>)}</tbody>
    </table></div>
  </div>;
}
