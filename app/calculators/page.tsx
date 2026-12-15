import type {Metadata} from 'next';
import {permanentRedirect} from 'next/navigation';
import {PageIntro,PublicFrame} from '@frontend/components/public';
import {SellerCalculatorsHub} from '@frontend/components/seller-calculator';
import {
  resolveAllCalculatorPlatforms,
  resolveCategoryFeeTable,
} from '@ml/analytics/seller-calculators';
import {buildBreadcrumbNode,resolveAbsoluteUrl} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@backend/api/page-loaders';

export const dynamic='force-dynamic';

export async function generateMetadata():Promise<Metadata> {
  return buildRouteMetadata(['calculators'],{
    title:'Seller Profit & Fee Calculators — Amazon, Flipkart, Blinkit, Zepto & UAE',
    description:'Free interactive profit, payout, GST/VAT, and ROI calculators for 11 Indian e-commerce, quick-commerce, and UAE marketplaces with a 42-category commission directory.',
  });
}

export default async function CalculatorsHubPage() {
  const {site,siteConfig,current,assistant,seo}=await getRouteShellData('/calculators');
  if(seo?.redirect&&seo.redirect!=='/calculators'&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect)) {
    permanentRedirect(seo.redirect);
  }
  const platforms=resolveAllCalculatorPlatforms(
    siteConfig.calculators.sellerCalculators,
    siteConfig.tax.defaultServiceGstPct,
    siteConfig.tax.uaeVatPct,
  );
  const categories=resolveCategoryFeeTable(siteConfig.calculators.sellerCalculators.categoryCommissionOverrides);

  const schema:unknown[]=[
    ...buildCompanySchema(site),
    buildBreadcrumbNode([
      {name:'Home',path:'/'},
      {name:'Seller Calculators',path:'/calculators'},
    ]),
    {
      '@type':'CollectionPage',
      name:'ZYNTEK Multi-Platform Seller Profit & Fee Calculators',
      url:resolveAbsoluteUrl('/calculators'),
      hasPart:platforms.map(p=>({
        '@type':'WebApplication',
        name:`${p.name} Seller Profit & Fee Calculator`,
        applicationCategory:'BusinessApplication',
        url:resolveAbsoluteUrl(`/calculators/${p.slug}`),
      })),
    },
  ];

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={schema}/>
    <PageIntro
      label="Seller Tools"
      title="Multi-Platform Seller Profit & Fee Calculators"
      description="Compare exact commissions, shipping slabs, dark-store fees, GST/VAT, net profit, margin %, and ROI across 11 Indian, Quick Commerce, and UAE marketplaces."
    />
    <section className="shell section">
      <SellerCalculatorsHub platforms={platforms} categories={categories}/>
    </section>
  </PublicFrame>;
}
