import {
  canvasToBytes,
  closePdfJsDocument,
  extractPdfTextPages,
  loadJsZip,
  loadPdfLib,
  openPdfJsDocument,
  renderPdfPageToCanvas,
  stripExt,
  type PdfToolResult,
  type ProgressReporter,
} from './runtime';

export async function pdfToImages(
  input: { name: string; bytes: Uint8Array },
  options: { format?: 'jpeg' | 'png'; scale?: 1 | 2 | 3; quality?: number } = {},
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  if (typeof document === 'undefined') {
    throw new Error('PDF to JPG/PNG rendering requires a browser canvas.');
  }
  const format = options.format ?? 'jpeg';
  const scale = options.scale ?? 2;
  const quality = options.quality ?? 0.9;
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';
  const pdfJs = await openPdfJsDocument(input.bytes);
  const baseName = stripExt(input.name);

  try {
    const total = pdfJs.numPages;
    if (total === 1) {
      onProgress?.(55, 'Rendering page 1…');
      const canvas = await renderPdfPageToCanvas(pdfJs, 1, scale);
      const bytes = await canvasToBytes(canvas, mime, quality);
      canvas.width = 0;
      canvas.height = 0;
      return {
        bytes,
        filename: `${baseName}.${ext}`,
        mimeType: mime,
        summary: `Exported 1 PDF page as ${ext.toUpperCase()} (${scale}x resolution).`,
        pageCount: 1,
        originalBytes: input.bytes.byteLength,
        canChainToPdf: false,
      };
    }

    const JSZip = await loadJsZip();
    const zip = new JSZip();
    for (let p = 1; p <= total; p++) {
      onProgress?.(Math.round(((p - 0.3) / total) * 86), `Rendering page ${p} of ${total}…`);
      const canvas = await renderPdfPageToCanvas(pdfJs, p, scale);
      const imgBytes = await canvasToBytes(canvas, mime, quality);
      zip.file(`${baseName}-page-${String(p).padStart(2, '0')}.${ext}`, imgBytes);
      canvas.width = 0;
      canvas.height = 0;
    }

    onProgress?.(94, 'Packing image archive…');
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    return {
      bytes,
      filename: `${baseName}-images.zip`,
      mimeType: 'application/zip',
      summary: `Exported ${total} pages as ${ext.toUpperCase()} images in ${baseName}-images.zip.`,
      pageCount: total,
      originalBytes: input.bytes.byteLength,
      canChainToPdf: false,
    };
  } finally {
    await closePdfJsDocument(pdfJs);
  }
}

export async function pdfToWord(
  input: { name: string; bytes: Uint8Array },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  onProgress?.(20, 'Extracting layout & text runs from PDF…');
  const [pages, docx] = await Promise.all([extractPdfTextPages(input.bytes), import('docx')]);
  const { Document, HeadingLevel, Packer, Paragraph, PageBreak, TextRun } = docx;

  const children: Array<InstanceType<typeof Paragraph>> = [];
  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    onProgress?.(30 + Math.round(((pIdx + 1) / Math.max(1, pages.length)) * 55), `Building page ${pIdx + 1}…`);
    const page = pages[pIdx];
    const avgFont =
      page.items.length > 0
        ? page.items.reduce((sum, it) => sum + it.fontSize, 0) / page.items.length
        : 11;

    // Group items by Y baseline top-to-bottom
    const sorted = [...page.items].sort((a, b) => (Math.abs(b.y - a.y) > 3 ? b.y - a.y : a.x - b.x));
    const lines: Array<typeof sorted> = [];
    for (const item of sorted) {
      const cur = lines[lines.length - 1];
      if (!cur || Math.abs(cur[0].y - item.y) > Math.max(4, item.fontSize * 0.45)) lines.push([item]);
      else cur.push(item);
    }

    for (const line of lines) {
      line.sort((a, b) => a.x - b.x);
      const text = line.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const lineFont = Math.max(...line.map((c) => c.fontSize));
      const isHeading = lineFont >= avgFont * 1.32 && text.length <= 140;
      const isBullet = /^[•\-*]\s+/.test(text);

      children.push(
        new Paragraph({
          ...(isHeading ? { heading: lineFont >= avgFont * 1.65 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2 } : {}),
          ...(isBullet ? { bullet: { level: 0 } } : {}),
          spacing: { after: isHeading ? 160 : 100 },
          children: [
            new TextRun({
              text: isBullet ? text.replace(/^[•\-*]\s+/, '') : text,
              bold: isHeading,
            }),
          ],
        }),
      );
    }

    if (pIdx < pages.length - 1) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  if (!children.length) {
    children.push(new Paragraph({ text: '(No selectable text found — run OCR PDF first for scanned pages.)' }));
  }

  const wordDoc = new Document({
    sections: [{ properties: {}, children }],
  });
  const ab = await Packer.toArrayBuffer(wordDoc);
  const bytes = new Uint8Array(ab);

  return {
    bytes,
    filename: `${stripExt(input.name)}.docx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    summary: `Exported ${pages.length} PDF page(s) to editable Word (.docx).`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: false,
  };
}

export async function pdfToExcel(
  input: { name: string; bytes: Uint8Array },
  format: 'xlsx' | 'csv' = 'xlsx',
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  onProgress?.(25, 'Detecting PDF table rows and X-column alignment…');
  const [pages, XLSX] = await Promise.all([extractPdfTextPages(input.bytes), import('xlsx')]);

  const wb = XLSX.utils.book_new();
  const csvBlocks: string[] = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    onProgress?.(35 + Math.round(((pIdx + 1) / Math.max(1, pages.length)) * 55), `Parsing table grid on page ${pIdx + 1}…`);
    const page = pages[pIdx];
    const sorted = [...page.items].sort((a, b) => (Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x));

    // Group tokens into baseline rows
    const rowBuckets: Array<typeof sorted> = [];
    for (const item of sorted) {
      const bucket = rowBuckets[rowBuckets.length - 1];
      if (!bucket || Math.abs(bucket[0].y - item.y) > 5) rowBuckets.push([item]);
      else bucket.push(item);
    }

    // Cluster X anchors across rows into stable spreadsheet column boundaries
    const allX = page.items.map((it) => Math.round(it.x / 18) * 18).sort((a, b) => a - b);
    const colAnchors: number[] = [];
    for (const xVal of allX) {
      if (!colAnchors.length || xVal - colAnchors[colAnchors.length - 1] > 28) {
        colAnchors.push(xVal);
      }
    }

    const matrix: string[][] = rowBuckets.map((row) => {
      row.sort((a, b) => a.x - b.x);
      if (colAnchors.length <= 1) {
        return [row.map((r) => r.str).join(' ').trim()];
      }
      const cells = new Array<string>(colAnchors.length).fill('');
      for (const tok of row) {
        let bestCol = 0;
        let bestDist = Infinity;
        for (let c = 0; c < colAnchors.length; c++) {
          const dist = Math.abs(tok.x - colAnchors[c]);
          if (dist < bestDist) {
            bestDist = dist;
            bestCol = c;
          }
        }
        cells[bestCol] = cells[bestCol] ? `${cells[bestCol]} ${tok.str}`.trim() : tok.str.trim();
      }
      return cells;
    });

    const ws = XLSX.utils.aoa_to_sheet(matrix.length ? matrix : [['']]);
    XLSX.utils.book_append_sheet(wb, ws, `Page_${pIdx + 1}`);
    if (format === 'csv') csvBlocks.push(XLSX.utils.sheet_to_csv(ws));
  }

  if (format === 'csv') {
    const csvText = csvBlocks.join('\n');
    const bytes = new TextEncoder().encode(csvText);
    return {
      bytes,
      filename: `${stripExt(input.name)}.csv`,
      mimeType: 'text/csv',
      summary: `Extracted structured table rows across ${pages.length} page(s) to CSV.`,
      previewText: csvText.slice(0, 6000),
      pageCount: pages.length,
      originalBytes: input.bytes.byteLength,
      canChainToPdf: false,
    };
  }

  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  const bytes = outArray instanceof Uint8Array ? outArray : new Uint8Array(outArray);
  return {
    bytes,
    filename: `${stripExt(input.name)}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    summary: `Built ${pages.length}-sheet Excel (.xlsx) workbook from extracted table alignment.`,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: false,
  };
}

export async function pdfToPowerpoint(
  input: { name: string; bytes: Uint8Array },
  mode: 'visual' | 'editable' = 'visual',
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  const PptxGenJSMod = await import('pptxgenjs');
  const PptxGenJS = PptxGenJSMod.default;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  const canRenderVisual = mode === 'visual' && typeof document !== 'undefined';

  if (canRenderVisual) {
    const pdfJs = await openPdfJsDocument(input.bytes);
    try {
      for (let p = 1; p <= pdfJs.numPages; p++) {
        onProgress?.(20 + Math.round((p / pdfJs.numPages) * 70), `Rendering slide ${p} of ${pdfJs.numPages}…`);
        const canvas = await renderPdfPageToCanvas(pdfJs, p, 1.8);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
        const slide = pptx.addSlide();
        slide.addImage({ data: dataUrl, x: 0, y: 0, w: '100%', h: '100%' });
        canvas.width = 0;
        canvas.height = 0;
      }
    } finally {
      await closePdfJsDocument(pdfJs);
    }
  } else {
    const pages = await extractPdfTextPages(input.bytes);
    for (let i = 0; i < pages.length; i++) {
      onProgress?.(25 + Math.round(((i + 1) / Math.max(1, pages.length)) * 65), `Building slide ${i + 1}…`);
      const slide = pptx.addSlide();
      const lines = pages[i].plainText.split('\n').filter(Boolean);
      const title = lines[0] ?? `Page ${i + 1}`;
      const body = lines.slice(1).join('\n');
      slide.addText(title, { x: 0.6, y: 0.45, w: 8.8, h: 0.7, fontSize: 22, bold: true, color: '171717' });
      if (body) {
        slide.addText(body, { x: 0.6, y: 1.3, w: 8.8, h: 3.9, fontSize: 13, color: '333333', valign: 'top' });
      }
    }
  }

  const out = await pptx.write({ outputType: 'uint8array' });
  const bytes = out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
  return {
    bytes,
    filename: `${stripExt(input.name)}.pptx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    summary: `Converted PDF pages into a widescreen PowerPoint (.pptx) presentation.`,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: false,
  };
}

export async function pdfToPdfA(
  input: { name: string; bytes: Uint8Array },
  conformance: '1b' | '2b' = '1b',
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  onProgress?.(35, `Applying PDF/A-${conformance} archival normalization…`);
  const { PDFDocument, PDFName, PDFString } = await loadPdfLib();
  const src = await PDFDocument.load(input.bytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, src.getPageIndices());
  for (const p of copied) out.addPage(p);

  const nowIso = new Date().toISOString();
  out.setTitle(src.getTitle() || stripExt(input.name));
  out.setAuthor(src.getAuthor() || 'ZYNTEK PDF/A Archiver');
  out.setCreator('ZYNTEK PDF Suite');
  out.setProducer(`ZYNTEK PDF/A-${conformance}`);
  out.setCreationDate(new Date());
  out.setModificationDate(new Date());

  // Strip dynamic OpenAction & JS catalog names incompatible with archival PDF/A conformance
  const catalog = out.catalog;
  catalog.delete(PDFName.of('OpenAction'));
  catalog.delete(PDFName.of('AA'));
  const namesDict = catalog.get(PDFName.of('Names'));
  if (namesDict && 'delete' in namesDict && typeof namesDict.delete === 'function') {
    (namesDict as { delete: (n: ReturnType<typeof PDFName.of>) => void }).delete(PDFName.of('JavaScript'));
  }

  // Embed XMP PDF/A Identification stream cleanly inside document catalog
  const part = conformance === '2b' ? '2' : '1';
  const xmpXml = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <pdfaid:part>${part}</pdfaid:part>
   <pdfaid:conformance>B</pdfaid:conformance>
   <xmp:CreateDate>${nowIso}</xmp:CreateDate>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

  const xmpStream = out.context.stream(xmpXml, {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  const xmpRef = out.context.register(xmpStream);
  catalog.set(PDFName.of('Metadata'), xmpRef);

  const outputIntentDict = out.context.obj({
    Type: PDFName.of('OutputIntent'),
    S: PDFName.of('GTS_PDFA1'),
    OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'),
    RegistryName: PDFString.of('http://www.color.org'),
  });
  catalog.set(PDFName.of('OutputIntents'), out.context.obj([outputIntentDict]));

  const bytes = new Uint8Array(await out.save({ useObjectStreams: conformance === '2b' }));
  return {
    bytes,
    filename: `${stripExt(input.name)}-pdfa-${conformance}.pdf`,
    mimeType: 'application/pdf',
    summary: `Normalized ${out.getPageCount()} page(s) to PDF/A-${conformance} with XMP identification and stripped dynamic JS actions.`,
    pageCount: out.getPageCount(),
    originalBytes: input.bytes.byteLength,
    canChainToPdf: true,
  };
}

export async function pdfToMarkdown(
  input: { name: string; bytes: Uint8Array },
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  onProgress?.(25, 'Parsing typography hierarchy to Markdown…');
  const pages = await extractPdfTextPages(input.bytes);
  const mdSections: string[] = [];

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(35 + Math.round(((i + 1) / Math.max(1, pages.length)) * 55), `Formatting page ${i + 1}…`);
    const page = pages[i];
    const avgFont =
      page.items.length > 0
        ? page.items.reduce((sum, it) => sum + it.fontSize, 0) / page.items.length
        : 11;

    const sorted = [...page.items].sort((a, b) => (Math.abs(b.y - a.y) > 3 ? b.y - a.y : a.x - b.x));
    const lines: Array<typeof sorted> = [];
    for (const item of sorted) {
      const cur = lines[lines.length - 1];
      if (!cur || Math.abs(cur[0].y - item.y) > Math.max(4, item.fontSize * 0.45)) lines.push([item]);
      else cur.push(item);
    }

    const formatted: string[] = [];
    for (const line of lines) {
      line.sort((a, b) => a.x - b.x);
      const raw = line.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      const lineFont = Math.max(...line.map((c) => c.fontSize));
      if (lineFont >= avgFont * 1.6 && raw.length <= 120) formatted.push(`# ${raw}`);
      else if (lineFont >= avgFont * 1.28 && raw.length <= 140) formatted.push(`## ${raw}`);
      else if (/^[•]\s+/.test(raw)) formatted.push(raw.replace(/^[•]\s+/, '- '));
      else formatted.push(raw);
    }
    if (formatted.length) mdSections.push(formatted.join('\n\n'));
  }

  const markdown = mdSections.join('\n\n---\n\n');
  const bytes = new TextEncoder().encode(markdown);
  return {
    bytes,
    filename: `${stripExt(input.name)}.md`,
    mimeType: 'text/markdown',
    summary: `Extracted clean Markdown headings, bullets, and paragraphs across ${pages.length} page(s).`,
    previewText: markdown,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: false,
  };
}
