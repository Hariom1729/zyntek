import { extractPdfTextPages, stripExt, type PdfToolResult, type ProgressReporter } from './runtime';

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have', 'he', 'in', 'is',
  'it', 'its', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were', 'will', 'with', 'this', 'these',
  'those', 'they', 'their', 'which', 'who', 'whom', 'can', 'could', 'should', 'would', 'may', 'might',
  'must', 'shall', 'been', 'being', 'not', 'no', 'nor', 'but', 'if', 'then', 'than', 'so', 'such',
  'per', 'all', 'any', 'each', 'every', 'into', 'over', 'under', 'after', 'before', 'about', 'only',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

export interface ExtractiveSummary {
  topKeywords: string[];
  keySentences: Array<{ pageNumber: number; text: string; score: number }>;
  extractedAmounts: string[];
  extractedDates: string[];
  markdown: string;
}

/**
 * Pure TypeScript zero-API-key extractive summarizer using normalized TF-IDF + sentence position weighting.
 */
export function summarizeExtractedPages(
  pages: Array<{ pageNumber: number; text: string }>,
  title = 'Document',
  sentenceCount = 6,
): ExtractiveSummary {
  const sentences: Array<{ pageNumber: number; text: string; index: number; tokens: string[] }> = [];
  let globalIdx = 0;

  for (const page of pages) {
    const rawSentences = page.text
      .replace(/\s+/g, ' ')
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 32 && s.length <= 480);
    for (const s of rawSentences) {
      const tokens = tokenize(s);
      if (tokens.length >= 4) {
        sentences.push({ pageNumber: page.pageNumber, text: s, index: globalIdx++, tokens });
      }
    }
  }

  const df = new Map<string, number>();
  const tfGlobal = new Map<string, number>();
  for (const sent of sentences) {
    const seen = new Set<string>();
    for (const tok of sent.tokens) {
      tfGlobal.set(tok, (tfGlobal.get(tok) ?? 0) + 1);
      if (!seen.has(tok)) {
        seen.add(tok);
        df.set(tok, (df.get(tok) ?? 0) + 1);
      }
    }
  }

  const totalSents = Math.max(1, sentences.length);
  const topKeywords = [...tfGlobal.entries()]
    .map(([word, freq]) => ({
      word,
      score: freq * Math.log(1 + totalSents / (1 + (df.get(word) ?? 1))),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((entry) => entry.word);

  const scored = sentences.map((sent) => {
    const tfLocal = new Map<string, number>();
    for (const tok of sent.tokens) tfLocal.set(tok, (tfLocal.get(tok) ?? 0) + 1);

    let tfidfSum = 0;
    for (const [tok, count] of tfLocal.entries()) {
      const idf = Math.log(1 + totalSents / (1 + (df.get(tok) ?? 1)));
      tfidfSum += (1 + Math.log(count)) * idf;
    }

    const lenNorm = tfidfSum / Math.sqrt(sent.tokens.length);
    // Boost opening/closing summary clauses & sentences containing numbers/commitments
    const positionBoost = sent.index < 3 || sent.index >= totalSents - 2 ? 1.18 : 1;
    const numericBoost = /\b\d+(?:[.,]\d+)?%|\b(?:inr|rs\.?|gst|pan|sku|sla)\b|₹/i.test(sent.text) ? 1.15 : 1;
    return {
      pageNumber: sent.pageNumber,
      text: sent.text,
      index: sent.index,
      score: Number((lenNorm * positionBoost * numericBoost).toFixed(3)),
    };
  });

  const maxK = Math.max(1, Math.min(15, sentenceCount));
  const picked = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, maxK)
    .sort((a, b) => a.index - b.index);

  const fullCorpus = pages.map((p) => p.text).join('\n');
  const extractedAmounts = [
    ...new Set(fullCorpus.match(/(?:₹|INR|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?/gi) ?? []),
  ].slice(0, 12);
  const extractedDates = [
    ...new Set(
      fullCorpus.match(
        /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/gi,
      ) ?? [],
    ),
  ].slice(0, 12);

  const lines = [
    `# Offline Summary: ${title}`,
    '',
    `- **Pages Analyzed:** ${pages.length}`,
    `- **Key Topics:** ${topKeywords.join(', ') || 'General text'}`,
    ...(extractedAmounts.length ? [`- **Detected Figures:** ${extractedAmounts.join(' · ')}`] : []),
    ...(extractedDates.length ? [`- **Detected Dates:** ${extractedDates.join(' · ')}`] : []),
    '',
    '## Key Extractive Takeaways',
    '',
    ...picked.map((s) => `- **[Page ${s.pageNumber}]** ${s.text}`),
  ];

  return {
    topKeywords,
    keySentences: picked.map(({ pageNumber, text, score }) => ({ pageNumber, text, score })),
    extractedAmounts,
    extractedDates,
    markdown: lines.join('\n'),
  };
}

export async function summarizePdf(
  input: { name: string; bytes: Uint8Array },
  sentenceCount = 6,
  onProgress?: ProgressReporter,
): Promise<PdfToolResult> {
  onProgress?.(25, 'Extracting text from PDF pages…');
  const pages = await extractPdfTextPages(input.bytes);
  const nonEmpty = pages.map((p) => ({ pageNumber: p.pageNumber, text: p.plainText })).filter((p) => p.text.trim());
  if (!nonEmpty.length) {
    throw new Error('No selectable text found in this PDF. Run OCR PDF first for scanned documents.');
  }

  onProgress?.(72, 'Scoring key clauses via local TF-IDF…');
  const result = summarizeExtractedPages(nonEmpty, stripExt(input.name), sentenceCount);
  const bytes = new TextEncoder().encode(result.markdown);

  return {
    bytes,
    filename: `${stripExt(input.name)}-summary.md`,
    mimeType: 'text/markdown',
    summary: `Extracted ${result.keySentences.length} key takeaways across ${pages.length} page(s) using local TF-IDF (zero API calls).`,
    previewText: result.markdown,
    pageCount: pages.length,
    originalBytes: input.bytes.byteLength,
    canChainToPdf: false,
  };
}
