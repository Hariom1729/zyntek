import {answerWarehouse,assistantContextSchema,ownStock,ownStockQuestion,warehouseQuestion} from '@ml/server/assistant-warehouse';
import {answerZeroKeyBrain,inferFacilityFromHistory,resolveVoiceUiCommand,toSpokenText,type AssistantUiAction,type HistoryTurn} from '@ml/server/assistant-brain';
import {isOutOfScopeOrLowConfidence} from '@ml/server/assistant-ml';
import {generateZeniOperationsBriefing,isBriefingQuestion,type BriefingAction} from '@ml/server/assistant-briefing';
import {recordInvoicePayment} from '@backend/commerce/billing-engine';
import {saasGet,saasPost} from './saas-api';
import {assistantSpeech,assistantVoiceSession,openAssistantAudio,signedSpeech,verifySpeech} from '@ml/server/assistant-speech';
import {answerCatalogue,productContextSchema} from '@ml/server/assistant-catalogue';
import {answerLocale,assistantGreeting,assistantName,voiceLocales} from '@ml/analytics/assistant-language';
import {cookies} from 'next/headers';
import {enquiryChallenge} from '@backend/admin/crm-challenge';
import {warehouseGet,warehousePost} from '@backend/warehouse/warehouse-api';
import {syncMarketplaceOrders} from '@backend/warehouse/marketplace-sync';
import {failMappedPayment,nudgeSpaceHolds,remindEndingWarehouseBookings} from '@backend/warehouse/warehouse-spaces';
import {generateChecklistPdf} from '@backend/admin/checklist-pdf';
import {lookupPublicTracking,verifyPublicTrackReceiptToken} from './public-track';
import {receiptPdf} from '@backend/commerce/receipt-pdf';
import {archiveMedia,assignMedia,serveMedia,updateMediaGallery,uploadProductMedia,uploadWarehouseFloorPlan,writeMedia} from '@backend/ops/media';
import {
  exportAdminPayoutsCsv,
  getAdminPayoutsOverview,
  getSellerPayoutDashboard,
  releaseDueEscrowHolds,
  settleSellerPayouts,
  updateSellerBankDetails,
  updateSellerPayoutOverride,
} from '@backend/commerce/marketplace-payouts';
import {importMediaFromUrl,searchGoogleImages} from '@backend/ops/media-import';
import {generatePayoutStatementPdf} from '@backend/commerce/payout-statement-pdf';
import {z} from 'zod';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
import {PutObjectCommand,GetObjectCommand,S3Client} from '@aws-sdk/client-s3';
import {NextResponse} from 'next/server';
import {db,flatten,get,list,save,transaction,active,type RecordData} from '@backend/db/db';
import {getIntegrationReadiness,isCloudProduction,validateServerEnv} from '@backend/ops/env';
import {captureException,captureMessage} from '@backend/ops/error-tracking';
import {runAllMaintenanceJobs} from '@backend/ops/jobs';
import {logger,redactSensitive} from '@backend/ops/logger';
import {getClientIp} from '@backend/ops/request-ip';
import {sanitizeCsvCell} from '@shared/csv-safe';
import {blindIndex} from '@backend/db/crypto';
import {retryFailedNotificationLogs,retryNotificationLog} from '@backend/ops/notifications';
import {getRazorpayDiagnostics,testRazorpayConnection} from '@backend/commerce/razorpay-server';
import {getWhatsAppStatus,sendTestWhatsApp,updateWhatsAppSettings} from '@backend/ops/whatsapp-server';
import {
  getAuthMeSnapshot,
  handleGoogleOAuthCallback,
  sendPhoneLoginOtp,
  startGoogleOAuth,
  verifyPhoneLoginOtp,
} from '@backend/auth/dynamic-auth';
import {
  changeUserPassword,
  confirmContactOtp,
  confirmPasswordReset,
  listUserSessions,
  requestContactOtp,
  requestPasswordReset,
  revokeAllUserSessions,
  revokeUserSession,
} from '@backend/auth/auth-security';
import {
  getOwnedBookingNormalized,
  getOwnedOrderNormalized,
  getOwnedPaymentByReceiptNormalized,
  listNormalizedAuditLogs,
  listUserBookingsNormalized,
  listUserOrdersNormalized,
  listUserPaymentsNormalized,
} from '@backend/commerce/normalized-commerce';
import {isAdminRole} from '@shared/portal-shared';
import {DEFAULT_MAX_UPLOAD_BYTES,validateUploadedFileBytes} from '@backend/ops/upload-security';
import {allowed,currentSessionTokenHash,passwordPolicySchema,permit,Problem,requireAdminSession,requireCustomerSession,requireSellerSession,requireUser,sessionName,signIn,signOut,throttle,user,equal} from '@backend/auth/auth';
import {bookDockAppointment,createAsn,createDispatchRequest} from '@backend/warehouse/logistics';
import {applyForSellerAccount,createCustomerTicket,getAdminVerificationsData,getCustomerPortalData,getSellerHubData,listSegmentedUsers,listSellerProducts,reconcilePendingRecord,replyCustomerTicket,reviewSellerKyc,saveSellerProduct,submitSellerKyc,verifyCustomerContact} from '@backend/admin/portals';
import {applyRefundUpdate,assertSignature,bookingInput,cartInput,checkoutPayload,confirmPayment,openCheckout,paymentMode,quoteBooking,quoteCart,quoteToken,reconcilePayment,ref,refundPayment,verifyCheckout} from '@backend/commerce/commerce';
import {getPublicSiteConfig,getSiteConfig,saveSiteConfig} from '@backend/admin/site-config';
import {getAllCmsModulesAdmin,getCmsModuleAdmin,resetCmsModule,saveCmsModule} from '@backend/admin/cms-modules';
import {isCmsModuleKey} from '@shared/cms-modules-shared';
import {
  applyBulkPricingUpdate,
  bulkPricingRequestSchema,
  listBulkPricingBatches,
  previewBulkPricingUpdate,
  requiredPermissionForBulkScope,
  rollbackBulkPricingBatch,
} from '@backend/admin/bulk-pricing';
import {addMilestone,analytics,patchEntry,setRole,updateBooking,writeEntry} from '@backend/admin/admin';
import {createEmployee,getEmployeeById,listEmployeesDashboard,regenerateEmployeeBadge,toggleEmployeeStatus,updateEmployee} from '@backend/admin/employees';
import {generateEmployeeBadgePdf} from '@backend/admin/employee-badge-pdf';
import {exportAttendanceCsv,listAttendanceDashboard,markEmployeeAttendance,overrideAttendanceRecord,previewEmployeeAttendance} from '@backend/admin/attendance';
import {EMPLOYEE_STATUSES} from '@shared/employee-attendance-shared';
import {bulkMutateCrm,deleteCrmCustomer,getCustomerDetail,getPopupSettings,hasCompletedProfile,hasSubmittedEnquiry,listCustomersAndLeads,mutateCrmCustomer,recordCrmActivity,savePopupSettings,submitFreeAuditLead,submitGraderLead,submitPopupLead,submitSiteVisitRequest} from '@backend/admin/crm';
const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const short=z.string().trim().min(1).max(220);
const details=z.string().trim().min(3).max(3000);
const paymentId=z.string().regex(/^(pay|order)_[a-zA-Z0-9_]{4,80}$/);
const visitorId=z.uuid();
const clientAddress=(req:Request)=>getClientIp(req);
const enquiryCookie='zyntek_enquiry_visitor';
const enquiryCookieOptions={
  httpOnly:true,
  sameSite:'lax' as const,
  secure:isCloudProduction()||(process.env.APP_URL??'').startsWith('https:'),
  path:'/',
  maxAge:60*60*24*400,
};
async function requireMediaUploader() {
  const current=await requireUser();
  if(current.role==='seller'||await allowed(current.role,'media')||await allowed(current.role,'product')) {
    return current;
  }
  throw new Problem('You do not have permission to upload or search product images.',403);
}
async function enquiryVisitor() {
  const jar=await cookies();
  const stored=jar.get(enquiryCookie)?.value;
  return {
    visitor:visitorId.safeParse(stored).success?stored!:randomUUID(),
    alreadySubmitted:jar.get('zyntek_popup_submitted')?.value==='1',
  };
}
async function json(req:Request,limit=180000) {
  return JSON.parse(await rawBody(req,limit));
}
async function rawBody(req:Request,limit:number) {
  const stream=req.body?.getReader();
  if(!stream) return '';
  const chunks:Uint8Array[]=[];
  let size=0;
  for(;;) {
    const {done,value}=await stream.read();
    if(done) break;
    size+=value.length;
    if(size>limit) {await stream.cancel();throw new Problem('Request too large.',413);}
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString();
}
function origin(req:Request) {
  const expected=new URL(process.env.APP_URL??req.url);
  const actual=req.headers.get('origin');
  if(!actual)throw new Problem('Unrecognised request origin.',403);
  if(actual===expected.origin)return;
  try{
    const act=new URL(actual);
    const loop=(h:string)=>h==='localhost'||h==='127.0.0.1';
    if(loop(expected.hostname)&&loop(act.hostname)&&act.protocol===expected.protocol&&act.port===expected.port)return;
  }catch{}
  throw new Problem('Unrecognised request origin.',403);
}
function isConflictError(error:unknown) {
  const code=typeof error==='object'&&error&&'code' in error?String((error as {code?:unknown}).code):'';
  const msg=error instanceof Error?error.message:String(error??'');
  return code==='P2002'||code==='P2034'||/23P01|StorageAllocation_warehouse_position_daterange_excl|exclusion constraint|unique constraint/i.test(msg);
}
function failure(error:unknown,ctx?:{requestId?:string;method?:string;path?:string}) {
  if(error instanceof Problem) return response({error:error.message,requestId:ctx?.requestId},error.status);
  if(error instanceof z.ZodError) return response({error:error.issues.map(issue=>[issue.path.join('.'),issue.message].filter(Boolean).join(' — ')).join('. '),requestId:ctx?.requestId},422);
  if(error instanceof SyntaxError) return response({error:'Invalid request JSON.',requestId:ctx?.requestId},400);
  if(isConflictError(error)) return response({error:'This storage slot or resource was just claimed by another request. Please refresh and try again.',requestId:ctx?.requestId},409);
  void captureException(error,ctx??{});
  return response({error:'Something went wrong. Please try again.',requestId:ctx?.requestId},500);
}
async function owned(kind:string,key:string) {
  const current=await requireUser(),row=await get(kind,key);
  if(!row||row.ownerId!==current.id) throw new Problem('Record not found.',404);
  return row;
}
export async function requestAssistantCompletion({
  systemPrompt,
  history=[],
  message,
  fallback,
}: {
  systemPrompt:string;
  history?:{role:'user'|'assistant';content:string}[];
  message:string;
  fallback:string;
}):Promise<string> {
  // 1. Optional zero-cost local Ollama plug-in (strict 4s timeout)
  const ollamaBase=process.env.OLLAMA_BASE_URL?.trim().replace(/\/+$/,'');
  const ollamaModel=process.env.OLLAMA_MODEL?.trim();
  if(ollamaBase&&ollamaModel) {
    try {
      const res=await fetch(`${ollamaBase}/api/chat`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          model:ollamaModel,
          stream:false,
          messages:[
            {role:'system',content:systemPrompt},
            ...history,
            {role:'user',content:message},
          ],
        }),
        signal:AbortSignal.timeout(4000),
      });
      if(res.ok) {
        const json=(await res.json()) as {message?:{content?:string}};
        const text=json.message?.content?.trim();
        if(text)return text.slice(0,2500);
      }
    } catch { /* Fall through immediately if Ollama is offline */ }
  }

  // 2. Optional free-tier Groq OpenAI-compatible API
  const groqKey=process.env.GROQ_API_KEY?.trim();
  if(groqKey) {
    try {
      const res=await fetch('https://api.groq.com/openai/v1/chat/completions',{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:`Bearer ${groqKey}`},
        body:JSON.stringify({
          model:process.env.GROQ_MODEL?.trim()||'llama-3.1-8b-instant',
          messages:[
            {role:'system',content:systemPrompt},
            ...history,
            {role:'user',content:message},
          ],
        }),
        signal:AbortSignal.timeout(6000),
      });
      if(res.ok) {
        const text=(await res.json()).choices?.[0]?.message?.content?.trim();
        if(text)return text.slice(0,2500);
      }
    } catch { /* Fall through cleanly */ }
  }

  // 3. Optional free-tier Gemini REST API
  const geminiKey=process.env.GEMINI_API_KEY?.trim();
  if(geminiKey) {
    try {
      const model=process.env.GEMINI_MODEL?.trim()||'gemini-2.0-flash';
      const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          systemInstruction:{parts:[{text:systemPrompt}]},
          contents:[
            ...history.map(h=>({role:h.role==='assistant'?'model':'user',parts:[{text:h.content}]})),
            {role:'user',parts:[{text:message}]},
          ],
        }),
        signal:AbortSignal.timeout(6000),
      });
      if(res.ok) {
        const text=(await res.json()).candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if(text)return text.slice(0,2500);
      }
    } catch { /* Fall through cleanly */ }
  }

  // 4. Configurable OpenAI-compatible endpoint
  const llmBase=(process.env.OPENAI_BASE_URL||'https://api.openai.com/v1').replace(/\/+$/,'');
  const llmModel=process.env.OPENAI_MODEL;
  const llmKey=process.env.OPENAI_API_KEY;
  const llmTimeout=Math.min(60000,Math.max(3000,Number(process.env.OPENAI_TIMEOUT_MS)||20000));
  if(!llmModel||(!llmKey&&!process.env.OPENAI_BASE_URL))return fallback;
  try {
    const headers:Record<string,string>={'Content-Type':'application/json'};
    if(llmKey) headers.Authorization='Bearer '+llmKey;
    const ai=await fetch(llmBase+'/chat/completions',{method:'POST',headers,
      body:JSON.stringify({model:llmModel,messages:[
        {role:'system',content:systemPrompt},
        ...history,
        {role:'user',content:message},
      ]}),signal:AbortSignal.timeout(llmTimeout)});
    if(ai.ok) return (await ai.json()).choices?.[0]?.message?.content?.slice(0,2500)||fallback;
  } catch { /* Keep the default reply if the provider cannot respond. */ }
  return fallback;
}

async function chat(input:RecordData) {
  const {message,conversation,handoff,contact,facility,start,end,quantity,unit,warehouseContext,productContext,history:clientHistory,mode,audio,streamVoice,locale:preference,detectedLocale}=z.object({
    message:z.string().trim().min(1).max(3000),conversation:z.string().max(80).optional(),handoff:z.boolean().optional(),contact:z.string().max(200).optional(),
    facility:z.string().max(100).optional(),start:z.iso.date().optional(),end:z.iso.date().optional(),quantity:z.number().int().min(1).max(100000).optional(),unit:z.string().max(100).optional(),
    warehouseContext:assistantContextSchema.optional(),productContext:productContextSchema.optional(),
    history:z.array(z.object({role:z.enum(['user','assistant']),text:z.string().max(1200)})).max(12).optional(),
    mode:z.enum(['text','avatar']).optional(),audio:z.boolean().optional(),streamVoice:z.boolean().optional(),
    locale:z.enum(['auto',...voiceLocales]).optional(),detectedLocale:z.enum(voiceLocales).optional(),
  }).parse(input);
  const locale=answerLocale(message,preference,detectedLocale);
  const [current,config,rawSite,siteConfig,services,products,facilities,faqs,slots]=await Promise.all([user(),get('chatbot','settings'),get('settings','website'),getSiteConfig(),list('service'),list('product'),list('warehouse'),list('faq'),list('slot')]);
  const site:typeof rawSite=rawSite?Object.assign({...rawSite},{siteConfig}):null;
  const existing=conversation?await get('conversation',conversation):null;
  if(existing&&existing.ownerId!==(current?.id??null)) throw new Problem('Conversation not found.',404);
  if(existing&&existing.workspaceId&&existing.workspaceId!==(current?.activeWorkspaceId??null)) {
    throw new Problem('Conversation belongs to a different workspace.',403);
  }
  const mergedHistory:HistoryTurn[]=(clientHistory&&clientHistory.length>0)
    ?clientHistory
    :(existing?.messages??[]).slice(-6).flatMap((m:RecordData)=>[
      ...(m.message?[{role:'user' as const,text:String(m.message)}]:[]),
      ...(m.answer?[{role:'assistant' as const,text:String(m.answer)}]:[]),
    ]);
  // Guest sessions are local to the widget. Only signed-in history is persisted.
  let answer='',link='',ticket='',spoken:string|undefined,context=warehouseContext,breakdown:Record<string,unknown>|undefined,actions:BriefingAction[]|undefined,uiAction:AssistantUiAction|undefined;
  const lower=message.toLowerCase();
  let action='page',currentProduct=productContext;
  const inferredHistoryFacility=!facility&&!warehouseContext?.facility?inferFacilityFromHistory(mergedHistory,facilities):undefined;
  const effectiveWarehouseCtx=inferredHistoryFacility?{...(warehouseContext??{}),facility:inferredHistoryFacility.key}:(warehouseContext??{});
  const voiceUiImmediate=resolveVoiceUiCommand(message,locale,site);
  const warehouseRequest=!voiceUiImmediate&&(!!facility||warehouseQuestion(message,effectiveWarehouseCtx)||
    !!effectiveWarehouseCtx?.intent&&facilities.some(row=>active(row)&&row.title&&
      (row.title.toLowerCase().includes(lower.trim())||lower.includes(row.title.toLowerCase()))));
  const support=/^(?:contact|human|agent|expert|whatsapp)\b|\b(?:connect me with|talk to|speak to) (?:a human|an agent|the team)\b/i.test(lower);
  const privateRef=message.match(/\bZ[BO]-[A-F0-9]{16}\b/i)?.[0].toUpperCase();
  if(handoff) {
    if(!current&&!contact?.trim()) throw new Problem('Enter an email or phone number for the support team.');
    ticket=ref('ZT');
    await save(db,'ticket',ticket,{title:'Assistant handoff',description:message,contact:current?.email??contact,status:'open'},current?.id);
    answer='Your support ticket is '+ticket+'. The team can follow up using your contact details.';
  } else if(voiceUiImmediate) {
    ({answer,spoken,link='',action='page',uiAction}=voiceUiImmediate);
  } else if(isBriefingQuestion(message)) {
    const briefing=await generateZeniOperationsBriefing({current,message,locale});
    if(briefing){
      answer=briefing.answer;
      spoken=briefing.spoken;
      link=briefing.link;
      action=briefing.action;
      actions=briefing.actions;
    }
  } else if(ownStockQuestion.test(message)) {
    const reply=await ownStock(current);answer=reply.answer;link=reply.link??'';
  } else if(privateRef||/my (payment|booking|order)/i.test(message)) {
    const privateRecord=current&&privateRef?await get(privateRef.startsWith('ZB')?'booking':'order',privateRef):null;
    if(!current){answer='Sign in before asking about your private bookings, orders or payments.';link='/login';}
    else if(!privateRef){answer='What is your booking or order reference? You can find it in your account.';link='/account';}
    else if(privateRecord?.ownerId===current.id) {
      const booking=privateRecord.kind==='booking';
      answer=privateRef+' is '+privateRecord.status+'.';
      if(booking&&privateRecord.facilityName&&privateRecord.start&&privateRecord.end)
        answer+=' Storage at '+privateRecord.facilityName+' runs from '+privateRecord.start+' to '+privateRecord.end+' (end date excluded).';
      link=booking?'/account/bookings':'/account/orders';
    } else {answer='I couldn’t find that reference in your account. Check the booking or order number.';link='/account';}
  } else if(support) {
    answer='You can reach the team at '+site?.phone+' or '+site?.email+'. '+(config?.hours?'Support hours: '+config.hours+'. ':'')+'Use “Contact team” to open a ticket.';
    link='/contact';
  } else {
    const catalogue=!facility?await answerCatalogue(message,productContext,products,locale,warehouseRequest&&!productContext?.product):null;
    if(catalogue) {
      ({answer,spoken,link,action}=catalogue);
      currentProduct=catalogue.productContext??{};
    } else if(warehouseRequest) {
      const result=await answerWarehouse(message,effectiveWarehouseCtx,{facility,start,end,quantity,unit},current,facilities,slots,locale);
      ({answer,spoken,breakdown,context}=result);
      link=result.link??'';
      action=link?'booking':'page';
    } else {
      const zeroKey=await answerZeroKeyBrain({
        message,
        locale,
        history:mergedHistory,
        facilities,
        services,
        products,
        faqs,
        site,
        assistantDisplayName:assistantName(config?.name),
      });
      if(zeroKey) {
        answer=zeroKey.answer;
        spoken=zeroKey.spoken;
        link=zeroKey.link??'';
        action=zeroKey.action??'page';
        uiAction=zeroKey.uiAction;
        context={};
        currentProduct={};
      } else {
        const published=services.filter(active);
        const match=published.find(s=>lower.includes(s.title.toLowerCase()))??published.find(s=>s.title.toLowerCase().split(' ').some((word:string)=>word.length>5&&lower.includes(word)&&!['management','service','services','complete','support'].includes(word)));
        const faq=faqs.filter(active).find(f=>f.title.toLowerCase()===lower);
        if(match) {answer=match.description;link='/services/'+match.key;context={};currentProduct={};}
        else if(faq) {answer=faq.answer;link='/faq';context={};currentProduct={};}
        else if(isOutOfScopeOrLowConfidence(message)) {
          answer=locale==='hi-IN'
            ?'मैं केवल ZYNTEK के 50 पैकेजिंग उत्पादों, मार्केटप्लेस सेवाओं, क्विक-कॉमर्स और लाइव गोदाम स्टोरेज से जुड़े सवालों का सटीक जवाब दे सकती हूँ। कृपया इन्हीं विषयों में से पूछें।'
            :'I only answer verified questions about ZYNTEK’s 50 packaging supplies, marketplace & quick-commerce services, fee calculators, and 3PL warehouse storage—so I won’t guess on unrelated topics.';
          link='/services';
          context={};
          currentProduct={};
        } else {
          answer=locale==='hi-IN'?'मैं ZYNTEK के 50 उत्पादों, मार्केटप्लेस सेवाओं और गोदाम स्टोरेज के बारे में मदद कर सकती हूँ। आप क्या जानना चाहते हैं?':
            'I can help with ZYNTEK’s 50 packaging products, marketplace services, and live warehouse storage. What would you like to check?';
          link='/services';
          const llmHistory=mergedHistory.slice(-6).map(m=>({role:m.role,content:m.text}));
          answer=await requestAssistantCompletion({
            systemPrompt:'You are '+assistantName(config?.name)+', ZYNTEK’s AI assistant for products, marketplace services and warehouse storage. Speak like a knowledgeable operations executive. Answer first, give figures with units and use short natural sentences. Ask one focused follow-up or offer one practical next step. Use only the published information below. Never estimate prices, stock, rates or availability. If a detail cannot be verified, say so. Reply in '+locale+'. Tone: '+(config?.tone??'plain and helpful')+'\n'+JSON.stringify({services:published.map(({title,description})=>({title,description})),faq:faqs.filter(active).map(({title,answer})=>({title,answer})),knowledge:config?.knowledge}),
            history:llmHistory,
            message,
            fallback:answer,
          });
        }
      }
    }
  }
  const id=existing?.key??ref('ZC');
  if(current&&config?.retentionDays!==0) await save(db,'conversation',id,{workspaceId:current.activeWorkspaceId??null,messages:[...(existing?.messages??[]),{message,answer,at:new Date().toISOString()}].slice(-60)},current.id);
  const spokenText=toSpokenText(spoken??answer,650);
  const voiceRequested=mode==='avatar'&&audio&&config?.voice!==false;
  const speech=voiceRequested&&streamVoice?signedSpeech(spokenText,locale,current?.id):undefined;
  const voice=voiceRequested&&!streamVoice?await assistantSpeech(spokenText,locale):undefined;
  return {answer,link,action,actions,uiAction,conversation:current?id:undefined,ticket,context,productContext:currentProduct,breakdown,spoken:spokenText,locale,speech,voice};
}
function storage(privateFile=false) {
  const {S3_BUCKET,S3_ACCESS_KEY_ID,S3_SECRET_ACCESS_KEY,S3_PUBLIC_URL}=process.env;
  if(S3_BUCKET&&S3_ACCESS_KEY_ID&&S3_SECRET_ACCESS_KEY) return {bucket:S3_BUCKET,url:S3_PUBLIC_URL,client:new S3Client({region:process.env.S3_REGION||'auto',endpoint:process.env.S3_ENDPOINT,
    forcePathStyle:!!process.env.S3_ENDPOINT,credentials:{accessKeyId:S3_ACCESS_KEY_ID,secretAccessKey:S3_SECRET_ACCESS_KEY}})};
  const isLocal=process.env.NODE_ENV!=='production'||/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL??'');
  if(privateFile&&isLocal)return null;
  throw new Problem('Object storage is awaiting configuration.',503);
}
const docsDir=()=>process.env.ZYNTEK_DOCS_DIR||join(process.cwd(),'data','documents');
async function readDoc(objectKey:string):Promise<Uint8Array<ArrayBuffer>|ReadableStream<Uint8Array>> {
  const target=storage(true);
  if(target){
    const file=await target.client.send(new GetObjectCommand({Bucket:target.bucket,Key:objectKey}));
    if(!file.Body)throw new Problem('Document not found.',404);
    return file.Body.transformToWebStream();
  }
  const rawName=objectKey.replace(/^documents\//,'');
  if(!/^[a-z0-9-]{4,120}\.[a-z0-9]{1,8}$/i.test(rawName))throw new Problem('Document not found.',404);
  const root=resolve(docsDir()),full=resolve(root,rawName);
  if(!full.startsWith(root+sep))throw new Problem('Document not found.',404);
  return new Uint8Array(await readFile(full).catch(()=>{throw new Problem('Document not found.',404);}));
}
async function upload(req:Request,privateFile:boolean) {
  const current=privateFile?await requireUser():await permit('media');
  const mime=(req.headers.get('content-type')??'').split(';')[0].trim().toLowerCase();
  const extension:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp',...(privateFile?{'application/pdf':'pdf'}:{})};
  if(!extension[mime]||!req.body) throw new Problem('Upload a supported image or PDF.',400);
  const reader=req.body.getReader(),chunks:Uint8Array[]=[];
  let size=0;
  for(;;) {
    const {done,value}=await reader.read();
    if(done) break;
    size+=value.length;
    if(size>DEFAULT_MAX_UPLOAD_BYTES) {await reader.cancel();throw new Problem('Files must be 10 MB or smaller.',413);}
    chunks.push(value);
  }
  const bytes=Buffer.concat(chunks);
  validateUploadedFileBytes(bytes,mime,{maxBytes:DEFAULT_MAX_UPLOAD_BYTES,allowPdf:privateFile});
  const target=storage(privateFile),id=randomUUID();
  if(!privateFile&&!target?.url) throw new Problem('Public media URL is awaiting configuration.',503);
  const objectKey=(privateFile?'documents/':'media/')+id+'.'+extension[mime];
  if(target){
    await target.client.send(new PutObjectCommand({Bucket:target.bucket,Key:objectKey,Body:bytes,ContentType:mime,ContentDisposition:privateFile?'attachment':'inline'}));
  } else {
    const dir=docsDir();
    await mkdir(dir,{recursive:true,mode:0o700});
    await writeFile(join(dir,id+'.'+extension[mime]),bytes,{mode:0o600});
  }
  const fileUrl=privateFile?'/api/document/'+id:target!.url!.replace(/\/$/,'')+'/'+objectKey;
  await save(db,privateFile?'document':'media',id,{title:(req.headers.get('x-file-name')??'File').slice(0,120),url:fileUrl,objectKey,mime},current.id);
  return {url:fileUrl,key:id};
}
async function jobs(req:Request) {
  const secret=process.env.CRON_SECRET||process.env.JOB_SECRET;
  if(!secret||!equal(req.headers.get('authorization')??'','Bearer '+secret)) throw new Problem('Invalid job credentials.',401);
  const now=new Date();
  const report=await runAllMaintenanceJobs();
  const records=[...await list('booking'),...await list('order')].filter(row=>!row.mapped&&['pending','expired','failed'].includes(row.status)).slice(0,60);
  for(const row of records) {
    if(row.providerOrder&&paymentMode().ready) {
      try {await reconcilePayment(row.providerOrder);}
      catch(error) {logger.error('payment.reconciliation.failed',{reference:row.key,error});}
    }
    if(Date.parse(row.expiresAt)<=now.getTime()) await transaction(async client=>{
      const latest=await get(row.kind,row.key,client);
      if(latest?.status==='pending') await save(client,row.kind,row.key,{...latest,status:'expired'},row.ownerId);
    });
  }
  const emailConfigured=!!(process.env.RESEND_API_KEY&&process.env.EMAIL_FROM);
  const whatsAppConfigured=!!(process.env.WHATSAPP_TOKEN&&process.env.WHATSAPP_PHONE_ID&&process.env.WHATSAPP_BOOKING_TEMPLATE);
  const pending=(await list('notification')).filter(n=>emailConfigured&&(n.adminEmail||n.ownerId)&&!n.emailSentAt||whatsAppConfigured&&n.phone&&!n.whatsappSentAt)
    .toSorted((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(0,60);
  for(const note of pending) {
    const account=note.ownerId&&!note.adminEmail?await db.user.findUnique({where:{id:note.ownerId},select:{email:true}}):null;
    const update:RecordData={...note};
    const email=note.adminEmail||account?.email;
    if(email&&!note.emailSentAt&&process.env.RESEND_API_KEY&&process.env.EMAIL_FROM) {
      const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':note.key},
        body:JSON.stringify({from:process.env.EMAIL_FROM,to:email,subject:note.title,text:note.message+' Reference: '+note.reference}),signal:AbortSignal.timeout(10000)}).catch(()=>null);
      if(sent?.ok) update.emailSentAt=now.toISOString();
    }
    if(note.phone&&!note.whatsappSentAt&&process.env.WHATSAPP_TOKEN&&process.env.WHATSAPP_PHONE_ID&&process.env.WHATSAPP_BOOKING_TEMPLATE) {
      const sent=await fetch('https://graph.facebook.com/v23.0/'+process.env.WHATSAPP_PHONE_ID+'/messages',{method:'POST',headers:{Authorization:'Bearer '+process.env.WHATSAPP_TOKEN,'Content-Type':'application/json'},
        body:JSON.stringify({messaging_product:'whatsapp',to:note.phone.replace(/\D/g,''),type:'template',template:{name:process.env.WHATSAPP_BOOKING_TEMPLATE,language:{code:process.env.WHATSAPP_TEMPLATE_LANGUAGE||'en'},components:[{type:'body',parameters:[{type:'text',text:note.reference}]}]}}),signal:AbortSignal.timeout(10000)}).catch(()=>null);
      if(sent?.ok) update.whatsappSentAt=now.toISOString();
    }
    if(update.emailSentAt||update.whatsappSentAt) {
      const emailDone=!emailConfigured||!email||update.emailSentAt;
      const whatsappDone=!whatsAppConfigured||!note.phone||update.whatsappSentAt;
      await save(db,'notification',note.key,{...update,status:emailDone&&whatsappDone?'sent':'pending'},note.ownerId);
    }
  }
  return {ok:report.ok,report};
}
async function buildHealthSnapshot() {
  validateServerEnv();
  const t0=performance.now();
  let dbOk=false;
  try {
    await db.$queryRaw`SELECT 1`;
    dbOk=true;
  } catch(err) {
    void captureException(err,{probe:'healthcheck'});
  }
  const dbLatencyMs=Math.round((performance.now()-t0)*100)/100;
  const readiness=getIntegrationReadiness();
  return {
    status:dbOk?'ok':'degraded',
    timestamp:new Date().toISOString(),
    uptimeSeconds:Math.round(process.uptime()),
    nodeVersion:process.version,
    dbLatencyMs,
    integrations:{
      database:dbOk,
      ...readiness,
    },
  };
}
function withRequestId(res:Response,requestId:string) {
  try{res.headers.set('x-request-id',requestId);}catch{}
  return res;
}
export async function handle(req:Request,path:string[]) {
  const rawId=req.headers.get('x-request-id')?.trim();
  const requestId=rawId&&/^[a-zA-Z0-9._-]{1,64}$/.test(rawId)?rawId:randomUUID();
  const res=await handleInner(req,path,requestId);
  return withRequestId(res,requestId);
}
async function handleInner(req:Request,path:string[],requestId:string):Promise<Response> {
  const [action,item,key]=path;
  try {
    if(req.method==='GET') {
      if(action==='health') {
        const snapshot=await buildHealthSnapshot();
        return NextResponse.json(snapshot,{
          status:snapshot.status==='ok'?200:503,
          headers:{'Cache-Control':'no-store'},
        });
      }
      if(action==='saas')return await saasGet(req,path.slice(1));
      if(action==='public'&&item==='site-config') {
        return response(await getPublicSiteConfig());
      }
      if(action==='public'&&item==='track-receipt') {
        await throttle('public-track-pdf:'+clientAddress(req),25,600);
        const token=new URL(req.url).searchParams.get('token')??'';
        const verified=verifyPublicTrackReceiptToken(token);
        const row=await get(verified.kind,verified.key);
        if(!row||(verified.kind==='booking'&&(!row.receipt||!row.receivingAddress)))throw new Problem('Confirmation receipt not found.',404);
        const pdf=await receiptPdf(row,verified.kind==='booking'?'booking':'payment');
        return new Response(new Uint8Array(pdf),{headers:{
          'Content-Type':'application/pdf',
          'Content-Disposition':'attachment; filename="zyntek-'+verified.key.replace(/[^a-z0-9-]/gi,'')+'.pdf"',
          'Cache-Control':'private, no-store',
        }});
      }
      if(action==='warehouses'&&key==='booking-document'){
        await permit('booking');
        const booking=await get('booking',path[3]);
        const document=booking?.documentKey?await get('document',booking.documentKey):null;
        if(!booking?.mapped||booking.facility!==item||!document||document.ownerId!==booking.ownerId)throw new Problem('Document not found.',404);
        const body=await readDoc(document.objectKey);
        return new Response(body,{headers:{'Content-Type':document.mime,'Content-Disposition':'attachment','Cache-Control':'private, no-store'}});
      }
      if(action==='warehouses'){const result=await warehouseGet(req,path.slice(1));return result instanceof Response?result:response(result);}
      if(action==='crm') {
        if(item==='popup-config') {
          const [settings,current,{visitor,alreadySubmitted}]=await Promise.all([getPopupSettings(),user(),enquiryVisitor()]);
          const completedProfile=current?await hasCompletedProfile(current.id,current.email):false;
          const submitted=alreadySubmitted||completedProfile||await hasSubmittedEnquiry(visitor);
          const res=response({
            settings:{
              enabled:settings.enabled,
              delaySeconds:settings.delaySeconds,
              title:settings.title,
              description:settings.description,
              successMessage:settings.successMessage,
              enabledFields:settings.enabledFields,
              requiredFields:settings.requiredFields,
              displayPages:settings.displayPages,
            },
            submitted,
            completedProfile,
            challenge:settings.enabled&&!submitted?enquiryChallenge(visitor):undefined,
          });
          res.cookies.set(enquiryCookie,visitor,enquiryCookieOptions);
          return res;
        }
        if(item==='customers') {
          await permit('customer');
          return response(key?await getCustomerDetail(z.uuid().parse(key)):await listCustomersAndLeads());
        }
        if(item==='settings') {
          await permit('customer');
          await permit('settings');
          return response(await getPopupSettings());
        }
        throw new Problem('CRM endpoint not found.',404);
      }
      if(action==='media-file') return await serveMedia(item,key,new URL(req.url).searchParams.has('preview'));
      if(action==='account') {
        const current=await requireCustomerSession();
        if(item==='overview')return response(await getCustomerPortalData(current.id));
        if(item==='order')return response(key?await getOwnedOrderNormalized(key,current.id,false):await listUserOrdersNormalized(current.id));
        if(item==='booking')return response(key?await getOwnedBookingNormalized(key,current.id,false):await listUserBookingsNormalized(current.id));
        if(item==='payment')return response(key?await owned('payment',key):await listUserPaymentsNormalized(current.id));
        const allowed=['booking','order','payment','lead','ticket','conversation','notification','document','milestone'];
        if(!allowed.includes(item)) throw new Problem('Unknown record type.',404);
        return response(key?await owned(item,key):await list(item,db,current.id));
      }
      if(action==='auth'&&item==='me') {
        return response(await getAuthMeSnapshot());
      }
      if(action==='auth'&&item==='google') {
        if(key==='callback') return await handleGoogleOAuthCallback(req);
        return await startGoogleOAuth(req);
      }
      if(action==='auth'&&item==='sessions') {
        const current=await requireUser();
        const tokenHash=await currentSessionTokenHash();
        return response(await listUserSessions(current.id,tokenHash));
      }
      if(action==='media'&&item==='google-search') {
        const actor=await requireMediaUploader();
        await throttle('media-gsearch:'+actor.id,30,600);
        const searchParams=new URL(req.url).searchParams;
        return response(await searchGoogleImages(searchParams.get('q')??'',Number(searchParams.get('start')??1)));
      }
      if(action==='seller') {
        if(item==='payouts'&&key==='statement'&&path[3]) {
          const current=await requireUser();
          const {pdf,batchNumber,sellerUserId}=await generatePayoutStatementPdf(z.uuid().parse(path[3]));
          if(sellerUserId!==current.id&&!await allowed(current.role,'payment')) {
            throw new Problem('You do not have permission to download this settlement statement.',403);
          }
          return new Response(new Uint8Array(pdf),{
            headers:{
              'Content-Type':'application/pdf',
              'Content-Disposition':`attachment; filename="zyntek-settlement-${batchNumber.replace(/[^a-z0-9-]/gi,'')}.pdf"`,
              'Cache-Control':'private, no-store',
            },
          });
        }
        const {user:sellerUser}=await requireSellerSession();
        if(item==='payouts')return response(await getSellerPayoutDashboard(sellerUser.id));
        if(item==='products')return response(await listSellerProducts(sellerUser.id));
        const hub=await getSellerHubData(sellerUser.id);
        if(!item||item==='overview')return response(hub);
        if(item==='warehouses')return response({sellerProfile:hub.sellerProfile,bookings:hub.bookings,kpis:hub.kpis});
        if(item==='inventory')return response({sellerProfile:hub.sellerProfile,logistics:hub.logistics});
        if(item==='inbound')return response({sellerProfile:hub.sellerProfile,asns:hub.logistics.asns,docks:hub.logistics.docks,bookings:hub.bookings});
        if(item==='billing')return response({sellerProfile:hub.sellerProfile,payments:hub.payments,bookings:hub.bookings});
        throw new Problem('Unknown seller section.',404);
      }
      if(action==='download'&&['booking','payment','invoice'].includes(item)&&key) {
        const current=await requireUser();
        const admin=isAdminRole(current.role);
        const row=item==='booking'
          ?await getOwnedBookingNormalized(key,current.id,admin)
          :await getOwnedPaymentByReceiptNormalized(key,current.id,admin);
        if(!row||(item==='invoice'&&!row.invoice?.number)||(item==='booking'&&(!row.receipt||!row.receivingAddress)))throw new Problem('Confirmation not found.',404);
        const pdf=await receiptPdf(row,item==='booking'?'booking':item==='invoice'?'invoice':'payment');
        return new Response(new Uint8Array(pdf),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="zyntek-'+key.replace(/[^a-z0-9-]/gi,'')+'.pdf"','Cache-Control':'private, no-store'}});
      }
      if(action==='document'&&item) {
        const record=await owned('document',item);
        const body=await readDoc(record.objectKey);
        return new Response(body,{headers:{'Content-Type':record.mime,'Content-Disposition':'attachment','Cache-Control':'private, no-store'}});
      }
      if(action==='admin'&&item==='site-config') {
        await requireAdminSession('settings');
        return response(await getSiteConfig());
      }
      if(action==='admin'&&item==='cms-modules') {
        const actor=await requireAdminSession();
        const [canSettings,canWarehouse]=await Promise.all([
          allowed(actor.role,'settings'),
          allowed(actor.role,'warehouse'),
        ]);
        if(key) {
          if(!isCmsModuleKey(key))throw new Problem('Unknown CMS module.',404);
          const permitted=key==='dock_defaults'?(canWarehouse||canSettings):canSettings;
          if(!permitted)throw new Problem('You do not have permission to view this CMS module.',403);
          return response(await getCmsModuleAdmin(key));
        }
        if(!canSettings&&!canWarehouse)throw new Problem('You do not have permission to view CMS modules.',403);
        const all=await getAllCmsModulesAdmin();
        const visible=canSettings?all:all.filter(m=>m.key==='dock_defaults');
        return response({modules:visible});
      }
      if(action==='admin'&&item==='bulk-pricing'&&key==='batches') {
        const actor=await requireAdminSession();
        const canView=await allowed(actor.role,'settings')||await allowed(actor.role,'product')||await allowed(actor.role,'service')||await allowed(actor.role,'warehouse')||await allowed(actor.role,'audit');
        if(!canView)throw new Problem('You do not have permission to view bulk pricing batches.',403);
        return response({batches:await listBulkPricingBatches(25)});
      }
      if(action==='admin'&&item==='payouts') {
        await requireAdminSession('payment');
        const fmt=new URL(req.url).searchParams.get('format');
        if(fmt==='csv') {
          const csv=await exportAdminPayoutsCsv();
          return new Response(csv,{
            headers:{
              'Content-Type':'text/csv; charset=utf-8',
              'Content-Disposition':'attachment; filename="zyntek-seller-payouts.csv"',
              'Cache-Control':'private, no-store',
            },
          });
        }
        return response(await getAdminPayoutsOverview());
      }
      if(action==='admin'&&item==='verifications') {
        await requireAdminSession('customer');
        return response(await getAdminVerificationsData());
      }
      if(action==='admin'&&item==='users') {
        await requireAdminSession('customer');
        return response(await listSegmentedUsers());
      }
      if(action==='admin'&&item==='employees') {
        await requireAdminSession('employee');
        if(key&&path[3]==='badge-pdf') {
          const {pdf,employee}=await generateEmployeeBadgePdf(z.uuid().parse(key));
          const safeCode=employee.employeeCode.replace(/[^a-z0-9-]/gi,'');
          return new Response(new Uint8Array(pdf),{
            headers:{
              'Content-Type':'application/pdf',
              'Content-Disposition':`attachment; filename="zyntek-badge-${safeCode}.pdf"`,
              'Cache-Control':'private, no-store',
            },
          });
        }
        if(key) {
          return response(await getEmployeeById(z.uuid().parse(key)));
        }
        const query=new URL(req.url).searchParams;
        return response(await listEmployeesDashboard({
          search:query.get('q')??undefined,
          department:query.get('department')??undefined,
          warehouseId:query.get('warehouseId')??undefined,
          status:query.get('status')??undefined,
        }));
      }
      if(action==='admin'&&item==='attendance') {
        await requireAdminSession('attendance');
        const query=new URL(req.url).searchParams;
        const filters={
          workDate:query.get('date')??undefined,
          month:query.get('month')??undefined,
          warehouseId:query.get('warehouseId')??undefined,
          status:query.get('status')??undefined,
          search:query.get('q')??undefined,
        };
        if(query.get('format')==='csv') {
          const csv=await exportAttendanceCsv(filters);
          const stamp=(filters.workDate||filters.month||'daily').replace(/[^0-9-]/g,'');
          return new Response(csv,{
            headers:{
              'Content-Type':'text/csv; charset=utf-8',
              'Content-Disposition':`attachment; filename="zyntek-attendance-${stamp}.csv"`,
              'Cache-Control':'private, no-store',
            },
          });
        }
        return response(await listAttendanceDashboard(filters));
      }
      if(action==='admin'&&item==='system'&&key==='overview') {
        await requireAdminSession('notification');
        const query=new URL(req.url).searchParams;
        const channel=query.get('channel')?.trim().toUpperCase()||undefined;
        const status=query.get('status')?.trim().toUpperCase()||undefined;
        const q=query.get('q')?.trim()||undefined;
        const limit=Math.min(100,Math.max(10,Number(query.get('limit')??60)||60));

        const whereClause={
          ...(channel&&['EMAIL','WHATSAPP','SMS'].includes(channel)?{channel}:{}),
          ...(status&&['PENDING','SENT','SIMULATED_DEV','FAILED','DEAD_LETTER'].includes(status)?{status}:{}),
          ...(q?{
            OR:[
              {recipient:{contains:q,mode:'insensitive' as const}},
              {subject:{contains:q,mode:'insensitive' as const}},
              {eventType:{contains:q,mode:'insensitive' as const}},
              {idempotencyKey:{contains:q,mode:'insensitive' as const}},
            ],
          }:{}),
        };

        const [health,grouped,logs,auditRows]=await Promise.all([
          buildHealthSnapshot(),
          db.notificationLog.groupBy({by:['status'],_count:{_all:true}}),
          db.notificationLog.findMany({where:whereClause,orderBy:{createdAt:'desc'},take:limit}),
          db.entry.findMany({where:{kind:'audit'},orderBy:{createdAt:'desc'},take:120}).then(rows=>rows.map(r=>flatten(r) as RecordData).filter(r=>r.target==='system_ops').slice(0,12)),
        ]);

        const counts={total:0,pending:0,sent:0,simulatedDev:0,failed:0,deadLetter:0};
        for(const g of grouped) {
          const n=g._count._all;
          counts.total+=n;
          if(g.status==='PENDING')counts.pending+=n;
          else if(g.status==='SENT')counts.sent+=n;
          else if(g.status==='SIMULATED_DEV')counts.simulatedDev+=n;
          else if(g.status==='FAILED')counts.failed+=n;
          else if(g.status==='DEAD_LETTER')counts.deadLetter+=n;
        }

        const AUTH_SENSITIVE_EVENTS=new Set(['password_reset','email_verify_otp','phone_otp']);
        return response({
          health,
          counts,
          logs:logs.map(l=>({
            ...l,
            payload:AUTH_SENSITIVE_EVENTS.has(l.eventType)
              ?{redacted:true,eventType:l.eventType}
              :redactSensitive(l.payload),
            createdAt:l.createdAt.toISOString(),
            sentAt:l.sentAt?l.sentAt.toISOString():null,
            nextRetryAt:l.nextRetryAt?l.nextRetryAt.toISOString():null,
          })),
          recentRuns:auditRows,
        });
      }
      if(action==='admin'&&item==='razorpay'&&key==='status') {
        await requireAdminSession('payment');
        return response({diagnostics:getRazorpayDiagnostics()});
      }
      if(action==='admin'&&item==='whatsapp'&&key==='status') {
        await requireAdminSession('settings');
        return response({whatsapp:await getWhatsAppStatus()});
      }
      if(action==='admin'&&item==='audit-logs') {
        await requireAdminSession('audit');
        const query=new URL(req.url).searchParams;
        return response(await listNormalizedAuditLogs({
          page:Number(query.get('page')??1)||1,
          pageSize:Number(query.get('pageSize')??25)||25,
          action:query.get('action')??undefined,
          entityType:query.get('entityType')??undefined,
          actor:query.get('actor')??undefined,
          q:query.get('q')??undefined,
        }));
      }
      if(action==='admin'&&item==='analytics') {
        await permit('analytics');
        const query=new URL(req.url).searchParams;
        const report=await analytics(query.get('start')??undefined,query.get('end')??undefined);
        if(query.get('format')==='csv') {
          const fields=['kind','key','status','amount','createdAt'];
          return new Response([fields.join(','),...report.records.map(row=>fields.map(field=>sanitizeCsvCell(row[field])).join(','))].join('\n'),{headers:{'Content-Type':'text/csv','Content-Disposition':'attachment; filename="zyntek-report.csv"'}});
        }
        return response({...report,records:report.records.map(row=>({kind:row.kind,key:row.key,status:row.status,amount:row.amount,createdAt:row.createdAt}))});
      }
      throw new Problem('Not found.',404);
    }
    if((action==='webhook'||action==='webhooks')&&item==='razorpay') {
      const raw=await rawBody(req,250000);
      try {
        assertSignature(raw,req.headers.get('x-razorpay-signature')??'',process.env.RAZORPAY_WEBHOOK_SECRET);
      } catch(sigErr) {
        void captureException(sigErr,{webhook:'razorpay',stage:'signature',requestId});
        throw sigErr;
      }
      const event=JSON.parse(raw),payment=event.payload?.payment?.entity,refund=event.payload?.refund?.entity;
      try {
        if((event.event==='payment.captured'||event.event==='order.paid')&&payment) {
          const eventId=req.headers.get('x-razorpay-event-id')??createHash('sha256').update(raw).digest('hex');
          if(payment.notes?.type==='workspace_invoice'&&payment.notes?.invoiceId) {
            await recordInvoicePayment({
              invoiceId:String(payment.notes.invoiceId),
              providerPaymentId:String(payment.id),
              amountPaise:Number(payment.amount??0),
              method:String(payment.method??'razorpay'),
              rawEventId:eventId,
            });
          } else {
            await confirmPayment(payment,eventId);
          }
        }
        if(event.event==='payment.failed'&&payment) {
          const link=await get('provider-order',payment.order_id);
          if(link) await transaction(async client=>{
            await save(client,'payment-attempt',payment.id,{reference:link.reference,status:'failed',amount:payment.amount},link.ownerId);
            if(link.targetKind==='booking') {
              const booking=await get('booking',link.reference,client);
              if(booking&&booking.providerOrder===payment.order_id&&booking.amount===payment.amount&&payment.currency==='INR')await failMappedPayment(client,booking,'Razorpay reported that payment failed.');
            }
          });
        }
        if(['refund.processed','refund.failed','refund.created'].includes(event.event)&&refund) await applyRefundUpdate(refund);
      } catch(procErr) {
        void captureException(procErr,{webhook:'razorpay',event:event?.event,paymentId:payment?.id,requestId});
        throw procErr;
      }
      return response({ok:true});
    }
    if(action==='webhook'&&item==='marketplace') {
      const raw=await rawBody(req,250000);
      assertSignature(raw,req.headers.get('x-zyntek-webhook-signature')??'',process.env.MARKETPLACE_WEBHOOK_SECRET||process.env.RAZORPAY_WEBHOOK_SECRET);
      const payload=JSON.parse(raw) as Record<string,unknown>;
      return response(await syncMarketplaceOrders(
        {id:'webhook',email:'marketplace-webhook@zyntek.in',isStaff:true},
        {...payload,source:'webhook'},
      ));
    }
    if(action==='jobs') return response(await jobs(req));
    if(action==='internal'&&item==='cron'&&key==='run') {
      await throttle('internal-cron:'+clientAddress(req),20,60);
      const secret=process.env.CRON_SECRET?.trim()||process.env.JOB_SECRET?.trim();
      const authHeader=req.headers.get('authorization')??'';
      if(!secret||!equal(authHeader,'Bearer '+secret)) {
        throw new Problem('Unauthorized cron execution request.',401);
      }
      const report=await runAllMaintenanceJobs();
      return response(report,report.ok?200:500);
    }
    origin(req);
    await throttle('request:'+clientAddress(req),120,60);
    if(req.method==='DELETE') {
      if(action==='auth'&&item==='sessions'&&key) {
        const current=await requireUser();
        const tokenHash=await currentSessionTokenHash();
        const resData=await revokeUserSession(current.id,z.uuid().parse(key),tokenHash,{
          ipAddress:clientAddress(req),
          requestId,
        });
        const res=response(resData);
        if(resData.revokedCurrent)res.cookies.delete(sessionName);
        return res;
      }
      throw new Problem('Not found.',404);
    }
    if(action==='media'&&item==='upload') {
      const actor=await requireMediaUploader();
      await throttle('media-upload:'+clientAddress(req)+':'+actor.id,25,600);
      return response(await uploadProductMedia(req,actor),201);
    }
    if(action==='media-library'&&item!=='assign'&&item!=='archive'&&item!=='gallery') {
      await throttle('media:'+clientAddress(req),25,600);
      return response(await writeMedia(req,item),item?200:201);
    }
    if(action==='warehouses'&&key==='floor-plan'){await throttle('floor-plan:'+clientAddress(req),15,600);return response(await uploadWarehouseFloorPlan(req,item),201);}
    if(action==='upload') return response(await upload(req,item==='document'),201);
    const input=await json(req,action==='warehouses'&&key==='layout'?850000:undefined);
    if(action==='saas')return await saasPost(req,path.slice(1),input);
    if(action==='client-error') {
      await throttle('client-error:'+clientAddress(req),30,60);
      const payload=z.object({
        message:z.string().trim().min(1).max(600),
        digest:z.string().trim().max(120).optional(),
        path:z.string().trim().max(240).optional(),
        stack:z.string().max(1500).optional(),
      }).parse(input);
      void captureMessage(`Client error: ${payload.message}`,'error',{
        source:'client-error-boundary',
        digest:payload.digest,
        path:payload.path,
        stack:payload.stack,
        requestId,
      });
      return response({ok:true});
    }
    if(action==='public') {
      if(item==='track') {
        await throttle('public-track:'+clientAddress(req),15,600);
        return response(await lookupPublicTracking(input));
      }
      if(item==='site-visit') {
        await throttle('site-visit:'+clientAddress(req),10,600);
        const current=await user();
        return response(await submitSiteVisitRequest(input,{
          ip:clientAddress(req),
          userAgent:req.headers.get('user-agent')??undefined,
          userId:current?.id,
        }),201);
      }
      if(item==='grader-lead') {
        await throttle('grader-lead:'+clientAddress(req),10,600);
        const current=await user();
        return response(await submitGraderLead(input,{
          ip:clientAddress(req),
          userAgent:req.headers.get('user-agent')??undefined,
          userId:current?.id,
        }),201);
      }
      if(item==='free-audit') {
        await throttle('free-audit:'+clientAddress(req),12,600);
        const current=await user();
        const result=await submitFreeAuditLead(input,{
          ip:clientAddress(req),
          userAgent:req.headers.get('user-agent')??undefined,
          userId:current?.id,
        });
        return response(result,result.filtered?200:201);
      }
      if(item==='checklist-pdf') {
        await throttle('checklist-pdf:'+clientAddress(req),25,600);
        const pdf=await generateChecklistPdf(input);
        return new Response(new Uint8Array(pdf),{headers:{
          'Content-Type':'application/pdf',
          'Content-Disposition':'attachment; filename="zyntek-checklist.pdf"',
          'Cache-Control':'private, no-store',
        }});
      }
      throw new Problem('Unknown public endpoint.',404);
    }
    if(action==='warehouses')return response(await warehousePost(path.slice(1),input));
    if(action==='crm') {
      if(item==='popup-check') {
        await throttle('crm-check:'+clientAddress(req),40,600);
        return response({ok:true});
      }
      if(item==='popup-submit') {
        await throttle('crm-popup:'+clientAddress(req),10,600);
        const [current,{visitor}]=await Promise.all([user(),enquiryVisitor()]);
        const result=await submitPopupLead(input,{
          visitor,
          ip:clientAddress(req),
          userAgent:req.headers.get('user-agent')??undefined,
          user:current??undefined,
        });
        const res=response(result,201);
        res.cookies.set(enquiryCookie,visitor,enquiryCookieOptions);
        res.cookies.set('zyntek_popup_submitted','1',enquiryCookieOptions);
        return res;
      }
      if(item==='activity') {
        await throttle('crm-activity:'+clientAddress(req),120,60);
        const current=await user();
        await recordCrmActivity(input,current?.id,current?.email);
        return response({ok:true});
      }
      if(item==='customers'&&key) {
        const actor=await permit('customer');
        const id=z.uuid().parse(key);
        if(input?.action==='delete')return response(await deleteCrmCustomer(id,actor));
        return response(await mutateCrmCustomer(id,actor,input));
      }
      if(item==='bulk') {
        const actor=await permit('customer');
        return response(await bulkMutateCrm(actor,input));
      }
      if(item==='settings') {
        await permit('customer');
        const actor=await permit('settings');
        return response(await savePopupSettings(actor,input));
      }
      throw new Problem('CRM endpoint not found.',404);
    }
    if(action==='auth') {
      if(item==='phone'&&key==='send-otp') {
        return response(await sendPhoneLoginOtp(input,{ipAddress:clientAddress(req),requestId}));
      }
      if(item==='phone'&&key==='verify-otp') {
        return response(await verifyPhoneLoginOtp(input,{
          ipAddress:clientAddress(req),
          userAgent:req.headers.get('user-agent')??undefined,
          requestId,
        }));
      }
      if(item==='forgot-password') {
        await throttle('forgot-pwd:'+clientAddress(req),8,900);
        return response(await requestPasswordReset(input,{ipAddress:clientAddress(req),requestId}));
      }
      if(item==='reset-password') {
        await throttle('reset-pwd:'+clientAddress(req),10,900);
        return response(await confirmPasswordReset(input,{ipAddress:clientAddress(req),requestId}));
      }
      if(item==='verify'&&key==='request') {
        const current=await requireUser();
        await throttle('otp-req:ip:'+clientAddress(req),12,600);
        await throttle('otp-req:'+current.id,6,600);
        return response(await requestContactOtp(current.id,input,{ipAddress:clientAddress(req),requestId}));
      }
      if(item==='verify'&&key==='confirm') {
        const current=await requireUser();
        await throttle('otp-confirm:ip:'+clientAddress(req),25,600);
        await throttle('otp-confirm:'+current.id,15,600);
        return response(await confirmContactOtp(current.id,input,{ipAddress:clientAddress(req),requestId}));
      }
      if(item==='sessions'&&key==='revoke-all') {
        const current=await requireUser();
        const tokenHash=await currentSessionTokenHash();
        const body=z.object({includeCurrent:z.boolean().optional().default(false)}).parse(input??{});
        const result=await revokeAllUserSessions(current.id,tokenHash,body.includeCurrent,{
          ipAddress:clientAddress(req),
          requestId,
        });
        const res=response(result);
        if(result.revokedCurrent)res.cookies.delete(sessionName);
        return res;
      }
      if(item==='change-password') {
        const current=await requireUser();
        await throttle('change-pwd:'+current.id,8,900);
        const tokenHash=await currentSessionTokenHash();
        return response(await changeUserPassword(current.id,tokenHash,input,{
          ipAddress:clientAddress(req),
          requestId,
        }));
      }
      throw new Problem('Unknown authentication action.',404);
    }
    if(action==='login'||action==='register') {
      const credentials=z.object({
        email:z.email().max(180),
        password:action==='register'?passwordPolicySchema:z.string().min(1).refine(v=>Buffer.byteLength(v)<=128),
        name:short.optional(),
        accountType:z.enum(['customer','seller']).optional(),
        businessName:z.string().trim().max(160).optional(),
        gstin:z.string().trim().max(20).optional(),
        warehouseCity:z.string().trim().max(80).optional(),
      }).parse(input);
      const ip=clientAddress(req);
      const emailHash=blindIndex(credentials.email,'email')??credentials.email.toLowerCase();
      if(action==='login') {
        await throttle('login:ip:'+ip,25,900);
        await throttle('login:pair:'+ip+':'+emailHash,8,900);
      } else {
        await throttle('register:ip:'+ip,10,900);
        await throttle('register:pair:'+ip+':'+emailHash,5,900);
      }
      if(action==='register'&&!credentials.name) throw new Problem('Enter your name.');
      return response(await signIn(
        credentials.email,
        credentials.password,
        action==='register'
          ?{
            name:credentials.name!,
            accountType:credentials.accountType??'customer',
            businessName:credentials.businessName,
            gstin:credentials.gstin,
            warehouseCity:credentials.warehouseCity,
          }
          :undefined,
        {ipAddress:ip,userAgent:req.headers.get('user-agent')??undefined},
      ));
    }
    if(action==='logout') {await signOut();return response({ok:true});}
    if(action==='lead'||action==='enquiries') {
      await throttle('lead:'+clientAddress(req),12,600);
      const data=z.object({name:short,contact:short,service:short.optional(),message:details,source:z.enum(['enquiry','quote','storage']).optional()}).parse(input);
      const current=await user(),reference=ref('ZL');
      await save(db,'lead',reference,{...data,status:'new'},current?.id);
      return response({reference,ref:reference},201);
    }
    if(action==='analytics') {
      const data=z.object({type:z.enum(['page_view','service_view','product_view','product_search','availability','warehouse_quote','cart_open','chat_open','consent']),
        visitor:visitorId,session:visitorId,path:z.string().max(160),source:z.string().max(150).optional(),device:z.enum(['mobile','desktop','tablet']).optional()}).parse(input);
      if(!req.headers.get('cookie')?.includes('zyntek_analytics=1')) throw new Problem('Analytics consent is required.',403);
      const current=await user();
      await save(db,'event',randomUUID(),data,current?.id);
      return response({ok:true});
    }
    if(action==='quote'&&['booking','order'].includes(item)) {
      const result=item==='booking'?await quoteBooking(db,bookingInput.parse(input),undefined,true):await quoteCart(db,cartInput.parse(input));
      return response({...result,token:quoteToken(result)});
    }
    if(action==='checkout'&&['booking','order','verify','retry'].includes(item)) {
      const current=await requireUser();
      if(item==='verify') {
        const {order,payment,signature}=z.object({order:paymentId,payment:paymentId,signature:z.string().max(100)}).parse(input);
        return response(await verifyCheckout(current.id,order,payment,signature));
      }
      if(item==='retry') {
        const reference=short.parse(input.reference),kind=reference.startsWith('ZB-')?'booking':'order',record=await owned(kind,reference);
        if(record.status!=='pending'||!record.providerOrder||Date.parse(record.expiresAt)<=Date.now()) throw new Problem('This hold has expired. Request a new quote.');
        return response(checkoutPayload(record));
      }
      const target=item==='booking'?'booking':'order';
      const parsed=target==='booking'?bookingInput.parse(input):cartInput.parse(input);
      return response(await openCheckout(target,current.id,parsed,z.string().max(16000).parse(input.token)),201);
    }
    if(action==='profile') {
      const current=await requireUser();
      const profile=z.object({name:short,company:z.string().max(180),gst:z.string().max(20),address:z.string().max(800),phone:z.string().max(40)}).parse(input);
      await db.user.update({where:{id:current.id},data:{name:profile.name}});
      const previous=await get('profile',current.id);
      return response(await save(db,'profile',current.id,{...profile,avatarMedia:previous?.avatarMedia},current.id));
    }
    if(action==='media'&&item==='import-url') {
      const actor=await requireMediaUploader();
      await throttle('media-import:'+clientAddress(req)+':'+actor.id,20,600);
      return response(await importMediaFromUrl(actor,input),201);
    }
    if(action==='media-library'&&item==='gallery')return response(await updateMediaGallery(input));
    if(action==='media-library'&&item==='archive'&&key) return response(await archiveMedia(key));
    if(action==='media-library'&&item==='assign'&&key) {
      const data=z.object({kind:short,reference:short,slot:short.optional()}).parse(input);
      return response(await assignMedia(key,data.kind,data.reference,data.slot));
    }
    if(action==='chat'&&item==='voice-session') {
      await throttle('voice-session:'+clientAddress(req),12,300);
      if((await get('chatbot','settings'))?.voice===false)throw new Problem('Voice is disabled. Continue in Chat.',403);
      return response(await assistantVoiceSession());
    }
    if(action==='chat'&&item==='speech') {
      await throttle('voice-speech:'+clientAddress(req),55,300);
      const config=await get('chatbot','settings');
      if(config?.voice===false)throw new Problem('Voice is disabled. Continue in Chat.',403);
      const {locale,text,expires,signature,greeting}=z.object({
        locale:z.enum(voiceLocales),text:z.string().min(1).max(650).optional(),expires:z.number().int().optional(),
        signature:z.string().max(64).optional(),greeting:z.boolean().optional(),
      }).parse(input);
      const spoken=greeting?assistantGreeting(assistantName(config?.name),locale):text;
      if(!spoken)throw new Problem('This reply has no audio.');
      if(!greeting)verifySpeech(spoken,locale,expires??0,signature??'',(await user())?.id);
      const audio=await openAssistantAudio(spoken,locale,config?.voiceName,req.signal);
      return new Response(audio.body,{headers:{'Content-Type':'audio/mpeg','Cache-Control':'private, no-store'}});
    }
    if(action==='chat') {
      const chatIp=clientAddress(req);
      await throttle('chat:'+chatIp,35,300);
      await throttle('chat-burst:'+chatIp,25,15);
      return response(await chat(input));
    }
    if(action==='account') {
      const current=await requireCustomerSession();
      if(item==='apply-seller')return response(await applyForSellerAccount(current,input));
      if(item==='tickets'&&!key)return response(await createCustomerTicket(current,input),201);
      if(item==='tickets'&&key&&path[3]==='reply')return response(await replyCustomerTicket(current,key,input));
      if(item==='verify-contact')return response(await verifyCustomerContact(current,input));
      throw new Problem('Unknown customer action.',404);
    }
    if(action==='seller') {
      if(item==='payouts'&&key==='bank'){
        const {user:sellerUser}=await requireSellerSession();
        return response(await updateSellerBankDetails(sellerUser,input));
      }
      if(item==='products'){
        const {user:sellerUser}=await requireSellerSession();
        return response(await saveSellerProduct(sellerUser,input));
      }
      if(item==='kyc'){
        const {user:sellerUser}=await requireSellerSession();
        return response(await submitSellerKyc(sellerUser,input));
      }
      if(item==='asns'){
        const {user:sellerUser}=await requireSellerSession({requireVerified:true});
        return response(await createAsn(sellerUser,input),201);
      }
      if(item==='dispatches'){
        const {user:sellerUser}=await requireSellerSession({requireVerified:true});
        return response(await createDispatchRequest(sellerUser,input),201);
      }
      if(item==='docks'){
        const {user:sellerUser}=await requireSellerSession({requireVerified:true});
        return response(await bookDockAppointment(sellerUser,input),201);
      }
      throw new Problem('Unknown seller action.',404);
    }
      if(action==='admin') {
      if(item==='site-config') {
        const actor=await requireAdminSession('settings');
        const body=input&&typeof input==='object'?(input as Record<string,unknown>):{};
        const data=body.data&&typeof body.data==='object'?body.data:body;
        const partial=body.partial===true;
        const saved=await saveSiteConfig(actor,data,{partial,ipAddress:clientAddress(req),requestId});
        return response(saved);
      }
      if(item==='cms-modules'&&key) {
        if(!isCmsModuleKey(key))throw new Problem('Unknown CMS module.',404);
        const actor=await requireAdminSession();
        const permitted=key==='dock_defaults'
          ?(await allowed(actor.role,'warehouse')||await allowed(actor.role,'settings'))
          :await allowed(actor.role,'settings');
        if(!permitted)throw new Problem('You do not have permission to modify this CMS module.',403);
        if(path[3]==='reset') {
          return response(await resetCmsModule(actor,key,{ipAddress:clientAddress(req),requestId}));
        }
        const body=input&&typeof input==='object'?(input as Record<string,unknown>):{};
        const payload=body.data&&typeof body.data==='object'?body.data:body;
        return response(await saveCmsModule(actor,key,payload,{ipAddress:clientAddress(req),requestId}));
      }
      if(item==='bulk-pricing') {
        if(key==='preview') {
          const parsed=bulkPricingRequestSchema.parse(input);
          await requireAdminSession(requiredPermissionForBulkScope(parsed.scope));
          return response(await previewBulkPricingUpdate(parsed));
        }
        if(key==='apply') {
          const parsed=bulkPricingRequestSchema.parse(input);
          const actor=await requireAdminSession(requiredPermissionForBulkScope(parsed.scope));
          return response(await applyBulkPricingUpdate(actor,parsed,{ipAddress:clientAddress(req),requestId}));
        }
        if(key==='rollback') {
          const {batchId}=z.object({batchId:z.string().trim().min(4).max(60)}).parse(input);
          const actor=await requireAdminSession();
          const batchLog=await db.auditLog.findFirst({
            where:{entityType:'bulk_pricing_batch',entityId:batchId,action:'BULK_PRICE_GST_UPDATE'},
            orderBy:{createdAt:'desc'},
          });
          if(!batchLog)throw new Problem('Bulk pricing batch not found.',404);
          const scope=String((batchLog.beforeJson as Record<string,unknown>|null)?.scope??'products') as 'products'|'services'|'warehouses'|'warehouse_addons';
          const perm=requiredPermissionForBulkScope(scope);
          const canRollback=await allowed(actor.role,perm)||await allowed(actor.role,'settings');
          if(!canRollback)throw new Problem('You do not have permission to roll back this batch.',403);
          return response(await rollbackBulkPricingBatch(actor,batchId,{ipAddress:clientAddress(req),requestId}));
        }
        throw new Problem('Unknown bulk pricing action.',404);
      }
      if(item==='verifications'&&key==='seller'&&path[3]){
        const actor=await requireAdminSession('customer');
        return response(await reviewSellerKyc(actor,path[3],input));
      }
      if(item==='verifications'&&key==='reconcile'){
        const actor=await requireAdminSession('payment');
        return response(await reconcilePendingRecord(actor,input));
      }
      if(item==='employees') {
        const actor=await requireAdminSession('employee');
        if(!key)return response(await createEmployee(actor,input),201);
        const empId=z.uuid().parse(key);
        if(path[3]==='update')return response(await updateEmployee(actor,empId,input));
        if(path[3]==='status') {
          const parsed=z.object({status:z.enum(EMPLOYEE_STATUSES)}).parse(input);
          return response(await toggleEmployeeStatus(actor,empId,parsed.status));
        }
        if(path[3]==='regenerate-badge')return response(await regenerateEmployeeBadge(actor,empId));
        throw new Problem('Employee endpoint not found.',404);
      }
      if(item==='attendance') {
        const actor=await requireAdminSession('attendance');
        if(key==='preview')return response(await previewEmployeeAttendance(input));
        if(key==='commit')return response(await markEmployeeAttendance(actor,input,{requireConfirmed:true}));
        if(key==='scan') {
          if(input&&typeof input==='object'&&(input as {mode?:string;confirmed?:boolean}).mode==='preview') {
            return response(await previewEmployeeAttendance(input));
          }
          if(input&&typeof input==='object'&&(input as {confirmed?:boolean}).confirmed===false) {
            return response(await previewEmployeeAttendance(input));
          }
          return response(await markEmployeeAttendance(actor,input));
        }
        if(key&&path[3]==='override')return response(await overrideAttendanceRecord(actor,z.uuid().parse(key),input));
        throw new Problem('Attendance endpoint not found.',404);
      }
      if(item==='payouts'&&key==='settle'){
        const actor=await requireAdminSession('payment');
        return response(await settleSellerPayouts(actor,input));
      }
      if(item==='payouts'&&key==='seller-override'){
        const actor=await requireAdminSession('payment');
        return response(await updateSellerPayoutOverride(actor,input));
      }
      if(item==='payouts'&&key==='release-eligible'){
        await requireAdminSession('payment');
        return response(await releaseDueEscrowHolds());
      }
      if(item==='system'&&key==='retry-notifications'){
        const actor=await requireAdminSession('notification');
        const body=z.object({id:z.string().uuid().optional()}).parse(input??{});
        const result=body.id
          ?{retried:await retryNotificationLog(body.id,{force:true})}
          :await retryFailedNotificationLogs({force:true,limit:100});
        await save(db,'audit',ref('ZA'),{
          actor:actor.email,
          actorId:actor.id,
          action:body.id?'retry single notification':'retry failed notifications',
          target:'system_ops',
          reference:body.id??'batch',
          result,
        },actor.id);
        return response({ok:true,result});
      }
      if(item==='razorpay'&&key==='test'){
        const actor=await requireAdminSession('payment');
        const result=await testRazorpayConnection();
        await save(db,'audit',ref('ZA'),{
          actor:actor.email,
          actorId:actor.id,
          action:'test razorpay gateway connectivity',
          target:'system_ops',
          reference:'razorpay-test',
          ok:result.ok,
          mode:result.mode,
          latencyMs:result.latencyMs,
        },actor.id);
        return response(result);
      }
      if(item==='whatsapp'&&key==='settings'){
        const actor=await requireAdminSession('settings');
        const updated=await updateWhatsAppSettings(actor,input);
        await save(db,'audit',ref('ZA'),{
          actor:actor.email,
          actorId:actor.id,
          action:'update storefront whatsapp settings',
          target:'system_ops',
          reference:'whatsapp-settings',
          whatsapp:updated.whatsapp,
          whatsappEnabled:updated.whatsappEnabled,
        },actor.id);
        return response(updated);
      }
      if(item==='whatsapp'&&key==='test'){
        const actor=await requireAdminSession('notification');
        const result=await sendTestWhatsApp(actor,input);
        await save(db,'audit',ref('ZA'),{
          actor:actor.email,
          actorId:actor.id,
          action:'send admin test whatsapp',
          target:'system_ops',
          reference:result.logId??'whatsapp-test',
          ok:result.ok,
          status:result.status,
          providerMode:result.providerMode,
        },actor.id);
        return response(result);
      }
      if(item==='system'&&key==='run-jobs'){
        const actor=await requireAdminSession('notification');
        const report=await runAllMaintenanceJobs();
        await save(db,'audit',ref('ZA'),{
          actor:actor.email,
          actorId:actor.id,
          action:'run maintenance jobs manually',
          target:'system_ops',
          reference:'cron-manual',
          ok:report.ok,
          durationMs:report.durationMs,
          jobs:report.jobs,
        },actor.id);
        return response(report,report.ok?200:500);
      }
      if(item==='users'&&key==='role'){
        await requireAdminSession('team');
        await setRole(z.email().parse(input.email),short.parse(input.role));
        return response({ok:true});
      }
      if(item==='booking'&&key) return response(await updateBooking(key,input));
      if(item==='milestone'&&key) return response(await addMilestone(key,input),201);
      if(item==='payment'&&key) {
        const actor=await permit('payment'),data=z.object({amount:z.number().positive().max(10000000)}).parse(input);
        const payment=await refundPayment(key,Math.round(data.amount*100));
        await save(db,'audit',ref('ZA'),{actor:actor.email,target:'payment',action:'refund',reference:key,amount:data.amount});
        return response(payment);
      }
      if(item==='team') {await setRole(z.email().parse(input.email),short.parse(input.role));return response({ok:true});}
      if(input.patch===true) return response(await patchEntry(item,short.parse(input.key),input.data));
      return response(await writeEntry(item,short.parse(input.key),input.data,!!input.archive));
    }
    throw new Problem('Not found.',404);
  } catch(error) {return failure(error,{requestId,method:req.method,path:'/'+path.join('/')});}
}
