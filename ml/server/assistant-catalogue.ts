import {z} from 'zod';
import {active,list,type Row} from '@backend/db/db';
import {availableProductStock,currentRate} from '@backend/commerce/commerce';
import type {VoiceLocale} from '@ml/analytics/assistant-language';

export const productContextSchema=z.object({product:z.string().max(100).optional(),variant:z.string().max(100).optional(),choices:z.array(z.string().max(100)).max(6).optional()});
type ProductContext=z.infer<typeof productContextSchema>;
type Variant={key:string;title:string;sku?:string;price?:number;stock?:number};
const normalize=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const includes=(whole:string,part:string)=>!!part&&(' '+whole+' ').includes(' '+part+' ');
const terms=(s:string)=>normalize(s).split(' ').filter(word=>word.length>=3);
const variantAliases=[['large',/\b(?:large|bada|badi|bade)\b|बड़ा|बड़ी|बड़ी|लार्ज/],['small',/\b(?:small|chota|chhota|choti|chhoti)\b|छोटा|छोटी|स्मॉल/],['medium',/\b(?:medium|madhyam)\b|मीडियम|मध्यम/],['xl',/\b(?:xl|extra large)\b|एक्सएल/]] as const;
const priceWords=/\b(?:price|cost|rate|how much|daam|kimat|keemat)\b|दाम|कीमत|मूल्य|कितने का/i;
const stockWords=/\b(?:in stock|out of stock|available|availability|stock|mil(?:ega|egi))\b|स्टॉक|उपलब्ध|मिलेगा|मिलेगी/i;
const listingWords=/\b(?:products?|catalog(?:ue)?|buy|purchase|quote|variants?|colours?|colors?|sizes?|description|specifications|show me|details)\b|प्रोडक्ट|उत्पाद|खरीद|साइज़|साइज|रंग|वेरिएंट|विवरण/i;
const contextualWords=/\b(?:it|one|this|that|same|its|again|what about|and the|okay|yes)\b|इसका|उसका|इसकी|उसकी|वाला|वाली/i;
const inventoryWords=/\b(?:warehouse|storage|drop.?off|receiving|pallets? (?:spaces?|positions?)|jagah|occupancy|kh[a]*li|physically empty|space is empty|how full|store .* from|book|bookable|booking|reserve)\b|गोदाम|जगह|खाली|बुकिंग/i;
const nameFor=(product:Row,variant?:Variant)=>product.title+(variant?' · '+variant.title:'');
const speakable=(s:string)=>s.replace(/\s*·\s*/g,', ').replace(/\s+/g,' ').trim();

export async function answerCatalogue(message:string,previous:ProductContext|undefined,products:Row[],locale:VoiceLocale,preferWarehouse=false) {
  const hindi=locale==='hi-IN';
  const query=normalize(message);
  const published=products.filter(active);
  const explicit=published.filter(row=>[row.title,row.key,row.sku].some(value=>typeof value==='string'&&includes(query,normalize(value))));
  const distinct=explicit.filter(row=>!explicit.some(other=>other!==row&&normalize(other.title).length>normalize(row.title).length&&includes(normalize(other.title),normalize(row.title))));
  const prior=published.find(row=>row.key===previous?.product);
  const alias=variantAliases.slice().reverse().find(([,pattern])=>pattern.test(query))?.[0];
  const contextual=!!prior&&(contextualWords.test(query)||!!alias||(prior.variants??[]).some((variant:Variant)=>includes(query,normalize(variant.title))));
  const categories=published.filter(row=>row.category&&includes(query,normalize(row.category)));
  const catalogueIntent=listingWords.test(query)||priceWords.test(query)||stockWords.test(query);
  if((preferWarehouse||inventoryWords.test(query))&&!distinct.length)return null;
  if(!distinct.length&&!contextual&&!catalogueIntent&&!categories.length&&!previous?.choices?.length)return null;
  const queryTerms=new Set(terms(query));
  const scoped=previous?.choices?.length&&!distinct.length?published.filter(row=>previous.choices?.includes(row.key)):published;
  const partial=scoped.map(row=>({row,score:terms(row.title).filter(word=>queryTerms.has(word)).length})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
  const matches=distinct.length?distinct:contextual?[prior!]:categories.length?categories:partial.filter(x=>x.score===partial[0]?.score).map(x=>x.row);
  const directory='/products';
  if(matches.length!==1) {
    const showing=matches.slice(0,5);
    const examples=showing.map(row=>row.title).join(', ');
    if(showing.length) {
      const summary=hindi?'इनमें से किस उत्पाद के बारे में जानना चाहेंगे? '+examples+'।':'Which product do you mean? I found '+examples+'.';
      return {answer:summary,spoken:showing.length>2?(hindi?'कई उत्पाद मिले। कृपया उत्पाद का नाम बताइए।':'I found several products. Which product do you mean?'):summary,productContext:{choices:showing.map(row=>row.key)},link:directory,action:'catalogue'};
    }
    const answer=hindi?'कृपया उत्पाद का नाम या श्रेणी बताइए।':'Which product or category should I check?';
    return {answer,spoken:answer,productContext:previous,link:directory,action:'catalogue'};
  }

  const product=matches[0],variants:Variant[]=Array.isArray(product.variants)?product.variants:[];
  const named=variants.filter(v=>[v.key,v.title,v.sku].some(value=>value&&includes(query,normalize(value)))||
    (alias&&includes(normalize(v.title+' '+v.key),alias)));
  const same=previous?.product===product.key;
  const variant=named.length===1?named[0]:!alias&&!named.length&&same?variants.find(v=>v.key===previous.variant):undefined;
  const productContext={product:product.key,variant:variant?.key};
  const link='/products/'+encodeURIComponent(product.key)+(variant?'?variant='+encodeURIComponent(variant.key):'');
  const wantsPrice=priceWords.test(query),wantsStock=stockWords.test(query);
  const wantsDescription=/description|details|what (?:is|does)|specifications|विवरण|बताइए|विस्तार/.test(query);
  const name=nameFor(product,variant);
  const enquiry='/contact?service='+encodeURIComponent(name);
  if(product.priceType==='quote') {
    const answer=hindi?name+' की कीमत कोटेशन पर मिलेगी।':name+' is priced by quote.';
    return {answer,spoken:speakable(answer),link:product.quotes===false?link:enquiry,action:product.quotes===false?'product':'quote',productContext};
  }
  if((alias||named.length>1||(wantsPrice||wantsStock)&&variants.length>1)&&!variant) {
    const options=(named.length>1?named:variants).slice(0,8).map(v=>v.title).join(', ');
    const answer=hindi?product.title+' का कौन सा विकल्प चाहिए? '+options+'।':'Which '+product.title+' variant should I check? '+options+'.';
    return {answer,spoken:speakable(answer),link,action:'product',productContext};
  }
  const selected=variant??(variants.length===1?variants[0]:undefined);
  const rate=selected?.price??currentRate(product);
  const price=typeof rate==='number'&&Number.isFinite(rate)&&rate>=0?new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(rate):null;
  const stock=wantsStock?availableProductStock(product,selected,await list('order')):null;
  const displayName=nameFor(product,selected);
  const priceText=price==null?(hindi?displayName+' की मौजूदा कीमत की पुष्टि करनी होगी।':'I couldn’t verify the current price of '+displayName+'.'):
    hindi?displayName+' की कीमत '+price+' रुपये है।':displayName+' costs ₹'+price+'.';
  const stockText=stock==null?(hindi?'स्टॉक की पुष्टि करनी होगी।':'I couldn’t verify current stock.'):
    stock>=(product.minimum??1)?(hindi?stock+' यूनिट अभी उपलब्ध हैं।':stock+' units are currently available.'):
      (hindi?'ऑनलाइन खरीद के लिए पर्याप्त स्टॉक उपलब्ध नहीं है।':'There is insufficient stock for an online order.');
  const description=typeof product.description==='string'?product.description:'';
  const answer=wantsPrice||wantsStock?[wantsPrice?priceText:displayName+'.',wantsStock?stockText:undefined].filter(Boolean).join(' '):
    wantsDescription?displayName+'. '+description:
      variants.length>1&&!selected?(hindi?product.title+' के विकल्प हैं '+variants.slice(0,8).map(v=>v.title).join(', ')+'।':product.title+' comes in '+variants.slice(0,8).map(v=>v.title).join(', ')+'.'):priceText;
  const spoken=wantsDescription?speakable(description.split(/(?<=[.!?।])\s/).slice(0,2).join(' ')||answer):
    speakable(answer.replace(/₹\s*([\d,]+(?:\.\d+)?)/g,'$1 rupees'));
  return {answer,spoken,link:product.checkout===false&&product.quotes!==false?enquiry:link,
    action:product.checkout===false&&product.quotes!==false?'quote':'product',productContext:{product:product.key,variant:selected?.key}};
}
