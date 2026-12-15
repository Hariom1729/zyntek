import {SERVICE_MEDIA_KEYS} from './media-manifest';

export const groups = [
  {key:'marketplace-management',anchor:'account-management',title:'Marketplace Account Management',icon:'Store',description:'Run your seller accounts with support for everyday operations, listings and account health.'},
  {key:'growth-services',anchor:'growth-services',title:'Ecommerce Growth Services',icon:'TrendingUp',description:'Improve how customers find your products and plan your next stage of marketplace growth.'},
  {key:'fulfillment',anchor:'fulfillment',title:'Fulfillment & Warehouse',icon:'Warehouse',description:'Store your goods and get support with inventory, order processing, dispatch and returns.'},
  {key:'quick-commerce',anchor:'quick-commerce',title:'Quick Commerce & Reconciliation',icon:'Zap',description:'Onboard onto Blinkit, Zepto & Instamart with dark-store staging and weekly settlement audits.'},
];
const names = [
  ['Amazon Account Management','Flipkart Account Management','Meesho Account Management','Myntra Account Management','JioMart Account Management','All Online Platforms'],
  ['Amazon Seller Account Strategy','Amazon Seller Account Management','Flipkart Seller Account Management','Product Listing and Catalog Management','International Amazon Marketplace Expansion','PPC Advertising Management','Account Health Management','Brand Registry Support','GST and Compliance Assistance','Product Launch Planning','Ecommerce Business Consultation','Marketplace Growth Strategy'],
  ['Warehouse Storage','Inventory Management','Order Processing','Pick and Pack Service','Packing','Dispatch Management','Return Management','Product Quality Check','Stock Management','Shipping Label Printing','Complete Order Fulfillment'],
];
const descriptions=[
  ['Manage Amazon listings, pricing, inventory, seller cases and account health.','Manage Flipkart listings, catalogues and seller account performance.','Keep Meesho listings, inventory and seller operations organised.','Support Myntra seller operations for fashion and lifestyle brands.','Set up and maintain your JioMart listings and daily seller operations.','Discuss support for marketplaces beyond the platforms listed here.'],
  ['Set priorities for your Amazon catalogue, promotions and seller operations.','Coordinate daily Amazon seller operations, listings and performance checks.','Coordinate catalogue, updates and daily seller work on Flipkart.','Create and improve marketplace listings using accurate product information.','Plan catalogue and operations for selling on international Amazon marketplaces.','Set up and manage pay-per-click campaigns against agreed goals and budgets.','Monitor marketplace account health and address policy or operational issues.','Prepare information and documentation for eligible brand registry applications.','Organise GST information and documents needed for marketplace compliance.','Plan launch tasks across catalogue, inventory and promotions.','Review your ecommerce operations with a ZYNTEK specialist.','Set growth priorities across marketplaces, catalogue and operations.'],
  ['Arrange organised storage for marketplace goods based on available space.','Track stock movement and maintain records of marketplace inventory.','Coordinate incoming orders and prepare them for fulfillment.','Pick ordered items and pack them according to agreed requirements.','Select and apply packaging for the items being dispatched.','Coordinate outgoing goods, dispatch records and carrier handover.','Receive, inspect and record returned products.','Check products against agreed requirements before packing or dispatch.','Keep records of available stock and stock movements.','Prepare shipping labels to match marketplace or carrier requirements.','Coordinate order processing, picking, packing and dispatch.'],
];
export const slug = (value:string) => value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const servicePhotoThemes = [
  ['marketplace','home','ecommerce-accessories','fashion','grocery','international'],
  ['growth','electronics','personal-care','listing','international','advertising','support','brand','compliance','beauty','health','advertising'],
  ['racks','inventory','order-desk','pick','pack','dispatch','returns','quality','stock','label','fulfillment'],
];
export const services=names.flatMap((items,group)=>items.map((title,index)=>{
  const key=slug(title);
  return {
    key,title,group:groups[group].key,description:descriptions[group][index],
    fullDescription:descriptions[group][index]+' ZYNTEK agrees a scope with you based on your products, current operations and business goals.',
    audience:group===2?'Sellers who need help storing or fulfilling marketplace inventory.':'Online sellers who want support with their marketplace operations.',
    requirements:group===2?'Share the types and quantities of goods, handling needs and expected dates.':'Share your marketplace, product categories, current setup and priorities. Keep account credentials private.',
    benefits:group===2?['Clear responsibilities for stock and orders','Visibility into agreed warehouse tasks']:['A clear plan for the service','One point of contact for agreed operations'],
    process:['Share your requirements','Agree the scope','Review progress with ZYNTEK'],
    seoTitle:title,seoDescription:descriptions[group][index],priceType:'quote',cta:'Request a quote',
    gallery:[],fallbackMedia:SERVICE_MEDIA_KEYS[key]??('stock-'+servicePhotoThemes[group][index]),faqs:[],featured:[0,3,5,11].includes(index)||group===2&&[1,3,5,6,10].includes(index),published:true,sort:group*100+index,
  };
}));
export const settings={
  brand:'ZYNTEK',logo:'',phone:'+91 73197 70399',email:'zyntekranchi@gmail.com',address:'Ranchi, Jharkhand, India',whatsapp:'917319770399',gst:'',socials:[],
  headline:'Scale your marketplace business with smarter fulfillment.',
  description:'From marketplace account management and product listings to warehousing, inventory, packing, dispatch, and returns, ZYNTEK helps businesses build, manage, and grow across online platforms.',
  primaryCTA:'Book a Warehouse Slot',secondaryCTA:'Talk to an Expert',hero:'/warehouse.jpg',heroAlt:'Warehouse aisle with tall racks of boxed inventory',
  trust:'Marketplace management and fulfillment in one place',announcement:'End-to-end marketplace management and warehouse fulfillment for growing brands.',
  statistics:[],platforms:['Amazon','Flipkart','Meesho','Myntra','JioMart','All Online Platforms'],
  steps:['Share your business requirements','Choose marketplace or warehouse services','Book a slot or approve the service quote','Track operations, inventory and growth'],
  benefits:['One partner for marketplace management and fulfillment','Better inventory visibility','Faster order processing','Fewer listing errors','Better marketplace compliance','More organised warehouse operations','Centralised reporting','Dedicated customer support','Scalable operations for growing brands'],
  finalHeadline:'Ready to simplify your marketplace operations?',
  about:'ZYNTEK helps businesses manage marketplace accounts and organise the physical work of storing, preparing and dispatching products.',
};
export const faqs=[
 ['Can I book warehouse storage online?','You can book when a facility has published receiving slots. If booking is closed, send a storage enquiry.'],
 ['How is warehouse pricing calculated?','Your quote uses facility rates, storage type, capacity, dates, selected services and applicable taxes.'],
 ['Is there a minimum storage requirement?','Minimums depend on the storage type and facility. Tell us what you need to store.'],
 ['What do you need to start marketplace management?','Share your marketplace, product catalogue, objectives and current seller setup.'],
 ['Can ZYNTEK manage inventory and returns?','ZYNTEK offers inventory tracking, stock management and return handling. The team can confirm the scope for your business.'],
 ['Which marketplaces does ZYNTEK support?','ZYNTEK works with Amazon, Flipkart, Meesho, Myntra and JioMart. Ask about other marketplaces.'],
 ['Can I request product listing support?','Yes. Share your product data and images through a service enquiry to discuss the catalogue scope.'],
 ['Which payment methods are available?','For eligible orders, the hosted checkout displays payment methods enabled for the merchant.'],
 ['How do I request a refund?','Contact the team with your booking or order reference. See the terms presented before checkout.'],
 ['How long does a service take?','Timelines depend on your catalogue, requested work and operational capacity. The team can confirm the plan after reviewing your requirements.'],
];
