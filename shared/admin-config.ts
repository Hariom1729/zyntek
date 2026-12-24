export const areas=[
  ['overview','Overview',''],['inbox','Daily Ops Inbox','booking'],['receiving','QR Check-In & Receipts','booking'],['verifications','Verifications','customer'],['control-center','Website & Pricing',''],['analytics','Analytics','analytics'],['saas-analytics','SaaS Analytics','analytics'],['plans','Plans & Rates','warehouse'],['customers','Customers and Leads','customer'],['leads','Leads','lead'],
  ['services','Services','service'],['products','Products','product'],['categories','Categories','category'],
  ['warehouses','Warehouses','warehouse'],['warehouse-layout-editor','Warehouse layout editor','warehouse'],['calendar','Booking calendar','slot'],['bookings','Bookings','booking'],
  ['orders','Orders','order'],['payments','Payments','payment'],['refunds','Refunds','payment'],['coupons','Coupons','coupon'],['testimonials','Testimonials','testimonial'],
  ['faqs','FAQs','faq'],['blog','Resources','blog'],['chatbot','Chatbot settings','chatbot'],['transcripts','Chat transcripts','chatbot'],
  ['support','Support requests','ticket'],['notifications','Notifications','notification'],['system','System Health','notification'],['media','Media library','media'],
  ['content','Legal content','legal'],['seo','SEO settings','seo'],['settings','Website settings','settings'],
  ['users','Users & Roles','customer'],['team','Team members','team'],['roles','Roles and permissions','role'],['audit-logs','Audit logs','audit'],
  ['employees','Employees & IDs','employee'],['attendance','QR Attendance','attendance'],
];
export const editable:Record<string,Record<string,unknown>>={
  service:{title:'',group:'marketplace-management',description:'',fullDescription:'',audience:'',requirements:'',benefits:[],process:[],faqs:[],gallery:[],priceType:'quote',price:0,checkout:false,tax:0,cta:'Request a quote',seoTitle:'',seoDescription:'',featured:false,published:true,sort:0},
  product:{title:'',sku:'',category:'',description:'',priceType:'fixed',price:0,salePrice:null,scheduledPrice:0,scheduledAt:'',stock:0,minimum:1,tax:0,shipping:0,checkout:false,quotes:true,featured:false,published:false,sort:0,gallery:[],variants:[],tags:[],specifications:'',benefits:[],shippingInfo:'',returnInfo:'',seoTitle:'',seoDescription:''},
  warehouse:{assistantMetrics:[],title:'',address:'',contact:'',description:'',open:false,published:true,openingHours:'',terms:'',restrictions:'',arrival:'',blockedDates:[],cutoffHours:0,dailyArrivals:0,minDays:1,maxDays:365,tax:0,handling:0,inboundRate:0,skuRate:0,depositPercent:100,units:[{key:'pallet',title:'Pallet storage',capacity:0,minimum:1,rate:0,period:'day'}],addons:[]},
  slot:{title:'',facility:'',date:'',time:'09:00',capacity:1,published:true},
  faq:{title:'',answer:'',published:true,sort:0},
  testimonial:{title:'',company:'',industry:'',image:'',video:'',rating:5,quote:'',published:false,sort:0},
  category:{title:'',description:'',published:true,sort:0},
  blog:{title:'',contentType:'article',description:'',body:'',gallery:[],seoTitle:'',seoDescription:'',published:false},
  legal:{title:'',body:'',seoTitle:'',seoDescription:'',published:false},
  coupon:{type:'percent',value:0,minimum:0,applies:'all',expires:'',usageLimit:0,published:false},
  settings:{brand:'',logo:'',phone:'',email:'',address:'',whatsapp:'',gst:'',hero:'',heroAlt:'',headline:'',description:'',announcement:'',primaryCTA:'',primaryCTALink:'/warehouse-booking',secondaryCTA:'',secondaryCTALink:'/contact',showPlatforms:true,heroSlides:[],trust:'',finalHeadline:'',about:'',platforms:[],steps:[],benefits:[],statistics:[],socials:[],editorial:[],workflow:[],footerLinks:[]},
  chatbot:{name:'',welcome:'',avatar:'',tone:'',suggestions:[],voice:true,voiceName:'',knowledge:[],retentionDays:30,hours:'',handoff:''},
  seo:{seoTitle:'',seoDescription:'',keywords:[],socialImage:'',noindex:false,redirect:''},
  role:{permissions:[]},
  lead:{status:'new',notes:''},
  ticket:{status:'open',reply:''},
  order:{status:'paid'},
};
export const options:Record<string,string[]>={
  'service.group':['marketplace-management','growth-services','fulfillment'],'service.priceType':['quote','fixed','starting'],
  'product.priceType':['fixed','quote'],'coupon.type':['fixed','percent'],'coupon.applies':['all','booking','order'],
  'lead.status':['new','contacted','qualified','won','closed'],'ticket.status':['open','in-progress','closed'],
  'blog.contentType':['article','case-study'],
  'order.status':['paid','packed','shipped','completed'],
};
export const fieldLabel=(field:string)=>({seoTitle:'SEO title',seoDescription:'SEO description',heroAlt:'Hero image alt text',gst:'GSTIN',primaryCTA:'Primary action label',secondaryCTA:'Secondary action label',sku:'SKU',tax:'GST / tax (%)',capacity:'Maximum arrivals',warehouse:'Facility'}[field]??field.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase()));
