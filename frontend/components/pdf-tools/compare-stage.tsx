'use client';

import { useEffect, useRef, useState } from 'react';
import { comparePdfs, type CompareDiffLine } from '@frontend/lib/pdf-tools/security';
import { formatByteSize, MAX_SINGLE_FILE_BYTES, toUint8Array, triggerBlobDownload, type PdfToolResult } from '@frontend/lib/pdf-tools/runtime';
import { Upload } from 'lucide-react';

export function CompareStage() {
  const [leftFile, setLeftFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [rightFile, setRightFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [diffPages, setDiffPages] = useState<Array<{ pageNumber: number; lines: CompareDiffLine[]; added: number; removed: number }>>([]);
  const [activePage, setActivePage] = useState(1);
  const [result, setResult] = useState<PdfToolResult | null>(null);

  const leftCanvasRef = useRef<HTMLCanvasElement>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement>(null);

  async function pickFile(side: 'left' | 'right', file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_SINGLE_FILE_BYTES) {
      setErr('Each compared PDF must be 120 MB or smaller.');
      return;
    }
    setErr('');
    const bytes = await toUint8Array(file);
    if (side === 'left') setLeftFile({ name: file.name, bytes });
    else setRightFile({ name: file.name, bytes });
  }

  useEffect(() => {
    if (!leftFile || !rightFile) return;
    let cancelled = false;
    async function paintSides() {
      try {
        const rt = await import('@frontend/lib/pdf-tools/runtime');
        const [docA, docB] = await Promise.all([
          rt.openPdfJsDocument(leftFile!.bytes),
          rt.openPdfJsDocument(rightFile!.bytes),
        ]);
        try {
          if (cancelled) return;
          if (activePage <= docA.numPages && leftCanvasRef.current) {
            await rt.renderPdfPageToCanvas(docA, activePage, 0.9, leftCanvasRef.current);
          }
          if (activePage <= docB.numPages && rightCanvasRef.current) {
            await rt.renderPdfPageToCanvas(docB, activePage, 0.9, rightCanvasRef.current);
          }
        } finally {
          await Promise.all([rt.closePdfJsDocument(docA), rt.closePdfJsDocument(docB)]);
        }
      } catch {
        // Non-fatal preview error
      }
    }
    void paintSides();
    return () => {
      cancelled = true;
    };
  }, [leftFile, rightFile, activePage]);

  async function runCompare() {
    if (!leftFile || !rightFile || busy) return;
    setBusy(true);
    setErr('');
    try {
      const out = await comparePdfs(leftFile, rightFile);
      setResult(out);
      setDiffPages(out.diffReport);
      setActivePage(1);
    } catch (e) {
      setErr((e as Error).message || 'Comparison failed.');
    } finally {
      setBusy(false);
    }
  }

  const activeDiff = diffPages.find((d) => d.pageNumber === activePage);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div className="two-col">
        <div className="pdf-dropzone">
          <input
            type="file"
            accept=".pdf,application/pdf"
            aria-label="Upload original PDF"
            onChange={(e) => void pickFile('left', e.target.files?.[0])}
          />
          <Upload size={20} aria-hidden="true" />
          <strong>{leftFile ? leftFile.name : 'Original PDF (Left)'}</strong>
          <small className="muted">
            {leftFile ? formatByteSize(leftFile.bytes.byteLength) : 'Click or drop baseline PDF'}
          </small>
        </div>

        <div className="pdf-dropzone">
          <input
            type="file"
            accept=".pdf,application/pdf"
            aria-label="Upload revised PDF"
            onChange={(e) => void pickFile('right', e.target.files?.[0])}
          />
          <Upload size={20} aria-hidden="true" />
          <strong>{rightFile ? rightFile.name : 'Revised PDF (Right)'}</strong>
          <small className="muted">
            {rightFile ? formatByteSize(rightFile.bytes.byteLength) : 'Click or drop updated PDF'}
          </small>
        </div>
      </div>

      <div className="actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="button"
          disabled={!leftFile || !rightFile || busy}
          onClick={() => void runCompare()}
        >
          {busy ? 'Comparing Documents…' : 'Compare Original vs Revised'}
        </button>
        {result && (
          <button type="button" className="button secondary small" onClick={() => triggerBlobDownload(result)}>
            Download Diff Report (.md)
          </button>
        )}
      </div>

      {err && <p className="form-error">{err}</p>}
      {result && (
        <div className="pdf-result-card" role="status">
          <strong>Comparison Complete</strong>
          <p>{result.summary}</p>
        </div>
      )}

      {leftFile && rightFile && (
        <>
          <div className="two-col">
            <div className="pdf-stage-card">
              <strong style={{ fontSize: '0.84rem' }}>Original · Page {activePage}</strong>
              <canvas ref={leftCanvasRef} className="pdf-compare-canvas" />
            </div>
            <div className="pdf-stage-card">
              <strong style={{ fontSize: '0.84rem' }}>Revised · Page {activePage}</strong>
              <canvas ref={rightCanvasRef} className="pdf-compare-canvas" />
            </div>
          </div>

          {diffPages.length > 0 && (
            <div className="pdf-stage-card">
              <div className="actions" style={{ justifyContent: 'space-between' }}>
                <strong>Line-by-Line Diff · Page {activePage} (+{activeDiff?.added ?? 0} / -{activeDiff?.removed ?? 0})</strong>
                <div className="actions">
                  {diffPages.map((dp) => (
                    <button
                      key={dp.pageNumber}
                      type="button"
                      className={'pdf-cat-pill'}
                      aria-pressed={dp.pageNumber === activePage}
                      onClick={() => setActivePage(dp.pageNumber)}
                    >
                      P{dp.pageNumber}
                    </button>
                  ))}
                </div>
              </div>
              <div className="pdf-diff-list">
                {activeDiff?.lines.map((line, idx) => (
                  <div
                    key={idx}
                    className={
                      'pdf-diff-line' +
                      (line.kind === 'added' ? ' is-added' : line.kind === 'removed' ? ' is-removed' : '')
                    }
                  >
                    {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '- ' : '  '}
                    {line.text}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
