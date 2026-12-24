import {
  canvasToBytes,
  closePdfJsDocument,
  formatByteSize,
  loadPdfLib,
  openPdfJsDocument,
  renderPdfPageToCanvas,
  stripExt,
  type PdfToolResult,
  type ProgressReporter,
} from './runtime';

export type CompressionPreset = 'extreme' | 'recommended' | 'lossless';

export async function compressPdf(
  input: { name: string; bytes: Uint8Array },
  preset: CompressionPreset = 'recommended',
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument } = await loadPdfLib();

  if (preset === 'lossless' || typeof document === 'undefined') {
    onProgress?.(45, 'Rebuilding compressed object streams…');
    const src = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
    src.setTitle('');
    src.setProducer('ZYNTEK PDF Optimizer');
    src.setCreator('ZYNTEK');
    const outBytes = new Uint8Array(await src.save({ useObjectStreams: true, addDefaultPage: false }));
    const savedPct = input.bytes.byteLength
      ? Math.max(0, Math.round(((input.bytes.byteLength - outBytes.byteLength) / input.bytes.byteLength) * 100))
      : 0;
    return {
      bytes: outBytes,
      filename: `${stripExt(input.name)}-compressed.pdf`,
      mimeType: 'application/pdf',
      summary: `Stream optimization finished (${formatByteSize(input.bytes.byteLength)} -> ${formatByteSize(outBytes.byteLength)}, ${savedPct}% saved).`,
      pageCount: src.getPageCount(),
      originalBytes: input.bytes.byteLength,
      canChainToPdf: true,
    };
  }

  const scale = preset === 'extreme' ? 1.15 : 1.55;
  const quality = preset === 'extreme' ? 0.52 : 0.78;
  const pdfJs = await openPdfJsDocument(input.bytes);
  const outDoc = await PDFDocument.create();
  const total = pdfJs.numPages;

  try {
    for (let p = 1; p <= total; p++) {
      onProgress?.(Math.round(((p - 0.3) / total) * 85), `Optimizing page ${p} of ${total}…`);
      const page = await pdfJs.getPage(p);
      const baseViewport = page.getViewport({ scale: 1 });
      const canvas = await renderPdfPageToCanvas(pdfJs, p, scale);
      const jpgBytes = await canvasToBytes(canvas, 'image/jpeg', quality);
      const img = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(img, { x: 0, y: 0, width: baseViewport.width, height: baseViewport.height });
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    await closePdfJsDocument(pdfJs);
  }

  onProgress?.(94, 'Saving optimized PDF streams…');
  const outBytes = new Uint8Array(await outDoc.save({ useObjectStreams: true }));
  const deltaPct = input.bytes.byteLength
    ? Math.round(((input.bytes.byteLength - outBytes.byteLength) / input.bytes.byteLength) * 100)
    : 0;
  return {
    bytes: outBytes,
    filename: `${stripExt(input.name)}-compressed.pdf`,
    mimeType: 'application/pdf',
    summary:
      deltaPct >= 0
        ? `Reduced ${formatByteSize(input.bytes.byteLength)} to ${formatByteSize(outBytes.byteLength)} (-${deltaPct}%).`
        : `Optimized to ${formatByteSize(outBytes.byteLength)} (${preset} preset).`,
    pageCount: total,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function repairPdf(
  input: { name: string; bytes: Uint8Array },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument } = await loadPdfLib();
  onProgress?.(25, 'Scanning damaged cross-reference tables…');

  try {
    const src = await PDFDocument.load(input.bytes, {
      ignoreEncryption: true,
      throwOnInvalidObject: false,
      updateMetadata: false,
    });
    const rebuilt = await PDFDocument.create();
    const total = src.getPageCount();
    let rescued = 0;
    for (let i = 0; i < total; i++) {
      try {
        const [copied] = await rebuilt.copyPages(src, [i]);
        rebuilt.addPage(copied);
        rescued++;
      } catch {
        // Skip unrecoverable individual page stream cleanly
      }
      onProgress?.(30 + Math.round(((i + 1) / Math.max(1, total)) * 55), `Inspecting page ${i + 1}…`);
    }
    if (rescued > 0) {
      const bytes = new Uint8Array(await rebuilt.save({ useObjectStreams: true }));
      return {
        bytes,
        filename: `${stripExt(input.name)}-repaired.pdf`,
        mimeType: 'application/pdf',
        summary: `Rebuilt cross-reference table and salvaged ${rescued} of ${total} page(s).`,
        pageCount: rescued,
        originalBytes: input.bytes.byteLength,
        canChainToPdf: true,
      };
    }
  } catch {
    // Fall through to PDF.js lenient raster salvage if structure is severely damaged
  }

  if (typeof document === 'undefined') {
    throw new Error('Could not repair malformed PDF structure.');
  }

  onProgress?.(45, 'Running lenient stream salvage renderer…');
  const pdfJs = await openPdfJsDocument(input.bytes);
  const outDoc = await PDFDocument.create();
  try {
    for (let p = 1; p <= pdfJs.numPages; p++) {
      const page = await pdfJs.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const canvas = await renderPdfPageToCanvas(pdfJs, p, 2);
      const jpg = await canvasToBytes(canvas, 'image/jpeg', 0.9);
      const img = await outDoc.embedJpg(jpg);
      const outPage = outDoc.addPage([vp.width, vp.height]);
      outPage.drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
      onProgress?.(45 + Math.round((p / pdfJs.numPages) * 45), `Salvaged page ${p} of ${pdfJs.numPages}…`);
    }
  } finally {
    await closePdfJsDocument(pdfJs);
  }

  const bytes = new Uint8Array(await outDoc.save({ useObjectStreams: true }));
  return {
    bytes,
    filename: `${stripExt(input.name)}-repaired.pdf`,
    mimeType: 'application/pdf',
    summary: `Reconstructed ${outDoc.getPageCount()} clean page(s) via lenient stream rescue.`,
    pageCount: outDoc.getPageCount(),
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function ocrPdf(
  input: { name: string; bytes: Uint8Array },
  language: 'eng' | 'hin' | 'eng+hin' = 'eng',
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (typeof document === 'undefined') {
    throw new Error('OCR PDF requires a browser environment with Canvas and Web Workers.');
  }
  const [{ createWorker }, { PDFDocument, StandardFonts, rgb }] = await Promise.all([
    import('tesseract.js'),
    loadPdfLib(),
  ]);

  onProgress?.(10, 'Initializing local Tesseract OCR Web Worker…');
  const worker = await createWorker(language, 1, {
    workerPath: '/pdf-workers/tesseract-worker.min.js',
    corePath: '/pdf-workers/tesseract-core/',
    workerBlobURL: false,
  });

  const pdfJs = await openPdfJsDocument(input.bytes);
  const outDoc = await PDFDocument.create();
  const font = await outDoc.embedFont(StandardFonts.Helvetica);
  const extractedTextByPage: string[] = [];

  try {
    const total = pdfJs.numPages;
    const renderScale = 2;
    for (let p = 1; p <= total; p++) {
      onProgress?.(15 + Math.round(((p - 0.5) / total) * 75), `Recognizing text on page ${p} of ${total}…`);
      const pdfPage = await pdfJs.getPage(p);
      const baseVp = pdfPage.getViewport({ scale: 1 });
      const canvas = await renderPdfPageToCanvas(pdfJs, p, renderScale);

      const rec = await worker.recognize(canvas, {}, { text: true, blocks: true });
      const jpg = await canvasToBytes(canvas, 'image/jpeg', 0.88);
      const bgImg = await outDoc.embedJpg(jpg);

      const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
      outPage.drawImage(bgImg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });

      const pageText = String(rec.data?.text ?? '').trim();
      extractedTextByPage.push(`--- Page ${p} ---\n${pageText}`);

      // Place invisible selectable text overlay anchored near recognized word bounding boxes
      const blocks = Array.isArray(rec.data?.blocks) ? rec.data.blocks : [];
      let placedWords = 0;
      for (const block of blocks) {
        for (const para of block.paragraphs ?? []) {
          for (const line of para.lines ?? []) {
            for (const word of line.words ?? []) {
              const cleanWord = String(word.text ?? '').replace(/[^\x20-\x7E]/g, ' ').trim();
              if (!cleanWord) continue;
              const bbox = word.bbox;
              const x = bbox.x0 / renderScale;
              const boxH = Math.max(6, (bbox.y1 - bbox.y0) / renderScale);
              const y = Math.max(2, baseVp.height - bbox.y1 / renderScale);
              outPage.drawText(cleanWord, {
                x,
                y,
                size: Math.min(28, boxH * 0.85),
                font,
                color: rgb(0, 0, 0),
                opacity: 0.001,
              });
              placedWords++;
            }
          }
        }
      }

      if (placedWords === 0 && pageText) {
        const asciiText = pageText.replace(/[^\x20-\x7E\n]/g, ' ').slice(0, 4000);
        outPage.drawText(asciiText, {
          x: 24,
          y: baseVp.height - 32,
          size: 8,
          font,
          color: rgb(0, 0, 0),
          opacity: 0.001,
          maxWidth: baseVp.width - 48,
        });
      }
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    await worker.terminate().catch(() => {});
    await closePdfJsDocument(pdfJs);
  }

  onProgress?.(95, 'Saving searchable PDF…');
  const outBytes = new Uint8Array(await outDoc.save({ useObjectStreams: true }));
  const previewText = extractedTextByPage.join('\n\n');
  return {
    bytes: outBytes,
    filename: `${stripExt(input.name)}-ocr.pdf`,
    mimeType: 'application/pdf',
    summary: `Completed local OCR across ${outDoc.getPageCount()} page(s); invisible searchable text layer embedded.`,
    previewText,
    pageCount: outDoc.getPageCount(),
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}
