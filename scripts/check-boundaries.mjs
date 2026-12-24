import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const ROOT = process.cwd();
const allowLegacy = process.argv.includes('--allow-legacy');

const ALIAS_MAP = [
  ['@frontend/', join(ROOT, 'frontend') + sep],
  ['@backend/', join(ROOT, 'backend') + sep],
  ['@ml/', join(ROOT, 'ml') + sep],
  ['@shared/', join(ROOT, 'shared') + sep],
  ['@/', ROOT + sep],
];

const NODE_BUILTINS = new Set([
  'assert', 'buffer', 'child_process', 'cluster', 'crypto', 'dgram', 'dns',
  'events', 'fs', 'fs/promises', 'http', 'http2', 'https', 'net', 'os',
  'path', 'perf_hooks', 'process', 'querystring', 'readline', 'stream',
  'string_decoder', 'timers', 'tls', 'tty', 'url', 'util', 'v8', 'vm',
  'worker_threads', 'zlib',
]);

const CLIENT_PDF_ENGINE_PKGS = [
  '@cantoo/pdf-lib',
  'pdfjs-dist',
  'jszip',
  'docx',
  'mammoth',
  'xlsx',
  'pptxgenjs',
  'tesseract.js',
];

function isClientPdfEnginePkg(spec) {
  return CLIENT_PDF_ENGINE_PKGS.some((pkg) => spec === pkg || spec.startsWith(`${pkg}/`));
}

function isNodeBuiltin(spec) {
  if (spec.startsWith('node:')) return true;
  const base = spec.split('/')[0];
  return NODE_BUILTINS.has(base) && !spec.startsWith('.') && !spec.startsWith('@');
}

function collectSourceFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectSourceFiles(full));
    else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) out.push(full);
  }
  return out.sort();
}

function toPosixRel(absPath) {
  return relative(ROOT, absPath).split(sep).join('/');
}

/**
 * Resolves any alias (`@backend/...`, `@/...`) or relative specifier (`./`, `../`)
 * to a root-relative POSIX path like `backend/db/crypto` so deep relative escapes
 * (`../../../backend/db/crypto`) are caught identically to alias imports.
 */
function resolveTargetLayerPath(importerFile, spec) {
  for (const [prefix, targetBase] of ALIAS_MAP) {
    if (spec.startsWith(prefix)) {
      const abs = resolve(targetBase, spec.slice(prefix.length));
      return toPosixRel(abs);
    }
  }
  if (spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..') {
    const abs = resolve(dirname(importerFile), spec);
    return toPosixRel(abs);
  }
  return null;
}

function stripCommentsAndStringsForDomCheck(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
}

function extractImports(src) {
  const results = [];
  const lines = src.split('\n');
  // Strip block comments while preserving line numbers
  const cleaned = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

  const staticRe = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  let match;
  while ((match = staticRe.exec(cleaned)) !== null) {
    const line = cleaned.slice(0, match.index + 1).split('\n').length;
    results.push({ spec: match[2], isTypeOnly: Boolean(match[1]), line });
  }

  const dynRe = /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((match = dynRe.exec(cleaned)) !== null) {
    const line = cleaned.slice(0, match.index).split('\n').length;
    results.push({ spec: match[1], isTypeOnly: false, line });
  }
  void lines;
  return results;
}

function classifyImporter(relPath, src) {
  if (relPath.startsWith('frontend/')) return 'frontend';
  if (relPath.startsWith('ml/client/')) return 'ml-client';
  if (relPath.startsWith('ml/analytics/server/')) return 'ml-server';
  if (relPath.startsWith('ml/analytics/')) return 'ml-analytics-client';
  if (relPath.startsWith('ml/server/')) return 'ml-server';
  if (relPath.startsWith('backend/')) return 'backend';
  if (relPath.startsWith('shared/')) return 'shared';
  if (relPath.startsWith('app/')) {
    const trimmed = src.trimStart();
    if (trimmed.startsWith("'use client'") || trimmed.startsWith('"use client"')) {
      return 'app-client';
    }
    return 'app-server';
  }
  return 'other';
}

const violations = [];

if (!allowLegacy) {
  for (const legacyDir of ['components', 'lib']) {
    const abs = join(ROOT, legacyDir);
    if (existsSync(abs) && statSync(abs).isDirectory()) {
      const remaining = collectSourceFiles(abs);
      if (remaining.length > 0) {
        violations.push(`${legacyDir}/: legacy directory still contains ${remaining.length} source file(s) (e.g. ${toPosixRel(remaining[0])})`);
      } else {
        violations.push(`${legacyDir}/: empty legacy directory still exists on disk`);
      }
    }
  }
}

const scanRoots = ['app', 'frontend', 'backend', 'ml', 'shared'];
let checkedFiles = 0;

for (const dirName of scanRoots) {
  const files = collectSourceFiles(join(ROOT, dirName));
  for (const absFile of files) {
    checkedFiles++;
    const relFile = toPosixRel(absFile);
    const src = readFileSync(absFile, 'utf8');
    const layer = classifyImporter(relFile, src);
    const imports = extractImports(src);

    for (const { spec, line } of imports) {
      if (!allowLegacy && (spec.startsWith('@/components/') || spec.startsWith('@/lib/'))) {
        violations.push(`${relFile}:${line} -> "${spec}" (legacy @/components or @/lib alias is forbidden)`);
      }

      const resolvedRel = resolveTargetLayerPath(absFile, spec);

      if (!allowLegacy && resolvedRel && (resolvedRel.startsWith('components/') || resolvedRel.startsWith('lib/'))) {
        violations.push(`${relFile}:${line} -> "${spec}" resolves to legacy "${resolvedRel}"`);
      }

      // 1. Frontend, ml/client, and 'use client' app files
      if (layer === 'frontend' || layer === 'ml-client' || layer === 'app-client') {
        if (
          resolvedRel &&
          (resolvedRel.startsWith('backend/') ||
            resolvedRel.startsWith('ml/server/') ||
            resolvedRel.startsWith('ml/analytics/server/'))
        ) {
          violations.push(`${relFile}:${line} -> "${spec}" (${layer} must NEVER import ${resolvedRel})`);
        }
        if (
          isNodeBuiltin(spec) ||
          spec === '@prisma/client' ||
          spec.startsWith('@prisma/') ||
          spec === 'pdf-lib' ||
          spec === 'sharp' ||
          spec === 'bcryptjs' ||
          spec.startsWith('@aws-sdk/') ||
          spec === 'next/headers' ||
          spec === 'next/cache'
        ) {
          violations.push(`${relFile}:${line} -> "${spec}" (${layer} must NEVER import server module "${spec}")`);
        }
        const isScopedPdfEngineFile = relFile.startsWith('frontend/lib/pdf-tools/');
        if (!isScopedPdfEngineFile && isClientPdfEnginePkg(spec)) {
          violations.push(`${relFile}:${line} -> "${spec}" (heavy browser PDF/Office/OCR engine allowed ONLY inside frontend/lib/pdf-tools/)`);
        }
      }

      // 2. Shared layer: strictly isomorphic leaf
      if (layer === 'shared') {
        if (
          resolvedRel &&
          (resolvedRel.startsWith('frontend/') ||
            resolvedRel.startsWith('backend/') ||
            resolvedRel.startsWith('ml/') ||
            resolvedRel.startsWith('app/'))
        ) {
          violations.push(`${relFile}:${line} -> "${spec}" (shared/ must NEVER import from ${resolvedRel})`);
        }
        if (
          isNodeBuiltin(spec) ||
          spec === 'react' ||
          spec.startsWith('react/') ||
          spec === 'react-dom' ||
          spec === 'framer-motion' ||
          spec === 'lucide-react' ||
          spec === 'three' ||
          spec === 'recharts' ||
          spec.startsWith('next/') ||
          spec === '@prisma/client' ||
          spec.startsWith('@prisma/') ||
          spec === 'pdf-lib' ||
          spec === 'sharp' ||
          spec === 'bcryptjs' ||
          spec.startsWith('@aws-sdk/')
        ) {
          violations.push(`${relFile}:${line} -> "${spec}" (shared/ must stay strictly isomorphic, forbidden: "${spec}")`);
        }
      }

      // 3. ml/analytics client-safe modules
      if (layer === 'ml-analytics-client') {
        if (
          resolvedRel &&
          (resolvedRel.startsWith('backend/') ||
            resolvedRel.startsWith('frontend/') ||
            resolvedRel.startsWith('ml/server/') ||
            resolvedRel.startsWith('ml/client/') ||
            resolvedRel.startsWith('ml/analytics/server/'))
        ) {
          violations.push(`${relFile}:${line} -> "${spec}" (client-safe ml/analytics must NEVER import ${resolvedRel})`);
        }
        if (
          isNodeBuiltin(spec) ||
          spec === 'react' ||
          spec.startsWith('react/') ||
          spec === '@prisma/client' ||
          spec === 'next/headers' ||
          spec === 'next/cache' ||
          spec === 'pdf-lib' ||
          spec === 'sharp' ||
          spec === 'bcryptjs'
        ) {
          violations.push(`${relFile}:${line} -> "${spec}" (client-safe ml/analytics must stay browser-safe, forbidden: "${spec}")`);
        }
      }

      // 4. Backend & ml/server must never import frontend UI or ml/client browser hooks
      if (layer === 'backend' || layer === 'ml-server') {
        if (
          resolvedRel &&
          (resolvedRel.startsWith('frontend/') || resolvedRel.startsWith('ml/client/'))
        ) {
          violations.push(`${relFile}:${line} -> "${spec}" (${layer} must NEVER import client/UI module ${resolvedRel})`);
        }
      }
    }

    // Extra DOM global guard for shared/
    if (layer === 'shared') {
      const stripped = stripCommentsAndStringsForDomCheck(src);
      if (/\b(?:window|document|localStorage|sessionStorage)\s*\./.test(stripped)) {
        violations.push(`${relFile} -> direct DOM/WebStorage property access is forbidden in shared/`);
      }
    }
  }
}

if (violations.length > 0) {
  console.error(`Boundary check FAILED with ${violations.length} violation(s):`);
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(`OK: checked ${checkedFiles} files across app/, frontend/, backend/, ml/, shared/ (0 boundary violations)`);
