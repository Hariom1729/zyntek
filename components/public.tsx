import {existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {ChatbotWidget} from './assistant-widget';
import {assistantName} from '@/lib/assistant-language';
import {speechConfigured} from '@/lib/assistant-speech';
import Link from 'next/link';
import {AnimatedCounter,AnimatedHero,EmptyState,ImageFrame,PageTransition,RelatedRail,ScrollReveal,Workflow} from './cinematic';
import {visuals,type Visual} from '@/lib/visuals';
import {ArrowUpRight,ArrowRight,Warehouse,Store,TrendingUp,ChevronDown,MapPin,Layers3,ClipboardCheck,Mail,Phone,Search,Grid3X3,ShieldCheck,Clock3} from 'lucide-react';
import {active,sorted,type Row} from '@/lib/db';
import {groups} from '@/lib/seed-data';
import {currentRate,amountINR} from '@/lib/commerce';
import {indiaDate} from '@/lib/space-shared';
import {portalHeaderInfo} from '@/lib/portal-shared';
import {CustomerLeadPopup} from './crm-popup';
import {CartAdd,ContactForm,Consent,MobileNav,NavLink,StickyHeader,StorageJump} from './interactive';
import {ServicesCarousel} from './services-carousel';
import {SectionNavigation,SiteScroll} from './site-scroll';
import {ThemeToggle} from './theme-toggle';
import {CommandPalette} from './command-palette';
import {CartPreviewTrigger} from './cart-drawer';
import {FulfillmentWalkthrough} from './fulfillment-walkthrough';
import {BillingCycleShowcase} from './billing-toggle';
import {HomepageSlideshow} from './homepage-slideshow';
import {HERO_3D_SLIDES,OPERATIONS_SLIDES,homepageHeroSlides} from '@/lib/hero-media';
export function Brand({site}:{site:Row}) {
  return <Link className="brand" href="/" aria-label={site.brand+' home'}>{site.logo?<img src={site.logo} alt="" width="38" height="38"/>:<span className="brand-mark"><Layers3 size={20} strokeWidth={2.5}/></span>}<strong>{site.brand}<i>.</i></strong></Link>;
}
const navigation=[['Home','/'],['Warehouse Booking','/warehouse-booking'],['Products','/products'],['About','/about'],['Contact','/contact']];
export function Header({site,signedIn,userRole}:{site:Row;signedIn:boolean;userRole?:string}) {
  const drawer=[navigation[0],['Services','/services'],...navigation.slice(1)];
  const portal=signedIn?portalHeaderInfo(userRole):null;
  return <StickyHeader><div className="shell header-row"><Brand site={site}/><nav aria-label="Main navigation" className="desktop-nav">
    <NavLink href="/">Home</NavLink><div className="services-menu"><NavLink href="/services">Services <ChevronDown size={13}/></NavLink><div className="menu-panel">{groups.map(g=><Link key={g.key} href={'/'+g.key}><strong>{g.title}</strong><span>{g.description}</span></Link>)}<Link href="/services">Browse all services <ArrowRight size={15}/></Link></div></div>
    {navigation.slice(1).map(([label,href])=><NavLink key={href} href={href}>{label}</NavLink>)}</nav>
    <div className="header-actions"><CommandPalette userRole={userRole}/><CartPreviewTrigger/><ThemeToggle className="desktop-theme-toggle"/>
      {portal?<Link className="login-link header-portal-link" href={portal.href}>{portal.label}<span className="header-role-badge">{portal.badge}</span></Link>:<Link className="login-link" href="/login">Login</Link>}
      <Link className="button small header-cta" href="/warehouse-booking">Book a Slot</Link>
      <MobileNav items={[...drawer,[portal?`${portal.label} (${portal.badge})`:'Login',portal?portal.href:'/login'],['Book a Slot','/warehouse-booking']]}/></div>
  </div></StickyHeader>;
}
export function Footer({site}:{site:Row}) {
  const links=[['Privacy Policy','/privacy-policy'],['Terms','/terms'],['Refund Policy','/refund-policy'],['Shipping Policy','/shipping-policy'],['Cookie Policy','/cookie-policy'],...(site.footerLinks??[]).map((l:Row)=>[l.label,l.url])];
  return <footer className="footer"><div className="shell footer-grid">
    <div><Brand site={site}/><p>{site.about}</p></div>
    <div><strong>Services</strong>{groups.map(g=><Link key={g.key} href={'/'+g.key}>{g.title}</Link>)}<Link href="/products">Products</Link></div>
    <div><strong>Explore</strong><Link href="/warehouses">Warehouses</Link><Link href="/how-it-works">How it works</Link><Link href="/blog">Resources</Link><Link href="/faq">FAQs</Link><Link href="/about">About</Link></div>
    <div><strong>Contact</strong><span><MapPin size={15}/> {site.address}</span><a href={'tel:'+site.phone.replace(/\s/g,'')}><Phone size={15}/> {site.phone}</a><a href={'mailto:'+site.email}><Mail size={15}/> {site.email}</a><a href={'https://wa.me/'+site.whatsapp}>WhatsApp</a>{site.gst&&<span>GSTIN {site.gst}</span>}{site.socials?.map((social:Row)=><a key={social.url} href={social.url}>{social.label}</a>)}</div>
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
  return <><Header site={site} signedIn={signedIn} userRole={userRole}/><main id="main"><PageTransition>{children}</PageTransition></main><Footer site={site}/>
    <SiteScroll/>
    <ChatbotWidget inline={checkoutPage} config={{name:assistantName(assistant?.name),suggestions:assistant?.suggestions??[],
      chatGreeting:assistant?.welcome==='Hello! Ask me about marketplace services, products or warehouse storage.'?undefined:assistant?.welcome,
      voice:assistant?.voice!==false,voiceReady:speechConfigured(),whatsapp:site.whatsapp,demoAudioFiles,
      layoutPreview:process.env.ZYNTEK_VOICE_LAYOUT_PREVIEW==='1'&&/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.APP_URL??'')}}/><CustomerLeadPopup signedIn={signedIn} brand={site.brand} logo={site.logo} email={site.email} suppressed={blockEnquiry||checkoutPage}/><Consent/></>;
}
const serviceIcons=[Store,TrendingUp,Warehouse];
export function ServiceCard({item,image,eager=false}:{item:{
  title:string;description:string;href:string;anchor?:string;icon?:number;category?:string;booking?:string;
};image?:Visual;eager?:boolean}) {
  const Icon=serviceIcons[item.icon??0];
  return <article className="service-card image-card layer-interactive" id={item.anchor}>
    <Link href={item.href} className="service-image" aria-label={'Explore '+item.title}>
      <ImageFrame image={image} eager={eager} sizes="(max-width: 650px) 95vw, (max-width: 900px) 45vw, 385px"/>
      <span className="image-card-icon" aria-hidden="true"><Icon size={17}/></span>
    </Link>
    <div className="image-card-body">
      {item.category&&<small className="card-category">{item.category}</small>}
      <h3><Link href={item.href}>{item.title}</Link></h3>
      <p className="service-card-desc">{item.description}</p>
      <div className="card-actions">
        <Link className="text-link animated-link" href={item.href}>Learn more <ArrowUpRight size={16}/></Link>
      </div>
    </div>
  </article>;
}
export function CatalogueServiceCard({item,eager=false}:{item:Row;eager?:boolean}) {
  const group=groups.findIndex(group=>group.key===item.group);
  const category=['Marketplace operations','Growth services','Fulfillment and warehouse'][group];
  return <ServiceCard image={item.thumbnail} eager={eager} item={{
    title:item.title,description:item.description,href:'/services/'+item.key,
    icon:Math.max(group,0),category,
  }}/>;
}
const groupCategories=['Marketplace operations','Growth services','Fulfillment & warehouse'];
function ServiceGroups({images}:{images:Visual[]}) {
  return <div className="featured-service-grid">{groups.map((group,index)=>
    <ScrollReveal key={group.key} delay={index*.07} className="featured-service-slot">
      <ServiceCard image={images[index]} item={{...group,category:groupCategories[index],href:'/'+group.key,icon:index}}/>
    </ScrollReveal>)}</div>;
}

function PlatformLogo({name}:{name:string}) {
  const key=name.toLowerCase();
  if(key.includes('amazon')) return <svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#232F3E"/>
    <path d="M17.2 14.9c0 .9.1 1.7.5 2.3.1.2 0 .4-.2.5l-1.3.8c-.2.1-.4.1-.5-.1-.4-.5-.6-.9-.8-1.4-.9.9-1.9 1.4-3.3 1.4-1.7 0-3-1-3-2.9 0-1.9 1.4-3.1 4-3.3.6 0 1.4-.1 2.2-.1v-.4c0-1-.1-1.9-1.3-1.9-.9 0-1.5.4-1.7 1.1-.1.2-.2.3-.4.3l-1.7-.2c-.2-.1-.3-.2-.3-.4C9.1 8.4 10.9 7.6 13 7.6c2.7 0 4.2 1.2 4.2 4v3.3zm-2.3-1.1c-.9 0-1.9.1-2.5.4-.7.3-1 .8-1 1.4 0 .7.5 1.1 1.3 1.1 1.1 0 2.2-.7 2.2-2.2v-.7z" fill="#FFFFFF"/>
    <path d="M7.2 20.1c2.9 1.8 6.9 2.3 10.6 1.2 1.1-.3 2.1-.9 2.9-1.4.2-.1.4.1.2.3-.9 1.1-2.2 2-3.7 2.5-3.4 1.1-7.4.5-10.3-1.9-.3-.2 0-.9.3-.7z" fill="#FF9900"/>
    <path d="M19.8 18.9c.7-.1 2-.2 2.2.2.2.4-.5 1.7-1.1 2.4-.1.2-.3.1-.3-.1.3-.7.7-1.7.5-1.9-.2-.2-1.1-.1-1.6 0-.2 0-.2-.4.3-.6z" fill="#FF9900"/>
  </svg>;
  if(key.includes('flipkart')) return <svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#2874F0"/>
    <path d="M9.5 8.5h9l1 12.2a1.4 1.4 0 0 1-1.4 1.5H9.9a1.4 1.4 0 0 1-1.4-1.5L9.5 8.5z" fill="#FFE500"/>
    <path d="M11.6 8.5a2.4 2.4 0 0 1 4.8 0" stroke="#FFFFFF" strokeWidth="1.7" fill="none" strokeLinecap="round"/>
    <path d="M15.4 12.2h-1.3c-.6 0-.8.3-.9.9l-.1.6h2l-.3 1.8h-1.9l-.8 4.4h-2l.8-4.4h-1l.3-1.8h1l.1-.8c.2-1.4 1.1-2.4 2.7-2.4h1.6l-.2 1.7z" fill="#2874F0"/>
  </svg>;
  if(key.includes('meesho')) return <svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#570A46"/>
    <path d="M6.8 18.6v-6c0-1.9 1.4-3.3 3.2-3.3 1.4 0 2.5.8 3 1.9.5-1.1 1.6-1.9 3-1.9 1.8 0 3.2 1.4 3.2 3.3v6h-2.5v-5.7c0-.9-.6-1.5-1.4-1.5s-1.4.6-1.4 1.5v5.7h-2.4v-5.7c0-.9-.6-1.5-1.4-1.5s-1.4.6-1.4 1.5v5.7H6.8z" fill="#F43397"/>
    <path d="M14 10.6c.7-.9 1.8-1.4 2.9-1.4 1.9 0 3.4 1.4 3.4 3.4v6" stroke="#FF87C7" strokeWidth="1.6" fill="none" strokeLinecap="round"/>
  </svg>;
  if(key.includes('myntra')) return <svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#FFFFFF" stroke="#E5E7EB"/>
    <path d="M6.5 19.2c1.2-4.6 3.1-8.5 5-9.8.9-.6 2.1-.1 2.2 1.1.1 1.4-.8 4.2-1.6 7" stroke="#FF3F6C" strokeWidth="2.8" fill="none" strokeLinecap="round"/>
    <path d="M12.1 17.5c1.1-4.3 2.5-7.4 4.1-8.4.8-.5 1.8 0 1.9 1.1.1 1.6-.9 4.7-1.6 7.4" stroke="#E72744" strokeWidth="2.6" fill="none" strokeLinecap="round"/>
    <path d="M16.5 17.6c1-3.5 2.2-6.1 3.6-7 .8-.5 1.7 0 1.8 1.2.1 1.7-.7 4.7-1.4 7.4" stroke="#FF905A" strokeWidth="2.6" fill="none" strokeLinecap="round"/>
  </svg>;
  if(key.includes('jiomart')||key.includes('jio')) return <svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#E31E24"/>
    <path d="M7.5 10.2h2.2l1.6 6.8h7.2l1.4-4.8H10.5" stroke="#FFFFFF" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="12.1" cy="20.1" r="1.4" fill="#FFFFFF"/>
    <circle cx="17.8" cy="20.1" r="1.4" fill="#FFFFFF"/>
  </svg>;
  return <svg viewBox="0 0 28 28" width="40" height="40" aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#4F46E5"/>
    <path d="M14 7.5L21 11.2L14 14.9L7 11.2L14 7.5Z" fill="#FFFFFF"/>
    <path d="M7.5 14.8L14 18.4L20.5 14.8" stroke="#C7D2FE" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M7.5 18.4L14 22L20.5 18.4" stroke="#A5B4FC" strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
export function FAQ({rows}:{rows:Row[]}) {
  return rows.length?<div className="faq-list">{rows.map(row=><details key={row.key}><summary>{row.title}<ChevronDown size={18}/></summary><p>{row.answer}</p></details>)}</div>:<p className="muted">Contact the team with any questions.</p>;
}
export function Steps({steps}:{steps:string[]}) {
  const icons=[ClipboardCheck,Store,Warehouse,TrendingUp];
  return <div className="steps">{steps.map((step,i)=>{const Icon=icons[i%icons.length];return <article key={i}><ScrollReveal delay={Math.min(i*.055,.3)}><span className="service-icon"><Icon size={22}/></span><h3>{step}</h3></ScrollReveal></article>;})}</div>;
}
export function ProductCard({item}:{item:Row}) {
  const available=item.variants?.some((variant:Row)=>variant.stock>0)||item.stock>0;
  const directCart=item.checkout&&item.priceType!=='quote'&&item.stock>0&&!item.variants?.length;
  const href='/products/'+item.key;
  const primary:Visual|undefined=item.thumbnail;
  const second:Visual|undefined=item.visuals?.find((image:Visual)=>image.src!==primary?.src);
  return <article className="product-card layer-interactive">
    <Link href={href} className="product-image" aria-label={'View '+item.title}>
      <ImageFrame image={primary} sizes="(max-width: 650px) 94vw, 390px"/>
      {second&&<span className="product-second-photo" aria-hidden="true"><ImageFrame image={{...second,alt:''}} sizes="(max-width: 650px) 94vw, 390px"/></span>}
    </Link>
    <div className="product-card-body">
      {item.category&&<small className="card-category">{item.category}</small>}
      <h3><Link href={href}>{item.title}</Link></h3>
      <p className="card-price">{item.priceType==='quote'?'Request a quote':amountINR(Number(currentRate(item))*100)}{item.priceType!=='quote'&&item.salePrice!=null&&currentRate(item)===item.salePrice&&<s>{amountINR(item.price*100)}</s>}</p>
      <p className={'stock-indicator'+(available?' is-in-stock':'')}><i aria-hidden="true"/>{available?'In stock':'Availability on request'}</p>
      <div className="actions">{directCart?<><CartAdd product={item.key}/><Link className="card-detail-arrow" href={href} aria-label={'Product details for '+item.title}><ArrowUpRight size={17}/></Link></>:<Link className="button secondary small animated-link" href={href}>{item.priceType==='quote'?'Request quote':'View product'}<ArrowRight size={15}/></Link>}</div>
    </div>
  </article>;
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
    {!!site.statistics?.length&&<section className="shell section"><div className="steps">{site.statistics.slice(0,4).map((stat:Row)=><article key={stat.label}><strong className="stat">{/^\d+$/.test(stat.value)?<AnimatedCounter value={Number(stat.value)}/>:stat.value}</strong><p>{stat.label}</p></article>)}</div></section>}
    <SectionNavigation sections={[['services','Services'],['inside-zyntek','Inside ZYNTEK'],['storage','Warehouse'],...(featured.length?[['products','Products'] as const]:[]),['how-it-works','How it works'],['questions','FAQs']]}/>
    <section className="shell section service-editorial" id="services">
      <ScrollReveal className="section-head services-head">
        <div className="section-head-copy">
          <span className="kicker">Services</span>
          <h2>Support for every stage of selling online.</h2>
          <p className="section-lead">Streamline daily seller account operations, scale marketplace demand, and run organized warehouse fulfillment from one partner.</p>
        </div>
        <Link className="button secondary section-cta" href="/services">View all services <ArrowUpRight size={16}/></Link>
      </ScrollReveal>
      <ServiceGroups images={serviceImages}/>
      <ServicesCarousel count={secondaryServices.length}>
        {secondaryServices.map(item=><CatalogueServiceCard key={item.key} item={item} eager/>)}
      </ServicesCarousel>
      <BillingCycleShowcase context="services"/>
    </section>
    <section className="operations-showcase section" id="inside-zyntek" aria-labelledby="inside-zyntek-title">
      <div className="shell">
        <ScrollReveal className="section-head">
          <div className="section-head-copy">
            <span className="kicker">Inside ZYNTEK</span>
            <h2 id="inside-zyntek-title">Built for scale, speed, and visibility.</h2>
            <p className="section-lead">Follow the work behind an online order, from receiving to the loading dock.</p>
          </div>
        </ScrollReveal>
        <HomepageSlideshow slides={OPERATIONS_SLIDES}/>
      </div>
    </section>
    <section className="booking-band" id="storage">
      <div className="shell warehouse-feature">
        <ScrollReveal className="booking-copy">
          <span className="kicker">Warehouse booking</span>
          <h2>Select storage positions online.</h2>
          <p className="booking-lead">Choose your facility, pick your dates on the interactive warehouse floor map, and confirm receiving appointments with transparent GST pricing.</p>
          <ul className="booking-benefits">
            <li><span className="benefit-dot" aria-hidden="true"><Grid3X3 size={16}/></span><span>Pick exact racks, bins, or pallet zones visually by live floor status</span></li>
            <li><span className="benefit-dot" aria-hidden="true"><ShieldCheck size={16}/></span><span>10-minute position holds while reviewing itemized totals &amp; deposit</span></li>
            <li><span className="benefit-dot" aria-hidden="true"><Clock3 size={16}/></span><span>Instant confirmation, GST invoice, and scheduled receiving slot</span></li>
          </ul>
          <div className="booking-left-footer">
            <div className="booking-thumb" aria-hidden="true">
              <ImageFrame image={bookingVisual} sizes="160px"/>
            </div>
            <div className="actions">
              <Link className="button secondary" href="/warehouses">Explore warehouses <ArrowUpRight size={16}/></Link>
            </div>
          </div>
        </ScrollReveal>
        <StorageJump facilities={warehouses.map(({key,title,mapped})=>({key,title,mapped}))} today={indiaDate()}/>
      </div>
      <div className="shell" style={{marginTop:22}}><BillingCycleShowcase context="storage"/></div>
    </section>
    {site.showPlatforms!==false&&<section className="platform-band" aria-label="Supported ecommerce marketplaces">
      <div className="shell platforms">
        <span className="kicker">Marketplace platforms</span>
        <ul className="platform-list">
          {site.platforms.map((name:string)=><li key={name} className="platform-item" tabIndex={0} aria-label={name}>
            <PlatformLogo name={name}/>
            <span>{name}</span>
          </li>)}
        </ul>
      </div>
    </section>}
    {!!featured.length&&<section className="shell section" id="products"><ScrollReveal className="section-head"><div><span className="kicker">Catalogue</span><h2>Featured products</h2></div><Link className="button secondary small" href="/products">Browse products <ArrowUpRight size={16}/></Link></ScrollReveal><div className="service-grid">{featured.map((item,index)=><ScrollReveal key={item.key} delay={index*.06}><ProductCard item={item}/></ScrollReveal>)}</div></section>}
    <FulfillmentWalkthrough/>
    {!!testimonials.length&&<section className="shell section"><ScrollReveal className="section-head"><div><span className="kicker">Testimonials</span><h2>Customer stories</h2></div></ScrollReveal><RelatedRail label="Customer stories" className="testimonial-rail">{testimonials.map(row=><article key={row.key} className="service-card">
      {(row.visual||row.image)&&<div className="testimonial-photo"><ImageFrame image={row.visual??{src:row.image,alt:row.title}} sizes="64px"/></div>}
      <span className="testimonial-rating" aria-label={row.rating+' out of 5 stars'}>{'★'.repeat(row.rating)}</span><blockquote>{row.quote}</blockquote><strong>{row.title}</strong><small>{row.company} · {row.industry}</small>{row.video&&<a className="text-link" href={row.video}>Watch testimonial</a>}</article>)}</RelatedRail></section>}
    <section className="faq-band" id="questions"><div className="shell section faq-layout"><ScrollReveal><span className="kicker">FAQs</span><h2>Frequently asked questions.</h2><Link className="text-link" href="/faq">View all questions <ArrowUpRight size={16}/></Link></ScrollReveal><FAQ rows={faqs.slice(0,5)}/></div></section>
    <section className="shell final-cta"><div><span className="kicker">Get started</span><h2>{site.finalHeadline}</h2></div><div className="actions"><Link href={site.primaryCTALink||'/warehouse-booking'} className="button">{site.primaryCTA||'Book a Slot'}</Link><Link href={site.secondaryCTALink||'/contact'} className="button secondary">{site.secondaryCTA||'Contact team'}</Link></div></section>
  </>;
}
export function PageIntro({label,title,description}:{label?:string;title:string;description?:string}) {
  return <div className="page-intro"><div className="shell"><div className="breadcrumb"><Link href="/">Home</Link><span>/</span><span>{label||title}</span></div><h1>{title}</h1>{description&&<p>{description}</p>}</div></div>;
}
export function ServiceIndex({services,group,query}:{services:Row[];group?:typeof groups[number];query?:string}) {
  const rows=services.filter(s=>(!group||s.group===group.key)&&(!query||(s.title+' '+s.description).toLowerCase().includes(query.toLowerCase())));
  return <><PageIntro label="Services" title={group?.title??'Services for online sellers'} description={group?.description??'Find marketplace, growth, and fulfillment support for your business.'}/><section className="shell section">
    <form className="filter-bar"><label><span>Search services</span><input name="q" defaultValue={query} placeholder="Search by service name"/></label><button className="button"><Search size={17}/> Search</button></form>
    {!rows.length?<EmptyState title="No services match your search" description="Try a marketplace name or a service such as storage." image={visuals.marketplace}/>:<div className="service-grid">{rows.map((item,index)=><ScrollReveal key={item.key} delay={Math.min(index%3*.06,.15)}>
      <CatalogueServiceCard item={item}/>
    </ScrollReveal>)}</div>}</section></>;
}
export function ContactPage({site,services,selection,description}:{site:Row;services:Row[];selection?:string;description?:string}) {
  return <><PageIntro title="Talk to our team" description="Tell us which marketplace, product or warehouse service you need."/><section className="shell section two-col">
    <div><h2>Contact {site.brand}</h2><div className="contact-lines"><a href={'tel:'+site.phone.replace(/\s/g,'')}><Phone size={18}/>{site.phone}</a><a href={'mailto:'+site.email}><Mail size={18}/>{site.email}</a><p><MapPin size={18}/>{site.address}</p><a className="button secondary" href={'https://wa.me/'+site.whatsapp}>Chat on WhatsApp</a></div></div>
    <ContactForm choices={services.map(s=>s.title)} selection={selection} description={description}/></section></>;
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
    {rows.length?<div className="service-grid">{rows.map(item=><ProductCard item={item} key={item.key}/>)}</div>:<EmptyState title={products.length?'No products match these filters':'No products have been published yet'} description="Ask us about products or get help with a quote." image={emptyImage} action={<Link className="text-link" href="/contact">Contact our team <ArrowUpRight size={16}/></Link>}/>}</section></>;
}
export const cleanRows=(rows:Row[])=>sorted(rows.filter(active));
