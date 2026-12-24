'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CopyPlus, FilePlus2, RotateCw, Trash2 } from 'lucide-react';
import type { OrganizePageInstruction } from '@frontend/lib/pdf-tools/organize';

interface ThumbSlot {
  id: string;
  sourceIndex: number; // -1 for inserted blank page
  rotateDelta: 0 | 90 | 180 | 270;
}

function SinglePageCanvas({
  pdfBytes,
  sourceIndex,
  rotateDelta,
}: {
  pdfBytes: Uint8Array;
  sourceIndex: number;
  rotateDelta: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    setRendered(false);
    const el = wrapRef.current;
    if (!el || sourceIndex < 0) return;

    let cancelled = false;
    let observer: IntersectionObserver | null = null;

    async function draw() {
      if (cancelled || !canvasRef.current) return;
      try {
        const rt = await import('@frontend/lib/pdf-tools/runtime');
        const doc = await rt.openPdfJsDocument(pdfBytes);
        try {
          if (cancelled || !canvasRef.current) return;
          if (sourceIndex + 1 > doc.numPages) return;
          await rt.renderPdfPageToCanvas(doc, sourceIndex + 1, 0.36, canvasRef.current);
          if (!cancelled) setRendered(true);
        } finally {
          await rt.closePdfJsDocument(doc);
        }
      } catch {
        // Ignore broken thumbnail stream cleanly
      }
    }

    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            observer?.disconnect();
            void draw();
          }
        },
        { rootMargin: '180px' },
      );
      observer.observe(el);
    } else {
      void draw();
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [pdfBytes, sourceIndex]);

  if (sourceIndex === -1) {
    return (
      <div className="pdf-thumb-canvas-wrap" style={{ fontSize: '0.75rem', color: '#737373' }}>
        Blank Page
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="pdf-thumb-canvas-wrap">
      <canvas
        ref={canvasRef}
        style={{
          transform: rotateDelta ? `rotate(${rotateDelta}deg)` : undefined,
          transition: 'transform 150ms ease',
          opacity: rendered ? 1 : 0.2,
        }}
      />
    </div>
  );
}

export function PdfPageThumbnails({
  pdfBytes,
  mode,
  selectedIndices,
  onToggleIndex,
  rotations,
  onRotateIndex,
  organizePlan,
  onChangeOrganizePlan,
  activePageIndex,
  onSelectActivePage,
}: {
  pdfBytes: Uint8Array;
  mode: 'remove' | 'extract' | 'rotate' | 'organize' | 'single-select' | 'readonly';
  selectedIndices?: Set<number>;
  onToggleIndex?: (idx: number) => void;
  rotations?: Record<number, 0 | 90 | 180 | 270>;
  onRotateIndex?: (idx: number) => void;
  organizePlan?: OrganizePageInstruction[];
  onChangeOrganizePlan?: (next: OrganizePageInstruction[]) => void;
  activePageIndex?: number;
  onSelectActivePage?: (idx: number) => void;
}) {
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function count() {
      try {
        const rt = await import('@frontend/lib/pdf-tools/runtime');
        const n = await rt.getPdfPageCountFast(pdfBytes);
        if (!cancelled) setPageCount(n);
      } catch {
        if (!cancelled) setPageCount(0);
      }
    }
    void count();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  if (!pageCount) return null;

  const slots: ThumbSlot[] =
    mode === 'organize' && organizePlan?.length
      ? organizePlan.map((step, i) => ({
          id: `${step.sourceIndex}-${i}`,
          sourceIndex: step.sourceIndex,
          rotateDelta: step.rotateDelta ?? 0,
        }))
      : Array.from({ length: pageCount }, (_, i) => ({
          id: `p-${i}`,
          sourceIndex: i,
          rotateDelta: rotations?.[i] ?? 0,
        }));

  const updatePlan = (fn: (cur: OrganizePageInstruction[]) => OrganizePageInstruction[]) => {
    if (!onChangeOrganizePlan) return;
    const base: OrganizePageInstruction[] =
      organizePlan?.length
        ? [...organizePlan]
        : Array.from({ length: pageCount }, (_, i) => ({ sourceIndex: i, rotateDelta: 0 }));
    onChangeOrganizePlan(fn(base));
  };

  return (
    <div className="pdf-thumb-grid" aria-label="PDF page thumbnails">
      {slots.map((slot, posIdx) => {
        const isSelected =
          mode === 'single-select'
            ? activePageIndex === slot.sourceIndex
            : Boolean(selectedIndices?.has(slot.sourceIndex));
        const cardClass =
          'pdf-thumb-card' +
          (mode === 'remove' && isSelected
            ? ' is-removed'
            : isSelected
              ? ' is-selected'
              : '');

        return (
          <div key={slot.id} className={cardClass}>
            <div
              role={mode === 'remove' || mode === 'extract' || mode === 'single-select' ? 'button' : undefined}
              tabIndex={mode === 'remove' || mode === 'extract' || mode === 'single-select' ? 0 : undefined}
              onClick={() => {
                if ((mode === 'remove' || mode === 'extract') && slot.sourceIndex >= 0) {
                  onToggleIndex?.(slot.sourceIndex);
                } else if (mode === 'single-select' && slot.sourceIndex >= 0) {
                  onSelectActivePage?.(slot.sourceIndex);
                }
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                if ((mode === 'remove' || mode === 'extract') && slot.sourceIndex >= 0) {
                  e.preventDefault();
                  onToggleIndex?.(slot.sourceIndex);
                } else if (mode === 'single-select' && slot.sourceIndex >= 0) {
                  e.preventDefault();
                  onSelectActivePage?.(slot.sourceIndex);
                }
              }}
            >
              <SinglePageCanvas
                pdfBytes={pdfBytes}
                sourceIndex={slot.sourceIndex}
                rotateDelta={slot.rotateDelta}
              />
            </div>

            <small className="tabular-nums" style={{ fontWeight: 650 }}>
              {slot.sourceIndex === -1 ? `Blank (#${posIdx + 1})` : `Page ${slot.sourceIndex + 1}`}
              {slot.rotateDelta ? ` · ${slot.rotateDelta}°` : ''}
              {mode === 'remove' && isSelected ? ' · Drop' : ''}
            </small>

            {mode === 'rotate' && (
              <div className="pdf-thumb-actions">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Rotate page ${slot.sourceIndex + 1} right 90 degrees`}
                  onClick={() => onRotateIndex?.(slot.sourceIndex)}
                >
                  <RotateCw size={13} />
                </button>
              </div>
            )}

            {mode === 'organize' && (
              <div className="pdf-thumb-actions">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Move page left"
                  disabled={posIdx === 0}
                  onClick={() =>
                    updatePlan((cur) => {
                      const next = [...cur];
                      const [item] = next.splice(posIdx, 1);
                      next.splice(posIdx - 1, 0, item);
                      return next;
                    })
                  }
                >
                  <ArrowLeft size={12} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Move page right"
                  disabled={posIdx === slots.length - 1}
                  onClick={() =>
                    updatePlan((cur) => {
                      const next = [...cur];
                      const [item] = next.splice(posIdx, 1);
                      next.splice(posIdx + 1, 0, item);
                      return next;
                    })
                  }
                >
                  <ArrowRight size={12} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Rotate page"
                  onClick={() =>
                    updatePlan((cur) =>
                      cur.map((item, k) =>
                        k === posIdx
                          ? { ...item, rotateDelta: (((item.rotateDelta ?? 0) + 90) % 360) as 0 | 90 | 180 | 270 }
                          : item,
                      ),
                    )
                  }
                >
                  <RotateCw size={12} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Duplicate page"
                  onClick={() =>
                    updatePlan((cur) => {
                      const next = [...cur];
                      next.splice(posIdx + 1, 0, { ...cur[posIdx] });
                      return next;
                    })
                  }
                >
                  <CopyPlus size={12} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Insert blank page after"
                  onClick={() =>
                    updatePlan((cur) => {
                      const next = [...cur];
                      next.splice(posIdx + 1, 0, { sourceIndex: -1, rotateDelta: 0 });
                      return next;
                    })
                  }
                >
                  <FilePlus2 size={12} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Delete page"
                  disabled={slots.length <= 1}
                  onClick={() =>
                    updatePlan((cur) => (cur.length > 1 ? cur.filter((_, k) => k !== posIdx) : cur))
                  }
                >
                  <Trash2 size={12} />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
