import {db,list} from '@backend/db/db';
import {listOpsTasksForWorkspace} from '@backend/ops/ops-inbox';
import {hasWorkspacePermission} from '@shared/saas-shared';
import {indiaDate} from '@shared/space-shared';
import {resolveActiveWorkspace} from '@backend/auth/workspace-auth';

export type BriefingAction={
  label:string;
  href:string;
};

export type BriefingReply={
  answer:string;
  spoken:string;
  locale:'en-IN'|'hi-IN';
  workspaceId:string;
  workspaceName:string;
  actions:BriefingAction[];
  link:string;
  action:string;
};

export function isBriefingQuestion(message:string):boolean {
  return /(?:what\s+needs\s+(?:my|our)\s+attention|today'?s\s+briefing|daily\s+briefing|operations\s+briefing|aaj\s+(?:mujhe\s+)?kya\s+dekhna|kya\s+(?:kaam|attention)|pending\s+actions|kya\s+pending|आज\s+क्या)/i.test(message);
}

function detectBriefingStyle(message:string,requestedLocale:'en-IN'|'hi-IN'):'en'|'hi'|'hinglish' {
  if(/[अ-ह]/.test(message))return 'hi';
  if(/\b(?:aaj|mujhe|kya|dekhna|baaki|bhi|kaise|mera|hamara|karna|dikhaun)\b/i.test(message))return 'hinglish';
  return requestedLocale==='hi-IN'?'hinglish':'en';
}

export async function generateZeniOperationsBriefing(params:{
  current:{id:string;email:string;role:string;activeWorkspaceId?:string|null}|null;
  message:string;
  locale:'en-IN'|'hi-IN';
}):Promise<BriefingReply|null> {
  if(!params.current) {
    return {
      answer:params.locale==='hi-IN'
        ?'अपने वर्कस्पेस की जानकारी देखने के लिए कृपया पहले साइन इन करें।'
        :'Sign in to review your workspace operations briefing.',
      spoken:params.locale==='hi-IN'
        ?'अपने वर्कस्पेस की जानकारी देखने के लिए साइन इन करें।'
        :'Please sign in to review your workspace operations briefing.',
      locale:params.locale,
      workspaceId:'',
      workspaceName:'',
      actions:[{label:'Sign in',href:'/login'}],
      link:'/login',
      action:'page',
    };
  }

  const membership=await resolveActiveWorkspace(params.current);
  const workspace=membership.workspace;
  if(!hasWorkspacePermission(membership.role,'assistant:briefing')) {
    return {
      answer:`Your workspace role (${membership.role}) does not include operations briefings.`,
      spoken:`Your workspace role does not include operations briefings.`,
      locale:'en-IN',
      workspaceId:workspace.id,
      workspaceName:workspace.name,
      actions:[],
      link:'/seller',
      action:'page',
    };
  }

  const today=indiaDate();
  const in5Days=new Date(Date.now()+5*86400_000).toISOString().slice(0,10);

  const [tasks,receipts,allBookings,invoices]=await Promise.all([
    listOpsTasksForWorkspace(workspace.id,false),
    db.goodsReceipt.findMany({where:{workspaceId:workspace.id},orderBy:{createdAt:'desc'},take:20}),
    list('booking'),
    db.workspaceInvoice.findMany({where:{workspaceId:workspace.id,balanceDuePaise:{gt:0}},orderBy:{periodKey:'desc'},take:5}),
  ]);

  const wsBookings=allBookings.filter(b=>
    b.workspaceId===workspace.id&&
    b.reconciliationRequired!==true&&
    ['confirmed','active','rescheduled'].includes(String(b.status))
  );
  const expiring=wsBookings.find(b=>b.end>=today&&b.end<=in5Days);
  const discrepancyTask=tasks.find(t=>t.category==='DISCREPANCY');
  const latestPartialReceipt=receipts.find(r=>r.expectedQty>r.receivedQty||r.damagedQty>0)??receipts[0];
  const openInvoice=invoices[0];

  const style=detectBriefingStyle(params.message,params.locale);
  const parts:string[]=[];
  const actions:BriefingAction[]=[];

  if(latestPartialReceipt&&discrepancyTask) {
    const remaining=Math.max(0,latestPartialReceipt.expectedQty-latestPartialReceipt.receivedQty);
    if(style==='hinglish') {
      parts.push(
        `Aapki ${latestPartialReceipt.expectedQty}-carton delivery (${latestPartialReceipt.bookingKey}) mein ${latestPartialReceipt.receivedQty} cartons receive hue hain.${remaining>0?` Baaki ${remaining} ki delivery confirm karni hai.`:''}`
      );
    } else if(style==='hi') {
      parts.push(
        `${latestPartialReceipt.expectedQty} में से ${latestPartialReceipt.receivedQty} कार्टन प्राप्त हुए हैं (${latestPartialReceipt.bookingKey})।${remaining>0?` शेष ${remaining} की पुष्टि करनी है।`:''}`
      );
    } else {
      parts.push(
        `Your ${latestPartialReceipt.expectedQty}-carton delivery (${latestPartialReceipt.bookingKey}) received ${latestPartialReceipt.receivedQty} cartons${remaining>0?`, with ${remaining} remaining to confirm`:''}.`
      );
    }
    actions.push({label:'Review receipt',href:`/seller/warehouses?receipt=${latestPartialReceipt.id}`});
  } else if(tasks.length>0) {
    const first=tasks[0];
    parts.push(
      style==='hinglish'
        ?`${workspace.name} mein ${tasks.length} pending item(s) hain: ${first.title}.`
        :`${workspace.name} has ${tasks.length} open item(s): ${first.title}.`
    );
    actions.push({label:first.nextActionLabel.slice(0,24),href:first.nextActionHref});
  }

  if(expiring) {
    const dayName=new Intl.DateTimeFormat('en-IN',{weekday:'long',timeZone:'UTC'}).format(new Date(expiring.end+'T00:00:00Z'));
    if(style==='hinglish') {
      parts.push(`${dayName} (${expiring.end}) ko aapki storage booking ${expiring.key} bhi khatam ho rahi hai.`);
    } else if(style==='hi') {
      parts.push(`${expiring.end} को आपकी बुकिंग ${expiring.key} समाप्त हो रही है।`);
    } else {
      parts.push(`Storage booking ${expiring.key} ends on ${dayName} (${expiring.end}).`);
    }
    if(actions.length<2)actions.push({label:'Check extension',href:`/seller/warehouses?booking=${expiring.key}`});
  }

  if(openInvoice&&actions.length<2) {
    const due=(openInvoice.balanceDuePaise/100).toFixed(2);
    parts.push(
      style==='hinglish'
        ?`Statement ${openInvoice.invoiceNumber} mein ₹${due} balance due hai.`
        :`Statement ${openInvoice.invoiceNumber} has ₹${due} balance due.`
    );
    actions.push({label:'View statement',href:'/seller/billing'});
  }

  if(!parts.length) {
    const cleanText=style==='hinglish'
      ?`${workspace.name} workspace mein aaj sab clear hai — koi pending discrepancy ya expiring booking nahi hai.`
      :style==='hi'
        ?`${workspace.name} में आज कोई लंबित कार्य नहीं है।`
        :`Everything is on track in ${workspace.name} — no pending discrepancies, overdue pickups, or expiring bookings.`;
    return {
      answer:cleanText,
      spoken:cleanText,
      locale:style==='en'?'en-IN':'hi-IN',
      workspaceId:workspace.id,
      workspaceName:workspace.name,
      actions:[{label:'Open Seller Hub',href:'/seller'}],
      link:'/seller',
      action:'page',
    };
  }

  const promptSuffix=style==='hinglish'
    ?(actions[0]?.label==='Review receipt'?' Pehle receipt dikhaun?':' Pehle kaunsa open karun?')
    :style==='hi'?' क्या मैं पहले रसीद दिखाऊँ?'
      :' Would you like me to open the first item?';
  const full=parts.join(' ')+promptSuffix;
  const trimmedActions=actions.slice(0,2);

  return {
    answer:full,
    spoken:full.slice(0,600),
    locale:style==='en'?'en-IN':'hi-IN',
    workspaceId:workspace.id,
    workspaceName:workspace.name,
    actions:trimmedActions,
    link:trimmedActions[0]?.href??'/seller',
    action:'page',
  };
}
