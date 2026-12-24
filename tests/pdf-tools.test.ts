import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import {
  PDF_TOOLS_CATALOG,
  PDF_TOOL_CATEGORIES,
  PDF_TOOL_SLUGS,
  getPdfToolBySlug,
} from '@shared/pdf-tools-catalog';
import { PUBLIC_STATIC_SITEMAP_PATHS } from '@shared/seo-helpers';
import { extractPdfTextPages } from '@frontend/lib/pdf-tools/runtime';
import {
  extractPages,
  imagesToPdf,
  mergePdfs,
  organizePdf,
  removePages,
  splitPdf,
} from '@frontend/lib/pdf-tools/organize';
import { compressPdf, repairPdf } from '@frontend/lib/pdf-tools/optimize';
import { excelToPdf, htmlToPdf, powerpointToPdf, wordToPdf } from '@frontend/lib/pdf-tools/convert-to';
import {
  pdfToExcel,
  pdfToMarkdown,
  pdfToPdfA,
  pdfToPowerpoint,
  pdfToWord,
} from '@frontend/lib/pdf-tools/convert-from';
import {
  addPageNumbers,
  cropPdf,
  editPdf,
  inspectPdfFormFields,
  processPdfForms,
  rotatePdf,
  watermarkPdf,
} from '@frontend/lib/pdf-tools/edit';
import {
  comparePdfs,
  protectPdf,
  redactPdf,
  signPdf,
  unlockPdf,
} from '@frontend/lib/pdf-tools/security';
import { summarizePdf } from '@frontend/lib/pdf-tools/summarize';
import { runPdfWorkflowPipeline } from '@frontend/lib/pdf-tools/workflow';

const PNG_1X1 = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0x60, 0x60, 0x60, 0x00,
  0x00, 0x00, 0x04, 0x00, 0x01, 0x27, 0x34, 0x27, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

// Minimal valid 1x1 JPEG bytes
const JPG_1X1 = Uint8Array.from(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64',
  ),
);

async function makeSamplePdf(pageTexts: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of pageTexts) {
    const page = doc.addPage([595, 842]);
    const lines = text.split('\n');
    let y = 760;
    for (const line of lines) {
      page.drawText(line, { x: 48, y, size: 12, font, color: rgb(0.1, 0.1, 0.1) });
      y -= 20;
    }
  }
  return new Uint8Array(await doc.save());
}

test('1. PDF catalog, sitemap routes, and synced browser workers are complete and unique', () => {
  assert.equal(PDF_TOOL_CATEGORIES.length, 6);
  assert.equal(PDF_TOOLS_CATALOG.length, 33);
  assert.equal(new Set(PDF_TOOL_SLUGS).size, 33);
  assert.ok(getPdfToolBySlug('merge-pdf'));
  assert.ok(getPdfToolBySlug('redact-pdf'));
  assert.equal(getPdfToolBySlug('nonexistent-tool'), null);

  const sitemapSet = new Set<string>(PUBLIC_STATIC_SITEMAP_PATHS);
  assert.ok(sitemapSet.has('/tools'));
  for (const slug of PDF_TOOL_SLUGS) {
    assert.ok(sitemapSet.has(`/tools/${slug}`), `Missing /tools/${slug} in PUBLIC_STATIC_SITEMAP_PATHS`);
  }

  assert.ok(existsSync(join(process.cwd(), 'public', 'pdf-workers', 'pdf.worker.min.mjs')));
  assert.ok(existsSync(join(process.cwd(), 'public', 'pdf-workers', 'tesseract-worker.min.js')));
});

test('2. Organize tools: merge, split ranges, remove, extract, reorder, and image/JPG->PDF', async () => {
  const pdfA = await makeSamplePdf(['Page One Alpha', 'Page Two Beta']);
  const pdfB = await makeSamplePdf(['Page Three Gamma']);

  const merged = await mergePdfs([
    { name: 'a.pdf', bytes: pdfA },
    { name: 'b.pdf', bytes: pdfB },
  ]);
  assert.equal(merged.pageCount, 3);
  const mergedPages = await extractPdfTextPages(merged.bytes);
  assert.match(mergedPages[0].plainText, /Alpha/);
  assert.match(mergedPages[2].plainText, /Gamma/);

  const splitZip = await splitPdf(
    { name: 'merged.pdf', bytes: merged.bytes },
    { mode: 'ranges', ranges: '1-2, 3' },
  );
  assert.equal(splitZip.mimeType, 'application/zip');
  const loadedZip = await JSZip.loadAsync(splitZip.bytes);
  const zipEntries = Object.keys(loadedZip.files).sort();
  assert.equal(zipEntries.length, 2);
  const part1 = await PDFDocument.load(await loadedZip.files[zipEntries[0]].async('uint8array'));
  assert.equal(part1.getPageCount(), 2);

  const removed = await removePages({ name: 'merged.pdf', bytes: merged.bytes }, [1]);
  assert.equal(removed.pageCount, 2);
  const remText = await extractPdfTextPages(removed.bytes);
  assert.match(remText[1].plainText, /Gamma/);

  const extracted = await extractPages({ name: 'merged.pdf', bytes: merged.bytes }, '2', false);
  assert.equal(extracted.pageCount, 1);
  assert.match((await extractPdfTextPages(extracted.bytes))[0].plainText, /Beta/);

  const organized = await organizePdf({ name: 'merged.pdf', bytes: merged.bytes }, [
    { sourceIndex: 2, rotateDelta: 90 },
    { sourceIndex: -1, rotateDelta: 0 },
    { sourceIndex: 0, rotateDelta: 0 },
  ]);
  assert.equal(organized.pageCount, 3);
  const orgDoc = await PDFDocument.load(organized.bytes);
  assert.equal(orgDoc.getPage(0).getRotation().angle, 90);

  const fromImages = await imagesToPdf([
    { name: 'photo1.jpg', bytes: JPG_1X1, mimeType: 'image/jpeg' },
    { name: 'photo2.png', bytes: PNG_1X1, mimeType: 'image/png' },
  ]);
  assert.equal(fromImages.pageCount, 2);
  assert.equal(Buffer.from(fromImages.bytes.subarray(0, 5)).toString('utf8'), '%PDF-');
});

test('3. Edit tools: rotate, page numbers, watermark, crop boxes, annotations, and AcroForm fill/create', async () => {
  const sample = await makeSamplePdf(['Invoice Page One', 'Invoice Page Two']);

  const rotated = await rotatePdf({ name: 'inv.pdf', bytes: sample }, { allAngle: 180 });
  const rotDoc = await PDFDocument.load(rotated.bytes);
  assert.equal(rotDoc.getPage(0).getRotation().angle, 180);

  const numbered = await addPageNumbers(
    { name: 'inv.pdf', bytes: sample },
    { position: 'bottom-center', startNumber: 5, format: 'Page {n}', skipFirstPage: false },
  );
  const numPages = await extractPdfTextPages(numbered.bytes);
  assert.match(numPages[0].plainText, /Page 5/);
  assert.match(numPages[1].plainText, /Page 6/);

  const watermarked = await watermarkPdf(
    { name: 'inv.pdf', bytes: sample },
    { text: 'ZYNTEK DRAFT', opacity: 0.3, tiled: true },
  );
  const wmPages = await extractPdfTextPages(watermarked.bytes);
  assert.match(wmPages[0].plainText, /ZYNTEK DRAFT/);

  const cropped = await cropPdf(
    { name: 'inv.pdf', bytes: sample },
    { xPct: 0.1, yPct: 0.1, wPct: 0.5, hPct: 0.5 },
  );
  const cropDoc = await PDFDocument.load(cropped.bytes);
  const box = cropDoc.getPage(0).getCropBox();
  assert.ok(Math.abs(box.width - 595 * 0.5) < 1);
  assert.ok(Math.abs(box.height - 842 * 0.5) < 1);

  const edited = await editPdf({ name: 'inv.pdf', bytes: sample }, [
    { type: 'text', pageIndex: 0, xPct: 0.2, yPct: 0.2, text: 'QC PASSED', fontSize: 14, colorHex: '#171717' },
    { type: 'rect', pageIndex: 0, xPct: 0.1, yPct: 0.3, wPct: 0.3, hPct: 0.1, colorHex: '#C5A059' },
  ]);
  const editedText = await extractPdfTextPages(edited.bytes);
  assert.match(editedText[0].plainText, /QC PASSED/);

  const withForm = await processPdfForms(
    { name: 'inv.pdf', bytes: sample },
    {
      newFields: [
        { name: 'gstin', kind: 'text', pageIndex: 0, xPct: 0.2, yPct: 0.4, wPct: 0.3, hPct: 0.05, defaultValue: '' },
        { name: 'approved', kind: 'checkbox', pageIndex: 0, xPct: 0.2, yPct: 0.5, wPct: 0.04, hPct: 0.04, defaultValue: false },
      ],
    },
  );
  const fields = await inspectPdfFormFields(withForm.bytes);
  assert.equal(fields.length, 2);

  const filled = await processPdfForms(
    { name: 'form.pdf', bytes: withForm.bytes },
    { fillValues: { gstin: '20ABCDE1234F1Z5', approved: true }, flatten: true },
  );
  const afterFlat = await inspectPdfFormFields(filled.bytes);
  assert.equal(afterFlat.length, 0);
});

test('4. Security, Redaction raster-burn, Compare diff, Protect/Unlock, Optimize, Conversions, Summarizer & Workflow', async () => {
  const secretPhrase = 'CONFIDENTIAL_PAN_ABCDE1234F_SECRET';
  const sensitivePdf = await makeSamplePdf([
    `Seller KYC Record.\nPAN Number: ${secretPhrase}.\nGST Tax Settlement ₹125000 payable on 2026-12-28.`,
  ]);

  // Permanent Redact PDF: secret phrase MUST NOT survive in extracted text OR raw bytes
  const redacted = await redactPdf(
    { name: 'kyc.pdf', bytes: sensitivePdf },
    [{ pageIndex: 0, xPct: 0.05, yPct: 0.08, wPct: 0.7, hPct: 0.15 }],
  );
  const postRedactPages = await extractPdfTextPages(redacted.bytes);
  assert.equal(postRedactPages[0].plainText.includes(secretPhrase), false);
  assert.equal(Buffer.from(redacted.bytes).toString('latin1').includes(secretPhrase), false);

  // Protect -> wrong password fails -> Unlock succeeds
  const locked = await protectPdf(
    { name: 'kyc.pdf', bytes: sensitivePdf },
    { userPassword: 'ZynLock#2026', allowPrint: true, allowCopy: false },
  );
  await assert.rejects(async () => unlockPdf({ name: 'locked.pdf', bytes: locked.bytes }, 'wrong-pass'));
  const unlocked = await unlockPdf({ name: 'locked.pdf', bytes: locked.bytes }, 'ZynLock#2026');
  const unlockedText = await extractPdfTextPages(unlocked.bytes);
  assert.match(unlockedText[0].plainText, /Seller KYC Record/);

  // Sign PDF
  const signed = await signPdf(
    { name: 'kyc.pdf', bytes: sensitivePdf },
    { pageIndex: 0, xPct: 0.6, yPct: 0.75, wPct: 0.25, hPct: 0.08, signaturePngBytes: PNG_1X1, signerLabel: 'ZYNTEK Ops', includeTimestamp: true },
  );
  const signedText = await extractPdfTextPages(signed.bytes);
  assert.match(signedText[0].plainText, /ZYNTEK Ops/);

  // Compress + Repair + PDF/A
  const compressed = await compressPdf({ name: 'kyc.pdf', bytes: sensitivePdf }, 'lossless');
  assert.equal(compressed.pageCount, 1);
  const repaired = await repairPdf({ name: 'kyc.pdf', bytes: sensitivePdf });
  assert.equal(repaired.pageCount, 1);
  const pdfa = await pdfToPdfA({ name: 'kyc.pdf', bytes: sensitivePdf }, '1b');
  assert.ok(Buffer.from(pdfa.bytes).toString('latin1').includes('pdfaid:part'));

  // Compare PDFs
  const revisedPdf = await makeSamplePdf(['Seller KYC Record.\nGST Tax Settlement ₹148000 payable on 2026-12-30.']);
  const diff = await comparePdfs({ name: 'old.pdf', bytes: sensitivePdf }, { name: 'new.pdf', bytes: revisedPdf });
  assert.ok(diff.diffReport[0].added >= 1 && diff.diffReport[0].removed >= 1);

  // Convert from PDF -> Markdown, Word (.docx), Excel (.xlsx), PowerPoint (.pptx)
  const md = await pdfToMarkdown({ name: 'kyc.pdf', bytes: sensitivePdf });
  assert.match(new TextDecoder().decode(md.bytes), /Seller KYC Record/);

  const docxRes = await pdfToWord({ name: 'kyc.pdf', bytes: sensitivePdf });
  assert.equal(Buffer.from(docxRes.bytes.subarray(0, 2)).toString('utf8'), 'PK');
  const backToPdfWord = await wordToPdf({ name: 'out.docx', bytes: docxRes.bytes });
  assert.ok((backToPdfWord.pageCount ?? 0) >= 1);

  const tablePdf = await makeSamplePdf(['SKU   Qty   Amount\nBOX-A   10   1990\nTAPE-B   25   4500']);
  const xlsxRes = await pdfToExcel({ name: 'inv.pdf', bytes: tablePdf }, 'xlsx');
  assert.equal(Buffer.from(xlsxRes.bytes.subarray(0, 2)).toString('utf8'), 'PK');
  const wbRead = XLSX.read(xlsxRes.bytes, { type: 'array' });
  assert.ok(wbRead.SheetNames.length >= 1);
  const backToPdfExcel = await excelToPdf({ name: 'sheet.xlsx', bytes: xlsxRes.bytes });
  assert.ok((backToPdfExcel.pageCount ?? 0) >= 1);

  const pptRes = await pdfToPowerpoint({ name: 'deck.pdf', bytes: tablePdf }, 'editable');
  assert.equal(Buffer.from(pptRes.bytes.subarray(0, 2)).toString('utf8'), 'PK');
  const backToPdfPpt = await powerpointToPdf({ name: 'deck.pptx', bytes: pptRes.bytes });
  assert.equal(backToPdfPpt.pageCount, 1);

  // HTML -> PDF with strict XSS script stripping
  const htmlOut = await htmlToPdf({
    name: 'slip',
    htmlText: '<script>alert("xss")</script><h1>Warehouse Dispatch Note</h1><p>Bay A-01 Ready</p>',
  });
  const htmlPages = await extractPdfTextPages(htmlOut.bytes);
  assert.match(htmlPages[0].plainText, /Warehouse Dispatch Note/);
  assert.equal(htmlPages[0].plainText.includes('alert("xss")'), false);

  // Offline TF-IDF Summarizer (zero API keys)
  const longPdf = await makeSamplePdf([
    'ZYNTEK operates fulfillment warehouses across Ranchi, Bengaluru, and Gurugram with instant bay holds and automated GST receipts.\nMarketplace sellers onboard onto Blinkit and Zepto dark stores using FEFO expiry alerts.\nQuarterly storage plans save 10% across pallet positions with zero hidden lock-ins.',
  ]);
  const summaryRes = await summarizePdf({ name: 'brief.pdf', bytes: longPdf }, 2);
  assert.match(summaryRes.previewText ?? '', /Key Extractive Takeaways/);

  // Multi-step Workflow Pipeline (Rotate -> Page Numbers -> Watermark -> Compress)
  const workflowRes = await runPdfWorkflowPipeline(
    [{ name: 'a.pdf', bytes: sensitivePdf }, { name: 'b.pdf', bytes: revisedPdf }],
    [
      { id: 'w1', kind: 'rotate', angle: 90 },
      { id: 'w2', kind: 'page-numbers', position: 'bottom-center', skipFirstPage: false },
      { id: 'w3', kind: 'watermark', text: 'VERIFIED PIPELINE', opacity: 0.25, tiled: false },
      { id: 'w4', kind: 'compress', preset: 'lossless' },
    ],
  );
  assert.equal(workflowRes.pageCount, 2);
  const wfText = await extractPdfTextPages(workflowRes.bytes);
  assert.match(wfText[0].plainText, /VERIFIED PIPELINE/);
});
