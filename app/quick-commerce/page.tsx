import type {Metadata} from 'next';
import Link from 'next/link';
import {permanentRedirect} from 'next/navigation';
import {PublicFrame} from '@/components/public';
import {QuickCommerceHub} from '@/components/marketplace-network';
import {MaskedHeadline} from '@/components/motion-primitives';
import {getCmsModule} from '@/lib/cms-modules';
import {buildBreadcrumbNode,resolveAbsoluteUrl} from '@/lib/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@/lib/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['quick-commerce'],{
    title:'Quick Commerce Onboarding & Dark-Store Fulfillment (Blinkit, Zepto, Instamart)',
    description:'Launch and replenish 10-minute delivery dark stores across Blinkit, Zepto, Swiggy Instamart, Flipkart Minutes, Amazon Now, and JioMart with ZYNTEK 3PL warehousing.',
  });
}

export default async function QuickCommercePage() {
  const [{site,current,assistant,seo},catalog]=await Promise.all([
    getRouteShellData('/quick-commerce'),
    getCmsModule('marketplace_catalog'),
  ]);
  if(seo?.redirect&&seo.redirect!=='/quick-commerce'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect)) {
    permanentRedirect(seo.redirect);
  }

  const schema:unknown[]=[
    ...buildCompanySchema(site),
    buildBreadcrumbNode([
      {name:'Home',path:'/'},
      {name:'Services',path:'/services'},
      {name:'Quick Commerce',path:'/quick-commerce'},
    ]),
    {
      '@type':'Service',
      name:'ZYNTEK Quick Commerce Onboarding & Dark-Store Fulfillment',
      url:resolveAbsoluteUrl('/quick-commerce'),
      serviceType:'Quick Commerce 3PL & Onboarding',
      areaServed:'India',
      hasOfferCatalog:{
        '@type':'OfferCatalog',
        name:'Supported Quick Commerce Platforms',
        itemListElement:catalog.quickCommercePlatforms.map(p=>({
          '@type':'Offer',
          itemOffered:{'@type':'Service',name:`${p.name} Onboarding & Replenishment`},
        })),
      },
    },
  ];

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={schema}/>
    <div className="page-intro">
      <div className="shell">
        <div className="breadcrumb">
          <Link href="/">Home</Link>
          <span>/</span>
          <Link href="/services">Services</Link>
          <span>/</span>
          <span>Quick Commerce</span>
        </div>
        <span className="kicker">10-Minute Delivery Operations</span>
        <MaskedHeadline as="h1" immediate>Quick Commerce Hub &amp; Dark-Store Fulfillment</MaskedHeadline>
        <p>Onboard faster, stay compliant with EAN/shelf-life rules, and replenish Blinkit, Zepto, Swiggy Instamart, Flipkart Minutes, Amazon Now, and JioMart from ZYNTEK mother warehouses.</p>
      </div>
    </div>
    <section className="shell section">
      <QuickCommerceHub catalog={catalog}/>
    </section>
  </PublicFrame>;
}
