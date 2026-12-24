import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { PublicFrame } from '@frontend/components/public';
import { MaskedHeadline } from '@frontend/components/motion-primitives';
import { PdfToolHost } from '@frontend/components/pdf-tools/pdf-tool-host';
import {
  PDF_TOOLS_CATALOG,
  PDF_TOOL_CATEGORIES,
  PDF_TOOL_SLUGS,
  getPdfToolBySlug,
} from '@shared/pdf-tools-catalog';
import { buildBreadcrumbNode, resolveAbsoluteUrl } from '@shared/seo-helpers';
import { buildCompanySchema, buildRouteMetadata, getRouteShellData, JsonLdScript } from '@backend/api/page-loaders';

export const dynamic = 'force-dynamic';
export const dynamicParams = false;

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return PDF_TOOL_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const tool = getPdfToolBySlug(slug);
  if (!tool) {
    return buildRouteMetadata(['tools', slug], { title: 'PDF Tool Not Found', noindex: true });
  }
  return buildRouteMetadata(['tools', tool.slug], {
    title: `${tool.title} Online Free — Browser-Local ZYNTEK PDF Tools`,
    description: `${tool.shortDesc} Runs 100% locally in your browser with zero file uploads to server.`,
  });
}

export default async function PdfToolSlugPage({ params }: Props) {
  const { slug } = await params;
  const pathname = `/tools/${slug}`;
  const [{ site, current, assistant, seo }, tool] = await Promise.all([
    getRouteShellData(pathname),
    Promise.resolve(getPdfToolBySlug(slug)),
  ]);
  if (!tool) notFound();
  if (seo?.redirect && seo.redirect !== pathname && /^\/(?!\/)[^\\\s]+$/.test(seo.redirect)) {
    permanentRedirect(seo.redirect);
  }

  const categoryMeta = PDF_TOOL_CATEGORIES.find((c) => c.id === tool.categoryId);
  const related = PDF_TOOLS_CATALOG.filter((t) => t.categoryId === tool.categoryId && t.slug !== tool.slug).slice(0, 4);

  const schema: unknown[] = [
    ...buildCompanySchema(site),
    buildBreadcrumbNode([
      { name: 'Home', path: '/' },
      { name: 'PDF Tools', path: '/tools' },
      { name: tool.title, path: pathname },
    ]),
    {
      '@type': 'WebApplication',
      name: `${tool.title} — ZYNTEK PDF Tools`,
      description: tool.shortDesc,
      url: resolveAbsoluteUrl(pathname),
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
    },
    ...(tool.faqs.length
      ? [
          {
            '@type': 'FAQPage',
            mainEntity: tool.faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: { '@type': 'Answer', text: faq.answer },
            })),
          },
        ]
      : []),
  ];

  return (
    <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
      <JsonLdScript items={schema} />
      <div className="page-intro">
        <div className="shell">
          <div className="breadcrumb">
            <Link href="/">Home</Link>
            <span>/</span>
            <Link href="/tools">Tools</Link>
            <span>/</span>
            {categoryMeta && (
              <>
                <Link href={`/tools#${categoryMeta.id}`}>{categoryMeta.label}</Link>
                <span>/</span>
              </>
            )}
            <span>{tool.title}</span>
          </div>
          <MaskedHeadline as="h1" immediate>
            {tool.title}
          </MaskedHeadline>
          <p>{tool.shortDesc}</p>
        </div>
      </div>

      <section className="shell section">
        <PdfToolHost tool={tool} />
      </section>

      {(tool.faqs.length > 0 || related.length > 0) && (
        <section className="shell section" style={{ paddingTop: 0 }}>
          <div className="two-col">
            {tool.faqs.length > 0 && (
              <div className="panel" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
                <small className="card-meta-inline">Privacy &amp; Usage Notes</small>
                <h2>Frequently Asked Questions</h2>
                {tool.faqs.map((faq) => (
                  <div key={faq.question}>
                    <strong style={{ display: 'block', marginBottom: 4 }}>{faq.question}</strong>
                    <p className="muted" style={{ margin: 0 }}>{faq.answer}</p>
                  </div>
                ))}
              </div>
            )}
            {related.length > 0 && (
              <div className="panel" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
                <small className="card-meta-inline">{categoryMeta?.label}</small>
                <h2>Related Tools</h2>
                <div style={{ display: 'grid', gap: 8 }}>
                  {related.map((rel) => (
                    <Link key={rel.slug} href={`/tools/${rel.slug}`} className="button secondary small" style={{ justifyContent: 'space-between' }}>
                      <span>{rel.title}</span>
                      <span>.{rel.outputExt.replace('.', '')}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </PublicFrame>
  );
}
