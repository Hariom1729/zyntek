import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound,permanentRedirect} from 'next/navigation';
import {ArrowRight} from 'lucide-react';
import {active,type Row} from '@backend/db/db';
import {cachedEntryGet,cachedEntryList} from '@backend/api/public-cache';
import {amountINR} from '@backend/commerce/commerce';
import {cataloguePhotos,decorateCatalogue,dedupeServiceVisuals} from '@backend/ops/catalogue-media';
import {visuals} from '@shared/visuals';
import {AnimatedCard,AnimatedCardGrid} from '@frontend/components/animated-card';
import {ImageGallery,ImageReveal,RelatedRail} from '@frontend/components/cinematic';
import {CartAdd} from '@frontend/components/interactive';
import {CatalogueServiceCard,FAQ,PublicFrame,cleanRows} from '@frontend/components/public';
import {buildBreadcrumbNode,buildServiceJsonLd} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';

export const dynamic='force-dynamic';

type Props={params:Promise<{slug:string}>};

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {slug}=await params;
  return buildRouteMetadata(['services',slug]);
}

export default async function ServiceDetailPage({params}:Props) {
  const {slug}=await params;
  const pathname=`/services/${slug}`;
  const [{site,current,assistant,assets,seo},item,svcRows,stories,questions]=await Promise.all([
    getRouteShellData(pathname),
    cachedEntryGet('service',slug),
    cachedEntryList('service'),
    cachedEntryList('testimonial'),
    cachedEntryList('faq'),
  ]);
  if(seo?.redirect&&seo.redirect!==pathname&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);
  if(!item||!active(item))notFound();

  const decorate=(row:Row)=>decorateCatalogue(row,assets);
  const serviceImages=cataloguePhotos(item,assets);
  const image=serviceImages[0]??visuals.fulfillment;
  const publishedServices=cleanRows(svcRows).map(decorate);
  const related=dedupeServiceVisuals(publishedServices.filter(row=>row.key!==item.key&&row.group===item.group).slice(0,6),assets);
  const testimonial=cleanRows(stories).find(row=>row.service===item.key)||cleanRows(stories)[0];
  const faqsList=cleanRows(questions);
  const serviceFaqs=item.faqs?.length?item.faqs.map((faq:Row,index:number)=>({...faq,key:String(index)})):
    faqsList.filter(row=>item.group==='fulfillment'?/warehouse|fulfillment|storage|stock|scope/i.test(row.title):/marketplace|service|listing/i.test(row.title)).slice(0,3);
  const quoteLink='/contact?service='+encodeURIComponent(item.title);

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={[
      ...buildCompanySchema(site),
      buildBreadcrumbNode([{name:'Home',path:'/'},{name:'Ecommerce Services',path:'/services'},{name:item.title,path:pathname}]),
      buildServiceJsonLd({name:item.title,description:item.description,path:pathname}),
    ]}/>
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
  </PublicFrame>;
}
