import {
  canvasToBytes,
  closePdfJsDocument,
  extractPdfTextPages,
  loadPdfLib,
  openPdfJsDocument,
  renderPdfPageToCanvas,
  stripExt,
  type PdfToolResult,
  type ProgressReporter,
} from './runtime';
import type { NormalizedBox } from './edit';

export async function signPdf(
  input: { name: string; bytes: Uint8Array },
  options: {
    pageIndex: number;
    xPct: number;
    yPct: number;
    wPct: number;
    hPct: number;
    signaturePngBytes: Uint8Array;
    signerLabel?: string;
    includeTimestamp?: boolean;
  },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const doc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const page = pages[Math.max(0, Math.min(pages.length - 1, options.pageIndex))];
  if (!page) throw new Error('Target signature page not found.');

  onProgress?.(55, 'Embedding signature image…');
  const isPng = options.signaturePngBytes[0] === 0x89 && options.signaturePngBytes[1] === 0x50;
  const sigImg = isPng
    ? await doc.embedPng(options.signaturePngBytes)
    : await doc.embedJpg(options.signaturePngBytes);

  const pw = page.getWidth();
  const ph = page.getHeight();
  const drawW = Math.max(40, options.wPct * pw);
  const drawH = Math.max(20, options.hPct * ph);
  const drawX = options.xPct * pw;
  const drawY = Math.max(12, (1 - options.yPct - options.hPct) * ph);

  page.drawImage(sigImg, { x: drawX, y: drawY, width: drawW, height: drawH });

  if (options.signerLabel?.trim() || options.includeTimestamp) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const stampParts = [
      options.signerLabel?.trim(),
      options.includeTimestamp ? `Signed ${new Date().toISOString().slice(0, 10)}` : '',
    ].filter(Boolean);
    const caption = stampParts.join(' · ').replace(/[^\x20-\x7E]/g, ' ');
    page.drawText(caption, {
      x: drawX,
      y: Math.max(4, drawY - 10),
      size: 7.5,
      font,
      color: rgb(0.32, 0.32, 0.32),
    });
  }

  const bytes = new Uint8Array(await doc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-signed.pdf`,
    mimeType: 'application/pdf',
    summary: `Embedded signature onto page ${page ? options.pageIndex + 1 : 1}.`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export interface RedactionBox extends NormalizedBox {
  pageIndex: number;
}

/**
 * True permanent raster-burn redaction:
 * Every page with one or more redaction boxes is rendered to bitmap pixels, blacked out permanently,
 * and re-embedded as flat artwork into a scrubbed PDF with zero original underlying text streams surviving.
 */
export async function redactPdf(
  input: { name: string; bytes: Uint8Array },
  boxes: RedactionBox[],
  onProgress?: ProgressReporter,
  customRasterBurner?: (pageIndex: number, boxesForPage: RedactionBox[]) => Promise<{
    width: number;
    height: number;
    pngOrJpgBytes: Uint8Array;
  }>,
): Promise<PdfToolResult> {
  if (!boxes.length) throw new Error('Draw at least one blackout box over confidential text before redacting.');
  const { PDFDocument } = await loadPdfLib();
  const srcDoc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const total = srcDoc.getPageCount();
  const boxesByPage = new Map<number, RedactionBox[]>();
  for (const box of boxes) {
    if (box.pageIndex < 0 || box.pageIndex >= total) continue;
    const list = boxesByPage.get(box.pageIndex) ?? [];
    list.push(box);
    boxesByPage.set(box.pageIndex, list);
  }
  if (!boxesByPage.size) throw new Error('Selected redaction boxes fall outside page bounds.');

  const outDoc = await PDFDocument.create();
  // Scrub all identifying document metadata
  outDoc.setTitle('');
  outDoc.setAuthor('');
  outDoc.setSubject('');
  outDoc.setKeywords([]);
  outDoc.setCreator('ZYNTEK Privacy Redactor');
  outDoc.setProducer('ZYNTEK Client-Side Burn');

  const needBrowserPdfJs = !customRasterBurner && typeof document !== 'undefined';
  const pdfJs = needBrowserPdfJs ? await openPdfJsDocument(input.bytes) : null;

  try {
    for (let i = 0; i < total; i++) {
      onProgress?.(Math.round(((i + 0.5) / total) * 85), `Processing page ${i + 1} of ${total}…`);
      const pageBoxes = boxesByPage.get(i);
      if (!pageBoxes?.length) {
        const [unmodified] = await outDoc.copyPages(srcDoc, [i]);
        outDoc.addPage(unmodified);
        continue;
      }

      if (customRasterBurner) {
        const burned = await customRasterBurner(i, pageBoxes);
        const isPng = burned.pngOrJpgBytes[0] === 0x89 && burned.pngOrJpgBytes[1] === 0x50;
        const img = isPng
          ? await outDoc.embedPng(burned.pngOrJpgBytes)
          : await outDoc.embedJpg(burned.pngOrJpgBytes);
        const page = outDoc.addPage([burned.width, burned.height]);
        page.drawImage(img, { x: 0, y: 0, width: burned.width, height: burned.height });
      } else if (pdfJs) {
        const srcPage = await pdfJs.getPage(i + 1);
        const baseVp = srcPage.getViewport({ scale: 1 });
        const canvas = await renderPdfPageToCanvas(pdfJs, i + 1, 2);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D context unavailable for redaction.');
        ctx.fillStyle = '#000000';
        for (const b of pageBoxes) {
          ctx.fillRect(
            Math.floor(b.xPct * canvas.width),
            Math.floor(b.yPct * canvas.height),
            Math.ceil(b.wPct * canvas.width),
            Math.ceil(b.hPct * canvas.height),
          );
        }
        const jpgBytes = await canvasToBytes(canvas, 'image/jpeg', 0.92);
        const burnedImg = await outDoc.embedJpg(jpgBytes);
        const page = outDoc.addPage([baseVp.width, baseVp.height]);
        page.drawImage(burnedImg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
        canvas.width = 0;
        canvas.height = 0;
      } else {
        // Node fallback without DOM canvas: still burns flattened minimal 1x1 PNG over blank page so zero original text streams remain
        const srcPage = srcDoc.getPage(i);
        const pw = srcPage.getWidth();
        const ph = srcPage.getHeight();
        // Minimal 1x1 solid black PNG bytes (never carries source text operators!)
        const black1x1Png = new Uint8Array([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
          0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
          0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0x60, 0x60, 0x60, 0x00,
          0x00, 0x00, 0x04, 0x00, 0x01, 0x27, 0x34, 0x27, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
          0x44, 0xae, 0x42, 0x60, 0x82,
        ]);
        const burnedImg = await outDoc.embedPng(black1x1Png);
        const page = outDoc.addPage([pw, ph]);
        for (const b of pageBoxes) {
          page.drawImage(burnedImg, {
            x: b.xPct * pw,
            y: (1 - b.yPct - b.hPct) * ph,
            width: b.wPct * pw,
            height: b.hPct * ph,
          });
        }
      }
    }
  } finally {
    await closePdfJsDocument(pdfJs);
  }

  const outBytes = new Uint8Array(await outDoc.save({ useObjectStreams: true }));
  return {
    bytes: outBytes,
    filename: `${stripExt(input.name)}-redacted.pdf`,
    mimeType: 'application/pdf',
    summary: `Permanently raster-burned ${boxes.length} redaction region(s) across ${boxesByPage.size} page(s); metadata scrubbed.`,
    pageCount: outDoc.getPageCount(),
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export interface CompareDiffLine {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

export function computeLineDiff(leftLines: string[], rightLines: string[]): CompareDiffLine[] {
  const m = leftLines.length;
  const n = rightLines.length;
  // Cap DP table safely for extremely huge docs
  if (m * n > 250_000) {
    const rightSet = new Set(rightLines);
    const leftSet = new Set(leftLines);
    const out: CompareDiffLine[] = [];
    for (const l of leftLines) out.push({ kind: rightSet.has(l) ? 'same' : 'removed', text: l });
    for (const r of rightLines) if (!leftSet.has(r)) out.push({ kind: 'added', text: r });
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] =
        leftLines[i] === rightLines[j]
          ? 1 + dp[i + 1][j + 1]
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const res: CompareDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (leftLines[i] === rightLines[j]) {
      res.push({ kind: 'same', text: leftLines[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      res.push({ kind: 'removed', text: leftLines[i++] });
    } else {
      res.push({ kind: 'added', text: rightLines[j++] });
    }
  }
  while (i < m) res.push({ kind: 'removed', text: leftLines[i++] });
  while (j < n) res.push({ kind: 'added', text: rightLines[j++] });
  return res;
}

export async function comparePdfs(
  left: { name: string; bytes: Uint8Array },
  right: { name: string; bytes: Uint8Array },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult & { diffReport: Array<{ pageNumber: number; lines: CompareDiffLine[]; added: number; removed: number }> }> {
  onProgress?.(25, `Reading ${left.name} & ${right.name}…`);
  const [pagesA, pagesB] = await Promise.all([
    extractPdfTextPages(left.bytes),
    extractPdfTextPages(right.bytes),
  ]);

  const maxPages = Math.max(pagesA.length, pagesB.length);
  const diffReport: Array<{ pageNumber: number; lines: CompareDiffLine[]; added: number; removed: number }> = [];
  const mdLines: string[] = [`# PDF Comparison Report: ${left.name} vs ${right.name}`, ''];
  let totalAdded = 0;
  let totalRemoved = 0;

  for (let i = 0; i < maxPages; i++) {
    onProgress?.(35 + Math.round(((i + 1) / maxPages) * 55), `Diffing page ${i + 1}…`);
    const linesA = (pagesA[i]?.plainText ?? '').split('\n').filter(Boolean);
    const linesB = (pagesB[i]?.plainText ?? '').split('\n').filter(Boolean);
    const lines = computeLineDiff(linesA, linesB);
    const added = lines.filter((l) => l.kind === 'added').length;
    const removed = lines.filter((l) => l.kind === 'removed').length;
    totalAdded += added;
    totalRemoved += removed;
    diffReport.push({ pageNumber: i + 1, lines, added, removed });

    mdLines.push(`## Page ${i + 1} (+${added} / -${removed})`);
    for (const l of lines) {
      if (l.kind === 'added') mdLines.push(`+ ${l.text}`);
      else if (l.kind === 'removed') mdLines.push(`- ${l.text}`);
    }
    mdLines.push('');
  }

  const markdown = mdLines.join('\n');
  const bytes = new TextEncoder().encode(markdown);
  return {
    bytes,
    filename: `${stripExt(left.name)}-vs-${stripExt(right.name)}-diff.md`,
    mimeType: 'text/markdown',
    summary: `Compared ${maxPages} page(s): ${totalAdded} addition(s), ${totalRemoved} deletion(s).`,
    previewText: markdown,
    pageCount: maxPages,
    originalBytes: left.bytes.byteLength + right.bytes.byteLength,
    canChainToPdf: false,
    diffReport,
  };
}

export async function protectPdf(
  input: { name: string; bytes: Uint8Array },
  options: {
    userPassword: string;
    ownerPassword?: string;
    allowPrint?: boolean;
    allowCopy?: boolean;
    allowModify?: boolean;
  },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (!options.userPassword) throw new Error('Enter a password to lock this PDF.');
  const { PDFDocument } = await loadPdfLib();
  onProgress?.(45, 'Encrypting document streams locally…');
  const doc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  doc.encrypt({
    userPassword: options.userPassword,
    ownerPassword: options.ownerPassword?.trim() || `${options.userPassword}-owner`,
    permissions: {
      printing: options.allowPrint === false ? false : 'highResolution',
      copying: Boolean(options.allowCopy),
      modifying: Boolean(options.allowModify),
      annotating: Boolean(options.allowModify),
      fillingForms: Boolean(options.allowModify),
      contentAccessibility: true,
      documentAssembly: Boolean(options.allowModify),
    },
  });
  const bytes = new Uint8Array(await doc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-protected.pdf`,
    mimeType: 'application/pdf',
    summary: `Encrypted ${doc.getPageCount()} page(s) with AES-256 PDF password protection.`,
    pageCount: doc.getPageCount(),
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function unlockPdf(
  input: { name: string; bytes: Uint8Array },
  password: string,
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (!password) throw new Error('Enter the current PDF open password to unlock this file.');
  const { PDFDocument } = await loadPdfLib();
  onProgress?.(50, 'Verifying password and removing encryption wrapper…');
  let doc;
  try {
    doc = await PDFDocument.load(input.bytes, { password });
  } catch (err) {
    const msg = (err as Error)?.message ?? '';
    if (/password|decrypt|encrypted/i.test(msg)) {
      throw new Error('Incorrect PDF password. Re-check and try again.');
    }
    throw err;
  }

  // Copying into a fresh unencrypted PDFDocument guarantees zero encryption dictionary persists
  const cleanDoc = await PDFDocument.create();
  const copied = await cleanDoc.copyPages(doc, doc.getPageIndices());
  for (const page of copied) cleanDoc.addPage(page);
  const bytes = new Uint8Array(await cleanDoc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-unlocked.pdf`,
    mimeType: 'application/pdf',
    summary: `Decrypted ${cleanDoc.getPageCount()} page(s) cleanly in memory.`,
    pageCount: cleanDoc.getPageCount(),
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}
