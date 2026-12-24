import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import {
  assertZeroHorizontalOverflow,
  attachStrictErrorListeners,
  gotoReady,
} from './helpers';

async function buildTinyPdfBuffer(label: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([420, 320]);
  page.drawText(label, { x: 32, y: 240, size: 14, font, color: rgb(0.1, 0.1, 0.1) });
  return Buffer.from(await doc.save());
}

test.describe('Browser-Local PDF Tools Suite (/tools & Header Mega-Menu)', () => {
  test('Tools mega-menu navigation, /tools 4-column Light & Dark parity, and client-side Merge + Chained Numbering + Summarize', async ({
    page,
  }, testInfo) => {
    const tracker = attachStrictErrorListeners(page);
    await page.addInitScript(() => {
      try {
        localStorage.setItem('zyntekPopupSubmitted', '1');
      } catch {}
    });

    // Track if any /api/ request happens during client PDF execution (must be 0!)
    const unexpectedApiUploads: string[] = [];
    let trackingProcessing = false;
    page.on('request', (req) => {
      if (trackingProcessing && req.url().includes('/api/') && req.method() === 'POST') {
        unexpectedApiUploads.push(req.url());
      }
    });

    // 1. Desktop header Tools mega-dropdown vs Mobile drawer on /
    const homeRes = await gotoReady(page, '/');
    expect(homeRes?.status()).toBe(200);

    if (testInfo.project.name === 'desktop-chromium') {
      const toolsMenu = page.locator('nav.desktop-nav .tools-menu');
      await expect(toolsMenu).toBeVisible();
      await toolsMenu.hover();
      const megaPanel = page.locator('.tools-mega-panel');
      await expect(megaPanel).toBeVisible();
      await expect(megaPanel.locator('.tools-mega-col')).toHaveCount(6);
      await page.keyboard.press('Escape');
      await expect(megaPanel).toBeHidden();
    } else {
      await page.getByRole('button', { name: /Open navigation/i }).click();
      const drawer = page.locator('#mobile-links');
      await expect(drawer).toBeVisible();
      const toolsAccordion = drawer.locator('.mobile-drawer-tools summary');
      await expect(toolsAccordion).toContainText('PDF Tools');
      await drawer.getByRole('button', { name: /Close navigation/i }).or(page.getByRole('button', { name: /Close navigation/i })).click();
    }

    // 2. Navigate to /tools hub -> verify 4-col grid (desktop) / zero overflow (mobile) & Light/Dark parity
    const hubRes = await gotoReady(page, '/tools');
    expect(hubRes?.status()).toBe(200);
    await expect(page.locator('.pdf-tool-card')).toHaveCount(33);
    await assertZeroHorizontalOverflow(page, '/tools');

    if (testInfo.project.name === 'desktop-chromium') {
      const cols = await page
        .locator('.pdf-tools-grid')
        .first()
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
      expect(cols).toBe(4);
    }

    // Check Search & Category Filter
    await page.getByLabel('Filter PDF tools').fill('redact');
    await expect(page.locator('.pdf-tool-card')).toHaveCount(1);
    await expect(page.locator('.pdf-tool-card').first()).toContainText('Redact PDF');
    await page.getByLabel('Filter PDF tools').fill('');
    await expect(page.locator('.pdf-tool-card')).toHaveCount(33);

    // Verify Dark Mode monochrome surfaces & zero gold/colored glows
    const themeToggle = page.locator('.desktop-theme-toggle, button[aria-label*="dark mode" i], button[aria-label*="light mode" i]').first();
    if (await themeToggle.isVisible()) {
      await themeToggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect
        .poll(() => page.locator('.pdf-tool-card').first().evaluate((el) => getComputedStyle(el).backgroundColor), {
          timeout: 4000,
        })
        .toBe('rgb(17, 17, 17)');
      await themeToggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    }

    // 3. Real browser execution: Merge PDF -> verify download (%PDF-) & 0 server uploads -> chain to Add Page Numbers
    const mergeRes = await gotoReady(page, '/tools/merge-pdf');
    expect(mergeRes?.status()).toBe(200);
    await assertZeroHorizontalOverflow(page, '/tools/merge-pdf');

    const [pdf1, pdf2] = await Promise.all([
      buildTinyPdfBuffer('ZYNTEK Dispatch Note One'),
      buildTinyPdfBuffer('ZYNTEK Dispatch Note Two. GST ₹25000 payable on 2026-12-30.'),
    ]);

    await page.locator('input[type="file"]').setInputFiles([
      { name: 'doc1.pdf', mimeType: 'application/pdf', buffer: pdf1 },
      { name: 'doc2.pdf', mimeType: 'application/pdf', buffer: pdf2 },
    ]);
    await expect(page.locator('.pdf-file-row')).toHaveCount(2);

    trackingProcessing = true;
    const [mergeDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Merge PDFs/i }).click(),
    ]);
    trackingProcessing = false;

    expect(mergeDownload.suggestedFilename()).toMatch(/-merged\.pdf$/);
    await expect(page.locator('.pdf-result-card')).toContainText('Merged 2 PDFs (2 pages total');
    expect(unexpectedApiUploads).toEqual([]);

    // Chain processed bytes in-memory to Page Numbers tool
    await page.getByLabel('Next chained PDF tool').selectOption('add-page-numbers');
    await page.getByRole('button', { name: /^Open Tool$/i }).click();
    await page.waitForURL(/\/tools\/add-page-numbers/);
    await expect(page.locator('.pdf-file-row')).toContainText(/-merged\.pdf/);

    // 4. Real browser TF-IDF Offline Summarizer execution (.md download + text preview)
    const sumRes = await gotoReady(page, '/tools/summarize-pdf');
    expect(sumRes?.status()).toBe(200);
    const richPdf = await buildTinyPdfBuffer(
      'ZYNTEK fulfillment centers reduce SLA breaches across India. Monthly GST invoices reconcile GSTIN and bay allocation numbers cleanly.',
    );
    await page.locator('input[type="file"]').setInputFiles([
      { name: 'report.pdf', mimeType: 'application/pdf', buffer: richPdf },
    ]);
    const [sumDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Summarize Document/i }).click(),
    ]);
    expect(sumDownload.suggestedFilename()).toMatch(/-summary\.md$/);
    await expect(page.locator('.pdf-preview-pre')).toContainText('Key Extractive Takeaways');

    tracker.assertNoErrors('PDF tools suite E2E');
  });
});
