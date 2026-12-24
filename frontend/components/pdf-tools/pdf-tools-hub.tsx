'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Search, ShieldCheck } from 'lucide-react';
import {
  PDF_TOOLS_CATALOG,
  PDF_TOOL_CATEGORIES,
  type PdfToolCategoryId,
} from '@shared/pdf-tools-catalog';
import { AnimatedCard, AnimatedCardGrid } from '../animated-card';
import { PdfToolIcon } from './pdf-tool-icon';

export function PdfToolsHub() {
  const [selectedCategory, setSelectedCategory] = useState<'all' | PdfToolCategoryId>('all');
  const [query, setQuery] = useState('');

  const visibleSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PDF_TOOL_CATEGORIES.filter((cat) => selectedCategory === 'all' || cat.id === selectedCategory)
      .map((cat) => ({
        ...cat,
        tools: PDF_TOOLS_CATALOG.filter((tool) => {
          if (tool.categoryId !== cat.id) return false;
          if (!q) return true;
          return [tool.title, tool.shortDesc, ...tool.keywords].some((s) => s.toLowerCase().includes(q));
        }),
      }))
      .filter((section) => section.tools.length > 0);
  }, [selectedCategory, query]);

  return (
    <div>
      <div className="pdf-hub-controls">
        <div className="pdf-hub-top">
          <div className="pdf-search-box">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter tools (merge, compress, word, ocr, redact, protect)…"
              aria-label="Filter PDF tools"
            />
          </div>
          <span className="pdf-privacy-badge">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>100% Browser-Local · Zero Server Uploads</span>
          </span>
        </div>

        <div className="pdf-cat-pills" role="group" aria-label="Filter by PDF tool category">
          <button
            type="button"
            className="pdf-cat-pill"
            aria-pressed={selectedCategory === 'all'}
            onClick={() => setSelectedCategory('all')}
          >
            All Tools ({PDF_TOOLS_CATALOG.length})
          </button>
          {PDF_TOOL_CATEGORIES.map((cat) => {
            const count = PDF_TOOLS_CATALOG.filter((t) => t.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                className="pdf-cat-pill"
                aria-pressed={selectedCategory === cat.id}
                onClick={() => setSelectedCategory(cat.id)}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {!visibleSections.length ? (
        <div className="empty">
          <p>No PDF tools match &ldquo;{query}&rdquo;.</p>
        </div>
      ) : (
        <div className="pdf-hub-sections">
          {visibleSections.map((section) => (
            <section key={section.id} id={section.id} className="pdf-hub-section">
              <header className="pdf-hub-section-head">
                <h2>{section.label}</h2>
                <p>{section.tagline}</p>
              </header>
              <AnimatedCardGrid className="pdf-tools-grid">
                {section.tools.map((tool) => (
                  <AnimatedCard key={tool.slug} className="pdf-tool-card">
                    <Link href={`/tools/${tool.slug}`} style={{ display: 'contents', color: 'inherit', textDecoration: 'none' }}>
                      <div className="pdf-tool-card-top">
                        <span className="pdf-tool-icon-box">
                          <PdfToolIcon iconKey={tool.iconKey} size={18} />
                        </span>
                        <span className="pdf-tool-ext">{tool.outputExt.replace('.', '')}</span>
                      </div>
                      <h3>{tool.title}</h3>
                      <p>{tool.shortDesc}</p>
                      <span className="pdf-tool-card-foot">
                        Open tool <ArrowRight size={14} aria-hidden="true" />
                      </span>
                    </Link>
                  </AnimatedCard>
                ))}
              </AnimatedCardGrid>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
