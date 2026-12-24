/** Browser-side shared PDF runtime helpers (strictly dynamically loaded; zero server/Node imports). */

export const MAX_SINGLE_FILE_BYTES = 120 * 1024 * 1024;
export const MAX_BATCH_BYTES = 250 * 1024 * 1024;

export interface PdfToolResult {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  summary: string;
  previewText?: string;
  pageCount?: number;
  originalBytes?: number;
  canChainToPdf: boolean;
}

export type ProgressReporter = (pct: number, message: string) => void;

export interface ExtractedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName?: string;
}

export interface ExtractedTextPage {
  pageIndex: number;
  pageNumber: number;
  width: number;
  height: number;
  items: ExtractedTextItem[];
  plainText: string;
}

export function assertFileBudget(files: Array<{ size: number; name: string }>): void {
  let total = 0;
  for (const file of files) {
    if (file.size > MAX_SINGLE_FILE_BYTES) {
      throw new Error(`"${file.name}" exceeds the 120 MB browser processing limit.`);
    }
    total += file.size;
  }
  if (total > MAX_BATCH_BYTES) {
    throw new Error('Combined file batch exceeds the 250 MB browser memory safeguard.');
  }
}

export function stripExt(filename: string): string {
  return filename.replace(/\.[^.]+$/, '') || 'document';
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function toUint8Array(input: File | Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  if (input instanceof Uint8Array) return new Uint8Array(input);
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  const buf = await input.arrayBuffer();
  return new Uint8Array(buf);
}

export async function loadPdfLib() {
  return import('@cantoo/pdf-lib');
}

export async function loadJsZip() {
  const mod = await import('jszip');
  return mod.default;
}

let pdfJsConfigured = false;
export async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (typeof window !== 'undefined' && !pdfJsConfigured && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf-workers/pdf.worker.min.mjs';
    pdfJsConfigured = true;
  }
  return pdfjs;
}

const pdfJsTasks = new WeakMap<object, { destroy?: () => Promise<void> }>();

export async function openPdfJsDocument(bytes: Uint8Array, password?: string) {
  const pdfjs = await loadPdfJs();
  const isNode = typeof window === 'undefined';
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    ...(password ? { password } : {}),
    ...(isNode ? { disableFontFace: true, verbosity: 0 } : { verbosity: 0 }),
  });
  const proxy = await task.promise;
  pdfJsTasks.set(proxy, task);
  return proxy;
}

export async function closePdfJsDocument(proxy: Awaited<ReturnType<typeof openPdfJsDocument>> | null | undefined): Promise<void> {
  if (!proxy) return;
  try {
    const task = pdfJsTasks.get(proxy);
    if (task?.destroy) await task.destroy();
    else if (typeof (proxy as unknown as { cleanup?: () => void }).cleanup === 'function') {
      (proxy as unknown as { cleanup: () => void }).cleanup();
    }
  } catch {
    // Ignore cleanup errors on already-disposed documents
  }
}

export async function getPdfPageCountFast(bytes: Uint8Array): Promise<number> {
  const { PDFDocument } = await loadPdfLib();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return doc.getPageCount();
}

export async function renderPdfPageToCanvas(
  pdfDoc: Awaited<ReturnType<typeof openPdfJsDocument>>,
  pageNumber: number,
  scale = 1.5,
  canvasEl?: HTMLCanvasElement,
): Promise<HTMLCanvasElement> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = canvasEl ?? document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, canvas, viewport }).promise;
  return canvas;
}

export async function canvasToBytes(
  canvas: HTMLCanvasElement,
  mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.88,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode canvas bitmap.'))),
      mimeType,
      quality,
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function extractPdfTextPages(
  bytes: Uint8Array,
  password?: string,
): Promise<ExtractedTextPage[]> {
  const pdfDoc = await openPdfJsDocument(bytes, password);
  const pages: ExtractedTextPage[] = [];
  try {
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const items: ExtractedTextItem[] = [];
      for (const raw of textContent.items) {
        if (!('str' in raw) || typeof raw.str !== 'string') continue;
        const tr = Array.isArray(raw.transform) ? raw.transform : [1, 0, 0, 1, 0, 0];
        const fontSize = Math.max(6, Math.hypot(tr[0] ?? 10, tr[1] ?? 0) || raw.height || 10);
        items.push({
          str: raw.str,
          x: Number(tr[4] ?? 0),
          y: Number(tr[5] ?? 0),
          width: Number(raw.width ?? 0),
          height: Number(raw.height ?? fontSize),
          fontSize,
          fontName: 'fontName' in raw && typeof raw.fontName === 'string' ? raw.fontName : undefined,
        });
      }

      // Group lines by Y baseline proximity (descending top-to-bottom in PDF coordinates)
      const sorted = [...items].sort((a, b) => (Math.abs(b.y - a.y) > 3 ? b.y - a.y : a.x - b.x));
      const lines: ExtractedTextItem[][] = [];
      for (const it of sorted) {
        const lastLine = lines[lines.length - 1];
        if (!lastLine || Math.abs(lastLine[0].y - it.y) > Math.max(4, it.fontSize * 0.45)) {
          lines.push([it]);
        } else {
          lastLine.push(it);
        }
      }
      const plainText = lines
        .map((line) =>
          line
            .sort((a, b) => a.x - b.x)
            .map((c) => c.str)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim(),
        )
        .filter(Boolean)
        .join('\n');

      pages.push({
        pageIndex: p - 1,
        pageNumber: p,
        width: viewport.width,
        height: viewport.height,
        items,
        plainText,
      });
    }
  } finally {
    await closePdfJsDocument(pdfDoc);
  }
  return pages;
}

/**
 * Parses comma-separated ranges like "1-3, 5, 7-9" into explicit 0-based page index arrays.
 */
export function parsePageRanges(spec: string, totalPages: number): number[][] {
  const clean = spec.trim();
  if (!clean) {
    return Array.from({ length: totalPages }, (_, i) => [i]);
  }
  const groups: number[][] = [];
  for (const part of clean.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
    if (!m) {
      throw new Error(`Invalid page range token "${part}". Use numbers or ranges like 1-3, 5.`);
    }
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : start;
    if (start < 1 || end > totalPages || start > end) {
      throw new Error(`Page range "${part}" is outside valid bounds (1–${totalPages}).`);
    }
    const group: number[] = [];
    for (let p = start; p <= end; p++) group.push(p - 1);
    groups.push(group);
  }
  if (!groups.length) throw new Error('Specify at least one valid page or range.');
  return groups;
}

export function parsePageNumberSet(spec: string, totalPages: number): Set<number> {
  const set = new Set<number>();
  for (const group of parsePageRanges(spec, totalPages)) {
    for (const idx of group) set.add(idx);
  }
  return set;
}

export function triggerBlobDownload(result: PdfToolResult): void {
  const bufferCopy = new Uint8Array(result.bytes);
  const blob = new Blob([bufferCopy], { type: result.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}

// Ephemeral in-memory buffer for chaining tool outputs cleanly without server storage
let chainedPdfBuffer: { bytes: Uint8Array; filename: string } | null = null;

export function setChainedPdfHandoff(bytes: Uint8Array, filename: string): void {
  chainedPdfBuffer = { bytes: new Uint8Array(bytes), filename };
}

export function peekChainedPdfHandoff(): { bytes: Uint8Array; filename: string } | null {
  return chainedPdfBuffer;
}

export function consumeChainedPdfHandoff(): { bytes: Uint8Array; filename: string } | null {
  const item = chainedPdfBuffer;
  chainedPdfBuffer = null;
  return item;
}
