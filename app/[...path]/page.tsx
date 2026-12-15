import Link from 'next/link';
import type {Metadata} from 'next';
import {notFound,redirect,permanentRedirect} from 'next/navigation';
import {ArrowRight,Check} from 'lucide-react';
import {active,type Row} from '@backend/db/db';
import {groups,faqs as defaultFaqs} from '@shared/seed-data';
import {paymentMode} from '@backend/commerce/commerce';
import {getRazorpayConfig} from '@backend/commerce/razorpay-server';
import {homePathForRole} from '@shared/portal-shared';
import {decorateCatalogue,dedupeServiceVisuals} from '@backend/ops/catalogue-media';
import {mergePlaybooksWithCms} from '@shared/playbooks-data';
import {cachedCmsModule,cachedEntryGet,cachedEntryList} from '@backend/api/public-cache';
import {resolvedVisual} from '@backend/ops/media';
import {visuals} from '@shared/visuals';
import {AnimatedCard,AnimatedCardGrid} from '@frontend/components/animated-card';
import {LazyImpactWall} from '@frontend/components/lazy-storefront';
import {WorkflowComparison} from '@frontend/components/workflow-comparison';
import {SmartFaq} from '@frontend/components/smart-faq';
import {SplitFaqSection} from '@frontend/components/trust-showcase';
import {TrackLookup} from '@frontend/components/track-lookup';
import {BlogPlaybookArticle,BlogPlaybookIndex} from '@frontend/components/blog-playbooks';
import {AuthForm,Cart,CookieChoices} from '@frontend/components/interactive';
import {ForgotPasswordForm,ResetPasswordForm} from '@frontend/components/auth-recovery';
import {ContactPage,PageIntro,PublicFrame,ServiceIndex,Steps,cleanRows} from '@frontend/components/public';
import {buildBreadcrumbNode} from '@shared/seo-helpers';
import {buildCompanySchema,buildRouteMetadata,getCrossSellProducts,getRouteShellData,JsonLdScript,routeTitles} from '@backend/api/page-loaders';

export const dynamic='force-dynamic';

type Args={
  params:Promise<{path:string[]}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
};

const aliases:Record<string,string>={
  'marketplace-account-management':'/marketplace-management',
  'warehouse-storage':'/services/warehouse-storage',
  'amazon-account-management':'/services/amazon-account-management',
  'flipkart-account-management':'/services/flipkart-account-management',
  'product-listing-services':'/services/product-listing-and-catalog-management',
  'ecommerce-fulfillment':'/fulfillment',
  'inventory-management':'/services/inventory-management',
  'pick-and-pack-services':'/services/pick-and-pack-service',
  'order-fulfillment':'/services/complete-order-fulfillment',
  'return-management':'/services/return-management',
};
const legalPaths=['privacy-policy','terms','refund-policy','shipping-policy','cookie-policy'];

export async function generateMetadata({params}:Args):Promise<Metadata> {
  const path=(await params).path??[];
  return buildRouteMetadata(path);
}

export default async function StorefrontCatchAllPage({params,searchParams}:Args) {
  const path=(await params).path??[];
  const [section='',slug]=path;
  const pathname='/'+path.join('/');
  const rawQuery=await searchParams;
  const query=Object.fromEntries(Object.entries(rawQuery).map(([key,value])=>[key,Array.isArray(value)?value[0]:value]));

  if(aliases[section]&&!slug)permanentRedirect(aliases[section]);
  if(path.length>2||(slug&&section!=='blog'))notFound();

  const {site,siteConfig,categories,current,assistant,assets,seo}=await getRouteShellData(pathname);
  if(seo?.redirect&&seo.redirect!==pathname&&/^\/(?!\/)[^\\\s]+$/.test(seo.redirect))permanentRedirect(seo.redirect);

  const decorate=(row:Row)=>decorateCatalogue(row,assets);
  const group=categories.find(g=>g.key===section)??groups.find(g=>g.key===section);
  const schema:unknown[]=[
    ...buildCompanySchema(site),
    buildBreadcrumbNode([
      {name:'Home',path:'/'},
      {name:routeTitles[section]??group?.title??section,path:'/'+section},
      ...(slug?[{name:slug.replaceAll('-',' '),path:pathname}]:[]),
    ]),
  ];

  let content:React.ReactNode;
  if(group) {
    const needsGrader=group.key==='marketplace-management'||group.key==='growth-services';
    const [svcRows,packagingProducts,readinessGrader]=await Promise.all([
      cachedEntryList('service'),
      group.key==='fulfillment'?getCrossSellProducts(assets):Promise.resolve([]),
      needsGrader?cachedCmsModule('readiness_grader'):Promise.resolve(undefined),
    ]);
    const svcs=dedupeServiceVisuals(cleanRows(svcRows).map(decorate),assets);
    content=<ServiceIndex services={svcs} group={group} query={query.q} packagingProducts={packagingProducts} siteConfig={siteConfig} readinessGrader={readinessGrader}/>;
  } else if(section==='track') {
    content=<><PageIntro label="Track" title="Track order & warehouse booking" description="Verify your reference ID with your email or last 4 digits of your phone number."/><section className="shell section"><TrackLookup initialRef={query.ref} whatsappPhone={site.whatsapp} whatsappEnabled={site.whatsappEnabled!==false}/></section></>;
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
    const svcs=cleanRows(await cachedEntryList('service')).map(decorate);
    content=<ContactPage site={site} services={svcs} selection={query.service} description={prefillParts.join('\n')}/>;
  } else if(section==='about') {
    const networkCms=await cachedCmsModule('network_cases_workflow');
    const hydratedCases=networkCms.caseStudies.map(study=>{
      const resolved=study.mediaKey?resolvedVisual(assets,study.mediaKey):undefined;
      return resolved?{...study,imageSrc:resolved.src,imageAlt:study.imageAlt||resolved.alt}:study;
    });
    content=<><PageIntro title={'About '+site.brand} description={site.about}/><section className="shell section"><AnimatedCard as="div" interactive={false} disableParallax className="panel prose about-overview-card"><h2>What we do</h2><p>{site.description}</p><p>Based in {site.address}.</p><div className="actions"><Link className="button" href="/services">Explore services</Link><Link className="button secondary" href="/contact">Contact us</Link></div></AnimatedCard></section><div className="shell section"><LazyImpactWall caseStudies={hydratedCases}/></div></>;
  } else if(section==='how-it-works') {
    const networkCms=await cachedCmsModule('network_cases_workflow');
    content=<><PageIntro title="How it works" description="Start with your business requirements and agree the next steps with our team."/><section className="shell section"><Steps steps={site.steps}/><div className="actions"><Link className="button" href="/warehouse-booking">Book warehouse space</Link><Link className="button secondary" href="/contact">Share your requirements</Link></div></section><section className="shell section"><WorkflowComparison rows={networkCms.workflowComparisonRows}/></section></>;
  } else if(section==='faq') {
    const rows=cleanRows(await cachedEntryList('faq'));
    const resolvedFaqs=rows.length
      ?rows.map((row,index)=>({key:String(row.key||`faq-${index}`),title:String(row.title??''),answer:String(row.answer??'')}))
      :defaultFaqs.map(([title,answer],index)=>({key:`default-faq-${index}`,title,answer}));
    if(resolvedFaqs.length)schema.push({'@type':'FAQPage',mainEntity:resolvedFaqs.map(row=>({'@type':'Question',name:row.title,acceptedAnswer:{'@type':'Answer',text:row.answer}}))});
    content=<><PageIntro title="Frequently asked questions" description="Find answers about seller services, storage, booking and payments."/><SplitFaqSection rows={resolvedFaqs} heading="Browse every ZYNTEK answer"/><section className="shell section"><SmartFaq rows={resolvedFaqs}/></section></>;
  } else if(section==='blog') {
    const [blogRows,playbooksCms]=await Promise.all([
      cachedEntryList('blog'),
      cachedCmsModule('seller_playbooks'),
    ]);
    const posts=cleanRows(blogRows).map(decorate);
    const hydratedBuiltins=playbooksCms.playbooks.map(pb=>{
      const resolved=pb.mediaKey?resolvedVisual(assets,pb.mediaKey):undefined;
      return resolved?{...pb,imageSrc:resolved.src,imageAlt:pb.imageAlt||resolved.alt}:pb;
    });
    const playbooks=mergePlaybooksWithCms(posts,site.visuals.resources??visuals.marketplace,hydratedBuiltins);
    const article=slug?playbooks.find(row=>row.slug===slug):null;
    if(slug&&!article)notFound();
    content=article
      ?<><PageIntro label="Playbooks" title={article.title} description={article.description}/><BlogPlaybookArticle playbook={article}/></>
      :<><PageIntro title="Seller Playbooks & Checklists" description="Step-by-step SOPs, compliance guides, and printable operational checklists for Indian online brands."/><BlogPlaybookIndex playbooks={playbooks}/></>;
  } else if(legalPaths.includes(section)) {
    const policy=await cachedEntryGet('legal',section);
    content=<><PageIntro title={policy&&active(policy)?policy.title:routeTitles[section]}/><section className="shell section prose">
      {policy&&active(policy)?<p className="preserve">{policy.body}</p>:section==='cookie-policy'?<p>Sign-in uses a session cookie. Optional analytics stores a browser and session identifier only after you allow it.</p>:<p>This page is awaiting approved content. Use the contact page for current policies or refer to the terms displayed on your quote.</p>}
      {section==='cookie-policy'?<CookieChoices/>:<Link className="text-link" href="/contact">Contact the team</Link>}</section></>;
  } else if(section==='cart'||section==='checkout') {
    const [prdRows,svcRows]=await Promise.all([cachedEntryList('product'),cachedEntryList('service')]);
    const prd=cleanRows(prdRows).map(decorate);
    const fixedSvcs=cleanRows(svcRows).filter(s=>s.checkout&&s.priceType==='fixed');
    const rzpCfg=getRazorpayConfig();
    content=<><PageIntro title={section==='cart'?'Your cart':'Checkout'}/><section className="shell section"><Cart checkout={section==='checkout'} paymentReady={rzpCfg.ready} sandboxAllowed={rzpCfg.sandboxAllowed} signedIn={!!current} products={[...prd.map(({key,title,variants})=>({key,title,variants})),...fixedSvcs.map(({key,title})=>({key,title,service:true}))]}/></section></>;
  } else if(section==='login'||section==='register') {
    if(current)redirect(homePathForRole(current.role));
    content=<><PageIntro title={section==='login'?'Sign in':'Create an account'}/><section className="shell section"><AuthForm register={section==='register'} next={query.next}/></section></>;
  } else if(section==='forgot-password') {
    content=<><PageIntro title="Password recovery" description="Reset access to your ZYNTEK account cleanly."/><section className="shell section"><ForgotPasswordForm/></section></>;
  } else if(section==='reset-password') {
    content=<><PageIntro title="Reset password" description="Choose a strong new password for your account."/><section className="shell section"><ResetPasswordForm initialToken={query.token??''}/></section></>;
  } else if(['ecommerce-services-india','warehouse-services-ranchi'].includes(section)) {
    content=<><PageIntro title={routeTitles[section]} description={section==='warehouse-services-ranchi'?'Discuss warehouse storage and fulfillment with the Ranchi-based ZYNTEK team.':'Explore marketplace management, ecommerce growth and warehouse operations for Indian sellers.'}/><section className="shell section"><AnimatedCardGrid as="ul" className="benefits" disableParallax>{site.benefits.map((item:string)=><AnimatedCard as="li" key={item} disableParallax><Check size={17}/><span>{item}</span></AnimatedCard>)}</AnimatedCardGrid><div className="actions"><Link className="button" href="/services">Explore services</Link><Link className="button secondary" href="/contact">Contact ZYNTEK</Link></div></section></>;
  } else notFound();

  return <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
    <JsonLdScript items={schema}/>
    {content}
  </PublicFrame>;
}
