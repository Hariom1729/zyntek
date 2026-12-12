import type {Metadata} from 'next';
import Link from 'next/link';
import {permanentRedirect} from 'next/navigation';
import {PublicFrame} from '@/components/public';
import {ReconciliationHub} from '@/components/marketplace-network';
import {MaskedHeadline} from '@/components/motion-primitives';
import {getCmsModule} from '@/lib/cms-modules';
import {buildBreadcrumbNode,resolveAbsoluteUrl} from '@/lib/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@/lib/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['reconciliation'],{
    title:'Marketplace Account Reconciliation — Payments, Returns, Weight & GST Audits',
    description:'Recover missed payouts, SAFE-T/SPF damaged claims, courier weight overcharges, RTO discrepancies, and GST ITC across Amazon, Flipkart, Meesho, Myntra, Ajio, and Shopify.',
  });
}

export default async function ReconciliationPage() {
  const [{site,current,assistant,seo},catalog]=await Promise.all([
    getRouteShellData('/reconciliation'),
    getCmsModule('marketplace_catalog'),
  ]);
  if(seo?.redirect&&seo.redirect!=='/reconciliation'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect)) {
    permanentRedirect(seo.redirect);
  }

  const schema:unknown[]=[
    ...buildCompanySchema(site),
    buildBreadcrumbNode([
      {name:'Home',path:'/'},
      {name:'Services',path:'/services'},
      {name:'Account Reconciliation',path:'/reconciliation'},
    ]),
    {
      '@type':'Service',
      name:'ZYNTEK Marketplace Account Reconciliation',
      url:resolveAbsoluteUrl('/reconciliation'),
      serviceType:'Ecommerce Financial & Claim Reconciliation',
      areaServed:'India',
      hasOfferCatalog:{
        '@type':'OfferCatalog',
        name:'Reconciliation Services',
        itemListElement:catalog.reconciliationPillars.map(p=>({
          '@type':'Offer',
          itemOffered:{'@type':'Service',name:p.title},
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
          <span>Account Reconciliation</span>
        </div>
        <span className="kicker">Payout &amp; Claim Protection</span>
        <MaskedHeadline as="h1" immediate>Marketplace Account Reconciliation</MaskedHeadline>
        <p>Stop silent revenue leakage across Amazon, Flipkart, Meesho, Myntra, Ajio, and Shopify with weekly payment, return, weight-overcharge, damaged-claim, and GST reconciliation tied directly to ZYNTEK 3PL logs.</p>
      </div>
    </div>
    <section className="shell section">
      <ReconciliationHub catalog={catalog}/>
    </section>
  </PublicFrame>;
}
