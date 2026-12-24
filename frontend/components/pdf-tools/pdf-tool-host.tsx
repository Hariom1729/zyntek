'use client';

import dynamic from 'next/dynamic';
import type { PdfToolDefinition } from '@shared/pdf-tools-catalog';

const PdfToolWorkspaceDynamic = dynamic(
  () => import('./pdf-tool-workspace').then((m) => m.PdfToolWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="panel skeleton-shimmer" style={{ minHeight: 420 }} aria-busy="true" role="status">
        <span className="sr-only">Loading browser PDF workspace…</span>
      </div>
    ),
  },
);

export function PdfToolHost({ tool }: { tool: PdfToolDefinition }) {
  return <PdfToolWorkspaceDynamic tool={tool} />;
}
