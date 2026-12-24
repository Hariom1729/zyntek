/** Strictly isomorphic catalog for ZYNTEK's 100% browser-side PDF Tools Suite. Zero DOM, Node, or heavy library imports. */

export type PdfToolCategoryId =
  | 'organize'
  | 'optimize'
  | 'convert-to'
  | 'convert-from'
  | 'edit'
  | 'security';

export interface PdfToolCategoryMeta {
  id: PdfToolCategoryId;
  label: string;
  tagline: string;
}

export interface PdfToolDefinition {
  slug: string;
  title: string;
  shortDesc: string;
  categoryId: PdfToolCategoryId;
  accept: string;
  allowMultiple: boolean;
  requiresTwoFiles?: boolean;
  supportsCamera?: boolean;
  supportsHtmlPaste?: boolean;
  supportsZeroFiles?: boolean;
  outputExt: '.pdf' | '.zip' | '.docx' | '.xlsx' | '.pptx' | '.md' | '.jpg';
  actionLabel: string;
  iconKey: string;
  keywords: string[];
  popular?: boolean;
  faqs: Array<{ question: string; answer: string }>;
}

export const PDF_TOOL_CATEGORIES: readonly PdfToolCategoryMeta[] = [
  { id: 'organize', label: 'Organize PDF', tagline: 'Merge, split, extract, delete, reorder, or capture scanned pages.' },
  { id: 'optimize', label: 'Optimize PDF', tagline: 'Compress file weight, repair broken xrefs, and run browser OCR.' },
  { id: 'convert-to', label: 'Convert to PDF', tagline: 'Turn JPG/PNG, Word, Excel, PowerPoint, and HTML into PDFs.' },
  { id: 'convert-from', label: 'Convert from PDF', tagline: 'Export PDFs into editable Word, Excel, PPTX, JPG, Markdown, or PDF/A.' },
  { id: 'edit', label: 'Edit PDF', tagline: 'Rotate, paginate, watermark, crop, annotate text/shapes, or fill forms.' },
  { id: 'security', label: 'Security & Workflows', tagline: 'Sign, permanently redact, compare, protect, unlock, chain, or summarize.' },
] as const;

export const PDF_TOOLS_CATALOG: readonly PdfToolDefinition[] = [
  // 1. Organize PDF (6)
  {
    slug: 'merge-pdf',
    title: 'Merge PDF',
    shortDesc: 'Combine multiple PDFs in the exact order you need with live page counts.',
    categoryId: 'organize',
    accept: '.pdf,application/pdf',
    allowMultiple: true,
    outputExt: '.pdf',
    actionLabel: 'Merge PDFs',
    iconKey: 'merge',
    keywords: ['combine', 'join', 'append', 'merge'],
    popular: true,
    faqs: [
      { question: 'Are merged PDFs uploaded to a server?', answer: 'No. Page trees are combined directly in your browser using client-side memory and never leave your device.' },
      { question: 'Can I reorder files before merging?', answer: 'Yes, reorder queued PDFs with the up/down controls or drag handles before exporting.' },
    ],
  },
  {
    slug: 'split-pdf',
    title: 'Split PDF',
    shortDesc: 'Split by page ranges, fixed page intervals, or extract every page into separate PDFs.',
    categoryId: 'organize',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.zip',
    actionLabel: 'Split & Package',
    iconKey: 'split',
    keywords: ['divide', 'slice', 'ranges', 'zip', 'separate'],
    popular: true,
    faqs: [
      { question: 'Can I extract custom ranges like 1-3, 5, 8-10?', answer: 'Yes. Range mode writes each range segment as its own PDF bundled into a clean ZIP archive.' },
    ],
  },
  {
    slug: 'remove-pages',
    title: 'Remove Pages',
    shortDesc: 'Click unwanted page thumbnails or enter page numbers to permanently drop them.',
    categoryId: 'organize',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Remove Selected Pages',
    iconKey: 'trash',
    keywords: ['delete', 'trim', 'drop', 'pages'],
    faqs: [
      { question: 'Does Remove Pages alter remaining page quality?', answer: 'No. Kept pages are copied losslessly into a clean new PDF container.' },
    ],
  },
  {
    slug: 'extract-pages',
    title: 'Extract Pages',
    shortDesc: 'Pick specific pages and save them together as one PDF or individual files.',
    categoryId: 'organize',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Extract Pages',
    iconKey: 'extract',
    keywords: ['pull', 'subset', 'pages', 'export'],
    faqs: [
      { question: 'Can extracted pages be exported individually?', answer: 'Switch Output Mode to Separate PDFs to download each extracted page inside one ZIP archive.' },
    ],
  },
  {
    slug: 'organize-pdf',
    title: 'Organize PDF',
    shortDesc: 'Reorder thumbnails, rotate individual pages, duplicate pages, or insert blank sheets.',
    categoryId: 'organize',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Save Organized PDF',
    iconKey: 'grid',
    keywords: ['reorder', 'sort', 'arrange', 'blank page', 'duplicate'],
    faqs: [
      { question: 'Can I rotate or duplicate single pages while reordering?', answer: 'Yes. Every page thumbnail card includes move left/right, rotate 90°, duplicate, delete, and insert blank controls.' },
    ],
  },
  {
    slug: 'scan-to-pdf',
    title: 'Scan to PDF',
    shortDesc: 'Capture documents from your system camera or photos with clean contrast enhancement.',
    categoryId: 'organize',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    allowMultiple: true,
    supportsCamera: true,
    supportsZeroFiles: true,
    outputExt: '.pdf',
    actionLabel: 'Build Scanned PDF',
    iconKey: 'camera',
    keywords: ['webcam', 'camera', 'document', 'receipt', 'capture'],
    faqs: [
      { question: 'Can I capture multiple pages with my camera?', answer: 'Yes. Start the natural-color camera preview, snap each page, optionally enable crisp B&W Document Contrast, and export a single multi-page PDF.' },
    ],
  },

  // 2. Optimize PDF (3)
  {
    slug: 'compress-pdf',
    title: 'Compress PDF',
    shortDesc: 'Shrink PDF file size across Extreme, Recommended, or Light presets.',
    categoryId: 'optimize',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Compress PDF',
    iconKey: 'compress',
    keywords: ['shrink', 'reduce size', 'optimize', 'mb'],
    popular: true,
    faqs: [
      { question: 'Which preset should I choose?', answer: 'Recommended balances crisp readability at ~150 DPI for invoices/KYC docs; Extreme maximizes size savings for email uploads; Lossless optimizes object streams without rasterization.' },
    ],
  },
  {
    slug: 'repair-pdf',
    title: 'Repair PDF',
    shortDesc: 'Recover damaged PDF structures, rebuild cross-reference tables, and salvage readable pages.',
    categoryId: 'optimize',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Repair PDF',
    iconKey: 'repair',
    keywords: ['fix', 'corrupt', 'broken', 'recover', 'xref'],
    faqs: [
      { question: 'How does browser PDF repair rescue broken files?', answer: 'It attempts structural object reconstruction first and falls back to per-page stream/raster recovery if the original xref table is damaged.' },
    ],
  },
  {
    slug: 'ocr-pdf',
    title: 'OCR PDF',
    shortDesc: 'Make scanned PDFs searchable using in-browser Web Worker text recognition.',
    categoryId: 'optimize',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Run Browser OCR',
    iconKey: 'ocr',
    keywords: ['scan', 'searchable', 'text recognition', 'tesseract'],
    popular: true,
    faqs: [
      { question: 'Does OCR send scanned documents to external APIs?', answer: 'No. Tesseract Web Workers run entirely inside your browser tab, embedding an invisible selectable text layer over every page.' },
    ],
  },

  // 3. Convert to PDF (5)
  {
    slug: 'jpg-to-pdf',
    title: 'JPG / PNG to PDF',
    shortDesc: 'Convert JPG, PNG, and WebP images into aligned A4, Letter, or auto-fit PDFs.',
    categoryId: 'convert-to',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    allowMultiple: true,
    outputExt: '.pdf',
    actionLabel: 'Convert Images to PDF',
    iconKey: 'image',
    keywords: ['jpg', 'png', 'webp', 'photo', 'images'],
    popular: true,
    faqs: [
      { question: 'Can I mix portrait and landscape images?', answer: 'Yes. Choose Auto-Fit Page or Portrait/Landscape orientation with configurable margins.' },
    ],
  },
  {
    slug: 'word-to-pdf',
    title: 'Word to PDF',
    shortDesc: 'Convert .docx documents into clean multi-page PDFs right in your browser.',
    categoryId: 'convert-to',
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Convert Word to PDF',
    iconKey: 'word',
    keywords: ['docx', 'document', 'writer'],
    popular: true,
    faqs: [
      { question: 'What Word formats are supported?', answer: 'Standard .docx files are parsed locally with headings, paragraphs, lists, and tables paginated cleanly onto A4 PDF pages.' },
    ],
  },
  {
    slug: 'excel-to-pdf',
    title: 'Excel to PDF',
    shortDesc: 'Render .xlsx, .xls, and .csv spreadsheets into paginated PDF tables.',
    categoryId: 'convert-to',
    accept: '.xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Convert Sheet to PDF',
    iconKey: 'excel',
    keywords: ['xlsx', 'xls', 'csv', 'spreadsheet', 'table'],
    faqs: [
      { question: 'Are multi-column sheets supported?', answer: 'Yes. Switch orientation to Landscape or Portrait and pick All Sheets or an individual worksheet tab.' },
    ],
  },
  {
    slug: 'powerpoint-to-pdf',
    title: 'PowerPoint to PDF',
    shortDesc: 'Convert .pptx slide decks into crisp widescreen 16:9 PDF presentations.',
    categoryId: 'convert-to',
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Convert Slides to PDF',
    iconKey: 'ppt',
    keywords: ['pptx', 'slides', 'presentation', 'deck'],
    faqs: [
      { question: 'How are .pptx slides converted offline?', answer: 'The client engine extracts slide OOXML text boxes and embedded media cleanly onto widescreen PDF pages.' },
    ],
  },
  {
    slug: 'html-to-pdf',
    title: 'HTML to PDF',
    shortDesc: 'Convert pasted HTML markup or uploaded .html files safely without server fetches.',
    categoryId: 'convert-to',
    accept: '.html,.htm,text/html',
    allowMultiple: false,
    supportsHtmlPaste: true,
    supportsZeroFiles: true,
    outputExt: '.pdf',
    actionLabel: 'Render HTML to PDF',
    iconKey: 'code',
    keywords: ['html', 'markup', 'invoice template', 'webpage'],
    faqs: [
      { question: 'Why paste or upload HTML instead of entering a URL?', answer: 'Strict local parsing prevents server SSRF exposure while preserving clean sanitized typography, headings, lists, and tables.' },
    ],
  },

  // 4. Convert from PDF (6)
  {
    slug: 'pdf-to-jpg',
    title: 'PDF to JPG / PNG',
    shortDesc: 'Export PDF pages at 1x, 2x, or 3x DPI crispness as JPG/PNG or a ZIP bundle.',
    categoryId: 'convert-from',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.zip',
    actionLabel: 'Export Images',
    iconKey: 'imageExport',
    keywords: ['render', 'raster', 'png', 'jpg', 'dpi'],
    popular: true,
    faqs: [
      { question: 'What happens if my PDF only has 1 page?', answer: 'Single-page conversions download directly as a .jpg or .png file; multi-page PDFs download together in a ZIP.' },
    ],
  },
  {
    slug: 'pdf-to-word',
    title: 'PDF to Word',
    shortDesc: 'Convert text-based PDFs into editable .docx files preserving headings & paragraphs.',
    categoryId: 'convert-from',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.docx',
    actionLabel: 'Convert to Word (.docx)',
    iconKey: 'word',
    keywords: ['docx', 'extract text', 'editable'],
    popular: true,
    faqs: [
      { question: 'Can scanned image-only PDFs convert to Word?', answer: 'Run OCR PDF first to embed selectable text, or pass clean digital PDFs directly.' },
    ],
  },
  {
    slug: 'pdf-to-excel',
    title: 'PDF to Excel',
    shortDesc: 'Detect aligned PDF rows and columns and export structured .xlsx or .csv sheets.',
    categoryId: 'convert-from',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.xlsx',
    actionLabel: 'Extract Table to Excel',
    iconKey: 'excel',
    keywords: ['xlsx', 'csv', 'table', 'invoice lines', 'reconciliation'],
    faqs: [
      { question: 'How does PDF to Excel identify columns?', answer: 'It clusters extracted PDF text tokens by Y baseline tolerance and X column boundaries on each page.' },
    ],
  },
  {
    slug: 'pdf-to-powerpoint',
    title: 'PDF to PowerPoint',
    shortDesc: 'Turn PDF pages into editable text slides or crisp visual .pptx decks.',
    categoryId: 'convert-from',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pptx',
    actionLabel: 'Convert to PowerPoint',
    iconKey: 'ppt',
    keywords: ['pptx', 'deck', 'presentation'],
    faqs: [
      { question: 'Should I choose Visual Slides or Editable Text?', answer: 'Visual Slides preserves exact diagrams and charts pixel-for-pixel; Editable Text places native PowerPoint text frames.' },
    ],
  },
  {
    slug: 'pdf-to-pdfa',
    title: 'PDF to PDF/A',
    shortDesc: 'Convert documents into archival PDF/A-1b / PDF/A-2b with XMP conformance & sRGB metadata.',
    categoryId: 'convert-from',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Convert to PDF/A',
    iconKey: 'archive',
    keywords: ['iso 19005', 'archival', 'compliance', 'long term'],
    faqs: [
      { question: 'What does PDF/A conversion normalize?', answer: 'It strips interactive JS actions, attaches XMP PDF/A identification metadata, and ensures portable document catalog conformance.' },
    ],
  },
  {
    slug: 'pdf-to-markdown',
    title: 'PDF to Markdown',
    shortDesc: 'Extract headings, lists, and sections into clean copy-ready .md Markdown files.',
    categoryId: 'convert-from',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.md',
    actionLabel: 'Extract Markdown',
    iconKey: 'markdown',
    keywords: ['md', 'llm', 'docs', 'text', 'rag'],
    faqs: [
      { question: 'Can I preview and copy Markdown before downloading?', answer: 'Yes. The workspace previews the generated .md text with a 1-click Copy button alongside file download.' },
    ],
  },

  // 5. Edit PDF (6)
  {
    slug: 'rotate-pdf',
    title: 'Rotate PDF',
    shortDesc: 'Rotate all pages or individual thumbnails 90° left, 90° right, or 180°.',
    categoryId: 'edit',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Apply Rotation',
    iconKey: 'rotate',
    keywords: ['turn', 'landscape', 'portrait', 'orientation'],
    faqs: [
      { question: 'Can individual pages have different angles?', answer: 'Yes. Use batch controls or rotate any individual page thumbnail independently.' },
    ],
  },
  {
    slug: 'add-page-numbers',
    title: 'Page Numbers',
    shortDesc: 'Stamp sequential page numbering in headers or footers with custom start index.',
    categoryId: 'edit',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Add Page Numbers',
    iconKey: 'hash',
    keywords: ['pagination', 'footer', 'header', 'numbering'],
    faqs: [
      { question: 'Can I skip numbering the cover page?', answer: 'Yes. Enable "Skip first page" and pick your starting page number and display format.' },
    ],
  },
  {
    slug: 'watermark-pdf',
    title: 'Watermark PDF',
    shortDesc: 'Overlay diagonal text or PNG/JPG brand logos with customizable opacity and tiling.',
    categoryId: 'edit',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Stamp Watermark',
    iconKey: 'stamp',
    keywords: ['confidential', 'draft', 'brand logo', 'opacity'],
    faqs: [
      { question: 'Does it support repeated tiled watermarks?', answer: 'Yes. Choose Center Single or 3x3 Tiled Grid along with opacity and rotation controls.' },
    ],
  },
  {
    slug: 'crop-pdf',
    title: 'Crop PDF',
    shortDesc: 'Draw a crop box over the live PDF preview to trim white margins cleanly.',
    categoryId: 'edit',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Crop PDF Margins',
    iconKey: 'crop',
    keywords: ['trim', 'margins', 'label', 'shipping label'],
    popular: true,
    faqs: [
      { question: 'Great for e-commerce thermal shipping labels?', answer: 'Yes. Draw a box around an A4 marketplace shipping label and crop all pages cleanly to sticker size.' },
    ],
  },
  {
    slug: 'edit-pdf',
    title: 'Edit PDF',
    shortDesc: 'Add custom text boxes, highlight rectangles, circles, freehand ink, and images.',
    categoryId: 'edit',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Save Edited PDF',
    iconKey: 'edit',
    keywords: ['annotate', 'draw', 'text', 'shapes', 'highlight'],
    popular: true,
    faqs: [
      { question: 'Are added edits saved directly inside the PDF?', answer: 'Yes. All placed text, highlights, shapes, ink strokes, and uploaded images are baked onto the target pages cleanly.' },
    ],
  },
  {
    slug: 'pdf-forms',
    title: 'PDF Forms',
    shortDesc: 'Detect and fill existing AcroForm fields or place new fillable inputs onto pages.',
    categoryId: 'edit',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Save Form PDF',
    iconKey: 'form',
    keywords: ['acroform', 'checkbox', 'fillable', 'flatten'],
    faqs: [
      { question: 'Can I both fill existing forms and create new fields?', answer: 'Yes. Detected AcroForm inputs appear automatically for filling, and you can click pages to add new fillable text or checkbox fields.' },
    ],
  },

  // 6. PDF Security & Workflows (7)
  {
    slug: 'sign-pdf',
    title: 'Sign PDF',
    shortDesc: 'Draw a signature, type initials, or upload PNG and stamp it directly onto any page.',
    categoryId: 'security',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Sign & Download PDF',
    iconKey: 'sign',
    keywords: ['signature', 'esign', 'contract', 'agreement'],
    popular: true,
    faqs: [
      { question: 'Can I draw my signature on trackpad or touch screen?', answer: 'Yes. Switch between Draw Ink Pad, Typed Signature, or PNG Image Stamp, position it on the target page, and export.' },
    ],
  },
  {
    slug: 'redact-pdf',
    title: 'Redact PDF',
    shortDesc: 'Permanently black out confidential text & burn flattened pixels so nothing is recoverable.',
    categoryId: 'security',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Permanently Redact & Burn',
    iconKey: 'redact',
    keywords: ['blackout', 'privacy', 'pii', 'gstin', 'pan', 'sanitize'],
    faqs: [
      { question: 'Is redacted text truly removed and unrecoverable?', answer: 'Yes. Redacted pages are permanently flattened onto pixel buffers with opaque #000000 blocks burned in and document metadata scrubbed before re-embedding.' },
    ],
  },
  {
    slug: 'compare-pdf',
    title: 'Compare PDF',
    shortDesc: 'Upload Original and Revised PDFs to inspect line text diffs and visual pixel diffs.',
    categoryId: 'security',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    requiresTwoFiles: true,
    outputExt: '.md',
    actionLabel: 'Generate Diff Report',
    iconKey: 'compare',
    keywords: ['diff', 'changes', 'contract revision', 'pixel'],
    faqs: [
      { question: 'What types of differences are highlighted?', answer: 'Compare PDF computes both an interactive page-by-page line text diff (added/removed clauses) and a side-by-side canvas pixel diff.' },
    ],
  },
  {
    slug: 'protect-pdf',
    title: 'Protect PDF',
    shortDesc: 'Lock PDFs with strong browser-local open/owner passwords and print/copy permissions.',
    categoryId: 'security',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Encrypt & Protect PDF',
    iconKey: 'lock',
    keywords: ['password', 'encrypt', 'lock', 'permissions'],
    popular: true,
    faqs: [
      { question: 'Is my PDF password ever sent over the network?', answer: 'Never. Encryption happens locally inside your browser tab before the protected file is downloaded.' },
    ],
  },
  {
    slug: 'unlock-pdf',
    title: 'Unlock PDF',
    shortDesc: 'Decrypt password-protected PDFs locally once you provide the valid open password.',
    categoryId: 'security',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.pdf',
    actionLabel: 'Unlock PDF',
    iconKey: 'unlock',
    keywords: ['decrypt', 'remove password', 'open'],
    faqs: [
      { question: 'Does Unlock PDF crack unknown passwords?', answer: 'No — it decrypts PDFs you legitimately hold the password for, removing future password prompts on re-save.' },
    ],
  },
  {
    slug: 'pdf-workflows',
    title: 'PDF Workflows',
    shortDesc: 'Chain multiple steps (Merge -> Number -> Watermark -> Compress -> Protect) in memory.',
    categoryId: 'security',
    accept: '.pdf,application/pdf',
    allowMultiple: true,
    outputExt: '.pdf',
    actionLabel: 'Run Workflow Pipeline',
    iconKey: 'workflow',
    keywords: ['automation', 'chain', 'pipeline', 'batch'],
    popular: true,
    faqs: [
      { question: 'Do chained workflow steps re-upload files between stages?', answer: 'No. Output bytes pipe directly from one transformation step to the next in memory.' },
    ],
  },
  {
    slug: 'summarize-pdf',
    title: 'Offline PDF Summarizer',
    shortDesc: 'Zero-API-key TF-IDF extractive summary identifying key clauses, figures & takeaways.',
    categoryId: 'security',
    accept: '.pdf,application/pdf',
    allowMultiple: false,
    outputExt: '.md',
    actionLabel: 'Summarize Document',
    iconKey: 'summarize',
    keywords: ['tf-idf', 'summary', 'key points', 'extract', 'zero key'],
    popular: true,
    faqs: [
      { question: 'Does the summarizer send confidential agreements to an AI API?', answer: 'Never. Pure TypeScript TF-IDF + position scoring extracts top key sentences, terms, and INR/date figures locally.' },
    ],
  },
] as const;

export const PDF_TOOLS_BY_SLUG: Record<string, PdfToolDefinition> = Object.fromEntries(
  PDF_TOOLS_CATALOG.map((tool) => [tool.slug, tool]),
);

export const PDF_TOOL_SLUGS: readonly string[] = PDF_TOOLS_CATALOG.map((t) => t.slug);

export const PDF_TOOLS_MEGA_MENU = PDF_TOOL_CATEGORIES.map((category) => ({
  ...category,
  tools: PDF_TOOLS_CATALOG.filter((tool) => tool.categoryId === category.id),
}));

export function getPdfToolBySlug(slug: string): PdfToolDefinition | null {
  return PDF_TOOLS_BY_SLUG[slug] ?? null;
}
