import {existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {ChatbotWidget} from './assistant-widget';
import {assistantName} from '@/lib/assistant-language';
import {speechConfigured} from '@/lib/assistant-speech';
import Link from 'next/link';
import {AnimatedCounter,AnimatedHero,EmptyState,ImageFrame,PageTransition,RelatedRail,ScrollReveal,Workflow} from './cinematic';
import {AnimatedCard,AnimatedCardBadge,AnimatedCardGrid,ParallaxCardImage} from './animated-card';
import {
  CurtainImage,
  InteractiveSheenController,
  MagneticButton,
  MaskedHeadline,
  PlatformMarquee,
  RevealSection,
  RollingNumber,
  ScrollScaleFrame,
  SpotlightCard,
  SpotlightCardGroup,
} from './motion-primitives';
import {visuals,type Visual} from '@/lib/visuals';
import {ArrowUpRight,ArrowRight,Warehouse,Store,TrendingUp,ChevronDown,MapPin,Layers3,ClipboardCheck,Mail,Phone,Search,Grid3X3,ShieldCheck,Clock3} from 'lucide-react';
import {active,sorted,type Row} from '@/lib/db';
import {groups} from '@/lib/seed-data';
import {currentRate,amountINR} from '@/lib/commerce';
import {indiaDate} from '@/lib/space-shared';
import {portalHeaderInfo} from '@/lib/portal-shared';
import {CartAdd,ContactForm,Consent,MobileNav,NavLink,StickyHeader,StorageJump} from './interactive';
import {ServicesCarousel} from './services-carousel';
import {SectionNavigation,SiteScroll} from './site-scroll';
import {ThemeToggle} from './theme-toggle';
import {LocaleToggle,T} from './locale-context';
import {CommandPalette} from './command-palette';
import {CartPreviewTrigger} from './cart-drawer';
import {FulfillmentWalkthrough} from './fulfillment-walkthrough';
import {BillingCycleShowcase} from './billing-toggle';
import {HomepageSlideshow} from './homepage-slideshow';
import {HERO_3D_SLIDES,OPERATIONS_SLIDES,homepageHeroSlides} from '@/lib/hero-media';
import {HubNetworkMap} from './hub-network-map';
import {SavingsCalculator} from './savings-calculator';
import {FulfillmentConfigurator} from './fulfillment-configurator';
import {ImpactWall} from './impact-wall';
import {MarketplaceGrader} from './marketplace-grader';
import {PalletPreviewer,type CrossSellProduct} from './pallet-previewer';
import {ProductQuickViewHost,ProductQuickViewTrigger} from './quick-view-drawer';
import {CompareToggleButton,CompareTrayHost} from './compare-tray';
import type {StorefrontCompareItem} from '@/lib/storefront-tools';
import type {TranslationKey} from '@/lib/storefront-i18n';
export function Brand({site}:{site:Row}) {
  return <Link className="brand" href="/" aria-label={site.brand+' home'}>{site.logo?<img src={site.logo} alt="" width="38" height="38"/>:<span className="brand-mark"><Layers3 size={20} strokeWidth={2.5}/></span>}<strong>{site.brand}<i>.</i></strong></Link>;
}
const navigation:[TranslationKey,string,string][]=[
  ['nav.home','Home','/'],
  ['nav.warehouseBooking','Warehouse Booking','/warehouse-booking'],
  ['nav.products','Products','/products'],
  ['nav.about','About','/about'],
  ['nav.contact','Contact','/contact'],
];
export function Header({site,signedIn,userRole}:{site:Row;signedIn:boolean;userRole?:string}) {
  const drawer=[navigation[0].slice(1),['Services','/services'],['Track Order / Booking','/track'],...navigation.slice(1).map(([,label,href])=>[label,href])];
  const portal=signedIn?portalHeaderInfo(userRole):null;
  return <StickyHeader><div className="shell header-row"><Brand site={site}/><nav aria-label="Main navigation" className="desktop-nav">
    <NavLink href="/"><T k="nav.home"/></NavLink><div className="services-menu"><NavLink href="/services"><T k="nav.services"/> <ChevronDown size={13}/></NavLink><div className="menu-panel">{groups.map(g=><Link key={g.key} href={'/'+g.key}><strong>{g.title}</strong><span>{g.description}</span></Link>)}<Link href="/services">Browse all services <ArrowRight size={15}/></Link></div></div>
    {navigation.slice(1).map(([key,fallback,href])=><NavLink key={href} href={href}><T k={key} fallback={fallback}/></NavLink>)}</nav>
    <div className="header-actions"><CommandPalette userRole={userRole}/><CartPreviewTrigger/><ThemeToggle className="desktop-theme-toggle"/><LocaleToggle variant="compact"/>
      {portal?<Link className="login-link header-portal-link" href={portal.href}>{portal.label}<span className="header-role-badge">{portal.badge}</span></Link>:<Link className="login-link" href="/login"><T k="nav.login"/></Link>}
      <MagneticButton><Link className="button small header-cta" href="/warehouse-booking"><T k="nav.bookSlot"/></Link></MagneticButton>
      <MobileNav items={[...drawer,[portal?`${portal.label} (${portal.badge})`:'Login',portal?portal.href:'/login'],['Book a Slot','/warehouse-booking']]}/></div>
  </div></StickyHeader>;
}
export function Footer({site}:{site:Row}) {
  const links=[['Privacy Policy','/privacy-policy'],['Terms','/terms'],['Refund Policy','/refund-policy'],['Shipping Policy','/shipping-policy'],['Cookie Policy','/cookie-policy'],...(site.footerLinks??[]).map((l:Row)=>[l.label,l.url])];
  return <footer className="footer"><div className="shell footer-grid">
    <div><Brand site={site}/><p>{site.about}</p></div>
    <div><strong><T k="footer.services"/></strong>{groups.map(g=><Link key={g.key} href={'/'+g.key}>{g.title}</Link>)}<Link href="/products"><T k="nav.products"/></Link></div>
    <div><strong><T k="footer.explore"/></strong><Link href="/track"><T k="nav.track"/></Link><Link href="/warehouses"><T k="footer.warehouses"/></Link><Link href="/how-it-works"><T k="footer.howItWorks"/></Link><Link href="/blog"><T k="footer.resources"/></Link><Link href="/faq"><T k="footer.faqs"/></Link><Link href="/about"><T k="nav.about"/></Link></div>
    <div><strong><T k="footer.contact"/></strong><span><MapPin size={15}/> {site.address}</span><a href={'tel:'+site.phone.replace(/\s/g,'')}><Phone size={15}/> {site.phone}</a><a href={'mailto:'+site.email}><Mail size={15}/> {site.email}</a><a href={'https://wa.me/'+site.whatsapp}>WhatsApp</a>{site.gst&&<span>GSTIN {site.gst}</span>}{site.socials?.map((social:Row)=><a key={social.url} href={social.url}>{social.label}</a>)}</div>
  </div><div className="shell footer-bottom"><span>© {new Date().getFullYear()} {site.brand}</span><div>{links.map(([label,url])=><Link key={url} href={url}>{label}</Link>)}</div></div></footer>;
}
function listDemoAudioFiles():string[] {
  const dir=join(process.cwd(),'public','audio','demos');
  if(!existsSync(dir))return [];
  try{
    return readdirSync(dir).filter(file=>/\.(mp3|wav|ogg|m4a)$/i.test(file)).map(file=>'/audio/demos/'+file);
  }catch{
    return [];
  }
}
export function PublicFrame({site,signedIn,userRole,assistant,children,checkoutPage,blockEnquiry}:{site:Row;signedIn:boolean;userRole?:string;assistant:Row|null;children:React.ReactNode;checkoutPage?:boolean;blockEnquiry?:boolean}) {
  const demoAudioFiles=listDemoAudioFiles();
  return <><InteractiveSheenController/><Header site={site} signedIn={signedIn} userRole={userRole}/><main id="main"><PageTransition>{children}</PageTransition></main><Footer site={site}/>
    <SiteScroll/>
    <ChatbotWidget inline={checkoutPage} config={{name:assistantName(assistant?.name),suggestions:assistant?.suggestions??[],
      chatGreeting:assistant?.welcome==='Hello! Ask me about marketplace services, products or warehouse storage.'?undefined:assistant?.welcome,
      voice:assistant?.voice!==false,voiceReady:speechConfigured(),whatsapp:site.whatsapp,demoAudioFiles,
      layoutPreview:process.env.ZYNTEK_VOICE_LAYOUT_PREVIEW==='1'&&/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.APP_URL??'')}}/><ProductQuickViewHost/><CompareTrayHost/><Consent/></>;
}
const serviceIcons=[Store,TrendingUp,Warehouse];
export function ServiceCard({item,image,eager=false,compareItem,disableTilt=false,immediate=false}:{item:{
  title:string;description:string;href:string;anchor?:string;icon?:number;category?:string;booking?:string;
};image?:Visual;eager?:boolean;compareItem?:StorefrontCompareItem;scrollDepth?:boolean;disableParallax?:boolean;disableTilt?:boolean;immediate?:boolean}) {
  const Icon=serviceIcons[item.icon??0];
  return <SpotlightCard className="service-card image-card" id={item.anchor} tilt={!disableTilt}>
    <Link href={item.href} className="service-image" aria-label={'Explore '+item.title}>
      <CurtainImage
        className="service-parallax-frame"
        aspectRatio="16 / 10"
        immediate={immediate||eager}
        overlay={<AnimatedCardBadge className="image-card-icon" aria-hidden="true"><Icon size={17}/></AnimatedCardBadge>}
      >
        <ImageFrame image={image} eager={eager} sizes="(max-width: 650px) 95vw, (max-width: 900px) 45vw, 385px"/>
      </CurtainImage>
    </Link>
    <div className="image-card-body">
      {item.category&&<small className="card-category">{item.category}</small>}
      <h3><Link href={item.href}>{item.title}</Link></h3>
      <p className="service-card-desc">{item.description}</p>
      <div className="card-actions sf-card-actions-split">
        <Link className="text-link animated-link cta-learn-more" href={item.href}><span>Learn more</span> <ArrowUpRight size={16}/></Link>
        {compareItem&&<CompareToggleButton item={compareItem}/>}
      </div>
    </div>
  </SpotlightCard>;
}
export function CatalogueServiceCard({item,eager=false,disableTilt=false}:{item:Row;eager?:boolean;disableParallax?:boolean;disableTilt?:boolean}) {
  const group=groups.findIndex(group=>group.key===item.group);
  const category=['Marketplace operations','Growth services','Fulfillment and warehouse'][group]||'Service package';
  const ratePrice=item.priceType!=='quote'&&item.price!=null?Number(item.price):null;
  const priceLabel=item.priceType==='quote'?'Request a quote':`${item.priceType==='starting'?'From ':''}${amountINR((ratePrice??0)*100)}`;
  const compareItem:StorefrontCompareItem={
    id:item.key,
    kind:'service',
    title:item.title,
    href:'/services/'+item.key,
    category,
    priceLabel,
    unitPriceInr:ratePrice,
    availabilityLabel:item.group==='fulfillment'?'Pan-India Hub Ops':'Dedicated Team Onboarding',
    imageSrc:item.thumbnail?.src??visuals.fulfillment.src,
    imageAlt:item.thumbnail?.alt??item.title,
    specs:item.description,
    highlights:Array.isArray(item.benefits)?item.benefits.slice(0,3):(Array.isArray(item.process)?item.process.slice(0,3):[]),
  };
  return <ServiceCard image={item.thumbnail} eager={eager} disableTilt={disableTilt} compareItem={compareItem} item={{
    title:item.title,description:item.description,href:'/services/'+item.key,
    icon:Math.max(group,0),category,
  }}/>;
}
const groupCategories=['Marketplace operations','Growth services','Fulfillment & warehouse'];
function ServiceGroups({images}:{images:Visual[]}) {
  return <SpotlightCardGroup className="featured-service-grid">
    {groups.map((group,index)=><ServiceCard
      key={group.key}
      image={images[index]}
      item={{...group,category:groupCategories[index],href:'/'+group.key,icon:index}}
    />)}
  </SpotlightCardGroup>;
}

export function FAQ({rows}:{rows:Row[]}) {
  return rows.length?<div className="faq-list">{rows.map(row=><details key={row.key}><summary>{row.title}<ChevronDown size={18}/></summary><p>{row.answer}</p></details>)}</div>:<p className="muted">Contact the team with any questions.</p>;
}
export function Steps({steps}:{steps:string[]}) {
  const icons=[ClipboardCheck,Store,Warehouse,TrendingUp];
  return <AnimatedCardGrid className="steps" disableParallax>{steps.map((step,i)=>{const Icon=icons[i%icons.length];return <AnimatedCard key={i} disableParallax><AnimatedCardBadge className="service-icon"><Icon size={22}/></AnimatedCardBadge><h3>{step}</h3></AnimatedCard>;})}</AnimatedCardGrid>;
}
export function ProductCard({item,disableTilt=false}:{item:Row;disableParallax?:boolean;disableTilt?:boolean}) {
  const available=item.variants?.some((variant:Row)=>variant.stock>0)||item.stock>0;
  const directCart=item.checkout&&item.priceType!=='quote'&&item.stock>0&&!item.variants?.length;
  const href='/products/'+item.key;
  const primary:Visual|undefined=item.thumbnail;
  const second:Visual|undefined=item.visuals?.find((image:Visual)=>image.src!==primary?.src);
  const rateInr=item.priceType!=='quote'&&currentRate(item)!=null?Number(currentRate(item)):null;
  const priceLabel=item.priceType==='quote'||rateInr==null?'Request a quote':amountINR(rateInr*100);
  const quickEntry:StorefrontCompareItem={
    id:item.key,
    kind:'product',
    title:item.title,
    href,
    category:item.category||'Product',
    priceLabel,
    unitPriceInr:rateInr,
    availabilityLabel:available?'In stock':'Availability on request',
    inStock:available,
    imageSrc:primary?.src??visuals.catalogue.src,
    imageAlt:primary?.alt??item.title,
    specs:item.specifications||item.description||'Genuine commercial fulfillment and packaging equipment.',
    highlights:Array.isArray(item.benefits)?item.benefits.slice(0,3):[],
    checkout:!!item.checkout,
    minimum:item.minimum??1,
    variants:Array.isArray(item.variants)?item.variants.map((v:Row)=>({key:v.key,title:v.title,stock:Number(v.stock??0),sku:v.sku??'',price:v.price!=null?Number(v.price):undefined})):[],
  };
  return <SpotlightCard className="product-card" tilt={!disableTilt}>
    <Link href={href} className="product-image" aria-label={'View '+item.title}>
      <CurtainImage
        className="product-parallax-frame"
        aspectRatio="1.65"
        overlay={second?<span className="product-second-photo" aria-hidden="true"><ImageFrame image={{...second,alt:''}} sizes="(max-width: 650px) 94vw, 390px"/></span>:undefined}
      >
        <ImageFrame image={primary} sizes="(max-width: 650px) 94vw, 390px"/>
      </CurtainImage>
    </Link>
    <div className="product-card-body">
      {item.category&&<small className="card-category">{item.category}</small>}
      <h3><Link href={href}>{item.title}</Link></h3>
      <p className="card-price">{priceLabel}{item.priceType!=='quote'&&item.salePrice!=null&&currentRate(item)===item.salePrice&&<s>{amountINR(item.price*100)}</s>}</p>
      <p className={'stock-indicator'+(available?' is-in-stock':'')}><i aria-hidden="true"/>{available?'In stock':'Availability on request'}</p>
      <div className="sf-product-quick-row">
        <ProductQuickViewTrigger item={quickEntry}/>
        <CompareToggleButton item={quickEntry}/>
      </div>
      <div className="actions product-card-actions">{directCart?<><CartAdd product={item.key}/><Link className="card-detail-arrow" href={href} aria-label={'Product details for '+item.title}><ArrowUpRight size={17}/></Link></>:<Link className="button secondary small animated-link" href={href}>{item.priceType==='quote'?'Request quote':'View product'}<ArrowRight size={15}/></Link>}</div>
    </div>
  </SpotlightCard>;
}
export function Home({site,services,products,faqs,testimonials,warehouses}:{site:Row;services:Row[];products:Row[];faqs:Row[];testimonials:Row[];warehouses:Row[]}) {
  const featured=products.filter(row=>row.featured);
  const media=site.visuals??{};
  const workflow=site.workflow?.length?site.workflow:(site.steps as string[]).map(name=>({name,detail:''}));
  const serviceImages=[media.marketplace??visuals.marketplace,media.growth??media.catalogue??visuals.marketplace,media.warehouse??visuals.hero];
  const secondaryServices=services.filter(row=>row.featured).slice(0,12);
  const bookingVisual=media.warehouseBooking??media.fulfillment??visuals.fulfillment;
  const workflowVisual=media.fulfillment??visuals.fulfillment;
  const heroOverride=media.hero??(site.hero&&site.hero!=='/warehouse.jpg'?{src:site.hero,alt:site.heroAlt}:undefined);
  const customSlides=Array.isArray(site.heroSlides)?site.heroSlides.filter((s:Row)=>s?.src).map((s:Row,idx:number)=>({id:'custom-'+idx,src:String(s.src),alt:String(s.alt||site.heroAlt||'ZYNTEK warehouse'),eyebrow:'Featured',title:String(s.caption||s.alt||site.brand||'ZYNTEK warehouse'),subtitle:String(s.caption||''),caption:s.caption?String(s.caption):undefined})):[];
  const opsIds=new Set(OPERATIONS_SLIDES.map(s=>s.id));
  const heroSlides=[...customSlides,...HERO_3D_SLIDES,...homepageHeroSlides(heroOverride,[
    ...serviceImages.flatMap(image=>[image.src,image.mobile]),bookingVisual.src,bookingVisual.mobile,workflowVisual.src,workflowVisual.mobile,
    ...secondaryServices.flatMap(row=>[row.thumbnail?.src,row.thumbnail?.mobile]),
    ...featured.flatMap(row=>[row.thumbnail?.src,row.thumbnail?.mobile,row.visuals?.[1]?.src,row.visuals?.[1]?.mobile]),
    ...testimonials.flatMap(row=>[row.visual?.src??row.image,row.visual?.mobile]),
  ]).filter(s=>!opsIds.has(s.id))];
  return <>
    <AnimatedHero headline={site.headline} description={site.description} primary={site.primaryCTA} secondary={site.secondaryCTA} slides={heroSlides}/>
    {!!site.statistics?.length&&<section className="shell section"><SpotlightCardGroup className="steps">{site.statistics.slice(0,4).map((stat:Row)=><SpotlightCard key={stat.label} tilt={false}><strong className="stat">{/^\d+$/.test(stat.value)?<RollingNumber value={Number(stat.value)}/>:<RollingNumber value={String(stat.value)}/>}</strong><p>{stat.label}</p></SpotlightCard>)}</SpotlightCardGroup></section>}
    <SectionNavigation sections={[['services','Services'],['inside-zyntek','Inside ZYNTEK'],['storage','Warehouse'],...(featured.length?[['products','Products'] as const]:[]),['how-it-works','How it works'],['questions','FAQs']]}/>
    <section className="shell section service-editorial" id="services">
      <RevealSection className="section-head services-head">
        <div className="section-head-copy">
          <span className="kicker"><T k="home.servicesKicker"/></span>
          <MaskedHeadline as="h2"><T k="home.servicesHeading"/></MaskedHeadline>
          <p className="section-lead"><T k="home.servicesLead"/></p>
        </div>
        <Link className="button secondary section-cta" href="/services"><T k="home.viewAllServices"/> <ArrowUpRight size={16}/></Link>
      </RevealSection>
      <ServiceGroups images={serviceImages}/>
      <ServicesCarousel count={secondaryServices.length}>
        {secondaryServices.map(item=><CatalogueServiceCard key={item.key} item={item} eager disableTilt/>)}
      </ServicesCarousel>
      <BillingCycleShowcase context="services"/>
    </section>
    <section className="operations-showcase section" id="inside-zyntek" aria-labelledby="inside-zyntek-title">
      <div className="shell">
        <RevealSection className="section-head">
          <div className="section-head-copy">
            <span className="kicker"><T k="home.insideKicker"/></span>
            <MaskedHeadline as="h2" id="inside-zyntek-title"><T k="home.insideHeading"/></MaskedHeadline>
            <p className="section-lead"><T k="home.insideLead"/></p>
          </div>
        </RevealSection>
        <ScrollScaleFrame>
          <HomepageSlideshow slides={OPERATIONS_SLIDES}/>
        </ScrollScaleFrame>
      </div>
    </section>
    <section className="booking-band" id="storage">
      <ScrollScaleFrame>
        <div className="shell warehouse-feature">
          <ScrollReveal className="booking-copy">
            <span className="kicker"><T k="home.storageKicker"/></span>
            <MaskedHeadline as="h2"><T k="home.storageHeading"/></MaskedHeadline>
            <p className="booking-lead"><T k="home.storageLead"/></p>
            <AnimatedCardGrid as="ul" className="booking-benefits" disableParallax>
              <AnimatedCard as="li" interactive={false} disableParallax className="booking-benefit-item"><span className="benefit-dot" aria-hidden="true"><Grid3X3 size={16}/></span><span>Pick exact racks, bins, or pallet zones visually by live floor status</span></AnimatedCard>
              <AnimatedCard as="li" interactive={false} disableParallax className="booking-benefit-item"><span className="benefit-dot" aria-hidden="true"><ShieldCheck size={16}/></span><span>10-minute position holds while reviewing itemized totals &amp; deposit</span></AnimatedCard>
              <AnimatedCard as="li" interactive={false} disableParallax className="booking-benefit-item"><span className="benefit-dot" aria-hidden="true"><Clock3 size={16}/></span><span>Instant confirmation, GST invoice, and scheduled receiving slot</span></AnimatedCard>
            </AnimatedCardGrid>
            <div className="booking-left-footer">
              <div className="booking-thumb" aria-hidden="true">
                <CurtainImage aspectRatio="16 / 10">
                  <ImageFrame image={bookingVisual} sizes="160px"/>
                </CurtainImage>
              </div>
              <div className="actions">
                <Link className="button secondary" href="/warehouses"><T k="home.exploreWarehouses"/> <ArrowUpRight size={16}/></Link>
              </div>
            </div>
          </ScrollReveal>
          <StorageJump facilities={warehouses.map(({key,title,mapped})=>({key,title,mapped}))} today={indiaDate()}/>
        </div>
      </ScrollScaleFrame>
      <div className="shell" style={{marginTop:22}}><BillingCycleShowcase context="storage"/></div>
      <div className="shell" style={{marginTop:36}}><HubNetworkMap facilities={warehouses.map(({key,title,mapped,address,openingHours})=>({key,title,mapped,address,openingHours}))} compact/></div>
    </section>
    {site.showPlatforms!==false&&<PlatformMarquee platforms={site.platforms}/>}
    {!!featured.length&&<section className="shell section" id="products"><RevealSection className="section-head"><div><span className="kicker"><T k="home.productsKicker"/></span><MaskedHeadline as="h2"><T k="home.productsHeading"/></MaskedHeadline></div><Link className="button secondary small" href="/products"><T k="home.browseProducts"/> <ArrowUpRight size={16}/></Link></RevealSection><SpotlightCardGroup className="service-grid">{featured.map(item=><ProductCard key={item.key} item={item}/>)}</SpotlightCardGroup></section>}
    <FulfillmentWalkthrough/>
    <div className="shell section"><SavingsCalculator compact/></div>
    <div className="shell section"><ImpactWall limit={6}/></div>
    {!!testimonials.length&&<section className="shell section"><RevealSection className="section-head"><div><span className="kicker">Testimonials</span><MaskedHeadline as="h2">Customer stories</MaskedHeadline></div></RevealSection><RelatedRail label="Customer stories" className="testimonial-rail">{testimonials.map(row=><SpotlightCard key={row.key} className="service-card" tilt={false}>
      {(row.visual||row.image)&&<div className="testimonial-photo"><ImageFrame image={row.visual??{src:row.image,alt:row.title}} sizes="64px"/></div>}
      <span className="testimonial-rating" aria-label={row.rating+' out of 5 stars'}>{'★'.repeat(row.rating)}</span><blockquote>{row.quote}</blockquote><strong>{row.title}</strong><small>{row.company} · {row.industry}</small>{row.video&&<a className="text-link animated-link" href={row.video}>Watch testimonial</a>}</SpotlightCard>)}</RelatedRail></section>}
    <section className="faq-band" id="questions"><div className="shell section faq-layout"><ScrollReveal><span className="kicker">FAQs</span><MaskedHeadline as="h2"><T k="home.faqsHeading"/></MaskedHeadline><Link className="text-link" href="/faq">View all questions <ArrowUpRight size={16}/></Link></ScrollReveal><FAQ rows={faqs.slice(0,5)}/></div></section>
    <section className="shell final-cta"><div><span className="kicker"><T k="home.getStarted"/></span><MaskedHeadline as="h2">{site.finalHeadline}</MaskedHeadline></div><div className="actions"><MagneticButton><Link href={site.primaryCTALink||'/warehouse-booking'} className="button"><T k="home.heroPrimary" fallback={site.primaryCTA||'Book a Slot'}/></Link></MagneticButton><Link href={site.secondaryCTALink||'/contact'} className="button secondary"><T k="home.heroSecondary" fallback={site.secondaryCTA||'Contact team'}/></Link></div></section>
  </>;
}
export function PageIntro({label,title,description}:{label?:string;title:string;description?:string}) {
  return <div className="page-intro"><div className="shell"><div className="breadcrumb"><Link href="/">Home</Link><span>/</span><span>{label||title}</span></div><MaskedHeadline as="h1" immediate>{title}</MaskedHeadline>{description&&<p>{description}</p>}</div></div>;
}
export function ServiceIndex({services,group,query,packagingProducts=[]}:{services:Row[];group?:typeof groups[number];query?:string;packagingProducts?:CrossSellProduct[]}) {
  const rows=services.filter(s=>(!group||s.group===group.key)&&(!query||(s.title+' '+s.description).toLowerCase().includes(query.toLowerCase())));
  return <><PageIntro label="Services" title={group?.title??'Services for online sellers'} description={group?.description??'Find marketplace, growth, and fulfillment support for your business.'}/><section className="shell section">
    <form className="filter-bar"><label><span>Search services</span><input name="q" defaultValue={query} placeholder="Search by service name"/></label><button className="button"><Search size={17}/> Search</button></form>
    {!rows.length?<EmptyState title="No services match your search" description="Try a marketplace name or a service such as storage." image={visuals.marketplace}/>:<SpotlightCardGroup className="service-grid">{rows.map(item=><CatalogueServiceCard key={item.key} item={item}/>)}</SpotlightCardGroup>}
    {(group?.key==='marketplace-management'||group?.key==='growth-services')&&<div style={{marginTop:48}}><MarketplaceGrader title={group?.key==='growth-services'?'Score your Ads, Listing & Dispatch Growth Readiness':'Grade your Marketplace Account Health'}/></div>}
    {group?.key==='fulfillment'&&<div style={{marginTop:48}}><PalletPreviewer crossSellProducts={packagingProducts}/></div>}
    {(group?.key==='fulfillment'||!group)&&<div style={{marginTop:48}}><FulfillmentConfigurator/></div>}
    {!group&&<div style={{marginTop:48}}><SavingsCalculator/></div>}
  </section></>;
}
export function ContactPage({site,services,selection,description}:{site:Row;services:Row[];selection?:string;description?:string}) {
  return <><PageIntro title="Talk to our team" description="Tell us which marketplace, product or warehouse service you need."/><AnimatedCardGrid className="shell section two-col contact-card-grid" disableParallax>
    <AnimatedCard as="div" disableParallax className="panel contact-info-card"><h2>Contact {site.brand}</h2><div className="contact-lines"><a href={'tel:'+site.phone.replace(/\s/g,'')}><Phone size={18}/>{site.phone}</a><a href={'mailto:'+site.email}><Mail size={18}/>{site.email}</a><p><MapPin size={18}/>{site.address}</p><a className="button secondary" href={'https://wa.me/'+site.whatsapp}>Chat on WhatsApp</a></div></AnimatedCard>
    <ContactForm choices={services.map(s=>s.title)} selection={selection} description={description}/></AnimatedCardGrid></>;
}
export function ProductIndex({products,query,emptyImage=visuals.catalogue}:{products:Row[];query:Record<string,string|undefined>;emptyImage?:Visual}) {
  const categories=[...new Set(products.map(p=>p.category).filter(Boolean))];
  let rows=products.filter(p=>(!query.q||(p.title+' '+p.description+' '+p.sku).toLowerCase().includes(query.q!.toLowerCase()))&&
    (!query.category||p.category===query.category)&&(!query.available||p.stock>0||p.variants?.some((v:Row)=>v.stock>0))&&
    (!query.min||p.priceType!=='quote'&&currentRate(p)>=Number(query.min))&&(!query.max||p.priceType!=='quote'&&currentRate(p)<=Number(query.max)));
  if(query.sort==='price') rows=rows.toSorted((a,b)=>(currentRate(a)??Infinity)-(currentRate(b)??Infinity));
  if(query.sort==='popularity') rows=rows.toSorted((a,b)=>(b.popularity??0)-(a.popularity??0));
  if(query.sort==='featured') rows=rows.toSorted((a,b)=>Number(!!b.featured)-Number(!!a.featured)||(a.sort??0)-(b.sort??0));
  return <><PageIntro title="Product catalogue" description="Browse published products and get a quote from the team."/><section className="shell section">
    <form className="filter-bar"><label>Search products<input name="q" defaultValue={query.q} placeholder="Name or SKU"/></label><label>Category<select name="category" defaultValue={query.category}><option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Min price (₹)<input name="min" min="0" type="number" defaultValue={query.min}/></label><label>Max price (₹)<input name="max" min="0" type="number" defaultValue={query.max}/></label>
    <label>Availability<select name="available" defaultValue={query.available}><option value="">Any</option><option value="1">In stock</option></select></label><label>Sort by<select name="sort" defaultValue={query.sort}><option value="newest">Newest</option><option value="price">Price</option><option value="featured">Featured</option><option value="popularity">Popularity</option></select></label><button className="button">Apply</button></form>
    {rows.length?<SpotlightCardGroup className="service-grid">{rows.map(item=><ProductCard item={item} key={item.key}/>)}</SpotlightCardGroup>:<EmptyState title={products.length?'No products match these filters':'No products have been published yet'} description="Ask us about products or get help with a quote." image={emptyImage} action={<Link className="text-link" href="/contact">Contact our team <ArrowUpRight size={16}/></Link>}/>}</section></>;
}
export const cleanRows=(rows:Row[])=>sorted(rows.filter(active));
