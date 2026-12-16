if (typeof window !== 'undefined') {
  throw new Error('ml/server/assistant-ml.ts is strictly server-only.');
}

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { VoiceLocale } from '@ml/analytics/assistant-language';

export type TrainedUiAction =
  | { type: 'NAVIGATE'; path: string; label?: string }
  | { type: 'TOGGLE_THEME'; theme: 'light' | 'dark' };

export interface TrainedVectorizerBlock {
  ngramRange: [number, number];
  sublinearTf?: boolean;
  vocab: Record<string, number>;
  idf: number[];
}

export interface TrainedIntentLocaleReply {
  answer: string;
  spoken?: string;
}

export interface TrainedIntentEntry {
  link?: string;
  action?: string;
  uiAction?: TrainedUiAction | null;
  responses: {
    'en-IN': TrainedIntentLocaleReply;
    'hi-IN'?: TrainedIntentLocaleReply;
  };
}

export interface TrainedIntentModel {
  version: string;
  threshold: number;
  classes: string[];
  word: TrainedVectorizerBlock;
  char: TrainedVectorizerBlock;
  classifier: {
    coef: number[][];
    intercept: number[];
  };
  intents: Record<string, TrainedIntentEntry>;
}

export interface IntentScoreResult {
  intent: string | null;
  confidence: number;
  secondConfidence: number;
  matchedFeatures: number;
  wordFeatures: number;
  charFeatures: number;
  probabilities: Record<string, number>;
}

export interface TrainedIntentPrediction {
  intent: string;
  confidence: number;
  answer: string;
  spoken: string;
  link?: string;
  action?: string;
  uiAction?: TrainedUiAction;
}

const ALLOWED_ML_NAV_PATHS = new Set<string>([
  '/warehouse-booking',
  '/warehouses',
  '/products',
  '/services',
  '/track',
  '/contact',
  '/account',
  '/seller',
  '/faq',
  '/about',
  '/cart',
  '/checkout',
]);

const DEFAULT_MODEL_PATH = () => join(process.cwd(), 'ml', 'data', 'zeni-intent-model.json');

let cachedModel: TrainedIntentModel | null | undefined;
let cachedModelPath: string | null = null;

export function clearTrainedModelCache(): void {
  cachedModel = undefined;
  cachedModelPath = null;
}

export function sanitizeTrainedSpokenText(raw: string, maxLen = 620): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/[*_`#>~|]+/g, '')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function validateTrainedUiAction(candidate: unknown): TrainedUiAction | undefined {
  if (!candidate || typeof candidate !== 'object') return undefined;
  const obj = candidate as Record<string, unknown>;
  if (obj.type === 'NAVIGATE' && typeof obj.path === 'string') {
    const cleanPath = obj.path.split('?')[0].split('#')[0].trim();
    if (!ALLOWED_ML_NAV_PATHS.has(cleanPath)) return undefined;
    const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 80) : undefined;
    return label ? { type: 'NAVIGATE', path: cleanPath, label } : { type: 'NAVIGATE', path: cleanPath };
  }
  if (obj.type === 'TOGGLE_THEME' && (obj.theme === 'light' || obj.theme === 'dark')) {
    return { type: 'TOGGLE_THEME', theme: obj.theme };
  }
  return undefined;
}

function isValidModelShape(raw: unknown): raw is TrainedIntentModel {
  if (!raw || typeof raw !== 'object') return false;
  const m = raw as Partial<TrainedIntentModel>;
  if (typeof m.threshold !== 'number' || !Number.isFinite(m.threshold)) return false;
  if (!Array.isArray(m.classes) || m.classes.length < 2) return false;
  if (!m.word || typeof m.word.vocab !== 'object' || !Array.isArray(m.word.idf)) return false;
  if (!m.char || typeof m.char.vocab !== 'object' || !Array.isArray(m.char.idf)) return false;
  if (!m.classifier || !Array.isArray(m.classifier.coef) || !Array.isArray(m.classifier.intercept)) return false;
  const nClasses = m.classes.length;
  const nRows = m.classifier.coef.length;
  const validRows = nRows === nClasses || (nClasses === 2 && nRows === 1);
  if (!validRows || m.classifier.intercept.length !== nRows) return false;
  const expectedDim = m.word.idf.length + m.char.idf.length;
  if (m.classifier.coef.some((row) => !Array.isArray(row) || row.length !== expectedDim)) return false;
  if (!m.intents || typeof m.intents !== 'object') return false;
  return true;
}

export function loadTrainedIntentModel(customPath?: string): TrainedIntentModel | null {
  const targetPath = customPath ?? DEFAULT_MODEL_PATH();
  if (cachedModel !== undefined && cachedModelPath === targetPath) {
    return cachedModel;
  }
  try {
    if (!existsSync(targetPath)) {
      cachedModel = null;
      cachedModelPath = targetPath;
      return null;
    }
    const parsed: unknown = JSON.parse(readFileSync(targetPath, 'utf8'));
    if (!isValidModelShape(parsed)) {
      cachedModel = null;
      cachedModelPath = targetPath;
      return null;
    }
    cachedModel = parsed;
    cachedModelPath = targetPath;
    return parsed;
  } catch {
    cachedModel = null;
    cachedModelPath = targetPath;
    return null;
  }
}

function buildNormalizedWordVector(
  normText: string,
  block: TrainedVectorizerBlock,
): Map<number, number> {
  const tokens = normText.match(/[\p{L}\p{Nd}_]+/gu) ?? [];
  const sparse = new Map<number, number>();
  if (!tokens.length || !block.idf.length) return sparse;

  const [minN, maxN] = block.ngramRange ?? [1, 2];
  const counts = new Map<number, number>();

  for (let n = minN; n <= maxN; n++) {
    if (tokens.length < n) continue;
    for (let i = 0; i <= tokens.length - n; i++) {
      const gram = n === 1 ? tokens[i] : tokens.slice(i, i + n).join(' ');
      const idx = block.vocab[gram];
      if (idx !== undefined && idx >= 0 && idx < block.idf.length) {
        counts.set(idx, (counts.get(idx) ?? 0) + 1);
      }
    }
  }

  if (counts.size === 0) return sparse;
  const sublinear = block.sublinearTf !== false;
  let sumSq = 0;
  for (const [idx, tf] of counts) {
    const tfVal = sublinear ? 1 + Math.log(tf) : tf;
    const weight = tfVal * block.idf[idx];
    sparse.set(idx, weight);
    sumSq += weight * weight;
  }

  const l2 = Math.sqrt(sumSq);
  if (l2 > 0) {
    for (const [idx, w] of sparse) {
      sparse.set(idx, w / l2);
    }
  }
  return sparse;
}

function buildNormalizedCharWbVector(
  normText: string,
  block: TrainedVectorizerBlock,
): Map<number, number> {
  const trimmed = normText.trim();
  const sparse = new Map<number, number>();
  if (!trimmed || !block.idf.length) return sparse;

  const rawWords = trimmed.split(/\s+/).filter(Boolean);
  const [minN, maxN] = block.ngramRange ?? [3, 5];
  const counts = new Map<number, number>();

  for (const rawWord of rawWords) {
    const chars = Array.from(` ${rawWord} `);
    const len = chars.length;
    for (let n = minN; n <= maxN; n++) {
      if (len < n) continue;
      for (let i = 0; i <= len - n; i++) {
        const gram = chars.slice(i, i + n).join('');
        const idx = block.vocab[gram];
        if (idx !== undefined && idx >= 0 && idx < block.idf.length) {
          counts.set(idx, (counts.get(idx) ?? 0) + 1);
        }
      }
    }
  }

  if (counts.size === 0) return sparse;
  const sublinear = block.sublinearTf !== false;
  let sumSq = 0;
  for (const [idx, tf] of counts) {
    const tfVal = sublinear ? 1 + Math.log(tf) : tf;
    const weight = tfVal * block.idf[idx];
    sparse.set(idx, weight);
    sumSq += weight * weight;
  }

  const l2 = Math.sqrt(sumSq);
  if (l2 > 0) {
    for (const [idx, w] of sparse) {
      sparse.set(idx, w / l2);
    }
  }
  return sparse;
}

export function scoreTrainedIntent(model: TrainedIntentModel, message: string): IntentScoreResult {
  const emptyProbs: Record<string, number> = {};
  for (const cls of model.classes) emptyProbs[cls] = 0;

  if (!message || !message.trim()) {
    return {
      intent: null,
      confidence: 0,
      secondConfidence: 0,
      matchedFeatures: 0,
      wordFeatures: 0,
      charFeatures: 0,
      probabilities: emptyProbs,
    };
  }

  const normText = message.normalize('NFC').toLowerCase();
  const wordVec = buildNormalizedWordVector(normText, model.word);
  const charVec = buildNormalizedCharWbVector(normText, model.char);
  const matchedFeatures = wordVec.size + charVec.size;

  if (matchedFeatures === 0) {
    return {
      intent: null,
      confidence: 0,
      secondConfidence: 0,
      matchedFeatures: 0,
      wordFeatures: 0,
      charFeatures: 0,
      probabilities: emptyProbs,
    };
  }

  const charOffset = model.word.idf.length;
  const { coef, intercept } = model.classifier;
  let probs: number[];

  if (model.classes.length === 2 && coef.length === 1) {
    // scikit-learn binary LogisticRegression: single hyperplane for classes[1]
    const row = coef[0];
    let logit = intercept[0];
    for (const [idx, val] of wordVec) logit += row[idx] * val;
    for (const [idx, val] of charVec) logit += row[charOffset + idx] * val;
    const p1 = logit >= 0 ? 1 / (1 + Math.exp(-logit)) : Math.exp(logit) / (1 + Math.exp(logit));
    probs = [1 - p1, p1];
  } else {
    const logits = new Array<number>(model.classes.length);
    let maxLogit = -Infinity;
    for (let c = 0; c < model.classes.length; c++) {
      const row = coef[c];
      let sum = intercept[c];
      for (const [idx, val] of wordVec) sum += row[idx] * val;
      for (const [idx, val] of charVec) sum += row[charOffset + idx] * val;
      logits[c] = sum;
      if (sum > maxLogit) maxLogit = sum;
    }
    let denom = 0;
    const exps = new Array<number>(logits.length);
    for (let c = 0; c < logits.length; c++) {
      const e = Math.exp(logits[c] - maxLogit);
      exps[c] = e;
      denom += e;
    }
    probs = exps.map((e) => e / denom);
  }

  const probabilities: Record<string, number> = {};
  let bestIdx = 0;
  let bestProb = -1;
  let secondProb = 0;
  for (let c = 0; c < model.classes.length; c++) {
    const p = probs[c];
    probabilities[model.classes[c]] = p;
    if (p > bestProb) {
      secondProb = Math.max(0, bestProb);
      bestProb = p;
      bestIdx = c;
    } else if (p > secondProb) {
      secondProb = p;
    }
  }

  return {
    intent: model.classes[bestIdx],
    confidence: bestProb,
    secondConfidence: secondProb,
    matchedFeatures,
    wordFeatures: wordVec.size,
    charFeatures: charVec.size,
    probabilities,
  };
}

export function isOutOfScopeOrLowConfidence(
  message: string,
  options?: { modelOverride?: TrainedIntentModel | null; modelPath?: string },
): boolean {
  const model =
    options?.modelOverride !== undefined
      ? options.modelOverride
      : loadTrainedIntentModel(options?.modelPath);
  if (!model) return false;
  const scored = scoreTrainedIntent(model, message);
  if (!scored.intent || scored.matchedFeatures === 0) return true;
  if (scored.intent === 'out_of_scope') return true;
  const effectiveThreshold = Math.max(model.threshold, 0.35);
  return scored.confidence < effectiveThreshold;
}

export function predictTrainedIntent(
  message: string,
  locale: VoiceLocale,
  options?: {
    assistantDisplayName?: string;
    modelOverride?: TrainedIntentModel | null;
    modelPath?: string;
  },
): TrainedIntentPrediction | null {
  const model =
    options?.modelOverride !== undefined
      ? options.modelOverride
      : loadTrainedIntentModel(options?.modelPath);
  if (!model) return null;

  const scored = scoreTrainedIntent(model, message);
  if (!scored.intent || scored.matchedFeatures === 0) return null;
  if (scored.intent === 'out_of_scope') return null;
  const effectiveThreshold = options?.modelOverride ? model.threshold : Math.max(model.threshold, 0.35);
  if (scored.confidence < effectiveThreshold) return null;
  // Prevent pure char_wb substring coincidences on out-of-domain text unless confidence is very strong
  if (!options?.modelOverride && scored.wordFeatures === 0 && scored.confidence < 0.58) return null;
  // Require a clear probability margin over runner-up intent (including out_of_scope)
  if (!options?.modelOverride && scored.confidence - scored.secondConfidence < 0.08) return null;
  const oosProb = scored.probabilities.out_of_scope ?? 0;
  if (!options?.modelOverride && oosProb >= 0.25 && scored.confidence < oosProb + 0.20) return null;

  const entry = model.intents[scored.intent];
  if (!entry || !entry.responses) return null;

  const localized = (locale === 'hi-IN' ? entry.responses['hi-IN'] : undefined) ?? entry.responses['en-IN'];
  if (!localized || !localized.answer) return null;

  const displayName = options?.assistantDisplayName?.trim() || 'Zeni';
  const answer = localized.answer.replaceAll('{assistantName}', displayName).trim();
  const rawSpoken = (localized.spoken ?? localized.answer).replaceAll('{assistantName}', displayName);
  const spoken = sanitizeTrainedSpokenText(rawSpoken, 620);
  const uiAction = validateTrainedUiAction(entry.uiAction);

  return {
    intent: scored.intent,
    confidence: scored.confidence,
    answer,
    spoken,
    ...(entry.link ? { link: entry.link } : {}),
    ...(entry.action ? { action: entry.action } : {}),
    ...(uiAction ? { uiAction } : {}),
  };
}
