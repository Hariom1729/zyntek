import {
  formatByteSize,
  loadJsZip,
  loadPdfLib,
  parsePageNumberSet,
  parsePageRanges,
  stripExt,
  type PdfToolResult,
  type ProgressReporter,
} from './runtime';

export async function mergePdfs(
  inputs: Array<{ name: string; bytes: Uint8Array }>,
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (inputs.length < 2) throw new Error('Select at least 2 PDF files to merge.');
  const { PDFDocument } = await loadPdfLib();
  const merged = await PDFDocument.create();
  let originalBytes = 0;

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    originalBytes += item.bytes.byteLength;
    onProgress?.(Math.round(((i + 0.3) / inputs.length) * 85), `Reading ${item.name}…`);
    const src = await PDFDocument.load(item.bytes, { ignoreEncryption: true });
    const copied = await merged.copyPages(src, src.getPageIndices());
    for (const page of copied) merged.addPage(page);
  }

  onProgress?.(92, 'Writing combined PDF…');
  const bytes = new Uint8Array(await merged.save());
  return {
    bytes,
    filename: `${stripExt(inputs[0].name)}-merged.pdf`,
    mimeType: 'application/pdf',
    summary: `Merged ${inputs.length} PDFs (${merged.getPageCount()} pages total, ${formatByteSize(bytes.byteLength)}).`,
    pageCount: merged.getPageCount(),
    originalBytes,
    canChainToPdf: true,
  };
}

export async function splitPdf(
  input: { name: string; bytes: Uint8Array },
  options: { mode: 'ranges' | 'every_n' | 'all_pages'; ranges?: string; everyN?: number },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument } = await loadPdfLib();
  const JSZip = await loadJsZip();
  const src = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  if (total === 0) throw new Error('The uploaded PDF contains zero pages.');

  let groups: number[][] = [];
  if (options.mode === 'all_pages') {
    groups = Array.from({ length: total }, (_, i) => [i]);
  } else if (options.mode === 'every_n') {
    const step = Math.max(1, Math.min(total, Math.floor(options.everyN ?? 1)));
    for (let i = 0; i < total; i += step) {
      const grp: number[] = [];
      for (let j = i; j < Math.min(total, i + step); j++) grp.push(j);
      groups.push(grp);
    }
  } else {
    groups = parsePageRanges(options.ranges || `1-${total}`, total);
  }

  // If only 1 resulting group, return PDF directly cleanly; otherwise bundle ZIP
  if (groups.length === 1) {
    const outDoc = await PDFDocument.create();
    const pages = await outDoc.copyPages(src, groups[0]);
    for (const p of pages) outDoc.addPage(p);
    const bytes = new Uint8Array(await outDoc.save());
    return {
      bytes,
      filename: `${stripExt(input.name)}-part-1.pdf`,
      mimeType: 'application/pdf',
      summary: `Extracted 1 PDF segment (${pages.length} pages).`,
      pageCount: pages.length,
      originalBytes: input.bytes.byteLength,
      canChainToPdf: true,
    };
  }

  const zip = new JSZip();
  const baseName = stripExt(input.name);
  for (let i = 0; i < groups.length; i++) {
    onProgress?.(Math.round(((i + 0.5) / groups.length) * 85), `Creating split part ${i + 1} of ${groups.length}…`);
    const partDoc = await PDFDocument.create();
    const pages = await partDoc.copyPages(src, groups[i]);
    for (const p of pages) partDoc.addPage(p);
    const partBytes = await partDoc.save();
    zip.file(`${baseName}-part-${String(i + 1).padStart(2, '0')}.pdf`, partBytes);
  }

  onProgress?.(94, 'Compressing ZIP archive…');
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return {
    bytes,
    filename: `${baseName}-split.zip`,
    mimeType: 'application/zip',
    summary: `Split ${total} pages into ${groups.length} PDF files inside ${baseName}-split.zip.`,
    pageCount: total,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: false,
  };
}

export async function removePages(
  input: { name: string; bytes: Uint8Array },
  pagesSpecOrIndices: string | number[],
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument } = await loadPdfLib();
  const src = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const removeSet = Array.isArray(pagesSpecOrIndices)
    ? new Set(pagesSpecOrIndices.filter((n) => Number.isInteger(n) && n >= 0 && n < total))
    : parsePageNumberSet(pagesSpecOrIndices, total);

  if (removeSet.size === 0) throw new Error('Select at least one page to remove.');
  const keep = src.getPageIndices().filter((idx) => !removeSet.has(idx));
  if (keep.length === 0) throw new Error('Cannot remove every page — at least 1 page must remain.');

  onProgress?.(60, `Keeping ${keep.length} of ${total} pages…`);
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, keep);
  for (const p of copied) outDoc.addPage(p);
  const bytes = new Uint8Array(await outDoc.save());

  return {
    bytes,
    filename: `${stripExt(input.name)}-trimmed.pdf`,
    mimeType: 'application/pdf',
    summary: `Removed ${removeSet.size} page(s); ${keep.length} page(s) saved.`,
    pageCount: keep.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function extractPages(
  input: { name: string; bytes: Uint8Array },
  pagesSpecOrIndices: string | number[],
  separateFiles = false,
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument } = await loadPdfLib();
  const src = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const picked = Array.isArray(pagesSpecOrIndices)
    ? [...new Set(pagesSpecOrIndices.filter((n) => Number.isInteger(n) && n >= 0 && n < total))].sort((a, b) => a - b)
    : Array.from(parsePageNumberSet(pagesSpecOrIndices, total)).sort((a, b) => a - b);

  if (!picked.length) throw new Error('Select at least one page to extract.');

  if (separateFiles && picked.length > 1) {
    const JSZip = await loadJsZip();
    const zip = new JSZip();
    const baseName = stripExt(input.name);
    for (let i = 0; i < picked.length; i++) {
      onProgress?.(Math.round(((i + 0.5) / picked.length) * 85), `Extracting page ${picked[i] + 1}…`);
      const part = await PDFDocument.create();
      const [page] = await part.copyPages(src, [picked[i]]);
      part.addPage(page);
      zip.file(`${baseName}-page-${picked[i] + 1}.pdf`, await part.save());
    }
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    return {
      bytes,
      filename: `${baseName}-extracted.zip`,
      mimeType: 'application/zip',
      summary: `Extracted ${picked.length} pages into individual PDFs (ZIP archive).`,
      pageCount: picked.length,
      originalBytes: input.bytes.byteLength,
      canChainToPdf: false,
    };
  }

  onProgress?.(65, `Extracting ${picked.length} page(s)…`);
  const outDoc = await PDFDocument.create();
  const copied = await outDoc.copyPages(src, picked);
  for (const p of copied) outDoc.addPage(p);
  const bytes = new Uint8Array(await outDoc.save());

  return {
    bytes,
    filename: `${stripExt(input.name)}-extracted.pdf`,
    mimeType: 'application/pdf',
    summary: `Extracted ${picked.length} selected page(s) into a clean PDF.`,
    pageCount: picked.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export interface OrganizePageInstruction {
  /** 0-based source page index, or -1 to insert a blank A4 sheet */
  sourceIndex: number;
  rotateDelta?: 0 | 90 | 180 | 270;
}

export async function organizePdf(
  input: { name: string; bytes: Uint8Array },
  plan: OrganizePageInstruction[],
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (!plan.length) throw new Error('At least one page must remain in the organized PDF.');
  const { PDFDocument, degrees } = await loadPdfLib();
  const src = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const outDoc = await PDFDocument.create();

  for (let i = 0; i < plan.length; i++) {
    onProgress?.(Math.round(((i + 0.4) / plan.length) * 85), `Assembling page ${i + 1} of ${plan.length}…`);
    const step = plan[i];
    if (step.sourceIndex === -1) {
      outDoc.addPage([595.28, 841.89]);
      continue;
    }
    if (step.sourceIndex < 0 || step.sourceIndex >= total) {
      throw new Error(`Invalid source page index ${step.sourceIndex + 1}.`);
    }
    const [copied] = await outDoc.copyPages(src, [step.sourceIndex]);
    if (step.rotateDelta) {
      const current = copied.getRotation().angle ?? 0;
      copied.setRotation(degrees((current + step.rotateDelta) % 360));
    }
    outDoc.addPage(copied);
  }

  onProgress?.(94, 'Finalizing organized document…');
  const bytes = new Uint8Array(await outDoc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-organized.pdf`,
    mimeType: 'application/pdf',
    summary: `Saved organized PDF with ${outDoc.getPageCount()} pages.`,
    pageCount: outDoc.getPageCount(),
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function imagesToPdf(
  images: Array<{ name: string; bytes: Uint8Array; mimeType?: string }>,
  options: {
    pageSize?: 'a4' | 'letter' | 'fit';
    orientation?: 'portrait' | 'landscape';
    marginPt?: number;
  } = {},
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (!images.length) throw new Error('Add at least one JPG, PNG, or WebP image.');
  const { PDFDocument } = await loadPdfLib();
  const outDoc = await PDFDocument.create();
  const margin = Math.max(0, options.marginPt ?? 24);
  const pageSize = options.pageSize ?? 'a4';
  const orientation = options.orientation ?? 'portrait';
  let originalBytes = 0;

  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    originalBytes += img.bytes.byteLength;
    onProgress?.(Math.round(((i + 0.4) / images.length) * 85), `Embedding ${img.name}…`);

    let embedded;
    const isPng = img.bytes[0] === 0x89 && img.bytes[1] === 0x50;
    const isJpeg = img.bytes[0] === 0xff && img.bytes[1] === 0xd8;
    if (isPng) {
      embedded = await outDoc.embedPng(img.bytes);
    } else if (isJpeg) {
      embedded = await outDoc.embedJpg(img.bytes);
    } else {
      // Transcode WebP / other browser-decodable formats via offscreen canvas to JPEG cleanly
      if (typeof document === 'undefined') {
        throw new Error(`Image "${img.name}" is neither PNG nor JPEG.`);
      }
      const blob = new Blob([new Uint8Array(img.bytes)], { type: img.mimeType || 'image/webp' });
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const jpgBlob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encode failed.'))), 'image/jpeg', 0.92),
      );
      embedded = await outDoc.embedJpg(new Uint8Array(await jpgBlob.arrayBuffer()));
    }

    const baseDims =
      pageSize === 'letter'
        ? orientation === 'landscape'
          ? [792, 612]
          : [612, 792]
        : pageSize === 'a4'
          ? orientation === 'landscape'
            ? [841.89, 595.28]
            : [595.28, 841.89]
          : [embedded.width + margin * 2, embedded.height + margin * 2];

    const page = outDoc.addPage([baseDims[0], baseDims[1]]);
    const maxW = Math.max(20, page.getWidth() - margin * 2);
    const maxH = Math.max(20, page.getHeight() - margin * 2);
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    page.drawImage(embedded, {
      x: (page.getWidth() - drawW) / 2,
      y: (page.getHeight() - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  onProgress?.(94, 'Saving PDF…');
  const bytes = new Uint8Array(await outDoc.save());
  return {
    bytes,
    filename: `${stripExt(images[0].name)}-converted.pdf`,
    mimeType: 'application/pdf',
    summary: `Converted ${images.length} image(s) into a ${outDoc.getPageCount()}-page PDF.`,
    pageCount: outDoc.getPageCount(),
    originalBytes,
    canChainToPdf: true,
  };
}
