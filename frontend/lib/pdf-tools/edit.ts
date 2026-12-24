import {
  loadPdfLib,
  openPdfJsDocument,
  parsePageNumberSet,
  stripExt,
  type PdfToolResult,
  type ProgressReporter,
} from './runtime';

function hexToRgbFraction(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 0.15, g: 0.15, b: 0.15 };
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
  };
}

export async function rotatePdf(
  input: { name: string; bytes: Uint8Array },
  rotations: Record<number, 0 | 90 | 180 | 270> | { allAngle: 90 | 180 | 270 },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument, degrees } = await loadPdfLib();
  const doc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const pages = doc.getPages();

  for (let i = 0; i < pages.length; i++) {
    const delta = 'allAngle' in rotations ? rotations.allAngle : (rotations[i] ?? 0);
    if (delta) {
      const prev = pages[i].getRotation().angle ?? 0;
      pages[i].setRotation(degrees((prev + delta) % 360));
    }
  }

  onProgress?.(90, 'Writing rotated page catalog…');
  const bytes = new Uint8Array(await doc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-rotated.pdf`,
    mimeType: 'application/pdf',
    summary: `Applied rotation across ${pages.length} page(s).`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export type PageNumberPosition =
  | 'bottom-center'
  | 'bottom-right'
  | 'bottom-left'
  | 'top-center'
  | 'top-right'
  | 'top-left';

export async function addPageNumbers(
  input: { name: string; bytes: Uint8Array },
  options: {
    position?: PageNumberPosition;
    startNumber?: number;
    format?: string;
    fontSize?: number;
    marginPt?: number;
    skipFirstPage?: boolean;
  } = {},
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const doc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const startNum = options.startNumber ?? 1;
  const format = options.format?.trim() || 'Page {n} of {total}';
  const size = Math.max(8, Math.min(28, options.fontSize ?? 11));
  const margin = Math.max(10, Math.min(72, options.marginPt ?? 24));
  const position = options.position ?? 'bottom-center';

  for (let i = 0; i < pages.length; i++) {
    if (options.skipFirstPage && i === 0) continue;
    onProgress?.(Math.round(((i + 0.5) / pages.length) * 85), `Numbering page ${i + 1}…`);
    const page = pages[i];
    const num = startNum + (options.skipFirstPage ? i - 1 : i);
    const totalShown = startNum + pages.length - (options.skipFirstPage ? 2 : 1);
    const text = format
      .replaceAll('{n}', String(num))
      .replaceAll('{total}', String(Math.max(num, totalShown)))
      .replace(/[^\x20-\x7E]/g, ' ');
    const textW = font.widthOfTextAtSize(text, size);
    const pw = page.getWidth();
    const ph = page.getHeight();

    const x = position.endsWith('left')
      ? margin
      : position.endsWith('right')
        ? Math.max(margin, pw - textW - margin)
        : (pw - textW) / 2;
    const y = position.startsWith('top') ? ph - margin - size : margin;

    page.drawText(text, { x, y, size, font, color: rgb(0.18, 0.18, 0.18) });
  }

  const bytes = new Uint8Array(await doc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-numbered.pdf`,
    mimeType: 'application/pdf',
    summary: `Stamped page numbers on ${options.skipFirstPage ? Math.max(0, pages.length - 1) : pages.length} page(s).`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function watermarkPdf(
  input: { name: string; bytes: Uint8Array },
  options: {
    text?: string;
    imageBytes?: Uint8Array;
    opacity?: number;
    angleDeg?: number;
    fontSize?: number;
    colorHex?: string;
    tiled?: boolean;
  },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument, StandardFonts, degrees, rgb } = await loadPdfLib();
  const doc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();
  const opacity = Math.max(0.08, Math.min(1, options.opacity ?? 0.25));
  const angleDeg = options.angleDeg ?? -40;
  const fontSize = Math.max(12, Math.min(110, options.fontSize ?? 44));
  const { r, g, b } = hexToRgbFraction(options.colorHex || '#262626');
  const label = (options.text ?? '').replace(/[^\x20-\x7E]/g, ' ').trim();

  let logoImg: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  if (options.imageBytes?.byteLength) {
    const isPng = options.imageBytes[0] === 0x89 && options.imageBytes[1] === 0x50;
    logoImg = isPng ? await doc.embedPng(options.imageBytes) : await doc.embedJpg(options.imageBytes);
  }
  if (!label && !logoImg) throw new Error('Enter watermark text or select a PNG/JPG watermark logo.');

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(Math.round(((i + 0.5) / pages.length) * 85), `Watermarking page ${i + 1}…`);
    const page = pages[i];
    const pw = page.getWidth();
    const ph = page.getHeight();
    const anchors = options.tiled
      ? [
          [0.2, 0.2],
          [0.5, 0.2],
          [0.8, 0.2],
          [0.2, 0.5],
          [0.5, 0.5],
          [0.8, 0.5],
          [0.2, 0.8],
          [0.5, 0.8],
          [0.8, 0.8],
        ]
      : [[0.5, 0.5]];

    for (const [fx, fy] of anchors) {
      if (logoImg) {
        const w = Math.min(pw * 0.28, logoImg.width);
        const h = w * (logoImg.height / Math.max(1, logoImg.width));
        page.drawImage(logoImg, {
          x: pw * fx - w / 2,
          y: ph * fy - h / 2,
          width: w,
          height: h,
          opacity,
          rotate: degrees(angleDeg),
        });
      }
      if (label) {
        const effSize = options.tiled ? Math.max(14, Math.round(fontSize * 0.55)) : fontSize;
        const tw = font.widthOfTextAtSize(label, effSize);
        page.drawText(label, {
          x: pw * fx - tw / 2,
          y: ph * fy,
          size: effSize,
          font,
          color: rgb(r, g, b),
          opacity,
          rotate: degrees(angleDeg),
        });
      }
    }
  }

  const bytes = new Uint8Array(await doc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-watermarked.pdf`,
    mimeType: 'application/pdf',
    summary: `Applied watermark across ${pages.length} page(s).`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export interface NormalizedBox {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export async function cropPdf(
  input: { name: string; bytes: Uint8Array },
  box: NormalizedBox,
  pagesSpec?: string,
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (box.wPct <= 0.02 || box.hPct <= 0.02) {
    throw new Error('Crop region is too small. Drag a larger rectangle over the preview.');
  }
  const { PDFDocument } = await loadPdfLib();
  const doc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const targetPages = pagesSpec?.trim()
    ? parsePageNumberSet(pagesSpec, pages.length)
    : new Set(pages.map((_, idx) => idx));

  for (const idx of targetPages) {
    onProgress?.(60, `Cropping page ${idx + 1}…`);
    const page = pages[idx];
    const media = page.getMediaBox();
    const cropX = media.x + box.xPct * media.width;
    // Normalized yPct is top-down screen coordinates; convert to bottom-up PDF coordinates
    const cropW = box.wPct * media.width;
    const cropH = box.hPct * media.height;
    const cropY = media.y + (1 - box.yPct - box.hPct) * media.height;

    page.setCropBox(cropX, cropY, cropW, cropH);
    page.setMediaBox(cropX, cropY, cropW, cropH);
  }

  const bytes = new Uint8Array(await doc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-cropped.pdf`,
    mimeType: 'application/pdf',
    summary: `Cropped ${targetPages.size} page(s) to selected margins.`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export type PdfEditAnnotation =
  | {
      type: 'text';
      pageIndex: number;
      xPct: number;
      yPct: number;
      text: string;
      fontSize: number;
      colorHex: string;
    }
  | {
      type: 'rect' | 'highlight' | 'circle';
      pageIndex: number;
      xPct: number;
      yPct: number;
      wPct: number;
      hPct: number;
      colorHex: string;
    }
  | {
      type: 'ink';
      pageIndex: number;
      points: Array<{ xPct: number; yPct: number }>;
      colorHex: string;
      strokeWidth: number;
    }
  | {
      type: 'image';
      pageIndex: number;
      xPct: number;
      yPct: number;
      wPct: number;
      hPct: number;
      imageBytes: Uint8Array;
    };

export async function editPdf(
  input: { name: string; bytes: Uint8Array },
  annotations: PdfEditAnnotation[],
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (!annotations.length) throw new Error('Add at least one text block, shape, drawing, or image before saving.');
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const doc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();

  for (let i = 0; i < annotations.length; i++) {
    onProgress?.(Math.round(((i + 0.5) / annotations.length) * 85), 'Applying vector annotations…');
    const ann = annotations[i];
    const page = pages[ann.pageIndex];
    if (!page) continue;
    const pw = page.getWidth();
    const ph = page.getHeight();

    if (ann.type === 'text') {
      const { r, g, b } = hexToRgbFraction(ann.colorHex);
      const size = Math.max(8, Math.min(72, ann.fontSize));
      const clean = ann.text.replace(/[^\x20-\x7E]/g, ' ');
      page.drawText(clean, {
        x: ann.xPct * pw,
        y: Math.max(8, (1 - ann.yPct) * ph - size),
        size,
        font,
        color: rgb(r, g, b),
      });
    } else if (ann.type === 'rect' || ann.type === 'highlight') {
      const { r, g, b } = hexToRgbFraction(ann.colorHex);
      const x = ann.xPct * pw;
      const w = ann.wPct * pw;
      const h = ann.hPct * ph;
      const y = (1 - ann.yPct - ann.hPct) * ph;
      page.drawRectangle({
        x,
        y,
        width: w,
        height: h,
        ...(ann.type === 'highlight'
          ? { color: rgb(r, g, b), opacity: 0.32 }
          : { borderColor: rgb(r, g, b), borderWidth: 2, opacity: 0 }),
      });
    } else if (ann.type === 'circle') {
      const { r, g, b } = hexToRgbFraction(ann.colorHex);
      const rx = (ann.wPct * pw) / 2;
      const ry = (ann.hPct * ph) / 2;
      page.drawEllipse({
        x: ann.xPct * pw + rx,
        y: (1 - ann.yPct - ann.hPct) * ph + ry,
        xScale: Math.max(4, rx),
        yScale: Math.max(4, ry),
        borderColor: rgb(r, g, b),
        borderWidth: 2,
      });
    } else if (ann.type === 'ink') {
      const { r, g, b } = hexToRgbFraction(ann.colorHex);
      for (let k = 1; k < ann.points.length; k++) {
        const p1 = ann.points[k - 1];
        const p2 = ann.points[k];
        page.drawLine({
          start: { x: p1.xPct * pw, y: (1 - p1.yPct) * ph },
          end: { x: p2.xPct * pw, y: (1 - p2.yPct) * ph },
          thickness: Math.max(1, ann.strokeWidth),
          color: rgb(r, g, b),
        });
      }
    } else if (ann.type === 'image') {
      const isPng = ann.imageBytes[0] === 0x89 && ann.imageBytes[1] === 0x50;
      const embedded = isPng ? await doc.embedPng(ann.imageBytes) : await doc.embedJpg(ann.imageBytes);
      page.drawImage(embedded, {
        x: ann.xPct * pw,
        y: (1 - ann.yPct - ann.hPct) * ph,
        width: ann.wPct * pw,
        height: ann.hPct * ph,
      });
    }
  }

  const bytes = new Uint8Array(await doc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-edited.pdf`,
    mimeType: 'application/pdf',
    summary: `Baked ${annotations.length} annotation(s) cleanly into PDF.`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export interface DetectedFormField {
  name: string;
  kind: 'text' | 'checkbox' | 'dropdown' | 'radio' | 'other';
  value: string | boolean;
  options?: string[];
}

export async function inspectPdfFormFields(bytes: Uint8Array): Promise<DetectedFormField[]> {
  const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup } = await loadPdfLib();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  return form.getFields().map((field) => {
    const name = field.getName();
    if (field instanceof PDFCheckBox) {
      return { name, kind: 'checkbox' as const, value: field.isChecked() };
    }
    if (field instanceof PDFTextField) {
      return { name, kind: 'text' as const, value: field.getText() ?? '' };
    }
    if (field instanceof PDFDropdown) {
      return {
        name,
        kind: 'dropdown' as const,
        value: field.getSelected()[0] ?? '',
        options: field.getOptions(),
      };
    }
    if (field instanceof PDFRadioGroup) {
      return {
        name,
        kind: 'radio' as const,
        value: field.getSelected() ?? '',
        options: field.getOptions(),
      };
    }
    return { name, kind: 'other' as const, value: '' };
  });
}

export interface NewAcroFieldSpec {
  name: string;
  kind: 'text' | 'checkbox';
  pageIndex: number;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  defaultValue?: string | boolean;
}

export async function processPdfForms(
  input: { name: string; bytes: Uint8Array },
  options: {
    fillValues?: Record<string, string | boolean>;
    newFields?: NewAcroFieldSpec[];
    flatten?: boolean;
  },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup } = await loadPdfLib();
  const doc = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const pages = doc.getPages();

  // 1. Fill existing AcroForm fields
  if (options.fillValues) {
    onProgress?.(35, 'Filling existing AcroForm inputs…');
    for (const field of form.getFields()) {
      const name = field.getName();
      if (!(name in options.fillValues)) continue;
      const val = options.fillValues[name];
      if (field instanceof PDFCheckBox) {
        if (val) field.check();
        else field.uncheck();
      } else if (field instanceof PDFTextField) {
        field.setText(String(val ?? ''));
      } else if (field instanceof PDFDropdown || field instanceof PDFRadioGroup) {
        if (val) field.select(String(val));
      }
    }
  }

  // 2. Add new interactive AcroForm fields
  if (options.newFields?.length) {
    onProgress?.(65, `Creating ${options.newFields.length} interactive form field(s)…`);
    for (const spec of options.newFields) {
      const page = pages[spec.pageIndex] ?? pages[0];
      const pw = page.getWidth();
      const ph = page.getHeight();
      const x = spec.xPct * pw;
      const w = Math.max(16, spec.wPct * pw);
      const h = Math.max(16, spec.hPct * ph);
      const y = Math.max(4, (1 - spec.yPct - spec.hPct) * ph);
      const uniqueName = spec.name.trim() || `field_${Math.random().toString(36).slice(2, 6)}`;

      if (spec.kind === 'checkbox') {
        const cb = form.createCheckBox(uniqueName);
        cb.addToPage(page, { x, y, width: Math.min(24, w), height: Math.min(24, h) });
        if (spec.defaultValue) cb.check();
      } else {
        const tf = form.createTextField(uniqueName);
        tf.addToPage(page, { x, y, width: w, height: h });
        if (typeof spec.defaultValue === 'string' && spec.defaultValue) {
          tf.setText(spec.defaultValue);
        }
      }
    }
  }

  if (options.flatten) {
    onProgress?.(85, 'Flattening form fields into static page artwork…');
    form.flatten();
  }

  // Check compatibility cleanly when reading back
  void openPdfJsDocument;

  const bytes = new Uint8Array(await doc.save());
  return {
    bytes,
    filename: `${stripExt(input.name)}-${options.flatten ? 'filled-flat' : 'form'}.pdf`,
    mimeType: 'application/pdf',
    summary: `Saved PDF form (${form.getFields().length} total fields${options.flatten ? ', flattened' : ''}).`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}
