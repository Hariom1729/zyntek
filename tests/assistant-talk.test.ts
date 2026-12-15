import assert from 'node:assert/strict';
import {test} from 'node:test';
import {answerLocale,detectSpokenLocale} from '@ml/analytics/assistant-language';
import {pickBestVoice,splitSpeechSentences} from '@ml/client/assistant-voice-client';
import {
  ALLOWED_VOICE_NAV_PATHS,
  inferCityMention,
  resolveVoiceUiCommand,
  sanitizeUiAction,
  toSpokenText,
} from '@ml/server/assistant-brain';

const origin=process.env.TEST_APP_URL??'http://localhost:3000';

test('splitSpeechSentences splits long English and Hindi (।) replies cleanly without dropping words',()=>{
  const en='ZYNTEK Ranchi Hub has 43 open pallet bays. Rates start at Rs. 1,299.50 per month! Would you like to hold a bay? We keep slots reserved for 10 minutes during Razorpay checkout.';
  const enChunks=splitSpeechSentences(en);
  assert.equal(enChunks.length,4);
  assert.ok(enChunks.join(' ').includes('Rs. 1,299.50'));
  assert.ok(enChunks.join(' ').includes('10 minutes'));
  assert.ok(enChunks.every(c=>c.length<=180));

  const hi='नमस्ते! मैं ZYNTEK से Zeni हूँ। रांची गोदाम में अभी खाली जगह उपलब्ध है। क्या आप ऑनलाइन स्लॉट बुक करना चाहते हैं?';
  const hiChunks=splitSpeechSentences(hi);
  assert.equal(hiChunks.length,4);
  assert.match(hiChunks[0],/नमस्ते!/);
  assert.match(hiChunks[1],/Zeni हूँ।/);
  assert.match(hiChunks[2],/रांची गोदाम/);

  // Long run-on clause gets soft-split under maxChunkChars
  const longText='ZYNTEK provides Amazon account management, Flipkart catalog optimization, Meesho dispatch operations, Myntra quality checks, JioMart onboarding, real-time 3D warehouse bay selection, GST invoicing, and automated courier tracking across India.';
  const longChunks=splitSpeechSentences(longText,120);
  assert.ok(longChunks.length>=2);
  assert.ok(longChunks.every(c=>c.length<=120));
});

test('pickBestVoice ranks natural Indian English and Hindi voices ahead of robotic fallbacks',()=>{
  const voices=[
    {name:'eSpeak en-IN robot',lang:'en-IN'},
    {name:'Microsoft Neerja Online (Natural) - English (India)',lang:'en-IN'},
    {name:'Samantha',lang:'en-US'},
    {name:'Google हिन्दी',lang:'hi-IN'},
    {name:'eSpeak Hindi',lang:'hi-IN'},
  ];
  assert.equal(pickBestVoice(voices,'en-IN')?.name,'Microsoft Neerja Online (Natural) - English (India)');
  assert.equal(pickBestVoice(voices,'hi-IN')?.name,'Google हिन्दी');
});

test('Hinglish and Hindi detection routes to hi-IN while English routes to en-IN',()=>{
  assert.equal(detectSpokenLocale('Kitne pallet slots khali hai?'),'hi-IN');
  assert.equal(detectSpokenLocale('Mujhe storage book karna hai price batao'),'hi-IN');
  assert.equal(detectSpokenLocale('क्या गोदाम में जगह खाली है?'),'hi-IN');
  assert.equal(detectSpokenLocale('Show available warehouse slots in Ranchi'),undefined);

  assert.equal(answerLocale('Price batao thermal labels ka','auto'),'hi-IN');
  assert.equal(answerLocale('Show thermal shipping labels','auto'),'en-IN');
  assert.equal(answerLocale('Show thermal shipping labels','hi-IN'),'hi-IN');
  assert.equal(answerLocale('Kitne slots khali hai?','en-IN'),'en-IN');
});

test('voice UI actions strictly allowlist safe ZYNTEK routes and reject unsafe paths',()=>{
  assert.ok(ALLOWED_VOICE_NAV_PATHS.has('/warehouse-booking'));
  assert.ok(ALLOWED_VOICE_NAV_PATHS.has('/products'));
  assert.equal(sanitizeUiAction({type:'NAVIGATE',path:'/admin'}),undefined);
  assert.equal(sanitizeUiAction({type:'NAVIGATE',path:'https://evil.example'}),undefined);
  assert.deepEqual(sanitizeUiAction({type:'NAVIGATE',path:'/warehouse-booking'}),{type:'NAVIGATE',path:'/warehouse-booking',label:undefined});
  assert.deepEqual(sanitizeUiAction({type:'TOGGLE_THEME',theme:'dark'}),{type:'TOGGLE_THEME',theme:'dark'});
  assert.equal(sanitizeUiAction({type:'OPEN_WHATSAPP',url:'javascript:alert(1)'}),undefined);

  const navCmd=resolveVoiceUiCommand('Open warehouse booking please','en-IN',null);
  assert.deepEqual(navCmd?.uiAction,{type:'NAVIGATE',path:'/warehouse-booking',label:undefined});

  const themeCmd=resolveVoiceUiCommand('Switch to dark mode','en-IN',null);
  assert.deepEqual(themeCmd?.uiAction,{type:'TOGGLE_THEME',theme:'dark'});

  const hiNav=resolveVoiceUiCommand('Products dikhao','hi-IN',null);
  assert.deepEqual(hiNav?.uiAction,{type:'NAVIGATE',path:'/products',label:undefined});

  assert.equal(toSpokenText('**Bold** [Click](https://example.com) https://zyntek.in `code`'),'Bold Click code');
});

test('multi-turn context resolution and live zero-key /api/chat responses work with zero API keys',async()=>{
  assert.equal(inferCityMention('How much per month?',[{role:'user',text:'Check Bangalore warehouse'}]),'Bangalore');

  const ask=async(body:Record<string,unknown>)=>{
    const res=await fetch(origin+'/api/chat',{
      method:'POST',
      headers:{origin,'Content-Type':'application/json','x-forwarded-for':'198.51.100.77'},
      body:JSON.stringify(body),
    });
    assert.equal(res.status,200,await res.clone().text());
    return res.json();
  };

  // 1. Live product catalog lookup (50 products) with zero keys
  const prd=await ask({message:'What is the price of digital parcel weighing scale?',mode:'avatar',locale:'auto'});
  assert.equal(prd.locale,'en-IN');
  assert.match(prd.answer,/Weighing Scale/i);
  assert.match(prd.answer,/₹/);

  // 1b. Multi-variant product lookup prompts cleanly for variant choice
  const multiVar=await ask({message:'What is the price of desktop thermal label printer?',mode:'avatar',locale:'auto'});
  assert.match(multiVar.answer,/USB Desktop Edition/i);

  // 2. Multi-turn follow-up carrying Bangalore/Ranchi context
  const followUp=await ask({
    message:'How much per month and what is GST?',
    history:[
      {role:'user',text:'Check Ranchi warehouse'},
      {role:'assistant',text:'Ranchi Fulfillment Hub has open positions.'},
    ],
    mode:'avatar',
    locale:'auto',
  });
  assert.match(followUp.answer,/Ranchi|GST|18%/i);
  assert.ok(followUp.spoken.length>15);

  // 3. Hinglish greeting & response
  const hiGreet=await ask({message:'Namaste',mode:'avatar',locale:'auto'});
  assert.equal(hiGreet.locale,'hi-IN');
  assert.match(hiGreet.answer,/नमस्ते/);

  // 4. Voice UI command via live API
  const darkCmd=await ask({message:'Switch to dark mode',mode:'avatar',locale:'auto'});
  assert.deepEqual(darkCmd.uiAction,{type:'TOGGLE_THEME',theme:'dark'});

  const navCmd=await ask({message:'Open products page',mode:'avatar',locale:'auto'});
  assert.deepEqual(navCmd.uiAction,{type:'NAVIGATE',path:'/products'});
});
