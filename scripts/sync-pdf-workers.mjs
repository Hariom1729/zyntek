import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const TARGET_ROOT = join(ROOT, 'public', 'pdf-workers');
const TESS_CORE_TARGET = join(TARGET_ROOT, 'tesseract-core');

mkdirSync(TARGET_ROOT, { recursive: true });
mkdirSync(TESS_CORE_TARGET, { recursive: true });

// 1. Mozilla PDF.js worker (legacy build for broad Chrome/Safari/Firefox + Node parity)
const pdfWorkerSrc = join(ROOT, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.worker.min.mjs');
if (existsSync(pdfWorkerSrc)) {
  copyFileSync(pdfWorkerSrc, join(TARGET_ROOT, 'pdf.worker.min.mjs'));
}

// 2. Tesseract.js browser worker
const tessWorkerSrc = join(ROOT, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js');
if (existsSync(tessWorkerSrc)) {
  copyFileSync(tessWorkerSrc, join(TARGET_ROOT, 'tesseract-worker.min.js'));
}

// 3. Tesseract WASM core files (only LSTM & standard SIMD WASM variants to keep public footprint minimal)
const tessCoreSrcDir = join(ROOT, 'node_modules', 'tesseract.js-core');
if (existsSync(tessCoreSrcDir)) {
  for (const name of readdirSync(tessCoreSrcDir)) {
    if (
      /^tesseract-core(?:-simd)?-lstm\.wasm(?:\.js)?$/.test(name) ||
      /^tesseract-core\.wasm(?:\.js)?$/.test(name)
    ) {
      copyFileSync(join(tessCoreSrcDir, name), join(TESS_CORE_TARGET, name));
    }
  }
}

console.log('Synced PDF.js and Tesseract browser workers -> public/pdf-workers/');
