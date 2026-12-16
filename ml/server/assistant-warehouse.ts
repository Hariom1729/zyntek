import {z} from 'zod';
import {allowed,Problem} from '@backend/auth/auth';
import {logger} from '@backend/ops/logger';
import {db,list,active,type Row} from '@backend/db/db';
import {dayInIndia,legacyCapacity,legacyReceiving} from '@backend/commerce/commerce';
import {availableReceiving,mappedAvailability} from '@backend/warehouse/warehouse-spaces';
import {layoutSchema,typeLabel,daysBetween} from '@shared/space-shared';
import type {VoiceLocale} from '@ml/analytics/assistant-language';

export const warehouseFigures=['usable','occupied','empty','percentage','reserved','held','blocked'] as const;
const intents=['available','occupied','empty','percentage','usable','reserved','held','blocked','breakdown','plan'] as const;
export const assistantContextSchema=z.object({
  facility:z.string().max(100).optional(),unit:z.string().max(100).optional(),
  start:z.iso.date().optional(),end:z.iso.date().optional(),quantity:z.number().int().min(1).max(100000).optional(),
  days:z.number().int().min(1).max(366).optional(),
  quantityUnit:z.string().max(40).optional(),receiving:z.enum(['morning','afternoon','any']).optional(),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  intent:z.enum(intents).optional(),
});
type Context=z.infer<typeof assistantContextSchema>;
type Identity={id:string;role:string;activeWorkspaceId?:string|null}|null;
type Capacity=ReturnType<typeof legacyCapacity>;
type Answer={answer:string;spoken?:string;link?:string;context?:Context;breakdown?:Record<string,unknown>};
const day=(start:string,offset:number)=>new Date(Date.parse(start)+offset*86400000).toISOString().slice(0,10);
const integer=(value:number)=>value.toLocaleString('en-IN');
const aliases=[
  ['square-foot',/sq\.?\s*ft|square f(?:ee|oo)t|वर्ग फुट/],['cubic-foot',/cubic f(?:ee|oo)t|cu\.?\s*ft/],
  ['pallet',/pallet|पैलेट/],['carton',/carton|boxes|box\b|कार्टन/],['rack',/rack/],['shelf',/shelf|shelves/],['bin',/\bbins?\b/],['locker',/locker/],
] as const;
const unitAlias=(value:string)=>aliases.find(([,pattern])=>pattern.test(value.toLowerCase()))?.[0];
const nextMonday=(today:string)=>day(today,7-(new Date(today+'T00:00Z').getUTCDay()+6)%7);
const unavailable='Current warehouse availability could not be verified. Please try again.';
const weekdays=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
const weekdayNames='monday|tuesday|wednesday|thursday|friday|saturday|sunday|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार';
const hindiWeekdays=['सोमवार','मंगलवार','बुधवार','गुरुवार','शुक्रवार','शनिवार','रविवार'];
const weekdayIndex=(word:string)=>Math.max(weekdays.indexOf(word),hindiWeekdays.indexOf(word));
function weekdayDate(word:string,today:string,next:boolean) {
  const weekday=weekdayIndex(word);
  const current=(new Date(today+'T00:00Z').getUTCDay()+6)%7;
  return next?day(nextMonday(today),weekday):day(today,(7+weekday-current)%7);
}
const calendarDate=(date:string,locale:VoiceLocale)=>new Intl.DateTimeFormat(locale,{dateStyle:'long',timeZone:'UTC'}).format(new Date(date));
const dayNumbers:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,'एक':1,'दो':2,'तीन':3,'चार':4,'पाँच':5,'पांच':5,'छह':6,'सात':7};
const loopback=()=>/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL??'');

const NON_WAREHOUSE_TOPIC_RE=/\b(?:payouts?|commissions?|tcs|escrow|clawback|reconcil\w*|safe-?t|spf|blinkit|zepto|instamart|quick\s+commerce|ppc|sponsored\s+ads|acos|roas|brand\s+registry|a\+\s+content|account\s+management|free\s+audit|48[- ]?hour|kyc|razorpay|upi|track\s+order|order\s+status|playbooks?|free\s+shipping|discount\s+codes?|coupon\s+codes?)\b/i;
const OVERSEAS_PHYSICAL_WAREHOUSE_RE=/\b(?:london|uk|united\s+kingdom|england|usa|america|new\s+york|california|texas|canada|toronto|australia|sydney|singapore|europe|germany|france|paris|japan|china)\b/i;
const SUBZERO_COLD_STORAGE_RE=/\b(?:frozen|sub[- ]?zero|-\s*\d+\s*(?:°|deg|degree|c\b)|deep\s+freez\w*|ice\s+cream|frozen\s+(?:meat|fish|seafood|chicken))\b/i;
const PRICING_GST_QUERY_RE=/\b(?:pricing|price|rates?|cost|charges?|gst|deposit|per\s+month|monthly|daam|kimat|keemat|खर्च|किराया|रेट)\b/i;
const LIVE_CAPACITY_SIGNAL_RE=/\b(?:how\s+many|how\s+much\s+(?:[\w-]+\s+)?space|percentage|percent|%|covered|occup\w*|physically\s+empty|is\s+empty|khali|khaali|bhara|usable|reserved|blocked|can\s+i\s+(?:book|store|bring)|drop.?off|tomorrow|next\s+(?:week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|available\s+(?:bays?|pallets?|positions?|slots?|racks?|space)|open\s+(?:bays?|pallets?|positions?|slots?|racks?)|\d+\s*(?:pallets?|bays?|positions?|racks?|bins?|shelves|cartons?|sq\.?\s*ft))\b|\b(?:kitn[eai]\s+(?:jagah|slot|pallet)|kal\s+subah|जगह\s+खाली|कितनी\s+जगह|भरा|प्रतिशत)\b/i;

export function warehouseQuestion(message:string,context:Context) {
  if(NON_WAREHOUSE_TOPIC_RE.test(message))return false;
  if(OVERSEAS_PHYSICAL_WAREHOUSE_RE.test(message)||SUBZERO_COLD_STORAGE_RE.test(message))return false;
  if(PRICING_GST_QUERY_RE.test(message)&&!LIVE_CAPACITY_SIGNAL_RE.test(message))return false;
  const followUp=/^\s*\d|\b(?:today|tomorrow|next week|morning|afternoon|then|same|now|there|retry|try again|what about|how many|how full|reserved|holds?|blocked|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\b(?:kal|aaj|subah|kitn[ai])\b|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार/i;
  const matchedUnit=unitAlias(message);
  const safeContextUnit=matchedUnit&&(matchedUnit!=='carton'||/\b(?:store|bring|warehouse|storage|receiving|slot)\b/i.test(message));
  return Boolean(((context.intent||context.facility)&&(followUp.test(message)||safeContextUnit))||LIVE_CAPACITY_SIGNAL_RE.test(message));
}
export const ownStockQuestion=/\b(?:my|our|mera|meri|hamara)\s+(?:stored|stock|inventory|goods|maal)|\b(?:do i have|have i left)\b.{0,45}\b(?:in storage|in the warehouse|stored)\b|मेरा माल|मेरे सामान/i;

export async function ownStock(current:Identity):Promise<Answer> {
  if(!current)return {answer:'Sign in to check your own stored goods.',link:'/login'};
  const wsId=current.activeWorkspaceId;
  const [inventory,bookings]=await Promise.all([
    db.warehouseInventory.findMany({
      where:wsId?{workspaceId:wsId,reconciliationRequired:false}:{ownerId:current.id,reconciliationRequired:false},
      select:{title:true,received:true,returned:true,dispatched:true},
    }),
    wsId?(await list('booking')).filter(b=>b.workspaceId===wsId&&b.reconciliationRequired!==true):list('booking',db,current.id),
  ]);
  const stored=inventory.filter(row=>row.received+row.returned>row.dispatched)
    .map(row=>integer(row.received+row.returned-row.dispatched)+' × '+row.title);
  for(const row of bookings)if(!row.mapped&&row.balance>0)stored.push(integer(row.balance)+' × '+(row.unitTitle??'stored units')+' at '+row.facilityName);
  return {answer:stored.length?'Your recorded stock: '+stored.slice(0,10).join('; ')+'. See your account for the full list.':'Your account currently shows no goods in storage.',link:'/seller/inventory'};
}

export async function answerWarehouse(message:string,previous:Context,provided:Context,current:Identity,facilities:Row[],slots:Row[],locale:VoiceLocale='en-IN'):Promise<Answer> {
  const lower=message.toLowerCase().replace(/[०-९]/g,digit=>String(digit.charCodeAt(0)-0x966));
  const hindi=locale==='hi-IN';
  const localized=(english:string,hindiText:string)=>hindi?hindiText:english;
  const unavailableReply=localized(unavailable,'मैं गोदाम की मौजूदा उपलब्धता की पुष्टि नहीं कर सकी। कृपया दोबारा कोशिश करें।');
  const parsedIntent:Context['intent']=/breakdown|all (?:the )?(?:figures|numbers|capacity)/.test(lower)?'breakdown':
    /percent|percentage|%|how full|space (?:is )?covered|kitna bhara|प्रतिशत/.test(lower)?'percentage':
    /how much.*occup|already occup|occupied space|kitn[ia].*bhar|भरा/.test(lower)?'occupied':
    /physically empty|space is empty|kh[a]*li|खाली/.test(lower)?'empty':
    /bring|can i store|drop.?off|receiv|delivery|book this|book it|proceed|check booking|plan storage|la sak|ला सक|रख सक/.test(lower)?'plan':
    /can i book|bookable|how many.*book|availability|available|check warehouse storage/.test(lower)?'available':
    /\breserv(?:ed|ations)\b/.test(lower)?'reserved':/\b(?:held|holds?)\b/.test(lower)?'held':
    /\bblocked\b/.test(lower)?'blocked':/\busable\b/.test(lower)?'usable':undefined;
  const intent=parsedIntent??previous.intent??'available';
  const today=dayInIndia();
  const dates=lower.match(/\b\d{4}-\d{2}-\d{2}\b/g)?.filter(date=>z.iso.date().safeParse(date).success)??[];
  const daysNamed=[...lower.matchAll(new RegExp('(?:next\\s+|अगले\\s+)?(?:'+weekdayNames+')','g'))];
  const namedDate=daysNamed[0]?weekdayDate(daysNamed[0][0].split(/\s+/).at(-1)!,today,/next|अगले/.test(daysNamed[0][0])):undefined;
  const namedEnd=namedDate&&daysNamed[1]?day(weekdayDate(daysNamed[1][0].split(/\s+/).at(-1)!,namedDate,false),1):undefined;
  const singleEnd=dates[0]??namedDate;
  const isEndReply=!!previous.start&&!previous.end&&!dates[1]&&!namedEnd&&!!singleEnd&&!/start|from|next|अगले/.test(lower)&&singleEnd>previous.start;
  const nextWeek=/next week|agle hafte|अगले हफ्ते/.test(lower);
  const startPhrase=nextWeek?nextMonday(today):
    /tomorrow|\bkal\b|कल/.test(lower)?day(today,1):/today|\baaj\b|आज/.test(lower)?today:undefined;
  const newStart=provided.start??startPhrase??(isEndReply?undefined:dates[0]??namedDate);
  const start=newStart??previous.start;
  const length=lower.match(/(?:for\s+)?(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|एक|दो|तीन|चार|पाँच|पांच|छह|सात)\s*(?:days?\b|दिन)/i)?.[1];
  const duration=length?(dayNumbers[length]??Number(length)):!previous.end?previous.days:undefined;
  const end=provided.end??dates[1]??namedEnd??(isEndReply?singleEnd:undefined)??(nextWeek?day(nextMonday(today),7):undefined)??(duration&&start?day(start,duration):undefined)??(newStart&&newStart!==previous.start?undefined:previous.end);
  const quantityMatch=lower.match(/\b(\d{1,6})\s*(pallet|carton|box|bin|unit|rack|locker|shel|position|sq|square|cubic|पैलेट|कार्टन)/i);
  const quantity=provided.quantity??(quantityMatch?+quantityMatch[1]:/^\s*\d{1,5}\s*$/.test(lower)?Number(lower):previous.quantity);
  const requested=unitAlias(provided.unit??lower);
  const timeMatch=lower.match(/\bat (\d{1,2})(?::([0-5]\d))?\s*(am|pm)?\b/);
  const clock=timeMatch&&Number(timeMatch[1])<24&&(!timeMatch[3]||Number(timeMatch[1])>=1&&Number(timeMatch[1])<=12)
    ?String(timeMatch[3]?Number(timeMatch[1])%12+(timeMatch[3]==='pm'?12:0):Number(timeMatch[1])).padStart(2,'0')+':'+(timeMatch[2]??'00'):undefined;
  const time=provided.time??clock??(newStart&&newStart!==previous.start?undefined:previous.time);
  const receiving=provided.receiving??(/morning|subah|सुबह/.test(lower)?'morning':/afternoon|dopahar|दोपहर/.test(lower)?'afternoon':/bring|drop.?off|receiv|delivery|la sak/.test(lower)?'any':previous.receiving);
  const eligible=facilities.filter(row=>active(row)&&row.open&&row.address?.trim()&&(!row.previewOnly||loopback()));
  const explicit=provided.facility;
  const named=eligible.find(row=>row.title&&lower.includes(row.title.toLowerCase()))??
    eligible.find(row=>row.title?.toLowerCase().split(/\W+/).some((word:string)=>word.length>=4&&
      !['warehouse','storage','layout','preview','facility','fulfillment','centre','center'].includes(word)&&lower.split(/\W+/).includes(word)&&
      eligible.filter(other=>other.title?.toLowerCase().split(/\W+/).includes(word)).length===1));
  const facility=explicit?eligible.find(row=>row.key===explicit||row.title?.toLowerCase()===explicit.toLowerCase()):
    named??eligible.find(row=>row.key===previous.facility)??(eligible.length===1?eligible[0]:undefined);
  const changed=!!facility&&previous.facility!==facility.key;
  const context:Context={intent,facility:facility?.key,start,end,days:!end&&duration&&duration<=366?duration:undefined,
    quantity:quantity&&quantity<=100000?quantity:undefined,receiving,time,
    unit:provided.unit??(changed?undefined:previous.unit),quantityUnit:provided.quantityUnit??(provided.quantity?requested:quantityMatch?unitAlias(quantityMatch[2])??requested:previous.quantityUnit)};
  if(!facility)return {answer:explicit||!eligible.length?unavailableReply:
    localized('Which warehouse should I check? ','कौन सा गोदाम देखूँ? ')+eligible.map(row=>row.title).join(', ')+'.',context};

  try {
    const layout=await db.warehouseLayout.findUnique({where:{warehouse:facility.key},select:{published:true}});
    const design=layout?.published?layoutSchema.parse(layout.published):null;
    const units:{key:string;label:string;alias?:string;capacity?:number;minimum?:number}[]=design?
      [...new Set(design.units.map(position=>position.type))].map(type=>({key:type,label:type==='rack'?'Rack positions':typeLabel[type]+' positions',alias:type})):
      (facility.units??[]).map((unit:Row)=>({key:unit.key,label:unit.title,alias:unitAlias(unit.key+' '+unit.title),capacity:unit.capacity,minimum:unit.minimum}));
    if(!units.length)return {answer:unavailableReply,context};
    const unit=units.find(item=>item.key===provided.unit||provided.unit&&(item.label.toLowerCase()===provided.unit.toLowerCase()||item.alias&&item.alias===unitAlias(provided.unit)))??
      units.find(item=>requested&&item.alias===requested)??
      units.find(item=>item.key===context.unit)??(units.length===1?units[0]:
        requested==='square-foot'||requested==='cubic-foot'?units.find(item=>item.alias==='pallet'):undefined);
    if(!unit)return {answer:localized('Which storage unit should I check at '+facility.title+'? ',facility.title+' में कौन सी स्टोरेज यूनिट देखूँ? ')+units.map(item=>item.label).join(', ')+'.',context};
    context.unit=unit.key;
    const staff=!!current&&await allowed(current.role,'warehouse')&&await allowed(current.role,'booking');
    const configured=Array.isArray(facility.assistantMetrics)?facility.assistantMetrics:[];
    const maySee=(key:string)=>staff||configured.includes(key);
    const requiredFigure=warehouseFigures.find(key=>key===intent);
    const physical=intent==='occupied'||intent==='empty'||intent==='percentage'||intent==='usable';
    if(requiredFigure&&!maySee(requiredFigure))return {
      answer:localized('This warehouse shares bookable availability publicly. I can check what you can book if you tell me the storage dates.',
        'इस गोदाम में सार्वजनिक तौर पर बुकिंग की उपलब्धता बताई जाती है। बुकिंग देखने के लिए स्टोरेज की तारीखें बताइए।'),context:{...context,intent:'available'},
    };
    const snapshot=!!requiredFigure||intent==='breakdown';
    const lookupStart=start??(snapshot?today:undefined);
    if(!lookupStart)return {answer:localized('What date should storage start at '+facility.title+'?',facility.title+' में स्टोरेज किस तारीख से चाहिए?'),context};
    const lookupEnd=end??(snapshot||receiving||time?day(lookupStart,1):undefined);
    if(!lookupEnd) {
      const startLabel=calendarDate(lookupStart,locale);
      return {answer:localized('I have '+startLabel+' as your start date. What date will your storage end?',
        'स्टोरेज '+startLabel+' से शुरू होगा। यह किस तारीख को खत्म होगा?'),context};
    }
    if(lookupStart<today||lookupStart>=lookupEnd||daysBetween(lookupStart,lookupEnd)>366)return {answer:'Choose a start date today or later and an end date after it, within 366 days.',context:{...context,start:undefined,end:undefined}};
    const rows=design?[]:(await list('booking')).filter(row=>row.facility===facility.key&&!row.mapped);
    const usable=unit.capacity;
    if(!design&&(usable==null||!Number.isFinite(usable)||usable<0))return {answer:unavailableReply,context};
    const result:Capacity=design?(await mappedAvailability(facility.key,lookupStart,lookupEnd,db,true)).capacity(unit.key):
      legacyCapacity({start:lookupStart,end:lookupEnd},rows.filter(row=>row.unit===unit.key),unit.capacity!,Date.now(),facility.blockedDates);
    const duration=daysBetween(lookupStart,lookupEnd);
    const validDuration=duration>=(facility.minDays??1)&&duration<=(facility.maxDays??(design?366:365));
    if(!validDuration&&!physical&&end)return {answer:'Choose a storage duration allowed by this warehouse ('+(facility.minDays??1)+' to '+(facility.maxDays??(design?366:365))+' days).',context:{...context,end:undefined}};

    const appointmentNeeded=!snapshot&&(!!receiving||!!time||!!context.quantity);
    const availableSlots=!appointmentNeeded?[]:design?await availableReceiving(facility,lookupStart,lookupEnd):
      slots.filter(slot=>legacyReceiving(facility,slot,lookupStart,lookupEnd,rows)==='available').sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
    const slot=availableSlots.find(row=>time?row.date===lookupStart&&row.time===time:!receiving||row.date===lookupStart&&
      (receiving==='morning'?row.time<'12:00':receiving==='afternoon'?row.time>='12:00'&&row.time<'18:00':true));
    const bookingQuantityMatches=!context.quantityUnit||context.quantityUnit===unit.alias;
    const quantityFits=!!context.quantity&&bookingQuantityMatches&&context.quantity<=result.available&&context.quantity>=(unit.minimum??1);
    const insufficient=!!context.quantity&&bookingQuantityMatches&&context.quantity>result.available;
    const unitNote=(requested&&requested!==unit.alias||!bookingQuantityMatches)?' This warehouse tracks '+unit.label+' for this selection.': '';
    const period=lookupStart+' to '+lookupEnd+' (end date excluded)';
    const count=integer(result.available)+' '+unit.label;
    const location=facility.title+'.';
    const physicalStatus=result.percentage==null?'The occupancy percentage is unavailable.':
      integer(result.occupied)+' of the '+integer(result.usable)+' '+unit.label+' are occupied, so the warehouse is '+Number(result.percentage.toFixed(1))+'% full.';
    const otherFigures={usable:integer(result.usable)+' '+unit.label+' make up the usable capacity.',
      reserved:integer(result.reserved)+' '+unit.label+' are reserved but still empty.',
      held:integer(result.held)+' '+unit.label+' are held in active checkout sessions.',
      blocked:integer(result.blocked)+' '+unit.label+' are blocked for maintenance or other restrictions.'};
    const figures=Object.fromEntries(warehouseFigures.filter(maySee).map(key=>[key,result[key]]));
    let answer=requiredFigure==='percentage'?maySee('occupied')&&maySee('usable')?physicalStatus:result.percentage==null?'The occupancy percentage is unavailable.':'The warehouse is '+Number(result.percentage.toFixed(1))+'% full.':
      requiredFigure==='occupied'?integer(result.occupied)+' '+unit.label+' contain goods at '+location:
      requiredFigure==='empty'?'There are '+integer(result.empty)+' physically empty '+unit.label+' at '+location:
      requiredFigure?otherFigures[requiredFigure]:
      quantityFits&&(!appointmentNeeded||slot)?context.quantity+' '+unit.label+' are currently available at '+location:
      count+' are available to book at '+location;
    answer+=unitNote;
    if(physical&&maySee('occupied')&&maySee('empty')&&maySee('reserved')&&maySee('percentage')&&maySee('usable')) {
      answer+=(requiredFigure==='percentage'?' ':' '+physicalStatus+' ')+(requiredFigure==='empty'?'':'There are '+integer(result.empty)+' physically empty '+unit.label+'. ')+
        integer(result.reserved)+' are reserved but still empty. '+count+' are available to book for '+period+'.';
    } else if(!physical)answer+=' This is the capacity available for the whole stay, '+period+'.';
    if(insufficient&&!snapshot)answer+=' The requested '+context.quantity+' will not fit for the full period.';
    if(appointmentNeeded)answer+=slot?' Receiving is available separately on '+slot.date+' at '+slot.time+' IST.':
      ' There is no available drop-off appointment '+(receiving||time?'in that window.':'during those dates.');
    if(!bookingQuantityMatches||intent==='plan'&&!context.quantity&&end)answer+=' How many '+unit.label+' would you like to book?';
    else if(!end&&(receiving||time))answer+=' What date will your storage end?';
    const canBook=!snapshot&&quantityFits&&!!end&&validDuration&&(!appointmentNeeded||!!slot);
    const params=new URLSearchParams({facility:facility.key,start:lookupStart,end:lookupEnd,quantity:String(context.quantity??1),[design?'type':'unit']:unit.key});
    if(slot)params.set('slot',slot.key);
    if(design)params.set('billing','custom');else params.set('legacy','1');
    const link=canBook?'/warehouse-booking?'+params:undefined;
    const from=calendarDate(lookupStart,locale);
    const to=calendarDate(day(lookupEnd,-1),locale);
    const spokenPeriod=from===to?localized(' on '+from,' '+from+' को'):
      localized(' from '+from+' through '+to,' '+from+' से '+to+' तक');
    const percentage=result.percentage==null?null:Number(result.percentage.toFixed(1));
    const unitSpoken=hindi?({'pallet':'पैलेट पोज़िशन','carton':'कार्टन','rack':'रैक पोज़िशन','bin':'बिन','shelf':'शेल्फ','locker':'लॉकर','square-foot':'स्क्वेयर फ़ीट','cubic-foot':'क्यूबिक फ़ीट'} as Record<string,string>)[unit.alias??'']??unit.label:unit.label;
    const spokenUnit=(value:number)=>integer(value)+' '+unitSpoken;
    const spokenFigures={
      percentage:percentage==null?localized('I couldn’t verify the occupancy percentage.','मैं ऑक्यूपेंसी का प्रतिशत सत्यापित नहीं कर सकी।'):
        localized('It’s '+percentage+' percent occupied.','गोदाम '+percentage+' प्रतिशत भरा है।'),
      empty:localized(spokenUnit(result.empty)+' are physically empty. '+integer(result.available)+' are available to book.',
        spokenUnit(result.empty)+' अभी खाली हैं। '+integer(result.available)+' बुकिंग के लिए उपलब्ध हैं।'),
      occupied:localized(spokenUnit(result.occupied)+' currently contain goods.',spokenUnit(result.occupied)+' में अभी सामान रखा है।'),
      usable:localized(spokenUnit(result.usable)+' make up the usable capacity.','उपयोग करने योग्य कुल जगह '+spokenUnit(result.usable)+' है।'),
      reserved:localized(spokenUnit(result.reserved)+' are reserved but still empty.',spokenUnit(result.reserved)+' आरक्षित हैं और अभी खाली हैं।'),
      held:localized(spokenUnit(result.held)+' are temporarily held at checkout.',spokenUnit(result.held)+' चेकआउट के लिए कुछ समय तक होल्ड पर हैं।'),
      blocked:localized(spokenUnit(result.blocked)+' are blocked for the requested dates.',spokenUnit(result.blocked)+' इन तारीखों पर बंद हैं।'),
      breakdown:localized(
        maySee('occupied')?spokenUnit(result.occupied)+' contain goods. '+spokenUnit(result.available)+' are available to book.':spokenUnit(result.available)+' are available to book.',
        maySee('occupied')?spokenUnit(result.occupied)+' में सामान है। '+spokenUnit(result.available)+' बुक कर सकते हैं।':spokenUnit(result.available)+' बुक कर सकते हैं।'),
    };
    let spoken=requiredFigure||intent==='breakdown'?spokenFigures[requiredFigure??'breakdown']:
      localized((insufficient?'Only ':'')+spokenUnit(result.available)+' are available to book'+spokenPeriod+'.',
        spokenPeriod.trim()+' '+(insufficient?'सिर्फ ':'')+spokenUnit(result.available)+' बुक कर सकते हैं।');
    if(unitNote)spoken+=localized(' This warehouse measures storage in '+unit.label+'.',' इस गोदाम में जगह की गिनती '+unitSpoken+' में होती है।');
    else if(appointmentNeeded&&!slot)spoken+=localized(' There is no drop-off appointment in that window.',' उस समय ड्रॉप-ऑफ अपॉइंटमेंट उपलब्ध नहीं है।');
    else if(canBook)spoken+=localized(' Select Check booking when you’re ready.',' आगे बढ़ने के लिए चेक बुकिंग चुनें।');
    else if(!snapshot&&!end)spoken+=localized(' What date will your storage end?',' स्टोरेज किस तारीख को खत्म होगा?');
    if(hindi)answer=spoken;
    return {answer,spoken,link,
      context:{...context,quantity:bookingQuantityMatches?context.quantity:undefined,quantityUnit:bookingQuantityMatches?context.quantityUnit:undefined},
      breakdown:{facility:facility.title,unit:unit.label,start:lookupStart,end:lookupEnd,available:result.available,updatedAt:result.updatedAt,...figures}};
  } catch(error) {
    if(!(error instanceof Problem))logger.error('assistant.warehouse.availability_failed',{error});
    return {answer:unavailableReply,context};
  }
}
