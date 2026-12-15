/**
 * Zero-API-Key Bilingual Assistant Brain + Safe Voice UI Actions + Multi-Turn Context Resolver.
 * Grounded strictly on live PostgreSQL data (WarehouseLayout, StoragePosition, Entry services/products/FAQs).
 */
import {active,db,type Row} from '@backend/db/db';
import {currentRate} from '@backend/commerce/commerce';
import {buildGeneralWhatsAppMessage,buildWhatsAppUrl} from '@shared/whatsapp-shared';
import type {VoiceLocale} from '@ml/analytics/assistant-language';
import {predictTrainedIntent} from './assistant-ml';

export type AssistantUiAction=
  | {type:'NAVIGATE';path:string;label?:string}
  | {type:'TOGGLE_THEME';theme:'light'|'dark'}
  | {type:'OPEN_WHATSAPP';url:string};

export type HistoryTurn={role:'user'|'assistant';text:string};

export const ALLOWED_VOICE_NAV_PATHS=new Set<string>([
  '/warehouse-booking',
  '/warehouses',
  '/products',
  '/services',
  '/track',
  '/contact',
  '/account',
  '/seller',
  '/faq',
  '/about',
  '/cart',
  '/checkout',
]);

export function sanitizeUiAction(candidate:AssistantUiAction|null|undefined):AssistantUiAction|undefined {
  if(!candidate)return undefined;
  if(candidate.type==='NAVIGATE') {
    const cleanPath=candidate.path.split('?')[0].split('#')[0];
    if(!ALLOWED_VOICE_NAV_PATHS.has(cleanPath))return undefined;
    return {type:'NAVIGATE',path:cleanPath,label:candidate.label};
  }
  if(candidate.type==='TOGGLE_THEME') {
    if(candidate.theme!=='light'&&candidate.theme!=='dark')return undefined;
    return candidate;
  }
  if(candidate.type==='OPEN_WHATSAPP') {
    if(!/^https:\/\/wa\.me\/\d{8,15}(\?text=.*)?$/i.test(candidate.url))return undefined;
    return candidate;
  }
  return undefined;
}

/**
 * Strips markdown bullets, asterisks, raw URLs, and code ticks so replies sound crisp when read aloud.
 */
export function toSpokenText(raw:string,maxLen=620):string {
  return raw
    .replace(/```[\s\S]*?```/g,' ')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g,'$1')
    .replace(/https?:\/\/\S+/g,'')
    .replace(/[*_`#>]+/g,'')
    .replace(/\n+/g,' ')
    .replace(/\s+/g,' ')
    .trim()
    .slice(0,maxLen);
}

/**
 * Resolves explicit voice UI commands (navigation, theme toggle, WhatsApp launch).
 */
export function resolveVoiceUiCommand(
  message:string,
  locale:VoiceLocale,
  site:Row|null,
):{answer:string;spoken:string;link?:string;action?:string;uiAction:AssistantUiAction}|null {
  const lower=message.trim().toLowerCase();
  const hi=locale==='hi-IN';

  // Theme toggles
  if(/\b(dark\s*mode|night\s*mode|black\s*theme|डार्क\s*मोड)\b/i.test(lower)&&/\b(switch|turn|enable|set|on|use|change|karo|लगाओ|चालू)\b/i.test(lower)) {
    const text=hi?'ठीक है, मैंने डार्क मोड चालू कर दिया है।':'Done! I have switched the site to Dark Mode.';
    return {answer:text,spoken:text,uiAction:{type:'TOGGLE_THEME',theme:'dark'}};
  }
  if(/\b(light\s*mode|day\s*mode|white\s*theme|लाइट\s*मोड)\b/i.test(lower)&&/\b(switch|turn|enable|set|on|use|change|karo|लगाओ|चालू)\b/i.test(lower)) {
    const text=hi?'ठीक है, मैंने लाइट मोड चालू कर दिया है।':'Done! I have switched the site to Light Mode.';
    return {answer:text,spoken:text,uiAction:{type:'TOGGLE_THEME',theme:'light'}};
  }

  // WhatsApp direct launch
  if(/\b(open|launch|chat\s+on|message\s+on|start)\s+whatsapp\b|whatsapp\s+(kholo|open\s+karo|खोलो)/i.test(lower)) {
    if(site?.whatsappEnabled!==false&&site?.whatsapp) {
      const url=buildWhatsAppUrl(String(site.whatsapp),buildGeneralWhatsAppMessage());
      if(url) {
        const text=hi?'मैं आपकी व्हाट्सएप सपोर्ट चैट खोल रही हूँ।':'Opening ZYNTEK WhatsApp support for you now.';
        return {answer:text,spoken:text,link:'/contact',action:'page',uiAction:{type:'OPEN_WHATSAPP',url}};
      }
    }
  }

  // Explicit navigation commands ("open ...", "go to ...", "take me to ...", "... kholo / dikhao")
  const wantsNav=/\b(open|go\s+to|take\s+me\s+to|navigate\s+to|show\s+me|visit)\b|\b(kholo|dikhao|le\s+chalo|खोलो|दिखाओ)\b/i.test(lower);
  if(!wantsNav)return null;

  const navTargets:[RegExp,string,string,string][]=[
    [/\b(warehouse\s+booking|book\s+(a\s+)?slot|book\s+storage|booking\s+page|बुक\s+करना)\b/i,'/warehouse-booking','Opening warehouse space booking now.','मैं गोदाम बुकिंग पेज खोल रही हूँ।'],
    [/\b(warehouses|warehouse\s+list|facilities|godam|गोदाम)\b/i,'/warehouses','Opening our warehouse facilities directory.','मैं हमारे गोदामों की सूची खोल रही हूँ।'],
    [/\b(products?|catalog(?:ue)?|packaging\s+supplies|प्रोडक्ट्स?)\b/i,'/products','Opening the ZYNTEK product catalogue with all 50 supplies.','मैं ZYNTEK का प्रोडक्ट कैटलॉग खोल रही हूँ।'],
    [/\b(services?|marketplace\s+management|सेवाएं)\b/i,'/services','Opening ZYNTEK marketplace and fulfillment services.','मैं ZYNTEK की सेवाओं का पेज खोल रही हूँ।'],
    [/\b(track|tracking|track\s+order|track\s+booking|ट्रैक)\b/i,'/track','Opening the live order and booking tracker.','मैं लाइव ऑर्डर और बुकिंग ट्रैकर खोल रही हूँ।'],
    [/\b(seller\s+hub|seller\s+portal|seller\s+dashboard|सेलर)\b/i,'/seller','Opening the Seller Hub dashboard.','मैं सेलर हब डैशबोर्ड खोल रही हूँ।'],
    [/\b(my\s+account|customer\s+portal|account\s+page|अकाउंट)\b/i,'/account','Opening your account portal.','मैं आपका अकाउंट पोर्टल खोल रही हूँ।'],
    [/\b(cart|shopping\s+bag|कार्ट)\b/i,'/cart','Opening your shopping cart.','मैं आपका शॉपिंग कार्ट खोल रही हूँ।'],
    [/\b(checkout|pay\s+now|चेकआउट)\b/i,'/checkout','Opening checkout for you now.','मैं चेकआउट पेज खोल रही हूँ।'],
    [/\b(contact|support\s+page|संपर्क)\b/i,'/contact','Opening the contact and support page.','मैं संपर्क और सहायता पेज खोल रही हूँ।'],
    [/\b(faq|questions|सवाल)\b/i,'/faq','Opening frequently asked questions.','मैं अक्सर पूछे जाने वाले सवाल खोल रही हूँ।'],
  ];

  for(const [pattern,path,enMsg,hiMsg] of navTargets) {
    if(pattern.test(lower)) {
      const text=hi?hiMsg:enMsg;
      const safe=sanitizeUiAction({type:'NAVIGATE',path});
      if(safe)return {answer:text,spoken:text,link:path,action:'page',uiAction:safe};
    }
  }
  return null;
}

/**
 * Extracts a city or facility name mentioned in recent conversation turns for multi-turn follow-ups.
 */
export function inferFacilityFromHistory(
  history:readonly HistoryTurn[],
  facilities:Row[],
):Row|undefined {
  const activeFacilities=facilities.filter(f=>active(f)&&f.open);
  if(!activeFacilities.length)return undefined;
  const combined=history.slice(-6).map(h=>h.text.toLowerCase()).reverse();
  for(const text of combined) {
    for(const fac of activeFacilities) {
      const title=String(fac.title??'').toLowerCase();
      const addr=String(fac.address??'').toLowerCase();
      const key=String(fac.key??'').toLowerCase();
      const tokens=new Set([
        ...title.split(/\W+/).filter(w=>w.length>=4&&!['warehouse','storage','layout','preview','facility','fulfillment','centre','center','zyntek'].includes(w)),
        ...addr.split(/\W+/).filter(w=>w.length>=4&&!['plot','area','road','india','industrial','lane'].includes(w)),
        key,
      ]);
      for(const tok of tokens) {
        if(text.includes(tok))return fac;
      }
    }
  }
  return undefined;
}

const CITY_NAMES=['ranchi','bangalore','bengaluru','mumbai','delhi','ncr','gurugram','hyderabad','kolkata','pune','chennai','jaipur','ahmedabad'];

export function inferCityMention(text:string,history:readonly HistoryTurn[]=[]):string|undefined {
  const all=[text,...history.slice(-6).map(h=>h.text).reverse()];
  for(const line of all) {
    const lower=line.toLowerCase();
    const hit=CITY_NAMES.find(c=>new RegExp(`\\b${c}\\b`,'i').test(lower));
    if(hit)return hit==='bengaluru'?'Bangalore':hit.charAt(0).toUpperCase()+hit.slice(1);
  }
  return undefined;
}

/**
 * Smart zero-API-key bilingual intent engine grounded in live PostgreSQL data.
 */
export async function answerZeroKeyBrain(params:{
  message:string;
  locale:VoiceLocale;
  history:readonly HistoryTurn[];
  facilities:Row[];
  services:Row[];
  products:Row[];
  faqs:Row[];
  site:Row|null;
  assistantDisplayName:string;
}):Promise<{answer:string;spoken:string;link?:string;action?:string;uiAction?:AssistantUiAction}|null> {
  const {message,locale,history,facilities,services,products,faqs,site,assistantDisplayName}=params;
  const lower=message.trim().toLowerCase();
  const hi=locale==='hi-IN';

  // 1. Safe Voice UI Actions first
  const uiCmd=resolveVoiceUiCommand(message,locale,site);
  if(uiCmd)return uiCmd;

  // 2. Bilingual Greetings & Small Talk
  if(/^(?:hi|hello|hey|good\s+(?:morning|afternoon|evening)|namaste|namaskar|hlo|helo|नमस्ते|नमस्कार|हेलो)[\s!.,?]*$/i.test(lower)) {
    const text=hi
      ?`नमस्ते! मैं ${assistantDisplayName} हूँ, ZYNTEK की वॉयस असिस्टेंट। आप मुझसे गोदाम स्टोरेज, रेट्स, 50 पैकेजिंग प्रोडक्ट्स या मार्केटप्लेस सेवाओं के बारे में पूछ सकते हैं।`
      :`Hello! I’m ${assistantDisplayName} from ZYNTEK. Ask me about live warehouse slots, pricing and GST, our 50 packaging supplies, or Amazon and Flipkart account management.`;
    return {answer:text,spoken:text};
  }
  if(/^(?:thanks|thank\s*you|thx|shukriya|dhanyawad|धन्यवाद|शुक्रिया)[\s!.,?]*$/i.test(lower)) {
    const text=hi
      ?'आपका स्वागत है! अगर आपको गोदाम बुकिंग या किसी प्रोडक्ट में और मदद चाहिए तो बताइए।'
      :'You’re welcome! Let me know anytime if you need warehouse slots, pricing, or order help.';
    return {answer:text,spoken:text};
  }
  if(/\b(what\s+can\s+you\s+do|help\s+me|capabilities|kya\s+kar\s+sakt|आप\s+क्या\s+कर)\b/i.test(lower)) {
    const text=hi
      ?'मैं लाइव गोदाम खाली जगह और रेट चेक कर सकती हूँ, 50 पैकेजिंग प्रोडक्ट्स की कीमत बता सकती हूँ, ऑर्डर ट्रैक करवा सकती हूँ, और आपके कहने पर पेज या डार्क मोड खोल सकती हूँ।'
      :'I can check live warehouse availability and rates, search our 50 packaging and hardware products, guide you to track orders or book slots, and even open pages or switch Dark Mode hands-free.';
    return {answer:text,spoken:text,link:'/services',action:'page'};
  }

  // 3. Warehouse pricing, GST, deposit & 10-minute hold questions (with multi-turn facility/city memory)
  const asksWarehousePricing=/\b(pricing|price|rate|rates|cost|charge|gst|deposit|hold|how\s+much|per\s+month|monthly|daily|daam|kimat|keemat|खर्च|किराया|रेट)\b/i.test(lower)
    &&(/\b(warehouse|storage|pallet|slot|bay|rack|space|godam|गोदाम|स्टोरेज)\b/i.test(lower)||Boolean(inferFacilityFromHistory(history,facilities))||Boolean(inferCityMention(message,history)));

  if(asksWarehousePricing) {
    const activeFacilities=facilities.filter(f=>active(f)&&f.open);
    const matchedFac=activeFacilities.find(f=>lower.includes(String(f.title??'').toLowerCase()))
      ??inferFacilityFromHistory(history,facilities)
      ??activeFacilities[0];

    if(matchedFac) {
      const now=new Date();
      const posCount=await db.storagePosition.count({
        where:{warehouse:matchedFac.key,published:true,allocations:{none:{start:{lte:now},end:{gt:now}}}},
      }).catch(()=>0);
      const gst=Number(matchedFac.tax??18);
      const deposit=Number(matchedFac.depositPercent??30);
      const baseUnit=Array.isArray(matchedFac.units)?matchedFac.units[0]:null;
      const rateText=baseUnit?.rate?`₹${Number(baseUnit.rate).toLocaleString('en-IN')} per ${baseUnit.period||'day'}`:'transparent per-bay rates';
      const cityHit=inferCityMention(message,history);
      const cityNote=cityHit&&!String(matchedFac.title??'').toLowerCase().includes(cityHit.toLowerCase())
        ?(hi?`${cityHit} के लिए हमारी टीम कस्टम हब स्लॉट देती है, और अभी ${matchedFac.title}`:`We coordinate ${cityHit} fulfillment through our network, and right now ${matchedFac.title}`)
        :String(matchedFac.title);

      const text=hi
        ?`${cityNote} में ${posCount>0?`${posCount} पोजीशन`:'लाइव फ्लोर मैप स्लॉट'} उपलब्ध हैं। रेट ${rateText} से शुरू होते हैं, ${gst}% GST और ${deposit}% बुकिंग डिपॉजिट विकल्प के साथ, और चेकआउट के दौरान आपके स्लॉट 10 मिनट के लिए होल्ड रहते हैं।`
        :`${cityNote} has ${posCount>0?`${posCount} open storage positions`:'live mapped bays'} ready to book. Rates start at ${rateText} with ${gst}% GST, an optional ${deposit}% deposit, and 10-minute slot hold protection during Razorpay checkout.`;
      return {
        answer:text,
        spoken:toSpokenText(text),
        link:`/warehouse-booking/${matchedFac.key}/map`,
        action:'booking',
      };
    }
  }

  // 4. City mention warehouse check (e.g. "Check Bangalore warehouse" or "Ranchi storage")
  const cityMention=inferCityMention(message,[]);
  if(cityMention&&/\b(warehouse|storage|hub|center|centre|pallet|slot|book|godam|गोदाम|जगह)\b/i.test(lower)) {
    const activeFacilities=facilities.filter(f=>active(f)&&f.open);
    const directFac=activeFacilities.find(f=>
      String(f.title??'').toLowerCase().includes(cityMention.toLowerCase())||
      String(f.address??'').toLowerCase().includes(cityMention.toLowerCase()),
    );
    if(directFac) {
      const now=new Date();
      const openPositions=await db.storagePosition.count({
        where:{warehouse:directFac.key,published:true,allocations:{none:{start:{lte:now},end:{gt:now}}}},
      }).catch(()=>0);
      const text=hi
        ?`${directFac.title} में अभी ${openPositions} स्टोरेज पोजीशन मैप पर उपलब्ध हैं। आप लाइव 3D या 2D मैप से अपनी पसंद का बे चुनकर 10 मिनट के लिए होल्ड कर सकते हैं।`
        :`${directFac.title} currently has ${openPositions} open positions on the live floor map. You can pick your exact bays, hold them for 10 minutes, and confirm with a GST invoice.`;
      return {answer:text,spoken:toSpokenText(text),link:`/warehouse-booking/${directFac.key}/map`,action:'booking'};
    }
    const text=hi
      ?`${cityMention} के लिए हमारे पास पैन-इंडिया 3PL पार्टनर नेटवर्क उपलब्ध है, और आप हमारे रांची फुलफिलमेंट हब पर तुरंत ऑनलाइन स्लॉट बुक कर सकते हैं। क्या मैं वेयरहाउस नेटवर्क पेज खोलूँ?`
      :`For ${cityMention}, our team schedules multi-hub fulfillment through the ZYNTEK network, and you can also book live mapped bays immediately at our Ranchi Fulfillment Hub. Would you like me to open the warehouse map?`;
    return {answer:text,spoken:toSpokenText(text),link:'/warehouses',action:'booking'};
  }

  // 4b. Dataset-trained bilingual TF-IDF + LogisticRegression classifier (zero API keys, <5ms)
  const mlPrediction=predictTrainedIntent(message,locale,{assistantDisplayName});
  if(mlPrediction) {
    const safeUiAction=sanitizeUiAction(mlPrediction.uiAction);
    return {
      answer:mlPrediction.answer,
      spoken:toSpokenText(mlPrediction.spoken,620),
      ...(mlPrediction.link?{link:mlPrediction.link}:{}),
      ...(mlPrediction.action?{action:mlPrediction.action}:{}),
      ...(safeUiAction?{uiAction:safeUiAction}:{}),
    };
  }

  // 5. Order / Booking Tracking, Razorpay, GST, Seller KYC policies
  if(/\b(track|tracking|where\s+is\s+my|status\s+of|awb|ट्रैक)\b/i.test(lower)) {
    const text=hi
      ?'आप ट्रैकिंग पेज पर अपना बुकिंग नंबर या ऑर्डर नंबर और रजिस्टर्ड ईमेल या फोन के आखिरी 4 अंक डालकर लाइव स्टेटस और PDF रसीद देख सकते हैं।'
      :'You can track any warehouse booking or product order live on our Track page using your reference number and email or the last 4 digits of your phone number.';
    return {answer:text,spoken:text,link:'/track',action:'page'};
  }
  if(/\b(razorpay|payment|upi|card|invoice|gst\s+bill|refund|पेमेंट|रसीद)\b/i.test(lower)) {
    const text=hi
      ?'ZYNTEK पर UPI, कार्ड और नेटबैंकिंग के साथ Razorpay ऑनलाइन पेमेंट उपलब्ध है। पेमेंट कन्फर्म होते ही आपको तुरंत GST इनवॉइस और QR गेट पास PDF मिल जाता है।'
      :'ZYNTEK supports instant online payments via Razorpay using UPI, cards, and NetBanking. As soon as payment is verified, your GST invoice and digital QR Gate Pass PDF are generated automatically.';
    return {answer:text,spoken:text,link:'/warehouse-booking',action:'page'};
  }
  if(/\b(seller|kyc|onboard|verify|verification|gstin|सेलर|वेरिफिकेशन)\b/i.test(lower)) {
    const text=hi
      ?'ई-कॉमर्स ब्रांड्स सेलर हब में साइन अप करके अपना GSTIN और व्यवसाय विवरण सबमिट कर सकते हैं। KYC वेरिफाई होते ही आप ASN इनबाउंड शिपमेंट, लाइव इन्वेंटरी और डॉक अपॉइंटमेंट मैनेज कर सकते हैं।'
      :'Brands can register for the Seller Hub, submit their business GSTIN and documents for KYC review, and once verified manage live bay inventory, inbound ASNs, and dock appointments.';
    return {answer:text,spoken:text,link:'/seller',action:'page'};
  }

  // 6. Marketplace & Growth Services search (Amazon, Flipkart, Meesho, Myntra, JioMart)
  const publishedServices=services.filter(active);
  const serviceTokens=lower.split(/\W+/).filter(w=>w.length>=4&&!['with','from','about','your','what','that','this','have','want','need','price','cost','help','tell','please'].includes(w));
  if(/\b(amazon|flipkart|meesho|myntra|jiomart|marketplace|ppc|ads|listing|catalog|fulfillment|pick\s+and\s+pack|returns?|मार्केटप्लेस|सेवा)\b/i.test(lower)) {
    const scored=publishedServices
      .map(s=>{
        const hay=`${s.title} ${s.description} ${s.group}`.toLowerCase();
        const hits=serviceTokens.filter(tok=>hay.includes(tok)).length;
        return {s,hits};
      })
      .filter(x=>x.hits>0)
      .sort((a,b)=>b.hits-a.hits);
    if(scored.length>0) {
      const top=scored[0].s;
      const summary=String(top.description??'').split('.')[0];
      const text=hi
        ?`हम ${top.title} प्रदान करते हैं। ${summary}. क्या आप हमारी सभी सेवाएँ देखना चाहेंगे?`
        :`We offer ${top.title}. ${summary}. You can view full deliverables or request a tailored onboarding plan on the service page.`;
      return {answer:text,spoken:toSpokenText(text),link:`/services/${top.key}`,action:'page'};
    }
  }

  // 7. Live Product Catalog Search across all 50 published products
  const publishedProducts=products.filter(active);
  const productTokens=lower.split(/\W+/).filter(w=>w.length>=3&&!['the','for','and','with','you','have','sell','price','cost','buy','show','need','want','give','tell','batao','chahiye','hai','kya'].includes(w));
  if(productTokens.length>0) {
    const scoredProducts=publishedProducts
      .map(p=>{
        const hay=`${p.title} ${p.category??''} ${p.sku??''} ${p.description??''}`.toLowerCase();
        let score=0;
        for(const tok of productTokens) {
          if(String(p.title??'').toLowerCase().includes(tok))score+=3;
          else if(String(p.category??'').toLowerCase().includes(tok))score+=2;
          else if(hay.includes(tok))score+=1;
        }
        return {p,score};
      })
      .filter(x=>x.score>=3)
      .sort((a,b)=>b.score-a.score);

    if(scoredProducts.length>0) {
      const top=scoredProducts[0].p;
      const rate=currentRate(top);
      const priceText=rate!=null?`₹${Number(rate).toLocaleString('en-IN')}`:'quote on request';
      const inStock=(Number(top.stock??0)>0)||(Array.isArray(top.variants)&&top.variants.some((v:Row)=>Number(v.stock??0)>0));
      const others=scoredProducts.length>1?` We also have ${scoredProducts.length-1} related items in stock.`:'';
      const text=hi
        ?`${top.title} की कीमत ${priceText} है और यह अभी ${inStock?'स्टॉक में उपलब्ध':'अनुरोध पर उपलब्ध'} है। आप इसे सीधे कार्ट में जोड़कर GST इनवॉइस के साथ ऑर्डर कर सकते हैं।`
        :`${top.title} is priced at ${priceText} and is currently ${inStock?'in stock':'available on request'}.${others} You can order it online with instant GST checkout.`;
      return {answer:text,spoken:toSpokenText(text),link:`/products/${top.key}`,action:'product'};
    }
  }

  // 8. Fuzzy FAQ match
  const activeFaqs=faqs.filter(active);
  if(serviceTokens.length>0) {
    const faqHit=activeFaqs
      .map(f=>{
        const hay=`${f.title} ${f.answer}`.toLowerCase();
        return {f,hits:serviceTokens.filter(t=>hay.includes(t)).length};
      })
      .filter(x=>x.hits>=2)
      .sort((a,b)=>b.hits-a.hits)[0];
    if(faqHit) {
      const text=String(faqHit.f.answer??'');
      return {answer:text,spoken:toSpokenText(text),link:'/faq',action:'page'};
    }
  }

  return null;
}
