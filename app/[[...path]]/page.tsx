import {WarehouseAdmin,WarehousePublic} from '@/components/warehouse-pages';
import {mappedFacilities} from '@/lib/warehouse-spaces';
import Link from 'next/link';
import type {Metadata} from 'next';
import {notFound,redirect,permanentRedirect} from 'next/navigation';
import {ArrowRight,Check,Package} from 'lucide-react';
import {get,list,active,type Row} from '@/lib/db';
import {Problem,user} from '@/lib/auth';
import {groups,settings,faqs as defaultFaqs} from '@/lib/seed-data';
import {PinCodeReachStrip} from '@/components/hub-network-map';
import {ImpactWall} from '@/components/impact-wall';
import {WorkflowComparison} from '@/components/workflow-comparison';
import {SmartFaq} from '@/components/smart-faq';
import {TrackLookup} from '@/components/track-lookup';
import {PalletPreviewer,type CrossSellProduct} from '@/components/pallet-previewer';
import {BlogPlaybookArticle,BlogPlaybookIndex} from '@/components/blog-playbooks';
import {mergePlaybooksWithCms} from '@/lib/playbooks-data';
import {amountINR,currentRate,dayInIndia,paymentMode} from '@/lib/commerce';
import {homePathForRole,isAdminRole,isCustomerRole} from '@/lib/portal-shared';
import {Account,Dashboard,SellerPortalPage} from '@/components/dashboard';
import {EmptyState,ImageFrame,ImageGallery,ImageReveal,RelatedRail,ScrollReveal} from '@/components/cinematic';
import {AnimatedCard,AnimatedCardGrid,ParallaxCardImage} from '@/components/animated-card';
import {publicMedia,resolvedVisual} from '@/lib/media';
import {SITE_SLOT_DEFAULT_MEDIA_KEYS} from '@/lib/media-manifest';
import {cataloguePhotos,decorateCatalogue,dedupeServiceVisuals} from '@/lib/catalogue-media';
import {ProductDetail} from '@/components/product-detail';
import {siteImageSlots,visuals,type Visual} from '@/lib/visuals';
import {AuthForm,BookingForm,Cart,CartAdd,ContactForm,CookieChoices} from '@/components/interactive';
import {CatalogueServiceCard,ContactPage,FAQ,Home,PageIntro,ProductCard,ProductIndex,PublicFrame,ServiceIndex,Steps,cleanRows} from '@/components/public';
export const dynamic='force-dynamic';
type Args={params:Promise<{path?:string[]}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
const titles:Record<string,string>={
  warehouses:'Warehouse Directory',services:'Ecommerce Services',products:'Product Catalogue','warehouse-booking':'Warehouse Slot Booking',contact:'Contact',about:'About',seller:'Seller Hub',
  track:'Track Order & Booking','how-it-works':'How It Works',faq:'Frequently Asked Questions',blog:'Resources',cart:'Your Cart',checkout:'Checkout',login:'Sign In',register:'Create an Account',
  'privacy-policy':'Privacy Policy',terms:'Terms and Conditions','refund-policy':'Refund Policy','shipping-policy':'Shipping Policy','cookie-policy':'Cookie Policy',
  'ecommerce-services-india':'Ecommerce Services in India','warehouse-services-ranchi':'Warehouse Services in Ranchi',
};
const aliases:Record<string,string>={
  'marketplace-account-management':'/marketplace-management','warehouse-storage':'/services/warehouse-storage',
  'amazon-account-management':'/services/amazon-account-management','flipkart-account-management':'/services/flipkart-account-management',
  'product-listing-services':'/services/product-listing-and-catalog-management','ecommerce-fulfillment':'/fulfillment',
  'inventory-management':'/services/inventory-management','pick-and-pack-services':'/services/pick-and-pack-service',
  'order-fulfillment':'/services/complete-order-fulfillment','return-management':'/services/return-management',
};
const legalPaths=['privacy-policy','terms','refund-policy','shipping-policy','cookie-policy'];
const privatePaths=['account','seller','admin','cart','checkout','login','register'];
const entries:Record<string,string>={products:'product',services:'service',blog:'blog'};
const base=()=>process.env.APP_URL??'http://localhost:3000';
const url=(path:string)=>new URL(path,base()).href;
const website=async():Promise<Row>=>await get('settings','website')??({...settings,kind:'settings',key:'website',ownerId:null,updatedAt:'',createdAt:''});
function Schema({items}:{items:unknown[]}) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify({'@context':'https://schema.org','@graph':items}).replace(/</g,'\\u003c')}}/>;
}
export async function generateMetadata({params}:Args):Promise<Metadata> {
  const path=(await params).path??[], [section='',slug]=path, pathname='/'+path.join('/');
  const [site,seo,detail]=await Promise.all([website(),get('seo',pathname),slug&&entries[section]?get(entries[section],slug):null]);
  const group=groups.find(g=>g.key===section);
  const title=seo?.seoTitle||detail?.seoTitle||detail?.title||group?.title||titles[section]||(section?'Account':site.brand);
  const fullTitle=!section&&!seo?.seoTitle?(site.brand||'ZYNTEK'):title+' | '+site.brand;
  const description=seo?.seoDescription||detail?.seoDescription||detail?.description||group?.description||site.description;
  const noindex=privatePaths.includes(section)||section==='warehouse-booking'&&['checkout','confirmation'].includes(slug??'')||seo?.noindex===true||!!detail&&!active(detail);
  const catalogueImage=detail&&['product','service'].includes(detail.kind)?cataloguePhotos(detail,await publicMedia())[0]:undefined;
  const image=seo?.socialImage||catalogueImage?.src||detail?.gallery?.[0]||(site.hero&&site.hero!=='/warehouse.jpg'?site.hero:visuals.hero.src);
  return {title:{absolute:fullTitle},description,alternates:{canonical:url(pathname)},keywords:seo?.keywords,
    robots:noindex?{index:false,follow:false}:undefined,
    openGraph:{title:fullTitle,description,url:url(pathname),images:image?[{url:url(image),alt:catalogueImage?.alt??detail?.title??site.heroAlt}]:[]},
    twitter:{card:'summary_large_image',title:fullTitle,description,images:image?[url(image)]:[]}};
}
export default async function Page({params,searchParams}:Args) {
  const path=(await params).path??[];
  const [section='',slug]=path,pathname='/'+path.join('/');
  const query=Object.fromEntries(Object.entries(await searchParams).map(([key,value])=>[key,Array.isArray(value)?value[0]:value]));
  const [site,current,seo]=await Promise.all([website(),user(),get('seo',pathname)]);
  if(aliases[section]&&!slug) permanentRedirect(aliases[section]);
  if(seo?.redirect&&seo.redirect!==pathname&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect)) permanentRedirect(seo.redirect);
  if(section==='admin'&&(slug==='warehouse-layout-editor'||slug==='warehouses'&&path.length>2)) {
    if(!current)redirect('/login?next='+encodeURIComponent(pathname));
    if(!isAdminRole(current.role))redirect(homePathForRole(current.role));
    try{return await WarehouseAdmin({path,query,current,brand:site.brand});}
    catch(error){if(error instanceof Problem&&error.status===404)notFound();throw error;}
  }
  if(section==='admin') {
    if(path.length>2)notFound();
    if(!current)redirect('/login?next='+encodeURIComponent(pathname));
    if(!isAdminRole(current.role))redirect(homePathForRole(current.role));
    return <Dashboard current={current} area={slug==='booking-calendar'?'calendar':slug??'overview'} query={query} brand={site.brand}/>;
  }
  if(section==='seller') {
    if(path.length>2)notFound();
    if(!current)redirect('/login?next='+encodeURIComponent(pathname));
    if(isCustomerRole(current.role))redirect('/account?upgrade=seller');
    return <SellerPortalPage current={current} section={slug??''} brand={site.brand}/>;
  }
  if(path.length>2&&section!=='warehouse-booking')notFound();
  if(path.length>3)notFound();
  if(section==='account') {
    if(!current)redirect('/login?next='+encodeURIComponent(pathname));
    return <Account current={current} section={slug??''} receipt={query.receipt} confirmation={query.confirmation} upgrade={query.upgrade} brand={site.brand}/>;
  }
  const [assistant,assets]=await Promise.all([get('chatbot','settings'),publicMedia()]);
  if(assistant)assistant.visual=resolvedVisual(assets,assistant.avatarMedia);
  site.visuals=Object.fromEntries(siteImageSlots.map(([field])=>{
    const name=field.replace(/Media$/,'');
    const defaultKey=SITE_SLOT_DEFAULT_MEDIA_KEYS[name];
    return [name,resolvedVisual(assets,site[field],defaultKey?assets.get(defaultKey):undefined)];
  }));
  site.visuals.warehouseBooking=assets.get(SITE_SLOT_DEFAULT_MEDIA_KEYS.warehouseBooking);
  const decorate=(row:Row)=>decorateCatalogue(row,assets);
  if(section==='warehouses'||section==='warehouse-booking'&&(slug||query.legacy!=='1'&&(await mappedFacilities()).length>0)) {
    if(section==='warehouse-booking'&&!slug&&query.facility&&(await mappedFacilities()).some(row=>row.key===query.facility)){
      const params=new URLSearchParams(Object.entries(query).filter(([key,value])=>['start','end','quantity','type','billing'].includes(key)&&value) as [string,string][]);
      redirect('/warehouse-booking/'+encodeURIComponent(query.facility)+'/map?'+params);
    }
    try{return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant} checkoutPage>{await WarehousePublic({path,query,current})}</PublicFrame>;}
    catch(error){if(error instanceof Problem&&error.status===404)notFound();throw error;}
  }
  const company={'@type':['Organization','LocalBusiness'],'@id':url('/#business'),name:site.brand,url:url('/'),email:site.email,telephone:site.phone,address:{'@type':'PostalAddress',streetAddress:site.address,addressCountry:'IN'}};
  const schema:unknown[]=[company,{'@type':'WebSite',name:site.brand,url:url('/')}];
  if(section) schema.push({'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:url('/')},{'@type':'ListItem',position:2,name:titles[section]??groups.find(g=>g.key===section)?.title??section,item:url('/'+section)},...(slug?[{'@type':'ListItem',position:3,name:slug.replaceAll('-',' '),item:url(pathname)}]:[])]});
  let content:React.ReactNode;
  const group=groups.find(g=>g.key===section);
  const products=async()=>cleanRows(await list('product')).map(decorate);
  const crossSellFor=async(excludeSlug?:string):Promise<CrossSellProduct[]>=>{
    const items=await products();
    return items.filter(p=>p.key!==excludeSlug).slice(0,4).map(p=>({
      key:p.key,
      title:p.title,
      category:p.category,
      priceInr:p.priceType!=='quote'&&p.price!=null?Number(currentRate(p)):null,
      imageSrc:p.thumbnail?.src,
      imageAlt:p.thumbnail?.alt,
    }));
  };
  const services=async()=>cleanRows(await list('service')).map(decorate);
  const faqs=async()=>cleanRows(await list('faq'));
  const warehouses=async()=>cleanRows(await list('warehouse')).filter(w=>w.open&&w.address?.trim());
  if(slug&&!entries[section]) notFound();
  if(!section) {
    const [svc,prd,faq,stories,facilities,mapped]=await Promise.all([services(),products(),faqs(),list('testimonial'),warehouses(),mappedFacilities()]);
    const heroImg=site.visuals.hero??visuals.hero;
    const featuredGroupSrcs=[
      heroImg.src,
      (site.visuals.marketplace??visuals.marketplace).src,
      (site.visuals.growth??assets.get('stock-growth')??visuals.marketplace).src,
      (site.visuals.warehouse??assets.get('stock-racks')??visuals.hero).src,
      (site.visuals.warehouseBooking??site.visuals.fulfillment??visuals.fulfillment).src,
    ];
    const featuredList=dedupeServiceVisuals(svc.filter(row=>row.featured).slice(0,12),assets,featuredGroupSrcs);
    const featuredByKey=new Map(featuredList.map(row=>[row.key,row]));
    const homeServices=svc.map(row=>featuredByKey.get(row.key)??row);
    const mappedSet=new Set(mapped.map(m=>m.key));
    const facilityList=facilities.map(w=>({...w,mapped:mappedSet.has(w.key)}));
    content=<Home site={site} services={homeServices} products={prd} faqs={faq} testimonials={cleanRows(stories).map(row=>({...row,visual:resolvedVisual(assets,row.imageMedia)}))} warehouses={facilityList}/>;
  } else if(section==='services'&&slug) {
    const item=await get('service',slug);
    if(!item||!active(item))notFound();
    schema.push({'@type':'Service',name:item.title,description:item.description,url:url(pathname),provider:{'@id':url('/#business')},areaServed:'India'});
    const serviceImages=cataloguePhotos(item,assets);
    const image=serviceImages[0]??visuals.fulfillment;
    const [publishedServices,stories,questions]=await Promise.all([services(),list('testimonial'),faqs()]);
    const related=dedupeServiceVisuals(publishedServices.filter(row=>row.key!==item.key&&row.group===item.group).slice(0,6),assets);
    const testimonial=cleanRows(stories).find(row=>row.service===item.key)||cleanRows(stories)[0];
    const serviceFaqs=item.faqs?.length?item.faqs.map((faq:Row,index:number)=>({...faq,key:String(index)})):
      questions.filter(row=>item.group==='fulfillment'?/warehouse|fulfillment|storage|stock|scope/i.test(row.title):/marketplace|service|listing/i.test(row.title)).slice(0,3);
    const quoteLink='/contact?service='+encodeURIComponent(item.title);
    content=<>
      <section className="service-detail-hero"><div className="shell two-col">
        <div className="service-detail-intro">
          <div className="breadcrumb"><Link href="/">Home</Link><span>/</span><Link href="/services">Services</Link></div>
          <h1>{item.title}</h1><p>{item.description}</p>
          <div className="actions"><Link className="button" href={quoteLink}>{item.cta||'Request a quote'}<ArrowRight size={16}/></Link>
            {item.group==='fulfillment'&&<Link href="/warehouse-booking" className="button secondary">Book warehouse space</Link>}</div>
        </div>
        <ImageReveal image={image} sizes="(max-width: 760px) 100vw, 53vw"/>
      </div></section>
      <section className="shell section two-col service-detail-content">
        <div className="prose">
          <h2>Who it’s for</h2><p>{item.audience}</p><h2>What {site.brand} does</h2><p>{item.fullDescription}</p>
          <h2>What to provide</h2><p>{item.requirements}</p>
          {!!item.benefits?.length&&<><h2>Benefits</h2><ul>{item.benefits.map((benefit:string)=><li key={benefit}>{benefit}</li>)}</ul></>}
          {!!item.process?.length&&<><h2>How it works</h2><AnimatedCardGrid as="ol" className="service-process" disableParallax>{item.process.map((step:string)=><AnimatedCard as="li" key={step} interactive={false} disableParallax>{step}</AnimatedCard>)}</AnimatedCardGrid></>}
          {serviceImages.length>1&&<ImageGallery images={serviceImages}/>}
          {!!serviceFaqs.length&&<><h2>Common questions</h2><FAQ rows={serviceFaqs}/></>}
          {testimonial&&<figure className="service-testimonial"><blockquote>{testimonial.quote}</blockquote><figcaption>{testimonial.title} · {testimonial.company}</figcaption></figure>}
        </div>
        <AnimatedCard as="aside" interactive={false} disableParallax className="panel quote-panel raised-panel"><h3>Pricing and availability</h3><p>{item.priceType==='quote'?'Request pricing for your requirements.':(item.priceType==='starting'?'Starting from ':'')+amountINR(item.price*100)}</p>
          <Link href={quoteLink} className="button">{item.cta||'Request a quote'}<ArrowRight size={16}/></Link>
          {item.priceType==='fixed'&&item.checkout&&<CartAdd product={item.key} service/>}
        </AnimatedCard>
      </section>
      {!!related.length&&<section className="shell section service-related"><h2>Related services</h2><RelatedRail label="Related services">{related.map(row=><CatalogueServiceCard item={row} key={row.key} disableParallax/>)}</RelatedRail></section>}
    </>;
  } else if(section==='services'||group) content=<ServiceIndex services={dedupeServiceVisuals(await services(),assets)} group={group} query={query.q} packagingProducts={group?.key==='fulfillment'?await crossSellFor():[]}/>;
  else if(section==='products'&&slug) {
    const item=await get('product',slug);
    if(!item||!active(item))notFound();
    const inStock=item.stock>0||item.variants?.some((variant:Row)=>variant.stock>0);
    const price=item.priceType!=='quote'?Number(currentRate(item)):null;
    const productImages=cataloguePhotos(item,assets);
    const variants=(item.variants??[]).map(({key,title,stock,sku,price,imageMedia}:Row)=>({
      key,title,stock,sku,price,image:resolvedVisual(assets,imageMedia),
    }));
    schema.push({'@type':'Product',name:item.title,description:item.description,sku:item.sku,
      image:productImages.filter(photo=>photo.caption!=='Category illustration').map(photo=>url(photo.src)),
      ...(price!=null?{offers:{'@type':'Offer',price,priceCurrency:'INR',availability:'https://schema.org/'+(inStock?'InStock':'OutOfStock'),url:url(pathname)}}:{})});
    const [related,crossSell]=await Promise.all([
      products().then(all=>all.filter(row=>row.key!==slug&&row.category===item.category).slice(0,8)),
      crossSellFor(slug),
    ]);
    const quote=item.quotes!==false?<Link className="button" href={'/contact?service='+encodeURIComponent(item.title)}>Request a quote <ArrowRight size={16}/></Link>:undefined;
    content=<><PageIntro label="Products" title={item.title} description={item.category}/>
      <ProductDetail product={item.key} images={productImages} variants={variants} minimum={item.minimum??1}
        price={price} initialVariant={query.variant} checkout={item.checkout&&price!=null&&inStock} quote={quote}>
        <h2>{price==null?'Request a quote':amountINR(price*100)}</h2>
        <p className={'stock-indicator'+(inStock?' is-in-stock':'')}><i aria-hidden="true"/>{inStock?'In stock':'Availability on request'} · SKU {item.sku}</p>
        <p>{item.description}</p>
        {item.specifications&&<><h3>Specifications</h3><p>{item.specifications}</p></>}
        <PinCodeReachStrip productTitle={item.title}/>
        {(item.benefits?.length>0||item.shippingInfo||item.returnInfo)&&<div className="accordion-group">
          {item.benefits?.length>0&&<details><summary>Key benefits</summary><ul>{item.benefits.map((benefit:string)=><li key={benefit}>{benefit}</li>)}</ul></details>}
          {item.shippingInfo&&<details><summary>Shipping information</summary><p>{item.shippingInfo}</p></details>}
          {item.returnInfo&&<details><summary>Returns &amp; warranty</summary><p>{item.returnInfo}</p></details>}
        </div>}
      </ProductDetail>
      <section className="shell section"><PalletPreviewer initialSpec={item.specifications} productTitle={item.title} crossSellProducts={crossSell}/></section>
      {!!related.length&&<section className="shell section"><h2>Related products</h2><RelatedRail>{related.map(row=><ProductCard key={row.key} item={row} disableParallax/>)}</RelatedRail></section>}</>;
  } else if(section==='products') {
    const rows=(await list('product')).filter(active).map(decorate);
    if(query.sort==='popularity') {
      const purchases=(await list('order')).filter(order=>['paid','packed','shipped','completed'].includes(order.status));
      const quantities=new Map<string,number>();
      for(const order of purchases) for(const line of order.items??[]) if(!line.service) quantities.set(line.product,(quantities.get(line.product)??0)+line.quantity);
      for(const row of rows) row.popularity=quantities.get(row.key)??0;
    }
    content=<ProductIndex products={rows} query={query} emptyImage={site.visuals.empty}/>;
  }
  else if(section==='warehouse-booking') {
    const [openFacilities,slots,allWarehouses]=await Promise.all([warehouses(),list('slot'),list('warehouse')]);
    const mapped=new Set((await mappedFacilities()).map(row=>row.key));
    const facilities=openFacilities.filter(row=>!mapped.has(row.key));
    const available=cleanRows(slots).filter(slot=>slot.date>=dayInIndia()&&facilities.some(w=>w.key===slot.facility&&!w.blockedDates?.includes(slot.date)));
    const bookable=facilities.filter(w=>available.some(slot=>slot.facility===w.key));
    const gallery=[...new Map(cleanRows(allWarehouses).flatMap(w=>(w.galleryMedia??[]).flatMap((id:string)=>assets.get(id)?[[id,assets.get(id)!] as const]:[]))).values()];
    const prefill=Object.fromEntries(Object.entries(query).filter(([field])=>['facility','unit','slot','start','end','quantity'].includes(field)));
    content=<><PageIntro title="Book warehouse space" description="Select your storage dates and receiving appointment, then review an itemised quote."/><section className="shell section">
      {bookable.length?<BookingForm facilities={bookable.map(({key,title,units,addons,depositPercent,openingHours,restrictions})=>({key,title,units,addons,depositPercent,openingHours,restrictions}))}
        slots={available.map(({key,date,time,facility})=>({key,date,time,facility}))} paymentReady={paymentMode().ready} signedIn={!!current} prefill={prefill} documentsReady={!!process.env.S3_BUCKET}/>:
        <div className="two-col"><div><span className="kicker">{site.address}</span><h2>Tell us what you need to store.</h2><p>Online receiving appointments are currently closed. The team can discuss your storage requirements and confirm the next steps.</p><Link className="text-link" href="/services/warehouse-storage">View warehouse services <ArrowRight size={16}/></Link></div>
          <ContactForm storage selection="Warehouse storage" description={[prefill.start&&'Start: '+prefill.start,prefill.end&&'End: '+prefill.end,prefill.quantity&&'Quantity: '+prefill.quantity].filter(Boolean).join('\n')}/></div>}
    </section><section className="shell section warehouse-gallery"><h2>Warehouse gallery</h2><ImageGallery images={gallery.length?gallery:[site.visuals.warehouse??visuals.hero,visuals.fulfillment]}/></section></>;
  } else if(section==='track') {
    content=<><PageIntro label="Track" title="Track order & warehouse booking" description="Verify your reference ID with your email or last 4 digits of your phone number."/><section className="shell section"><TrackLookup initialRef={query.ref}/></section></>;
  } else if(section==='contact') {
    const prefillParts=[
      query.message,
      query.auditScore&&`Marketplace Readiness Score: ${query.auditScore}/100`,
      query.fixes&&`Priority Fixes: ${query.fixes}`,
      query.bundle&&`Requested Fulfillment Bundle: ${query.bundle}`,
      query.platforms&&`Active Marketplaces: ${query.platforms}`,
      query.orders&&`Estimated Monthly Orders: ${query.orders}`,
      query.cartons&&`Cartons / Pallets Stored: ${query.cartons}`,
      query.returns&&`Average Return Rate: ${query.returns}%`,
      query.savings&&`Estimated Monthly 3PL Savings Reference: INR ${query.savings}`,
    ].filter(Boolean);
    content=<ContactPage site={site} services={await services()} selection={query.service} description={prefillParts.join('\n')}/>;
  }
  else if(section==='about') content=<><PageIntro title={'About '+site.brand} description={site.about}/><section className="shell section"><AnimatedCard as="div" interactive={false} disableParallax className="panel prose about-overview-card"><h2>What we do</h2><p>{site.description}</p><p>Based in {site.address}.</p><div className="actions"><Link className="button" href="/services">Explore services</Link><Link className="button secondary" href="/contact">Contact us</Link></div></AnimatedCard></section><div className="shell section"><ImpactWall/></div></>;
  else if(section==='how-it-works') content=<><PageIntro title="How it works" description="Start with your business requirements and agree the next steps with our team."/><section className="shell section"><Steps steps={site.steps}/><div className="actions"><Link className="button" href="/warehouse-booking">Book warehouse space</Link><Link className="button secondary" href="/contact">Share your requirements</Link></div></section><section className="shell section"><WorkflowComparison/></section></>;
  else if(section==='faq') {
    const rows=await faqs();
    const resolvedFaqs=rows.length
      ?rows.map((row,index)=>({key:String(row.key||`faq-${index}`),title:String(row.title??''),answer:String(row.answer??'')}))
      :defaultFaqs.map(([title,answer],index)=>({key:`default-faq-${index}`,title,answer}));
    if(resolvedFaqs.length)schema.push({'@type':'FAQPage',mainEntity:resolvedFaqs.map(row=>({'@type':'Question',name:row.title,acceptedAnswer:{'@type':'Answer',text:row.answer}}))});
    content=<><PageIntro title="Frequently asked questions" description="Find answers about seller services, storage, booking and payments."/><section className="shell section"><SmartFaq rows={resolvedFaqs}/></section></>;
  } else if(section==='blog') {
    const posts=cleanRows(await list('blog')).map(decorate);
    const playbooks=mergePlaybooksWithCms(posts,site.visuals.resources??visuals.marketplace);
    const article=slug?playbooks.find(row=>row.slug===slug):null;
    if(slug&&!article)notFound();
    content=article
      ?<><PageIntro label="Playbooks" title={article.title} description={article.description}/><BlogPlaybookArticle playbook={article}/></>
      :<><PageIntro title="Seller Playbooks & Checklists" description="Step-by-step SOPs, compliance guides, and printable operational checklists for Indian online brands."/><BlogPlaybookIndex playbooks={playbooks}/></>;
  } else if(legalPaths.includes(section)) {
    const policy=await get('legal',section);
    content=<><PageIntro title={policy&&active(policy)?policy.title:titles[section]}/><section className="shell section prose">
      {policy&&active(policy)?<p className="preserve">{policy.body}</p>:section==='cookie-policy'?<p>Sign-in uses a session cookie. Optional analytics stores a browser and session identifier only after you allow it.</p>:<p>This page is awaiting approved content. Use the contact page for current policies or refer to the terms displayed on your quote.</p>}
      {section==='cookie-policy'?<CookieChoices/>:<Link className="text-link" href="/contact">Contact the team</Link>}</section></>;
  } else if(section==='cart'||section==='checkout') content=<><PageIntro title={section==='cart'?'Your cart':'Checkout'}/><section className="shell section"><Cart checkout={section==='checkout'} paymentReady={paymentMode().ready} signedIn={!!current} products={[...(await products()).map(({key,title,variants})=>({key,title,variants})),...(await services()).filter(s=>s.checkout&&s.priceType==='fixed').map(({key,title})=>({key,title,service:true}))]}/></section></>;
  else if(section==='login'||section==='register') {
    if(current)redirect(homePathForRole(current.role));
    content=<><PageIntro title={section==='login'?'Sign in':'Create an account'}/><section className="shell section"><AuthForm register={section==='register'} next={query.next}/></section></>;
  } else if(['ecommerce-services-india','warehouse-services-ranchi'].includes(section)) {
    content=<><PageIntro title={titles[section]} description={section==='warehouse-services-ranchi'?'Discuss warehouse storage and fulfillment with the Ranchi-based ZYNTEK team.':'Explore marketplace management, ecommerce growth and warehouse operations for Indian sellers.'}/><section className="shell section"><AnimatedCardGrid as="ul" className="benefits" disableParallax>{site.benefits.map((item:string)=><AnimatedCard as="li" key={item} disableParallax><Check size={17}/><span>{item}</span></AnimatedCard>)}</AnimatedCardGrid><div className="actions"><Link className="button" href="/services">Explore services</Link><Link className="button secondary" href="/contact">Contact ZYNTEK</Link></div></section></>;
  } else notFound();
  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant} checkoutPage={['warehouse-booking','checkout'].includes(section)||section==='products'&&!!slug} blockEnquiry={section==='warehouse-booking'}><Schema items={schema}/>{content}</PublicFrame>;
}
