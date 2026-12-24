import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { PageIntro, PublicFrame } from '@frontend/components/public';
import { PdfToolsHub } from '@frontend/components/pdf-tools/pdf-tools-hub';
import { PDF_TOOLS_CATALOG } from '@shared/pdf-tools-catalog';
import { buildBreadcrumbNode, resolveAbsoluteUrl } from '@shared/seo-helpers';
import { buildCompanySchema, buildRouteMetadata, getRouteShellData, JsonLdScript } from '@backend/api/page-loaders';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return buildRouteMetadata(['tools'], {
    title: 'Free Online PDF Tools Suite — Merge, Split, Compress, OCR, Sign & Convert',
    description:
      'Complete 33-tool browser-local PDF workstation: merge, split, compress, repair, OCR, convert Word/Excel/PPTX/HTML/JPG, edit, sign, permanently redact, compare, and protect PDFs with zero server uploads.',
  });
}

export default async function PdfToolsHubPage() {
  const { site, current, assistant, seo } = await getRouteShellData('/tools');
  if (seo?.redirect && seo.redirect !== '/tools' && /^\/(?!\/)[^\\\s]+$/.test(seo.redirect)) {
    permanentRedirect(seo.redirect);
  }

  const schema: unknown[] = [
    ...buildCompanySchema(site),
    buildBreadcrumbNode([
      { name: 'Home', path: '/' },
      { name: 'PDF Tools', path: '/tools' },
    ]),
    {
      '@type': 'CollectionPage',
      name: 'ZYNTEK Client-Side PDF Tools Suite',
      url: resolveAbsoluteUrl('/tools'),
      hasPart: PDF_TOOLS_CATALOG.map((tool) => ({
        '@type': 'WebApplication',
        name: tool.title,
        description: tool.shortDesc,
        applicationCategory: 'UtilitiesApplication',
        url: resolveAbsoluteUrl(`/tools/${tool.slug}`),
      })),
    },
  ];

  return (
    <PublicFrame site={site} signedIn={!!current} userRole={current?.role} assistant={assistant}>
      <JsonLdScript items={schema} />
      <PageIntro
        label="Free Seller & Ops Utilities"
        title="Complete Browser-Local PDF Tools Suite"
        description="Process invoices, GST filings, barcodes, shipping labels, and supplier contracts across 33 utilities directly in your browser — files never leave your device."
      />
      <section className="shell section">
        <PdfToolsHub />
      </section>
    </PublicFrame>
  );
}
