import {
  loadJsZip,
  loadPdfLib,
  stripExt,
  type PdfToolResult,
  type ProgressReporter,
} from './runtime';

interface LayoutBlock {
  kind: 'h1' | 'h2' | 'h3' | 'p' | 'li' | 'hr' | 'table-row';
  text: string;
  cells?: string[];
}

const cleanPdfAscii = (input: string): string =>
  input
    .normalize('NFKD')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u20B9/g, 'INR ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function wrapTextLines(
  text: string,
  maxWidth: number,
  measure: (sample: string) => number,
): string[] {
  const words = cleanPdfAscii(text).split(' ').filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (measure(word) <= maxWidth) {
        current = word;
      } else {
        // Hard-break overly long single token
        let slice = '';
        for (const ch of word) {
          if (measure(slice + ch) > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderLayoutBlocksToPdf(
  blocks: LayoutBlock[],
  title: string,
  options: { landscape?: boolean; fontSize?: number } = {},
  onProgress?: ProgressReporter,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle(cleanPdfAscii(title) || 'ZYNTEK Document');
  doc.setCreator('ZYNTEK PDF Suite');

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageSize: [number, number] = options.landscape ? [841.89, 595.28] : [595.28, 841.89];
  const margin = 44;
  let page = doc.addPage(pageSize);
  let y = page.getHeight() - margin;
  const maxWidth = page.getWidth() - margin * 2;
  const baseSize = Math.max(9, Math.min(14, options.fontSize ?? 10.5));

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = doc.addPage(pageSize);
      y = page.getHeight() - margin;
    }
  };

  for (let i = 0; i < blocks.length; i++) {
    if (i % 12 === 0) {
      onProgress?.(35 + Math.round(((i + 1) / Math.max(1, blocks.length)) * 55), 'Paginating PDF layout…');
    }
    const block = blocks[i];

    if (block.kind === 'hr') {
      ensureSpace(16);
      page.drawLine({
        start: { x: margin, y },
        end: { x: page.getWidth() - margin, y },
        thickness: 0.75,
        color: rgb(0.78, 0.78, 0.78),
      });
      y -= 14;
      continue;
    }

    if (block.kind === 'table-row' && block.cells?.length) {
      const colCount = Math.min(10, block.cells.length);
      const colW = maxWidth / colCount;
      const cellSize = Math.max(7.5, baseSize - 1.5);
      const rowH = Math.max(18, cellSize + 8);
      ensureSpace(rowH + 4);
      for (let c = 0; c < colCount; c++) {
        const cx = margin + c * colW;
        page.drawRectangle({
          x: cx,
          y: y - rowH,
          width: colW,
          height: rowH,
          borderColor: rgb(0.82, 0.82, 0.82),
          borderWidth: 0.6,
        });
        const cellText = cleanPdfAscii(block.cells[c] ?? '').slice(0, Math.max(8, Math.floor(colW / (cellSize * 0.52))));
        page.drawText(cellText, {
          x: cx + 4,
          y: y - cellSize - 4,
          size: cellSize,
          font: regular,
          color: rgb(0.14, 0.14, 0.14),
        });
      }
      y -= rowH;
      continue;
    }

    const isHeading = block.kind === 'h1' || block.kind === 'h2' || block.kind === 'h3';
    const font = isHeading ? bold : regular;
    const size =
      block.kind === 'h1'
        ? baseSize + 7
        : block.kind === 'h2'
          ? baseSize + 4
          : block.kind === 'h3'
            ? baseSize + 1.5
            : baseSize;
    const lineHeight = size * 1.4;
    const indent = block.kind === 'li' ? 14 : 0;
    const rawText = block.kind === 'li' ? `• ${block.text}` : block.text;
    const lines = wrapTextLines(rawText, maxWidth - indent, (s) => font.widthOfTextAtSize(s, size));

    if (isHeading) y -= 4;
    for (const line of lines) {
      ensureSpace(lineHeight);
      page.drawText(line, {
        x: margin + indent,
        y: y - size,
        size,
        font,
        color: isHeading ? rgb(0.08, 0.08, 0.08) : rgb(0.18, 0.18, 0.18),
      });
      y -= lineHeight;
    }
    y -= isHeading ? 6 : 4;
  }

  return {
    bytes: new Uint8Array(await doc.save({ useObjectStreams: true })),
    pageCount: doc.getPageCount(),
  };
}

/**
 * Parses safe sanitized HTML into structured typography/table blocks with zero XSS script execution or external fetches.
 */
export function parseSafeHtmlToBlocks(html: string): LayoutBlock[] {
  const blocks: LayoutBlock[] = [];

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const dangerous = doc.querySelectorAll('script, style, iframe, object, embed, link, meta');
    for (const node of dangerous) node.remove();

    const walk = (root: Element) => {
      for (const child of Array.from(root.children)) {
        const tag = child.tagName.toLowerCase();
        if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
          const text = child.textContent?.trim() ?? '';
          if (text) blocks.push({ kind: tag, text });
        } else if (tag === 'hr') {
          blocks.push({ kind: 'hr', text: '' });
        } else if (tag === 'ul' || tag === 'ol') {
          for (const li of Array.from(child.querySelectorAll(':scope > li'))) {
            const text = li.textContent?.trim() ?? '';
            if (text) blocks.push({ kind: 'li', text });
          }
        } else if (tag === 'tr') {
          const cells = Array.from(child.querySelectorAll('th, td')).map((c) => c.textContent?.trim() ?? '');
          if (cells.length) blocks.push({ kind: 'table-row', text: cells.join(' | '), cells });
        } else if (tag === 'table') {
          for (const tr of Array.from(child.querySelectorAll('tr'))) {
            const cells = Array.from(tr.querySelectorAll('th, td')).map((c) => c.textContent?.trim() ?? '');
            if (cells.length) blocks.push({ kind: 'table-row', text: cells.join(' | '), cells });
          }
        } else if (tag === 'p' || tag === 'blockquote' || tag === 'pre') {
          const text = child.textContent?.trim() ?? '';
          if (text) blocks.push({ kind: 'p', text });
        } else if (child.children.length > 0) {
          walk(child);
        } else {
          const text = child.textContent?.trim() ?? '';
          if (text) blocks.push({ kind: 'p', text });
        }
      }
    };
    if (doc.body) walk(doc.body);
    if (!blocks.length && doc.body?.textContent?.trim()) {
      blocks.push({ kind: 'p', text: doc.body.textContent.trim() });
    }
    return blocks;
  }

  // Headless Node sanitizer fallback (used by unit tests cleanly without DOMParser)
  const stripped = html
    .replace(/<(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(h[1-3]|p|div|li|tr|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  for (const line of stripped.split('\n').map((l) => l.trim()).filter(Boolean)) {
    blocks.push({ kind: 'p', text: line });
  }
  return blocks;
}

export async function wordToPdf(
  input: { name: string; bytes: Uint8Array },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  onProgress?.(18, 'Parsing Word (.docx) document in browser…');
  const mammothMod = await import('mammoth');
  const converter = typeof mammothMod.convertToHtml === 'function' ? mammothMod : mammothMod.default;
  const copyBuffer = new Uint8Array(input.bytes).buffer;
  const { value: html } = await converter.convertToHtml!(
    typeof window === 'undefined' ? { buffer: input.bytes } : { arrayBuffer: copyBuffer },
  );

  const blocks = parseSafeHtmlToBlocks(html);
  if (!blocks.length) throw new Error('Could not find readable text content in this .docx file.');

  const { bytes, pageCount } = await renderLayoutBlocksToPdf(blocks, stripExt(input.name), {}, onProgress);
  return {
    bytes,
    filename: `${stripExt(input.name)}.pdf`,
    mimeType: 'application/pdf',
    summary: `Converted Word document into ${pageCount} paginated PDF page(s).`,
    pageCount,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function htmlToPdf(
  options: { name?: string; htmlText?: string; fileBytes?: Uint8Array; landscape?: boolean },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const sourceHtml =
    options.fileBytes?.byteLength
      ? new TextDecoder().decode(options.fileBytes)
      : (options.htmlText ?? '').trim();
  if (!sourceHtml) throw new Error('Paste HTML markup or upload an .html file first.');

  onProgress?.(25, 'Sanitizing & paginating HTML markup…');
  const blocks = parseSafeHtmlToBlocks(sourceHtml);
  if (!blocks.length) throw new Error('HTML contains no visible text or table elements.');

  const title = stripExt(options.name || 'html-document');
  const { bytes, pageCount } = await renderLayoutBlocksToPdf(
    blocks,
    title,
    { landscape: options.landscape },
    onProgress,
  );
  return {
    bytes,
    filename: `${title}.pdf`,
    mimeType: 'application/pdf',
    summary: `Converted sanitized HTML (${blocks.length} blocks) into ${pageCount} PDF page(s).`,
    pageCount,
    originalBytes: sourceHtml.length,
    canChainToPdf: true,
  };
}

export async function excelToPdf(
  input: { name: string; bytes: Uint8Array },
  options: { landscape?: boolean; selectedSheet?: string } = {},
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  onProgress?.(18, 'Reading Excel / CSV workbook…');
  const XLSX = await import('xlsx');
  const wb = XLSX.read(input.bytes, { type: 'array' });
  const sheetNames = options.selectedSheet && wb.SheetNames.includes(options.selectedSheet)
    ? [options.selectedSheet]
    : wb.SheetNames;

  if (!sheetNames.length) throw new Error('No worksheets found inside file.');

  const blocks: LayoutBlock[] = [];
  for (const sheetName of sheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false });
    if (!rows.length) continue;
    blocks.push({ kind: 'h2', text: `Sheet: ${sheetName}` });
    for (const row of rows.slice(0, 800)) {
      const cells = Array.isArray(row) ? row.map((v) => String(v ?? '')) : [];
      if (cells.some((c) => c.trim())) {
        blocks.push({ kind: 'table-row', text: cells.join(' | '), cells });
      }
    }
    blocks.push({ kind: 'hr', text: '' });
  }

  if (!blocks.length) throw new Error('Spreadsheet contains no populated cells.');

  const { bytes, pageCount } = await renderLayoutBlocksToPdf(
    blocks,
    stripExt(input.name),
    { landscape: options.landscape ?? true, fontSize: 9.5 },
    onProgress,
  );
  return {
    bytes,
    filename: `${stripExt(input.name)}.pdf`,
    mimeType: 'application/pdf',
    summary: `Rendered ${sheetNames.length} worksheet(s) into ${pageCount} PDF page(s).`,
    pageCount,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function powerpointToPdf(
  input: { name: string; bytes: Uint8Array },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  onProgress?.(18, 'Unpacking PowerPoint (.pptx) slides…');
  const [JSZip, { PDFDocument, StandardFonts, rgb }] = await Promise.all([loadJsZip(), loadPdfLib()]);
  const zip = await JSZip.loadAsync(input.bytes);

  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(/slide(\d+)/i.exec(a)?.[1] ?? 0);
      const nb = Number(/slide(\d+)/i.exec(b)?.[1] ?? 0);
      return na - nb;
    });

  if (!slidePaths.length) {
    throw new Error('Could not find slides inside this .pptx archive. Ensure it is a valid PowerPoint (.pptx) file.');
  }

  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < slidePaths.length; i++) {
    onProgress?.(25 + Math.round(((i + 1) / slidePaths.length) * 65), `Converting slide ${i + 1} of ${slidePaths.length}…`);
    const xml = await zip.files[slidePaths[i]].async('string');

    const paragraphs: string[] = [];
    const pMatches = xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi);
    for (const pm of pMatches) {
      const texts: string[] = [];
      for (const tm of pm[1].matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)) {
        const clean = tm[1]
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .trim();
        if (clean) texts.push(clean);
      }
      const joined = texts.join(' ').trim();
      if (joined) paragraphs.push(joined);
    }

    // 16:9 widescreen PDF slide (960 x 540 pt)
    const page = doc.addPage([960, 540]);
    page.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: rgb(0.98, 0.98, 0.97) });
    page.drawText(`Slide ${i + 1}`, { x: 870, y: 20, size: 9, font: regular, color: rgb(0.55, 0.55, 0.55) });

    let y = 485;
    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const isTitle = pIdx === 0;
      const font = isTitle ? bold : regular;
      const size = isTitle ? 22 : 14;
      const lines = wrapTextLines(paragraphs[pIdx], 850, (s) => font.widthOfTextAtSize(s, size));
      for (const line of lines) {
        if (y < 45) break;
        page.drawText(line, {
          x: isTitle ? 48 : 60,
          y,
          size,
          font,
          color: isTitle ? rgb(0.1, 0.1, 0.1) : rgb(0.22, 0.22, 0.22),
        });
        y -= size * 1.45;
      }
      y -= isTitle ? 14 : 8;
    }
  }

  const bytes = new Uint8Array(await doc.save({ useObjectStreams: true }));
  return {
    bytes,
    filename: `${stripExt(input.name)}.pdf`,
    mimeType: 'application/pdf',
    summary: `Converted ${slidePaths.length} PowerPoint slide(s) into a 16:9 widescreen PDF deck.`,
    pageCount: slidePaths.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}
