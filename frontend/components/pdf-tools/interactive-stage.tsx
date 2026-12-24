'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Eraser, Highlighter, PenLine, ShieldAlert, Square, Circle, Type, Undo2, Image as ImageIcon } from 'lucide-react';
import type {
  DetectedFormField,
  NewAcroFieldSpec,
  NormalizedBox,
  PdfEditAnnotation,
} from '@frontend/lib/pdf-tools/edit';
import type { RedactionBox } from '@frontend/lib/pdf-tools/security';

export type InteractiveToolMode = 'crop-pdf' | 'redact-pdf' | 'edit-pdf' | 'sign-pdf' | 'pdf-forms';

type DragRect = { x0: number; y0: number; x1: number; y1: number };

export function InteractiveCanvasStage({
  mode,
  pdfBytes,
  cropBox,
  onChangeCropBox,
  redactions,
  onChangeRedactions,
  annotations,
  onChangeAnnotations,
  sigPlacement,
  onChangeSigPlacement,
  onSignaturePngReady,
  formFields,
  newFormFields,
  onChangeNewFormFields,
}: {
  mode: InteractiveToolMode;
  pdfBytes: Uint8Array;
  cropBox?: NormalizedBox;
  onChangeCropBox?: (next: NormalizedBox) => void;
  redactions?: RedactionBox[];
  onChangeRedactions?: (next: RedactionBox[]) => void;
  annotations?: PdfEditAnnotation[];
  onChangeAnnotations?: (next: PdfEditAnnotation[]) => void;
  sigPlacement?: NormalizedBox & { pageIndex: number };
  onChangeSigPlacement?: (next: NormalizedBox & { pageIndex: number }) => void;
  onSignaturePngReady?: (pngBytes: Uint8Array) => void;
  formFields?: DetectedFormField[];
  newFormFields?: NewAcroFieldSpec[];
  onChangeNewFormFields?: (next: NewAcroFieldSpec[]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sigPadRef = useRef<HTMLCanvasElement>(null);
  const [pageCount, setPageCount] = useState(1);
  const [pageIndex, setPageIndex] = useState(0);
  const [drag, setDrag] = useState<DragRect | null>(null);

  // Edit PDF sub-tool state
  const [editKind, setEditKind] = useState<'text' | 'highlight' | 'rect' | 'circle' | 'ink' | 'image'>('text');
  const [editText, setEditText] = useState('Approved · Verified');
  const [editColor, setEditColor] = useState('#171717');
  const [editSize, setEditSize] = useState(16);
  const [activeInk, setActiveInk] = useState<Array<{ xPct: number; yPct: number }>>([]);

  // Sign PDF pad state
  const [sigMode, setSigMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedName, setTypedName] = useState('Authorized Signatory');
  const [sigDrawing, setSigDrawing] = useState(false);

  // Forms builder sub-tool state
  const [newFieldKind, setNewFieldKind] = useState<'text' | 'checkbox'>('text');
  const [newFieldName, setNewFieldName] = useState('full_name');

  useEffect(() => {
    setPageIndex(0);
  }, [pdfBytes]);

  useEffect(() => {
    let cancelled = false;
    async function paint() {
      if (!canvasRef.current) return;
      try {
        const rt = await import('@frontend/lib/pdf-tools/runtime');
        const doc = await rt.openPdfJsDocument(pdfBytes);
        try {
          if (cancelled || !canvasRef.current) return;
          setPageCount(doc.numPages);
          const safePage = Math.min(doc.numPages, pageIndex + 1);
          await rt.renderPdfPageToCanvas(doc, safePage, 1.15, canvasRef.current);
        } finally {
          await rt.closePdfJsDocument(doc);
        }
      } catch {
        // Ignore transient preview errors
      }
    }
    void paint();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, pageIndex]);

  // Render typed signature cleanly onto transparent PNG bytes
  useEffect(() => {
    if (mode !== 'sign-pdf' || sigMode !== 'type') return;
    const c = document.createElement('canvas');
    c.width = 420;
    c.height = 130;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#111111';
    ctx.font = 'italic 600 42px Georgia, "Times New Roman", serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(typedName.trim() || 'Signature', 16, 68, 388);
    c.toBlob(async (b) => {
      if (b) onSignaturePngReady?.(new Uint8Array(await b.arrayBuffer()));
    }, 'image/png');
  }, [mode, sigMode, typedName, onSignaturePngReady]);

  const getRel = (e: ReactPointerEvent<SVGSVGElement>): { xPct: number; yPct: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const yPct = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { xPct, yPct };
  };

  function handleOverlayDown(e: ReactPointerEvent<SVGSVGElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRel(e);

    if (mode === 'edit-pdf' && editKind === 'text') {
      if (!editText.trim()) return;
      onChangeAnnotations?.([
        ...(annotations ?? []),
        {
          type: 'text',
          pageIndex,
          xPct: pt.xPct,
          yPct: pt.yPct,
          text: editText.trim(),
          fontSize: editSize,
          colorHex: editColor,
        },
      ]);
      return;
    }

    if (mode === 'edit-pdf' && editKind === 'ink') {
      setActiveInk([pt]);
      return;
    }

    if (mode === 'sign-pdf') {
      onChangeSigPlacement?.({
        pageIndex,
        xPct: Math.max(0, Math.min(0.76, pt.xPct - 0.12)),
        yPct: Math.max(0, Math.min(0.88, pt.yPct - 0.04)),
        wPct: sigPlacement?.wPct ?? 0.24,
        hPct: sigPlacement?.hPct ?? 0.08,
      });
      return;
    }

    if (mode === 'pdf-forms') {
      const nextCount = (newFormFields?.length ?? 0) + 1;
      const name = `${newFieldName.trim() || 'field'}_${nextCount}`;
      onChangeNewFormFields?.([
        ...(newFormFields ?? []),
        {
          name,
          kind: newFieldKind,
          pageIndex,
          xPct: pt.xPct,
          yPct: pt.yPct,
          wPct: newFieldKind === 'checkbox' ? 0.04 : 0.26,
          hPct: newFieldKind === 'checkbox' ? 0.03 : 0.045,
          defaultValue: newFieldKind === 'checkbox' ? false : '',
        },
      ]);
      return;
    }

    setDrag({ x0: pt.xPct, y0: pt.yPct, x1: pt.xPct, y1: pt.yPct });
  }

  function handleOverlayMove(e: ReactPointerEvent<SVGSVGElement>) {
    const pt = getRel(e);
    if (mode === 'edit-pdf' && editKind === 'ink' && activeInk.length > 0) {
      setActiveInk((prev) => [...prev, pt]);
      return;
    }
    if (!drag) return;
    setDrag((prev) => (prev ? { ...prev, x1: pt.xPct, y1: pt.yPct } : null));
  }

  function handleOverlayUp() {
    if (mode === 'edit-pdf' && editKind === 'ink' && activeInk.length >= 2) {
      onChangeAnnotations?.([
        ...(annotations ?? []),
        { type: 'ink', pageIndex, points: activeInk, colorHex: editColor, strokeWidth: 2.2 },
      ]);
      setActiveInk([]);
      return;
    }
    if (!drag) return;
    const xPct = Math.min(drag.x0, drag.x1);
    const yPct = Math.min(drag.y0, drag.y1);
    const wPct = Math.abs(drag.x1 - drag.x0);
    const hPct = Math.abs(drag.y1 - drag.y0);
    setDrag(null);
    if (wPct < 0.02 || hPct < 0.015) return;

    if (mode === 'crop-pdf') {
      onChangeCropBox?.({ xPct, yPct, wPct, hPct });
    } else if (mode === 'redact-pdf') {
      onChangeRedactions?.([...(redactions ?? []), { pageIndex, xPct, yPct, wPct, hPct }]);
    } else if (mode === 'edit-pdf' && (editKind === 'rect' || editKind === 'highlight' || editKind === 'circle')) {
      onChangeAnnotations?.([
        ...(annotations ?? []),
        { type: editKind, pageIndex, xPct, yPct, wPct, hPct, colorHex: editColor },
      ]);
    }
  }

  // Ink signature pad handlers
  function onSigPadDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    const c = sigPadRef.current;
    if (!c) return;
    c.setPointerCapture(e.pointerId);
    const r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * c.width;
    const y = ((e.clientY - r.top) / r.height) * c.height;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setSigDrawing(true);
  }
  function onSigPadMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!sigDrawing || !sigPadRef.current) return;
    const c = sigPadRef.current;
    const r = c.getBoundingClientRect();
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.lineTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
    ctx.stroke();
  }
  function onSigPadUp() {
    if (!sigDrawing || !sigPadRef.current) return;
    setSigDrawing(false);
    sigPadRef.current.toBlob(async (b) => {
      if (b) onSignaturePngReady?.(new Uint8Array(await b.arrayBuffer()));
    }, 'image/png');
  }
  function clearSigPad() {
    const c = sigPadRef.current;
    if (!c) return;
    c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  }

  const normalizedDrag = drag
    ? {
        x: Math.min(drag.x0, drag.x1) * 100,
        y: Math.min(drag.y0, drag.y1) * 100,
        w: Math.abs(drag.x1 - drag.x0) * 100,
        h: Math.abs(drag.y1 - drag.y0) * 100,
      }
    : null;

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {mode === 'redact-pdf' && (
        <div className="pdf-result-card" style={{ borderColor: 'var(--layer-error-ink)', background: 'var(--layer-error-bg)', color: 'var(--layer-error-ink)' }}>
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ShieldAlert size={15} /> Permanent Raster-Burn Mode
          </strong>
          <p>
            Drag rectangles over confidential names, PAN, GSTIN, or bank lines. Redacted pages are permanently burned to flat pixels so zero underlying text survives.
          </p>
        </div>
      )}

      {mode === 'edit-pdf' && (
        <div className="pdf-canvas-toolbar">
          <button type="button" className="pdf-cat-pill" aria-pressed={editKind === 'text'} onClick={() => setEditKind('text')}>
            <Type size={13} /> Text
          </button>
          <button type="button" className="pdf-cat-pill" aria-pressed={editKind === 'highlight'} onClick={() => setEditKind('highlight')}>
            <Highlighter size={13} /> Highlight
          </button>
          <button type="button" className="pdf-cat-pill" aria-pressed={editKind === 'rect'} onClick={() => setEditKind('rect')}>
            <Square size={13} /> Box
          </button>
          <button type="button" className="pdf-cat-pill" aria-pressed={editKind === 'circle'} onClick={() => setEditKind('circle')}>
            <Circle size={13} /> Circle
          </button>
          <button type="button" className="pdf-cat-pill" aria-pressed={editKind === 'ink'} onClick={() => setEditKind('ink')}>
            <PenLine size={13} /> Draw
          </button>
          <label className="button secondary small" style={{ cursor: 'pointer' }}>
            <ImageIcon size={13} /> Stamp Image
            <input
              type="file"
              accept="image/png,image/jpeg"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const rt = await import('@frontend/lib/pdf-tools/runtime');
                const imageBytes = await rt.toUint8Array(file);
                onChangeAnnotations?.([
                  ...(annotations ?? []),
                  { type: 'image', pageIndex, xPct: 0.35, yPct: 0.35, wPct: 0.25, hPct: 0.14, imageBytes },
                ]);
              }}
            />
          </label>
          <input type="color" aria-label="Annotation color" value={editColor} onChange={(e) => setEditColor(e.target.value)} style={{ width: 34, height: 30, padding: 2 }} />
          {editKind === 'text' && (
            <>
              <input value={editText} onChange={(e) => setEditText(e.target.value)} placeholder="Click page to place text…" style={{ flex: '1 1 160px', minHeight: 34 }} />
              <input type="number" min={8} max={48} value={editSize} onChange={(e) => setEditSize(Number(e.target.value) || 14)} aria-label="Font size" style={{ width: 66, minHeight: 34 }} />
            </>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Undo last edit"
            disabled={!annotations?.length}
            onClick={() => onChangeAnnotations?.((annotations ?? []).slice(0, -1))}
          >
            <Undo2 size={14} />
          </button>
        </div>
      )}

      {mode === 'sign-pdf' && (
        <div className="pdf-stage-card" style={{ padding: 14 }}>
          <div className="actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div className="actions">
              <button type="button" className="pdf-cat-pill" aria-pressed={sigMode === 'draw'} onClick={() => setSigMode('draw')}>
                Draw Signature
              </button>
              <button type="button" className="pdf-cat-pill" aria-pressed={sigMode === 'type'} onClick={() => setSigMode('type')}>
                Type Name
              </button>
              <button type="button" className="pdf-cat-pill" aria-pressed={sigMode === 'upload'} onClick={() => setSigMode('upload')}>
                Upload PNG
              </button>
            </div>
            {sigMode === 'draw' && (
              <button type="button" className="button secondary small" onClick={clearSigPad}>
                <Eraser size={13} /> Clear Pad
              </button>
            )}
          </div>

          {sigMode === 'draw' && (
            <canvas
              ref={sigPadRef}
              width={460}
              height={150}
              className="pdf-sig-pad"
              onPointerDown={onSigPadDown}
              onPointerMove={onSigPadMove}
              onPointerUp={onSigPadUp}
            />
          )}
          {sigMode === 'type' && (
            <input
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder="Type your full signature…"
              aria-label="Typed signature text"
            />
          )}
          {sigMode === 'upload' && (
            <input
              type="file"
              accept="image/png,image/jpeg"
              aria-label="Upload signature image"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const rt = await import('@frontend/lib/pdf-tools/runtime');
                onSignaturePngReady?.(await rt.toUint8Array(file));
              }}
            />
          )}
          <small className="muted">Click anywhere on the PDF page below to position your signature box.</small>
        </div>
      )}

      {mode === 'pdf-forms' && (
        <div className="pdf-canvas-toolbar">
          <strong style={{ fontSize: '0.82rem' }}>Add Form Field on Click:</strong>
          <select aria-label="New form field type" value={newFieldKind} onChange={(e) => setNewFieldKind(e.target.value as 'text' | 'checkbox')}>
            <option value="text">Text Input Field</option>
            <option value="checkbox">Checkbox</option>
          </select>
          <input value={newFieldName} onChange={(e) => setNewFieldName(e.target.value)} placeholder="Field key (e.g. gstin)" style={{ width: 170, minHeight: 34 }} />
          {formFields && formFields.length > 0 && (
            <small className="muted">Detected {formFields.length} existing field(s) — edit values in right panel.</small>
          )}
        </div>
      )}

      <div className="pdf-canvas-toolbar" style={{ justifyContent: 'space-between' }}>
        <div className="actions">
          <button type="button" className="icon-btn" aria-label="Previous page" disabled={pageIndex === 0} onClick={() => setPageIndex((p) => Math.max(0, p - 1))}>
            <ChevronLeft size={15} />
          </button>
          <span className="tabular-nums" style={{ fontSize: '0.84rem', fontWeight: 650 }}>
            Page {pageIndex + 1} of {pageCount}
          </span>
          <button type="button" className="icon-btn" aria-label="Next page" disabled={pageIndex >= pageCount - 1} onClick={() => setPageIndex((p) => Math.min(pageCount - 1, p + 1))}>
            <ChevronRight size={15} />
          </button>
        </div>
        {mode === 'redact-pdf' && redactions && redactions.length > 0 && (
          <button
            type="button"
            className="button secondary small"
            onClick={() => onChangeRedactions?.(redactions.slice(0, -1))}
          >
            <Undo2 size={13} /> Undo Box ({redactions.length})
          </button>
        )}
      </div>

      <div className="pdf-interactive-stage">
        <div className="pdf-canvas-frame">
          <canvas ref={canvasRef} className="pdf-interactive-canvas" />
          <svg
            className="pdf-overlay-svg"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            onPointerDown={handleOverlayDown}
            onPointerMove={handleOverlayMove}
            onPointerUp={handleOverlayUp}
          >
            {mode === 'crop-pdf' && cropBox && (
              <rect
                x={cropBox.xPct * 100}
                y={cropBox.yPct * 100}
                width={cropBox.wPct * 100}
                height={cropBox.hPct * 100}
                fill="rgba(197, 160, 89, 0.14)"
                stroke="#C5A059"
                strokeWidth="0.7"
                strokeDasharray="2 1"
              />
            )}

            {mode === 'redact-pdf' &&
              (redactions ?? [])
                .filter((r) => r.pageIndex === pageIndex)
                .map((r, idx) => (
                  <rect
                    key={idx}
                    x={r.xPct * 100}
                    y={r.yPct * 100}
                    width={r.wPct * 100}
                    height={r.hPct * 100}
                    fill="#000000"
                    fillOpacity="0.88"
                    stroke="#DC2626"
                    strokeWidth="0.45"
                  />
                ))}

            {mode === 'sign-pdf' && sigPlacement && sigPlacement.pageIndex === pageIndex && (
              <rect
                x={sigPlacement.xPct * 100}
                y={sigPlacement.yPct * 100}
                width={sigPlacement.wPct * 100}
                height={sigPlacement.hPct * 100}
                fill="rgba(197, 160, 89, 0.18)"
                stroke="#171717"
                strokeWidth="0.6"
                strokeDasharray="1.5 1"
              />
            )}

            {mode === 'edit-pdf' &&
              (annotations ?? [])
                .filter((a) => a.pageIndex === pageIndex)
                .map((a, idx) => {
                  if (a.type === 'text') {
                    return (
                      <text key={idx} x={a.xPct * 100} y={a.yPct * 100 + 2} fontSize="2.8" fill={a.colorHex} fontWeight="bold">
                        {a.text}
                      </text>
                    );
                  }
                  if (a.type === 'rect' || a.type === 'highlight') {
                    return (
                      <rect
                        key={idx}
                        x={a.xPct * 100}
                        y={a.yPct * 100}
                        width={a.wPct * 100}
                        height={a.hPct * 100}
                        fill={a.type === 'highlight' ? a.colorHex : 'none'}
                        fillOpacity={a.type === 'highlight' ? 0.3 : 0}
                        stroke={a.colorHex}
                        strokeWidth="0.55"
                      />
                    );
                  }
                  if (a.type === 'circle') {
                    return (
                      <ellipse
                        key={idx}
                        cx={(a.xPct + a.wPct / 2) * 100}
                        cy={(a.yPct + a.hPct / 2) * 100}
                        rx={(a.wPct / 2) * 100}
                        ry={(a.hPct / 2) * 100}
                        fill="none"
                        stroke={a.colorHex}
                        strokeWidth="0.55"
                      />
                    );
                  }
                  if (a.type === 'ink') {
                    return (
                      <polyline
                        key={idx}
                        fill="none"
                        stroke={a.colorHex}
                        strokeWidth="0.5"
                        points={a.points.map((p) => `${p.xPct * 100},${p.yPct * 100}`).join(' ')}
                      />
                    );
                  }
                  return (
                    <rect
                      key={idx}
                      x={a.xPct * 100}
                      y={a.yPct * 100}
                      width={a.wPct * 100}
                      height={a.hPct * 100}
                      fill="rgba(38,38,38,0.12)"
                      stroke="#262626"
                      strokeWidth="0.5"
                    />
                  );
                })}

            {mode === 'pdf-forms' &&
              (newFormFields ?? [])
                .filter((f) => f.pageIndex === pageIndex)
                .map((f, idx) => (
                  <rect
                    key={idx}
                    x={f.xPct * 100}
                    y={f.yPct * 100}
                    width={f.wPct * 100}
                    height={f.hPct * 100}
                    fill="rgba(59, 130, 246, 0.16)"
                    stroke="#2563EB"
                    strokeWidth="0.5"
                  />
                ))}

            {normalizedDrag && (
              <rect
                x={normalizedDrag.x}
                y={normalizedDrag.y}
                width={normalizedDrag.w}
                height={normalizedDrag.h}
                fill={mode === 'redact-pdf' ? 'rgba(0,0,0,0.65)' : 'rgba(197, 160, 89, 0.22)'}
                stroke="#262626"
                strokeWidth="0.6"
              />
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}
