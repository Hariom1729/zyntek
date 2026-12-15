import {isAdminRole,isSellerRole} from '@shared/portal-shared';

export type CommandItemCategory='Warehouses'|'Services'|'Products'|'Portals'|'Actions';

export type CommandItem={
  id:string;
  title:string;
  subtitle?:string;
  href?:string;
  action?:'toggle-theme';
  category:CommandItemCategory;
  keywords?:string[];
  roles?:Array<'anon'|'customer'|'seller'|'admin'>;
};

export type BillingCycle='monthly'|'quarterly'|'annual';

export type BillingCycleDef={id:BillingCycle;label:string;badge?:string;months:number;discountPct:number};

export const BILLING_CYCLES:BillingCycleDef[]=[
  {id:'monthly',label:'Monthly',months:1,discountPct:0},
  {id:'quarterly',label:'Quarterly',badge:'-10%',months:3,discountPct:10},
  {id:'annual',label:'Annual',badge:'-18%',months:12,discountPct:18},
];

export function applyBillingCycleDiscount(
  monthlyInr:number,
  cycle:BillingCycle,
  cycles:readonly BillingCycleDef[]=BILLING_CYCLES,
):{
  effectiveMonthly:number;
  totalForCycle:number;
  savingsPercent:number;
  savingsInr:number;
  months:number;
} {
  const safeMonthly=Math.max(0,Math.round(Number(monthlyInr)||0));
  const list=cycles.length?cycles:BILLING_CYCLES;
  const def=list.find(c=>c.id===cycle)??list[0];
  const factor=1-def.discountPct/100;
  const effectiveMonthly=Math.round(safeMonthly*factor);
  const fullTotal=safeMonthly*def.months;
  const totalForCycle=effectiveMonthly*def.months;
  const savingsInr=Math.max(0,fullTotal-totalForCycle);
  return {
    effectiveMonthly,
    totalForCycle,
    savingsPercent:def.discountPct,
    savingsInr,
    months:def.months,
  };
}

export function isCommandItemVisibleForRole(item:CommandItem,userRole?:string):boolean {
  if(!item.roles||!item.roles.length)return true;
  if(!userRole)return item.roles.includes('anon');
  if(isAdminRole(userRole))return item.roles.includes('admin')||item.roles.includes('seller')||item.roles.includes('customer');
  if(isSellerRole(userRole))return item.roles.includes('seller');
  return item.roles.includes('customer');
}

/** Multi-token case-insensitive fuzzy filter enforcing portal role visibility. */
export function filterCommandItems(items:CommandItem[],query:string,userRole?:string):CommandItem[] {
  const visible=items.filter(item=>isCommandItemVisibleForRole(item,userRole));
  const tokens=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if(!tokens.length)return visible;
  return visible.filter(item=>{
    const haystack=[item.title,item.subtitle??'',item.category,...(item.keywords??[])].join(' ').toLowerCase();
    return tokens.every(token=>haystack.includes(token));
  });
}

export function optimisticToggleCodes(current:string[],code:string):string[] {
  return current.includes(code)?current.filter(value=>value!==code):[...current,code];
}
