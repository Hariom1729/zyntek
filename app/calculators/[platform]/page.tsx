import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound,permanentRedirect} from 'next/navigation';
import {PublicFrame} from '@/components/public';
import {SellerPlatformCalculator} from '@/components/seller-calculator';
import {MaskedHeadline} from '@/components/motion-primitives';
import {
  CALCULATOR_GROUPS,
  CALCULATOR_PLATFORM_SLUGS,
  resolveCalculatorPlatform,
  resolveCategoryFeeTable,
} from '@/lib/seller-calculators';
import {getSiteConfig} from '@/lib/site-config';
import {buildBreadcrumbNode,resolveAbsoluteUrl} from '@/lib/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getRouteShellData,JsonLdScript} from '@/lib/page-loaders';

export const dynamic='force-dynamic';
export const dynamicParams=false;

type Props={params:Promise<{platform:string}>};

export function generateStaticParams() {
  return CALCULATOR_PLATFORM_SLUGS.map(platform=>({platform}));
}

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {platform:slug}=await params;
  const siteConfig=await getSiteConfig();
  const cfg=resolveCalculatorPlatform(
    slug,
    siteConfig.calculators.sellerCalculators,
    siteConfig.tax.defaultServiceGstPct,
    siteConfig.tax.uaeVatPct,
  );
  if(!cfg) {
    return buildRouteMetadata(['calculators',slug],{title:'Calculator Not Found',noindex:true});
  }
  return buildRouteMetadata(['calculators',cfg.slug],{
    title:`${cfg.name} Seller Profit & Fee Calculator (${cfg.currency})`,
    description:`${cfg.summary} Calculate ${cfg.commissionLabel}, ${cfg.taxLabel} (${cfg.defaultTaxRatePct}%), payout, net profit, margin %, and ROI instantly.`,
  });
}

export default async function PlatformCalculatorPage({params}:Props) {
  const {platform:slug}=await params;
  const pathname=`/calculators/${slug}`;
  const {site,siteConfig,current,assistant,seo}=await getRouteShellData(pathname);
  const cfg=resolveCalculatorPlatform(
    slug,
    siteConfig.calculators.sellerCalculators,
    siteConfig.tax.defaultServiceGstPct,
    siteConfig.tax.uaeVatPct,
  );
  if(!cfg)notFound();
  const categories=resolveCategoryFeeTable(siteConfig.calculators.sellerCalculators.categoryCommissionOverrides);
  if(seo?.redirect&&seo.redirect!==pathname&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect)) {
    permanentRedirect(seo.redirect);
  }

  const groupMeta=CALCULATOR_GROUPS.find(g=>g.id===cfg.group);
  const schema:unknown[]=[
    ...buildCompanySchema(site),
    buildBreadcrumbNode([
      {name:'Home',path:'/'},
      {name:'Calculators',path:'/calculators'},
      {name:`${cfg.name} Calculator`,path:pathname},
    ]),
    {
      '@type':'WebApplication',
      name:`${cfg.name} Seller Profit & Fee Calculator`,
      description:cfg.summary,
      url:resolveAbsoluteUrl(pathname),
      applicationCategory:'BusinessApplication',
      operatingSystem:'Any',
      offers:{'@type':'Offer',price:'0',priceCurrency:cfg.currency},
    },
    ...(cfg.faqs.length
      ?[{
        '@type':'FAQPage',
        mainEntity:cfg.faqs.map(faq=>({
          '@type':'Question',
          name:faq.question,
          acceptedAnswer:{'@type':'Answer',text:faq.answer},
        })),
      }]
      :[]),
  ];

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={schema}/>
    <div className="page-intro">
      <div className="shell">
        <div className="breadcrumb">
          <Link href="/">Home</Link>
          <span>/</span>
          <Link href="/calculators">Calculators</Link>
          <span>/</span>
          <span>{cfg.name}</span>
        </div>
        <span className="kicker">{groupMeta?.label??'Seller Calculator'} · {cfg.currency}</span>
        <MaskedHeadline as="h1" immediate>{cfg.name} Seller Profit &amp; Fee Calculator</MaskedHeadline>
        <p>{cfg.summary}</p>
      </div>
    </div>
    <section className="shell section">
      <SellerPlatformCalculator platform={cfg} categories={categories}/>
    </section>
  </PublicFrame>;
}
