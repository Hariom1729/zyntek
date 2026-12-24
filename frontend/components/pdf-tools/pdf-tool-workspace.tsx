'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  Plus,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  PDF_TOOLS_CATALOG,
  type PdfToolDefinition,
} from '@shared/pdf-tools-catalog';
import {
  formatByteSize,
  MAX_SINGLE_FILE_BYTES,
  type PdfToolResult,
} from '@frontend/lib/pdf-tools/runtime';
import type { OrganizePageInstruction } from '@frontend/lib/pdf-tools/organize';
import type { CompressionPreset } from '@frontend/lib/pdf-tools/optimize';
import type {
  DetectedFormField,
  NewAcroFieldSpec,
  NormalizedBox,
  PageNumberPosition,
  PdfEditAnnotation,
} from '@frontend/lib/pdf-tools/edit';
import type { RedactionBox } from '@frontend/lib/pdf-tools/security';
import type { WorkflowStep } from '@frontend/lib/pdf-tools/workflow';
import { PdfPageThumbnails } from './pdf-page-thumbnails';
import { InteractiveCanvasStage, type InteractiveToolMode } from './interactive-stage';
import { CompareStage } from './compare-stage';
import { pushToast } from '../toast-provider';

interface QueuedFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  bytes: Uint8Array;
}

const INTERACTIVE_MODES = new Set<string>(['crop-pdf', 'redact-pdf', 'edit-pdf', 'sign-pdf', 'pdf-forms']);

export function PdfToolWorkspace({ tool }: { tool: PdfToolDefinition }) {
  const router = useRouter();
  const [files, setFiles] = useState<QueuedFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; msg: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<PdfToolResult | null>(null);
  const [chainTarget, setChainTarget] = useState('compress-pdf');

  // Tool-specific option states
  const [splitMode, setSplitMode] = useState<'ranges' | 'every_n' | 'all_pages'>('ranges');
  const [splitRanges, setSplitRanges] = useState('1-2');
  const [splitEveryN, setSplitEveryN] = useState(1);

  const [selectedPages, setSelectedPages] = useState<Set<number>>(new Set());
  const [pageRangeInput, setPageRangeInput] = useState('');
  const [extractSeparate, setExtractSeparate] = useState(false);

  const [rotations, setRotations] = useState<Record<number, 0 | 90 | 180 | 270>>({});
  const [organizePlan, setOrganizePlan] = useState<OrganizePageInstruction[]>([]);

  const [compressPreset, setCompressPreset] = useState<CompressionPreset>('recommended');
  const [ocrLang, setOcrLang] = useState<'eng' | 'hin' | 'eng+hin'>('eng');

  const [imgPageSize, setImgPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [imgOrientation, setImgOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [imgMargin, setImgMargin] = useState(24);

  const [excelLandscape, setExcelLandscape] = useState(true);
  const [htmlText, setHtmlText] = useState('<h1>ZYNTEK Packing Slip</h1><p>Order ready for dispatch from Ranchi Hub.</p><ul><li>GST Compliant</li><li>Batch QC Verified</li></ul>');
  const [htmlLandscape, setHtmlLandscape] = useState(false);

  const [pdfImgFormat, setPdfImgFormat] = useState<'jpeg' | 'png'>('jpeg');
  const [pdfImgScale, setPdfImgScale] = useState<1 | 2 | 3>(2);
  const [pdfExcelFmt, setPdfExcelFmt] = useState<'xlsx' | 'csv'>('xlsx');
  const [pdfPptMode, setPdfPptMode] = useState<'visual' | 'editable'>('visual');
  const [pdfaLevel, setPdfaLevel] = useState<'1b' | '2b'>('1b');

  const [numPos, setNumPos] = useState<PageNumberPosition>('bottom-center');
  const [numStart, setNumStart] = useState(1);
  const [numFormat, setNumFormat] = useState('Page {n} of {total}');
  const [numSkipFirst, setNumSkipFirst] = useState(false);

  const [wmText, setWmText] = useState('CONFIDENTIAL · ZYNTEK');
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmTiled, setWmTiled] = useState(false);
  const [wmColor, setWmColor] = useState('#262626');
  const [wmLogoBytes, setWmLogoBytes] = useState<Uint8Array | undefined>(undefined);

  const [cropBox, setCropBox] = useState<NormalizedBox>({ xPct: 0.08, yPct: 0.08, wPct: 0.84, hPct: 0.84 });
  const [cropAllPages, setCropAllPages] = useState(true);
  const [redactions, setRedactions] = useState<RedactionBox[]>([]);
  const [annotations, setAnnotations] = useState<PdfEditAnnotation[]>([]);

  const [sigPlacement, setSigPlacement] = useState<NormalizedBox & { pageIndex: number }>({
    pageIndex: 0,
    xPct: 0.62,
    yPct: 0.78,
    wPct: 0.24,
    hPct: 0.08,
  });
  const [sigPngBytes, setSigPngBytes] = useState<Uint8Array | undefined>(undefined);
  const [signerLabel, setSignerLabel] = useState('Authorized Signatory');
  const [sigTimestamp, setSigTimestamp] = useState(true);

  const [formFields, setFormFields] = useState<DetectedFormField[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string | boolean>>({});
  const [newFormFields, setNewFormFields] = useState<NewAcroFieldSpec[]>([]);
  const [flattenForms, setFlattenForms] = useState(false);

  const [protectPassword, setProtectPassword] = useState('');
  const [protectAllowPrint, setProtectAllowPrint] = useState(true);
  const [protectAllowCopy, setProtectAllowCopy] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');

  const [summarySentences, setSummarySentences] = useState(6);

  const [workflowSteps, setWorkflowSteps] = useState<WorkflowStep[]>([
    { id: 's1', kind: 'page-numbers', position: 'bottom-center', skipFirstPage: false },
    { id: 's2', kind: 'compress', preset: 'recommended' },
  ]);

  // Scan to PDF camera state
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [bwContrast, setBwContrast] = useState(true);

  // Pick up chained PDF handoff if user clicked "Continue with another tool"
  useEffect(() => {
    let cancelled = false;
    async function checkChained() {
      const rt = await import('@frontend/lib/pdf-tools/runtime');
      const handoff = rt.consumeChainedPdfHandoff();
      if (!handoff || cancelled) return;
      if (tool.accept.includes('pdf')) {
        setFiles([
          {
            id: `chain-${Date.now()}`,
            name: handoff.filename,
            size: handoff.bytes.byteLength,
            mimeType: 'application/pdf',
            bytes: handoff.bytes,
          },
        ]);
        pushToast({ title: 'Loaded chained PDF', description: handoff.filename, tone: 'success' });
      }
    }
    void checkChained();
    return () => {
      cancelled = true;
    };
  }, [tool.accept, tool.slug]);

  // Initialize organize plan or detected form fields when first PDF loads
  const primaryBytes = files[0]?.bytes;
  useEffect(() => {
    if (!primaryBytes) return;
    let cancelled = false;
    async function hydratePdfMeta() {
      const rt = await import('@frontend/lib/pdf-tools/runtime');
      if (tool.slug === 'organize-pdf') {
        try {
          const n = await rt.getPdfPageCountFast(primaryBytes!);
          if (!cancelled) {
            setOrganizePlan(Array.from({ length: n }, (_, i) => ({ sourceIndex: i, rotateDelta: 0 })));
          }
        } catch {
          // Ignore malformed page count preview
        }
      }
      if (tool.slug === 'pdf-forms') {
        try {
          const editMod = await import('@frontend/lib/pdf-tools/edit');
          const detected = await editMod.inspectPdfFormFields(primaryBytes!);
          if (!cancelled) {
            setFormFields(detected);
            setFormValues(Object.fromEntries(detected.map((f) => [f.name, f.value])));
          }
        } catch {
          if (!cancelled) setFormFields([]);
        }
      }
    }
    void hydratePdfMeta();
    return () => {
      cancelled = true;
    };
  }, [primaryBytes, tool.slug]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('System camera unavailable. Upload JPG/PNG photos below instead.');
      return;
    }
    setErrorMsg('');
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCamActive(true);
    } catch (e) {
      setErrorMsg((e as Error).message || 'Camera permission denied.');
    }
  }

  async function captureCameraSnapshot() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    if (bwContrast) {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const boosted = Math.max(0, Math.min(255, (lum - 128) * 1.45 + 135));
        d[i] = boosted;
        d[i + 1] = boosted;
        d[i + 2] = boosted;
      }
      ctx.putImageData(img, 0, 0);
    }

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Capture failed.'))), 'image/jpeg', 0.92),
    );
    const bytes = new Uint8Array(await blob.arrayBuffer());
    setFiles((prev) => [
      ...prev,
      {
        id: `scan-${Date.now()}`,
        name: `scan-page-${prev.length + 1}.jpg`,
        size: bytes.byteLength,
        mimeType: 'image/jpeg',
        bytes,
      },
    ]);
  }

  async function addIncomingFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    setErrorMsg('');
    setResult(null);
    const incoming = Array.from(fileList);
    for (const f of incoming) {
      if (f.size > MAX_SINGLE_FILE_BYTES) {
        setErrorMsg(`"${f.name}" exceeds the 120 MB browser file limit.`);
        return;
      }
    }
    const rt = await import('@frontend/lib/pdf-tools/runtime');
    const converted: QueuedFile[] = await Promise.all(
      incoming.map(async (f, idx) => ({
        id: `${f.name}-${Date.now()}-${idx}`,
        name: f.name,
        size: f.size,
        mimeType: f.type || 'application/octet-stream',
        bytes: await rt.toUint8Array(f),
      })),
    );
    setSelectedPages(new Set());
    setRotations({});
    setRedactions([]);
    setAnnotations([]);
    setNewFormFields([]);
    setFiles((prev) => (tool.allowMultiple ? [...prev, ...converted] : [converted[0]]));
  }

  async function executeTool() {
    setErrorMsg('');
    setResult(null);
    const report = (pct: number, msg: string) => setProgress({ pct, msg });

    try {
      report(5, 'Initializing browser engine…');
      const primary = files[0];
      if (!primary && !tool.supportsZeroFiles) {
        throw new Error('Select at least one input file first.');
      }

      let output: PdfToolResult;
      switch (tool.slug) {
        case 'merge-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/organize');
          output = await mod.mergePdfs(files, report);
          break;
        }
        case 'split-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/organize');
          output = await mod.splitPdf(
            primary!,
            { mode: splitMode, ranges: splitRanges, everyN: splitEveryN },
            report,
          );
          break;
        }
        case 'remove-pages': {
          const mod = await import('@frontend/lib/pdf-tools/organize');
          const specOrArr = pageRangeInput.trim() ? pageRangeInput.trim() : Array.from(selectedPages);
          output = await mod.removePages(primary!, specOrArr, report);
          break;
        }
        case 'extract-pages': {
          const mod = await import('@frontend/lib/pdf-tools/organize');
          const specOrArr = pageRangeInput.trim() ? pageRangeInput.trim() : Array.from(selectedPages);
          output = await mod.extractPages(primary!, specOrArr, extractSeparate, report);
          break;
        }
        case 'organize-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/organize');
          output = await mod.organizePdf(primary!, organizePlan, report);
          break;
        }
        case 'scan-to-pdf':
        case 'jpg-to-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/organize');
          output = await mod.imagesToPdf(
            files,
            { pageSize: imgPageSize, orientation: imgOrientation, marginPt: imgMargin },
            report,
          );
          break;
        }
        case 'compress-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/optimize');
          output = await mod.compressPdf(primary!, compressPreset, report);
          break;
        }
        case 'repair-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/optimize');
          output = await mod.repairPdf(primary!, report);
          break;
        }
        case 'ocr-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/optimize');
          output = await mod.ocrPdf(primary!, ocrLang, report);
          break;
        }
        case 'word-to-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/convert-to');
          output = await mod.wordToPdf(primary!, report);
          break;
        }
        case 'excel-to-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/convert-to');
          output = await mod.excelToPdf(primary!, { landscape: excelLandscape }, report);
          break;
        }
        case 'powerpoint-to-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/convert-to');
          output = await mod.powerpointToPdf(primary!, report);
          break;
        }
        case 'html-to-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/convert-to');
          output = await mod.htmlToPdf(
            { name: primary?.name || 'html-export', fileBytes: primary?.bytes, htmlText, landscape: htmlLandscape },
            report,
          );
          break;
        }
        case 'pdf-to-jpg': {
          const mod = await import('@frontend/lib/pdf-tools/convert-from');
          output = await mod.pdfToImages(primary!, { format: pdfImgFormat, scale: pdfImgScale }, report);
          break;
        }
        case 'pdf-to-word': {
          const mod = await import('@frontend/lib/pdf-tools/convert-from');
          output = await mod.pdfToWord(primary!, report);
          break;
        }
        case 'pdf-to-excel': {
          const mod = await import('@frontend/lib/pdf-tools/convert-from');
          output = await mod.pdfToExcel(primary!, pdfExcelFmt, report);
          break;
        }
        case 'pdf-to-powerpoint': {
          const mod = await import('@frontend/lib/pdf-tools/convert-from');
          output = await mod.pdfToPowerpoint(primary!, pdfPptMode, report);
          break;
        }
        case 'pdf-to-pdfa': {
          const mod = await import('@frontend/lib/pdf-tools/convert-from');
          output = await mod.pdfToPdfA(primary!, pdfaLevel, report);
          break;
        }
        case 'pdf-to-markdown': {
          const mod = await import('@frontend/lib/pdf-tools/convert-from');
          output = await mod.pdfToMarkdown(primary!, report);
          break;
        }
        case 'rotate-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/edit');
          const hasExplicit = Object.values(rotations).some((v) => v > 0);
          output = await mod.rotatePdf(primary!, hasExplicit ? rotations : { allAngle: 90 }, report);
          break;
        }
        case 'add-page-numbers': {
          const mod = await import('@frontend/lib/pdf-tools/edit');
          output = await mod.addPageNumbers(
            primary!,
            { position: numPos, startNumber: numStart, format: numFormat, skipFirstPage: numSkipFirst },
            report,
          );
          break;
        }
        case 'watermark-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/edit');
          output = await mod.watermarkPdf(
            primary!,
            { text: wmText, imageBytes: wmLogoBytes, opacity: wmOpacity, tiled: wmTiled, colorHex: wmColor },
            report,
          );
          break;
        }
        case 'crop-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/edit');
          output = await mod.cropPdf(primary!, cropBox, cropAllPages ? undefined : pageRangeInput || '1', report);
          break;
        }
        case 'edit-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/edit');
          output = await mod.editPdf(primary!, annotations, report);
          break;
        }
        case 'pdf-forms': {
          const mod = await import('@frontend/lib/pdf-tools/edit');
          output = await mod.processPdfForms(
            primary!,
            { fillValues: formValues, newFields: newFormFields, flatten: flattenForms },
            report,
          );
          break;
        }
        case 'sign-pdf': {
          if (!sigPngBytes) throw new Error('Draw, type, or upload a signature before applying.');
          const mod = await import('@frontend/lib/pdf-tools/security');
          output = await mod.signPdf(
            primary!,
            { ...sigPlacement, signaturePngBytes: sigPngBytes, signerLabel, includeTimestamp: sigTimestamp },
            report,
          );
          break;
        }
        case 'redact-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/security');
          output = await mod.redactPdf(primary!, redactions, report);
          break;
        }
        case 'protect-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/security');
          output = await mod.protectPdf(
            primary!,
            { userPassword: protectPassword, allowPrint: protectAllowPrint, allowCopy: protectAllowCopy },
            report,
          );
          break;
        }
        case 'unlock-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/security');
          output = await mod.unlockPdf(primary!, unlockPassword, report);
          break;
        }
        case 'pdf-workflows': {
          const mod = await import('@frontend/lib/pdf-tools/workflow');
          output = await mod.runPdfWorkflowPipeline(files, workflowSteps, report);
          break;
        }
        case 'summarize-pdf': {
          const mod = await import('@frontend/lib/pdf-tools/summarize');
          output = await mod.summarizePdf(primary!, summarySentences, report);
          break;
        }
        default:
          throw new Error(`Unsupported tool "${tool.slug}".`);
      }

      setProgress({ pct: 100, msg: 'Done' });
      setResult(output);
      const rt = await import('@frontend/lib/pdf-tools/runtime');
      rt.triggerBlobDownload(output);
      pushToast({ title: `${tool.title} complete`, description: output.summary, tone: 'success' });
    } catch (err) {
      setErrorMsg((err as Error).message || 'Could not process document.');
      pushToast({ title: `${tool.title} failed`, description: (err as Error).message, tone: 'error' });
    } finally {
      setProgress(null);
    }
  }

  if (tool.slug === 'compare-pdf') {
    return <CompareStage />;
  }

  const primary = files[0];
  const isThumbTool = ['remove-pages', 'extract-pages', 'rotate-pdf', 'organize-pdf'].includes(tool.slug);
  const isInteractive = INTERACTIVE_MODES.has(tool.slug);

  return (
    <div className="pdf-workspace-layout">
      <div className="pdf-stage-card">
        {tool.supportsCamera && (
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '0.92rem' }}>Live Document Scanner Camera</strong>
              <div className="actions">
                {camActive ? (
                  <>
                    <button type="button" className="button small" onClick={() => void captureCameraSnapshot()}>
                      <Camera size={14} /> Snap Page
                    </button>
                    <button type="button" className="button secondary small" onClick={stopCamera}>
                      Stop Camera
                    </button>
                  </>
                ) : (
                  <button type="button" className="button small" onClick={() => void startCamera()}>
                    <Camera size={14} /> Start System Camera
                  </button>
                )}
              </div>
            </div>
            <video ref={videoRef} playsInline muted autoPlay className="pdf-camera-video" style={{ display: camActive ? 'block' : 'none' }} />
          </div>
        )}

        {tool.supportsHtmlPaste && (
          <label style={{ display: 'grid', gap: 6 }}>
            <span>Paste HTML Markup (or drop an .html file below — processed 100% locally)</span>
            <textarea
              rows={8}
              value={htmlText}
              onChange={(e) => setHtmlText(e.target.value)}
              placeholder="<h1>Invoice #104</h1><p>Processed locally without server SSRF.</p>"
              style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.84rem' }}
            />
          </label>
        )}

        <div
          className={`pdf-dropzone${dragOver ? ' is-dragover' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void addIncomingFiles(e.dataTransfer.files);
          }}
        >
          <input
            type="file"
            accept={tool.accept}
            multiple={tool.allowMultiple}
            aria-label={`Select file for ${tool.title}`}
            onChange={(e) => void addIncomingFiles(e.target.files)}
          />
          <Upload size={24} aria-hidden="true" />
          <strong>
            {files.length
              ? tool.allowMultiple
                ? 'Add more files or drag to dropzone'
                : `Loaded: ${primary?.name}`
              : `Choose or drop ${tool.accept.includes('pdf') ? 'PDF' : 'source'} file${tool.allowMultiple ? 's' : ''}`}
          </strong>
          <small className="muted">
            Up to 120 MB per file · Processed purely in your browser with zero uploads
          </small>
        </div>

        {files.length > 0 && (
          <div className="pdf-file-queue" aria-label="Queued files">
            {files.map((f, idx) => (
              <div key={f.id} className="pdf-file-row">
                <div className="pdf-file-meta">
                  <strong>{f.name}</strong>
                  <small className="tabular-nums">{formatByteSize(f.size)}</small>
                </div>
                <div className="actions">
                  {tool.allowMultiple && (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Move file up"
                        disabled={idx === 0}
                        onClick={() =>
                          setFiles((cur) => {
                            const next = [...cur];
                            const [item] = next.splice(idx, 1);
                            next.splice(idx - 1, 0, item);
                            return next;
                          })
                        }
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Move file down"
                        disabled={idx === files.length - 1}
                        onClick={() =>
                          setFiles((cur) => {
                            const next = [...cur];
                            const [item] = next.splice(idx, 1);
                            next.splice(idx + 1, 0, item);
                            return next;
                          })
                        }
                      >
                        <ArrowDown size={13} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${f.name}`}
                    onClick={() => setFiles((cur) => cur.filter((x) => x.id !== f.id))}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {primary && isThumbTool && (
          <PdfPageThumbnails
            pdfBytes={primary.bytes}
            mode={
              tool.slug === 'remove-pages'
                ? 'remove'
                : tool.slug === 'extract-pages'
                  ? 'extract'
                  : tool.slug === 'rotate-pdf'
                    ? 'rotate'
                    : 'organize'
            }
            selectedIndices={selectedPages}
            onToggleIndex={(idx) =>
              setSelectedPages((prev) => {
                const next = new Set(prev);
                if (next.has(idx)) next.delete(idx);
                else next.add(idx);
                return next;
              })
            }
            rotations={rotations}
            onRotateIndex={(idx) =>
              setRotations((prev) => ({
                ...prev,
                [idx]: (((prev[idx] ?? 0) + 90) % 360) as 0 | 90 | 180 | 270,
              }))
            }
            organizePlan={organizePlan}
            onChangeOrganizePlan={setOrganizePlan}
          />
        )}

        {primary && isInteractive && (
          <InteractiveCanvasStage
            mode={tool.slug as InteractiveToolMode}
            pdfBytes={primary.bytes}
            cropBox={cropBox}
            onChangeCropBox={setCropBox}
            redactions={redactions}
            onChangeRedactions={setRedactions}
            annotations={annotations}
            onChangeAnnotations={setAnnotations}
            sigPlacement={sigPlacement}
            onChangeSigPlacement={setSigPlacement}
            onSignaturePngReady={setSigPngBytes}
            formFields={formFields}
            newFormFields={newFormFields}
            onChangeNewFormFields={setNewFormFields}
          />
        )}

        {tool.slug === 'pdf-workflows' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <div className="actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <strong>In-Memory Pipeline Steps ({workflowSteps.length})</strong>
              <div className="actions">
                {(['rotate', 'page-numbers', 'watermark', 'compress', 'pdfa', 'protect'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className="button secondary small"
                    onClick={() =>
                      setWorkflowSteps((cur) => [
                        ...cur,
                        kind === 'rotate'
                          ? { id: `st-${Date.now()}`, kind: 'rotate', angle: 90 }
                          : kind === 'page-numbers'
                            ? { id: `st-${Date.now()}`, kind: 'page-numbers', position: 'bottom-center', skipFirstPage: false }
                            : kind === 'watermark'
                              ? { id: `st-${Date.now()}`, kind: 'watermark', text: 'CONFIDENTIAL', opacity: 0.25, tiled: false }
                              : kind === 'compress'
                                ? { id: `st-${Date.now()}`, kind: 'compress', preset: 'recommended' }
                                : kind === 'pdfa'
                                  ? { id: `st-${Date.now()}`, kind: 'pdfa', conformance: '1b' }
                                  : { id: `st-${Date.now()}`, kind: 'protect', userPassword: 'zyn-secure-123' },
                      ])
                    }
                  >
                    <Plus size={12} /> {kind}
                  </button>
                ))}
              </div>
            </div>
            {workflowSteps.map((st, idx) => (
              <div key={st.id} className="pdf-file-row">
                <div style={{ flex: 1, display: 'grid', gap: 6 }}>
                  <strong style={{ fontSize: '0.84rem' }}>
                    {idx + 1}. {st.kind.toUpperCase()}
                  </strong>
                  {st.kind === 'watermark' && (
                    <input
                      value={st.text}
                      onChange={(e) =>
                        setWorkflowSteps((cur) => cur.map((x) => (x.id === st.id && x.kind === 'watermark' ? { ...x, text: e.target.value } : x)))
                      }
                      placeholder="Watermark text"
                    />
                  )}
                  {st.kind === 'protect' && (
                    <input
                      type="password"
                      value={st.userPassword}
                      onChange={(e) =>
                        setWorkflowSteps((cur) => cur.map((x) => (x.id === st.id && x.kind === 'protect' ? { ...x, userPassword: e.target.value } : x)))
                      }
                      placeholder="PDF Password"
                    />
                  )}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Remove step"
                  onClick={() => setWorkflowSteps((cur) => cur.filter((x) => x.id !== st.id))}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {result?.previewText && (
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <strong>Output Preview</strong>
              <button
                type="button"
                className="button secondary small"
                onClick={async () => {
                  await navigator.clipboard.writeText(result.previewText ?? '');
                  pushToast({ title: 'Copied to clipboard', tone: 'success' });
                }}
              >
                <Copy size={13} /> Copy Text
              </button>
            </div>
            <pre className="pdf-preview-pre">{result.previewText}</pre>
          </div>
        )}
      </div>

      <aside className="pdf-options-panel">
        <div style={{ display: 'grid', gap: 4 }}>
          <span className="pdf-privacy-badge" style={{ justifySelf: 'start' }}>
            <ShieldCheck size={14} /> Pure Client Processing
          </span>
          <h2 style={{ margin: '6px 0 0', fontSize: '1.12rem' }}>{tool.title} Options</h2>
          <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>{tool.shortDesc}</p>
        </div>

        {/* Tool-specific controls */}
        {tool.slug === 'split-pdf' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label>
              Split Mode
              <select value={splitMode} onChange={(e) => setSplitMode(e.target.value as 'ranges' | 'every_n' | 'all_pages')}>
                <option value="ranges">Custom Ranges (e.g. 1-2, 4)</option>
                <option value="every_n">Fixed Pages Per Chunk</option>
                <option value="all_pages">Extract Every Page Individually</option>
              </select>
            </label>
            {splitMode === 'ranges' && (
              <label>
                Page Ranges
                <input value={splitRanges} onChange={(e) => setSplitRanges(e.target.value)} placeholder="1-3, 5, 7-9" />
              </label>
            )}
            {splitMode === 'every_n' && (
              <label>
                Pages Per Split PDF
                <input type="number" min={1} value={splitEveryN} onChange={(e) => setSplitEveryN(Number(e.target.value) || 1)} />
              </label>
            )}
          </div>
        )}

        {(tool.slug === 'remove-pages' || tool.slug === 'extract-pages') && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label>
              Or Type Page Ranges (overrides clicks)
              <input value={pageRangeInput} onChange={(e) => setPageRangeInput(e.target.value)} placeholder="e.g. 1, 3-5" />
            </label>
            {tool.slug === 'extract-pages' && (
              <label className="inline-label">
                <input type="checkbox" checked={extractSeparate} onChange={(e) => setExtractSeparate(e.target.checked)} />
                <span>Export each extracted page as a separate PDF (.zip)</span>
              </label>
            )}
          </div>
        )}

        {tool.slug === 'rotate-pdf' && (
          <div className="actions">
            <button type="button" className="button secondary small" onClick={() => setRotations({ 0: 90, 1: 90, 2: 90 })}>
              <RotateCw size={13} /> Click thumbnails to rotate per page
            </button>
            <button type="button" className="button secondary small" onClick={() => setRotations({})}>
              <RotateCcw size={13} /> Reset
            </button>
          </div>
        )}

        {tool.slug === 'compress-pdf' && (
          <label>
            Compression Level
            <select value={compressPreset} onChange={(e) => setCompressPreset(e.target.value as CompressionPreset)}>
              <option value="recommended">Recommended (Balanced Clarity &amp; Size)</option>
              <option value="extreme">Extreme (Smallest Email Size)</option>
              <option value="lossless">Lossless Stream Cleanup (Preserves Vectors)</option>
            </select>
          </label>
        )}

        {tool.slug === 'ocr-pdf' && (
          <label>
            Recognition Language
            <select value={ocrLang} onChange={(e) => setOcrLang(e.target.value as 'eng' | 'hin' | 'eng+hin')}>
              <option value="eng">English (eng)</option>
              <option value="hin">Hindi (hin)</option>
              <option value="eng+hin">English + Hindi</option>
            </select>
          </label>
        )}

        {(tool.slug === 'jpg-to-pdf' || tool.slug === 'scan-to-pdf') && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label>
              Page Size
              <select value={imgPageSize} onChange={(e) => setImgPageSize(e.target.value as 'a4' | 'letter' | 'fit')}>
                <option value="a4">A4 (Standard Invoice)</option>
                <option value="letter">US Letter</option>
                <option value="fit">Auto-Fit Exact Image Dimensions</option>
              </select>
            </label>
            <label>
              Orientation
              <select value={imgOrientation} onChange={(e) => setImgOrientation(e.target.value as 'portrait' | 'landscape')}>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
            <label>
              Margins (pt)
              <input type="number" min={0} max={72} value={imgMargin} onChange={(e) => setImgMargin(Number(e.target.value) || 0)} />
            </label>
            {tool.slug === 'scan-to-pdf' && (
              <label className="inline-label">
                <input type="checkbox" checked={bwContrast} onChange={(e) => setBwContrast(e.target.checked)} />
                <span>High-Contrast Document Scan Filter</span>
              </label>
            )}
          </div>
        )}

        {tool.slug === 'excel-to-pdf' && (
          <label className="inline-label">
            <input type="checkbox" checked={excelLandscape} onChange={(e) => setExcelLandscape(e.target.checked)} />
            <span>Wide Landscape Page Layout (Recommended for Tables)</span>
          </label>
        )}

        {tool.slug === 'html-to-pdf' && (
          <label className="inline-label">
            <input type="checkbox" checked={htmlLandscape} onChange={(e) => setHtmlLandscape(e.target.checked)} />
            <span>Landscape Orientation</span>
          </label>
        )}

        {tool.slug === 'pdf-to-jpg' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label>
              Output Format
              <select value={pdfImgFormat} onChange={(e) => setPdfImgFormat(e.target.value as 'jpeg' | 'png')}>
                <option value="jpeg">JPG (Smaller Photos)</option>
                <option value="png">PNG (Lossless Sharp Graphics)</option>
              </select>
            </label>
            <label>
              Resolution Scale
              <select value={pdfImgScale} onChange={(e) => setPdfImgScale(Number(e.target.value) as 1 | 2 | 3)}>
                <option value={1}>1x Standard (72 DPI)</option>
                <option value={2}>2x High Crispness (144 DPI)</option>
                <option value={3}>3x Print Quality (216 DPI)</option>
              </select>
            </label>
          </div>
        )}

        {tool.slug === 'pdf-to-excel' && (
          <label>
            Output File Type
            <select value={pdfExcelFmt} onChange={(e) => setPdfExcelFmt(e.target.value as 'xlsx' | 'csv')}>
              <option value="xlsx">Excel Workbook (.xlsx)</option>
              <option value="csv">Comma-Separated (.csv)</option>
            </select>
          </label>
        )}

        {tool.slug === 'pdf-to-powerpoint' && (
          <label>
            Conversion Mode
            <select value={pdfPptMode} onChange={(e) => setPdfPptMode(e.target.value as 'visual' | 'editable')}>
              <option value="visual">High-Resolution Exact Slides</option>
              <option value="editable">Editable Text Frame Slides</option>
            </select>
          </label>
        )}

        {tool.slug === 'pdf-to-pdfa' && (
          <label>
            Archival Standard
            <select value={pdfaLevel} onChange={(e) => setPdfaLevel(e.target.value as '1b' | '2b')}>
              <option value="1b">PDF/A-1b (ISO 19005-1)</option>
              <option value="2b">PDF/A-2b (ISO 19005-2 Compressed)</option>
            </select>
          </label>
        )}

        {tool.slug === 'add-page-numbers' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label>
              Position
              <select value={numPos} onChange={(e) => setNumPos(e.target.value as PageNumberPosition)}>
                <option value="bottom-center">Bottom Center</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="top-center">Top Center</option>
                <option value="top-right">Top Right</option>
                <option value="top-left">Top Left</option>
              </select>
            </label>
            <label>
              Label Format
              <input value={numFormat} onChange={(e) => setNumFormat(e.target.value)} />
            </label>
            <label>
              Start Number
              <input type="number" min={1} value={numStart} onChange={(e) => setNumStart(Number(e.target.value) || 1)} />
            </label>
            <label className="inline-label">
              <input type="checkbox" checked={numSkipFirst} onChange={(e) => setNumSkipFirst(e.target.checked)} />
              <span>Skip Cover Page (Page 1)</span>
            </label>
          </div>
        )}

        {tool.slug === 'watermark-pdf' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label>
              Watermark Text
              <input value={wmText} onChange={(e) => setWmText(e.target.value)} />
            </label>
            <label>
              Optional Logo PNG/JPG
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return setWmLogoBytes(undefined);
                  const rt = await import('@frontend/lib/pdf-tools/runtime');
                  setWmLogoBytes(await rt.toUint8Array(f));
                }}
              />
            </label>
            <label>
              Opacity ({Math.round(wmOpacity * 100)}%)
              <input type="range" min={0.1} max={1} step={0.05} value={wmOpacity} onChange={(e) => setWmOpacity(Number(e.target.value))} />
            </label>
            <label>
              Ink Color
              <input type="color" value={wmColor} onChange={(e) => setWmColor(e.target.value)} />
            </label>
            <label className="inline-label">
              <input type="checkbox" checked={wmTiled} onChange={(e) => setWmTiled(e.target.checked)} />
              <span>Tile Across 3×3 Grid</span>
            </label>
          </div>
        )}

        {tool.slug === 'crop-pdf' && (
          <label className="inline-label">
            <input type="checkbox" checked={cropAllPages} onChange={(e) => setCropAllPages(e.target.checked)} />
            <span>Apply Crop Box to All Pages</span>
          </label>
        )}

        {tool.slug === 'pdf-forms' && (
          <div style={{ display: 'grid', gap: 10 }}>
            {formFields.map((f) => (
              <label key={f.name}>
                <span>{f.name}</span>
                {f.kind === 'checkbox' ? (
                  <input
                    type="checkbox"
                    checked={Boolean(formValues[f.name])}
                    onChange={(e) => setFormValues((cur) => ({ ...cur, [f.name]: e.target.checked }))}
                  />
                ) : (
                  <input
                    value={String(formValues[f.name] ?? '')}
                    onChange={(e) => setFormValues((cur) => ({ ...cur, [f.name]: e.target.value }))}
                  />
                )}
              </label>
            ))}
            <label className="inline-label">
              <input type="checkbox" checked={flattenForms} onChange={(e) => setFlattenForms(e.target.checked)} />
              <span>Flatten Forms Permanently After Saving</span>
            </label>
          </div>
        )}

        {tool.slug === 'sign-pdf' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label>
              Signer Name / Label
              <input value={signerLabel} onChange={(e) => setSignerLabel(e.target.value)} />
            </label>
            <label>
              Signature Width (%)
              <input
                type="range"
                min={10}
                max={60}
                value={Math.round(sigPlacement.wPct * 100)}
                onChange={(e) => {
                  const w = Number(e.target.value) / 100;
                  setSigPlacement((p) => ({ ...p, wPct: w, hPct: Number((w * 0.34).toFixed(3)) }));
                }}
              />
            </label>
            <label className="inline-label">
              <input type="checkbox" checked={sigTimestamp} onChange={(e) => setSigTimestamp(e.target.checked)} />
              <span>Include ISO Date Stamp Below Signature</span>
            </label>
          </div>
        )}

        {tool.slug === 'protect-pdf' && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label>
              Open Password
              <input type="password" value={protectPassword} onChange={(e) => setProtectPassword(e.target.value)} placeholder="Enter password to lock PDF" />
            </label>
            <label className="inline-label">
              <input type="checkbox" checked={protectAllowPrint} onChange={(e) => setProtectAllowPrint(e.target.checked)} />
              <span>Allow Printing</span>
            </label>
            <label className="inline-label">
              <input type="checkbox" checked={protectAllowCopy} onChange={(e) => setProtectAllowCopy(e.target.checked)} />
              <span>Allow Text Copying</span>
            </label>
          </div>
        )}

        {tool.slug === 'unlock-pdf' && (
          <label>
            Current PDF Password
            <input type="password" value={unlockPassword} onChange={(e) => setUnlockPassword(e.target.value)} placeholder="Enter existing open password" />
          </label>
        )}

        {tool.slug === 'summarize-pdf' && (
          <label>
            Key Summary Sentences ({summarySentences})
            <input type="range" min={3} max={12} value={summarySentences} onChange={(e) => setSummarySentences(Number(e.target.value))} />
          </label>
        )}

        {progress && (
          <div style={{ display: 'grid', gap: 6 }} role="status">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
              <span>{progress.msg}</span>
              <span className="tabular-nums">{progress.pct}%</span>
            </div>
            <div className="pdf-progress-track">
              <div className="pdf-progress-fill" style={{ width: `${progress.pct}%` }} />
            </div>
          </div>
        )}

        {errorMsg && <p className="form-error">{errorMsg}</p>}

        <button
          type="button"
          className="button"
          disabled={Boolean(progress) || (!primary && !tool.supportsZeroFiles)}
          onClick={() => void executeTool()}
        >
          {progress ? 'Processing Locally…' : tool.actionLabel}
        </button>

        {result && (
          <div className="pdf-result-card" role="status">
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={16} /> Ready to Download
            </strong>
            <p>{result.summary}</p>
            <button
              type="button"
              className="button small"
              onClick={async () => {
                const rt = await import('@frontend/lib/pdf-tools/runtime');
                rt.triggerBlobDownload(result);
              }}
            >
              <Download size={14} /> Download {result.filename}
            </button>

            {result.canChainToPdf && (
              <div style={{ display: 'grid', gap: 6, marginTop: 6, paddingTop: 8, borderTop: '1px solid currentColor' }}>
                <small style={{ fontWeight: 700 }}>Continue with another PDF tool:</small>
                <div className="actions">
                  <select aria-label="Next chained PDF tool" value={chainTarget} onChange={(e) => setChainTarget(e.target.value)}>
                    {PDF_TOOLS_CATALOG.filter((t) => t.accept.includes('pdf') && t.slug !== tool.slug && !t.requiresTwoFiles).map((t) => (
                      <option key={t.slug} value={t.slug}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="button secondary small"
                    onClick={async () => {
                      const rt = await import('@frontend/lib/pdf-tools/runtime');
                      rt.setChainedPdfHandoff(result.bytes, result.filename);
                      router.push(`/tools/${chainTarget}`);
                    }}
                  >
                    Open Tool
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
