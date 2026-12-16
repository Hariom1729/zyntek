import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ALLOWED_VOICE_NAV_PATHS, answerZeroKeyBrain } from '@ml/server/assistant-brain';
import {
  clearTrainedModelCache,
  loadTrainedIntentModel,
  predictTrainedIntent,
  sanitizeTrainedSpokenText,
  scoreTrainedIntent,
  validateTrainedUiAction,
  type TrainedIntentModel,
} from '@ml/server/assistant-ml';

const REQUIRED_28_INTENTS = [
  'greeting',
  'thanks_goodbye',
  'about_zyntek',
  'how_it_works',
  'contact_human_support',
  'marketplace_management',
  'catalog_seo_aplus',
  'ppc_ads_growth',
  'account_health_brand_registry',
  'international_expansion',
  'fulfillment_3pl_services',
  'warehouse_booking_howto',
  'warehouse_hold_gatepass_dock',
  'warehouse_locations_network',
  'quick_commerce_onboarding',
  'quick_commerce_fefo_asn',
  'reconciliation_claims',
  'seller_fee_calculators',
  'free_48h_audit',
  'packaging_storefront',
  'bulk_packaging_quote',
  'track_order_booking',
  'payment_razorpay_gst',
  'seller_onboarding_kyc',
  'seller_payouts_commission_tcs',
  'customer_account_cart',
  'playbooks_blog_faq',
  'out_of_scope',
] as const;

test('exact sklearn sublinear TF-IDF + independent L2-norm + multiclass softmax and 2-class sigmoid math', () => {
  // 3-class deterministic fixture:
  // Query: "book book bay"
  // Word tokens: ["book", "book", "bay"], bigrams: ["book book", "book bay"]
  // Matched word vocab: "book" (idx 0, tf=2, idf=1.2), "book bay" (idx 1, tf=1, idf=1.8)
  // w0 = (1 + ln(2)) * 1.2, w1 = (1 + ln(1)) * 1.8 = 1.8
  // Char_wb tokens for "book" (twice) & "bay":
  // Matched char vocab: " bo" (idx 0, tf=2, idf=1.5), "bay" (idx 1, tf=1, idf=2.0)
  const fixture3: TrainedIntentModel = {
    version: '1.0.0',
    threshold: 0.4,
    classes: ['alpha', 'beta', 'out_of_scope'],
    word: {
      ngramRange: [1, 2],
      sublinearTf: true,
      vocab: { book: 0, 'book bay': 1 },
      idf: [1.2, 1.8],
    },
    char: {
      ngramRange: [3, 5],
      sublinearTf: true,
      vocab: { ' bo': 0, bay: 1 },
      idf: [1.5, 2.0],
    },
    classifier: {
      // dim = 2 word + 2 char = 4
      coef: [
        [2.0, 1.0, 1.5, 0.5],
        [-1.0, 0.5, -0.5, 1.0],
        [0.0, -1.0, 0.0, -1.0],
      ],
      intercept: [0.25, -0.1, 0.0],
    },
    intents: {
      alpha: { responses: { 'en-IN': { answer: 'Alpha answer' } } },
      beta: { responses: { 'en-IN': { answer: 'Beta answer' } } },
      out_of_scope: { responses: { 'en-IN': { answer: 'OOS' } } },
    },
  };

  const w0Raw = (1 + Math.log(2)) * 1.2;
  const w1Raw = 1.0 * 1.8;
  const wNorm = Math.sqrt(w0Raw * w0Raw + w1Raw * w1Raw);
  const w0 = w0Raw / wNorm;
  const w1 = w1Raw / wNorm;

  const c0Raw = (1 + Math.log(2)) * 1.5;
  const c1Raw = 1.0 * 2.0;
  const cNorm = Math.sqrt(c0Raw * c0Raw + c1Raw * c1Raw);
  const c0 = c0Raw / cNorm;
  const c1 = c1Raw / cNorm;

  const l0 = 0.25 + 2.0 * w0 + 1.0 * w1 + 1.5 * c0 + 0.5 * c1;
  const l1 = -0.1 - 1.0 * w0 + 0.5 * w1 - 0.5 * c0 + 1.0 * c1;
  const l2 = 0.0 + 0.0 * w0 - 1.0 * w1 + 0.0 * c0 - 1.0 * c1;
  const maxL = Math.max(l0, l1, l2);
  const e0 = Math.exp(l0 - maxL);
  const e1 = Math.exp(l1 - maxL);
  const e2 = Math.exp(l2 - maxL);
  const sumE = e0 + e1 + e2;

  const res3 = scoreTrainedIntent(fixture3, 'BOOK   book bay');
  assert.equal(res3.intent, 'alpha');
  assert.equal(res3.matchedFeatures, 4);
  assert.ok(Math.abs(res3.probabilities.alpha - e0 / sumE) < 1e-12);
  assert.ok(Math.abs(res3.probabilities.beta - e1 / sumE) < 1e-12);
  assert.ok(Math.abs(res3.probabilities.out_of_scope - e2 / sumE) < 1e-12);

  // 2-class binary LogisticRegression fixture (single coef row -> sigmoid for classes[1])
  const fixture2: TrainedIntentModel = {
    ...fixture3,
    classes: ['neg_class', 'pos_class'],
    classifier: {
      coef: [[1.5, -0.5, 1.0, 0.25]],
      intercept: [-0.2],
    },
  };
  const binaryLogit = -0.2 + 1.5 * w0 - 0.5 * w1 + 1.0 * c0 + 0.25 * c1;
  const expectedP1 = 1 / (1 + Math.exp(-binaryLogit));
  const res2 = scoreTrainedIntent(fixture2, 'book book bay');
  assert.equal(res2.intent, 'pos_class');
  assert.ok(Math.abs(res2.probabilities.pos_class - expectedP1) < 1e-12);
  assert.ok(Math.abs(res2.probabilities.neg_class - (1 - expectedP1)) < 1e-12);
});

test('missing model file, malformed JSON, zero-feature gibberish, low confidence, and out_of_scope return null safely', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'zeni-ml-test-'));
  try {
    clearTrainedModelCache();
    const missingPath = join(tempDir, 'does-not-exist.json');
    assert.equal(loadTrainedIntentModel(missingPath), null);
    assert.equal(predictTrainedIntent('hello', 'en-IN', { modelPath: missingPath }), null);

    clearTrainedModelCache();
    const brokenPath = join(tempDir, 'broken.json');
    writeFileSync(brokenPath, '{not valid json', 'utf8');
    assert.equal(loadTrainedIntentModel(brokenPath), null);
    assert.equal(predictTrainedIntent('hello', 'en-IN', { modelPath: brokenPath }), null);

    const model: TrainedIntentModel = {
      version: '1.0.0',
      threshold: 0.75,
      classes: ['warehouse_booking_howto', 'payment_razorpay_gst', 'out_of_scope'],
      word: {
        ngramRange: [1, 2],
        sublinearTf: true,
        vocab: { pallet: 0, razorpay: 1, weather: 2 },
        idf: [1.0, 1.0, 1.0],
      },
      char: {
        ngramRange: [3, 5],
        sublinearTf: true,
        vocab: {},
        idf: [],
      },
      classifier: {
        coef: [
          [0.2, 0.0, -1.0], // weak logit -> confidence below 0.75
          [0.0, 4.0, -1.0],
          [-1.0, -1.0, 5.0],
        ],
        intercept: [0.0, 0.0, 0.0],
      },
      intents: {
        warehouse_booking_howto: { responses: { 'en-IN': { answer: 'Book bay' } } },
        payment_razorpay_gst: { responses: { 'en-IN': { answer: 'Pay via Razorpay' } } },
        out_of_scope: { responses: { 'en-IN': { answer: 'Out of scope' } } },
      },
    };

    // Empty & zero-feature punctuation/emoji gibberish
    assert.equal(predictTrainedIntent('   ', 'en-IN', { modelOverride: model }), null);
    assert.equal(predictTrainedIntent('$$$ %%% @@@ !!!', 'en-IN', { modelOverride: model }), null);

    // Below threshold (confidence < 0.75)
    const lowScore = scoreTrainedIntent(model, 'pallet');
    assert.equal(lowScore.intent, 'warehouse_booking_howto');
    assert.ok(lowScore.confidence < 0.75);
    assert.equal(predictTrainedIntent('pallet', 'en-IN', { modelOverride: model }), null);

    // High-confidence out_of_scope still returns null so brain falls back safely
    const oosScore = scoreTrainedIntent(model, 'weather');
    assert.equal(oosScore.intent, 'out_of_scope');
    assert.ok(oosScore.confidence > 0.9);
    assert.equal(predictTrainedIntent('weather', 'en-IN', { modelOverride: model }), null);
  } finally {
    clearTrainedModelCache();
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('bilingual responses, spoken sanitization (<=620 chars, zero markdown/URLs), and strict uiAction allowlist', () => {
  const longMarkdown =
    '**Welcome to ZYNTEK!** Visit [Booking](https://zyntek.in/warehouse-booking) or https://evil.example/test `ZB-123` ' +
    '# Heading > quote ' +
    'Warehouse bay '.repeat(60);

  const cleanSpoken = sanitizeTrainedSpokenText(longMarkdown);
  assert.ok(cleanSpoken.length <= 620);
  assert.ok(!/[*_`#>~|]/.test(cleanSpoken));
  assert.ok(!/https?:\/\//i.test(cleanSpoken));
  assert.ok(cleanSpoken.includes('Welcome to ZYNTEK! Visit Booking'));

  // uiAction allowlist validation
  assert.deepEqual(
    validateTrainedUiAction({ type: 'NAVIGATE', path: '/warehouse-booking?foo=1#bar', label: 'Book Slot' }),
    { type: 'NAVIGATE', path: '/warehouse-booking', label: 'Book Slot' },
  );
  assert.deepEqual(validateTrainedUiAction({ type: 'TOGGLE_THEME', theme: 'dark' }), {
    type: 'TOGGLE_THEME',
    theme: 'dark',
  });
  assert.equal(validateTrainedUiAction({ type: 'NAVIGATE', path: '/admin/control-center' }), undefined);
  assert.equal(validateTrainedUiAction({ type: 'NAVIGATE', path: 'https://evil.example' }), undefined);
  assert.equal(validateTrainedUiAction({ type: 'OPEN_WHATSAPP', url: 'https://wa.me/919999999999' }), undefined);

  const modelWithForbiddenUi: TrainedIntentModel = {
    version: '1.0.0',
    threshold: 0.3,
    classes: ['greeting', 'out_of_scope'],
    word: { ngramRange: [1, 2], sublinearTf: true, vocab: { namaste: 0 }, idf: [1.5] },
    char: { ngramRange: [3, 5], sublinearTf: true, vocab: {}, idf: [] },
    classifier: { coef: [[4.0], [-4.0]], intercept: [0, 0] },
    intents: {
      greeting: {
        link: '/services',
        action: 'page',
        uiAction: { type: 'NAVIGATE', path: '/admin' },
        responses: {
          'en-IN': {
            answer: 'Hello from {assistantName}!',
            spoken: '**Hello** from {assistantName} at https://zyntek.in!',
          },
          'hi-IN': {
            answer: 'नमस्ते, मैं {assistantName} हूँ!',
            spoken: '**नमस्ते**, मैं `{assistantName}` हूँ https://zyntek.in पर!',
          },
        },
      },
      out_of_scope: { responses: { 'en-IN': { answer: 'OOS' } } },
    },
  };

  const enPred = predictTrainedIntent('namaste', 'en-IN', {
    assistantDisplayName: 'Zeni',
    modelOverride: modelWithForbiddenUi,
  });
  assert.ok(enPred);
  assert.equal(enPred.answer, 'Hello from Zeni!');
  assert.equal(enPred.spoken, 'Hello from Zeni at');
  assert.equal(enPred.uiAction, undefined);

  const hiPred = predictTrainedIntent('namaste', 'hi-IN', {
    assistantDisplayName: 'Zeni',
    modelOverride: modelWithForbiddenUi,
  });
  assert.ok(hiPred);
  assert.equal(hiPred.answer, 'नमस्ते, मैं Zeni हूँ!');
  assert.ok(!/[*`]|https?:\/\//.test(hiPred.spoken));
});

test('zyntek_intents.json corpus satisfies all 28 intents, >=18 patterns/intent, bilingual replies, and safe actions', () => {
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), 'ml', 'training', 'zyntek_intents.json'), 'utf8'),
  ) as {
    intents: {
      intent: string;
      patterns: string[];
      uiAction?: unknown;
      responses: Record<string, { answer: string; spoken: string }>;
    }[];
  };

  const ids = raw.intents.map((i) => i.intent);
  assert.deepEqual([...ids].sort(), [...REQUIRED_28_INTENTS].sort());

  let totalPatterns = 0;
  for (const item of raw.intents) {
    assert.ok(
      item.patterns.length >= 18,
      `Intent ${item.intent} has ${item.patterns.length} patterns (expected >= 18)`,
    );
    totalPatterns += item.patterns.length;
    for (const loc of ['en-IN', 'hi-IN']) {
      const rep = item.responses[loc];
      assert.ok(rep?.answer?.trim(), `Missing ${loc} answer for ${item.intent}`);
      assert.ok(rep?.spoken?.trim(), `Missing ${loc} spoken for ${item.intent}`);
      assert.ok(rep.spoken.length <= 620, `${item.intent} ${loc} spoken exceeds 620 chars`);
      assert.ok(!/[*_`#>]/.test(rep.spoken), `${item.intent} ${loc} spoken contains markdown`);
      assert.ok(!/https?:\/\//i.test(rep.spoken), `${item.intent} ${loc} spoken contains raw URL`);
    }
    if (item.uiAction) {
      const validated = validateTrainedUiAction(item.uiAction);
      assert.ok(validated, `Intent ${item.intent} contains non-allowlisted uiAction`);
      if (validated.type === 'NAVIGATE') {
        assert.ok(ALLOWED_VOICE_NAV_PATHS.has(validated.path));
      }
    }
  }
  assert.ok(totalPatterns >= 500, `Expected >= 500 total utterances, got ${totalPatterns}`);
});

test('answerZeroKeyBrain integrates trained ML classifier while preserving voice UI commands and out-of-scope fallback', async () => {
  clearTrainedModelCache();

  // 1. Voice UI command priority remains intact ahead of ML
  const voiceCmd = await answerZeroKeyBrain({
    message: 'Switch to dark mode',
    locale: 'en-IN',
    history: [],
    facilities: [],
    services: [],
    products: [],
    faqs: [],
    site: null,
    assistantDisplayName: 'Zeni',
  });
  assert.deepEqual(voiceCmd?.uiAction, { type: 'TOGGLE_THEME', theme: 'dark' });

  // 2. Out-of-scope query returns null cleanly from answerZeroKeyBrain
  const oos = await answerZeroKeyBrain({
    message: 'what is the weather forecast in mumbai tomorrow and cricket score',
    locale: 'en-IN',
    history: [],
    facilities: [],
    services: [],
    products: [],
    faqs: [],
    site: null,
    assistantDisplayName: 'Zeni',
  });
  assert.equal(oos, null);

  // 3. If trained model is present on disk, verify size < 2MB, latency < 5ms, and bilingual domain predictions
  const modelPath = join(process.cwd(), 'ml', 'data', 'zeni-intent-model.json');
  if (existsSync(modelPath)) {
    const sizeBytes = statSync(modelPath).size;
    assert.ok(sizeBytes < 2 * 1024 * 1024, `Model size ${sizeBytes} exceeds 2 MB limit`);

    const model = loadTrainedIntentModel();
    assert.ok(model);

    const cases: [string, 'en-IN' | 'hi-IN', string][] = [
      ['warehose boking proces on 3d floor map', 'en-IN', 'warehouse_booking_howto'],
      ['blinkit zepto par apna brand kaise launch kare', 'hi-IN', 'quick_commerce_onboarding'],
      ['पेमेंट रिकन्सिलिएशन और सेफ-टी क्लेम कैसे फाइल होगा', 'hi-IN', 'reconciliation_claims'],
      ['how do seller payouts commission and tcs deduction work', 'en-IN', 'seller_payouts_commission_tcs'],
      ['free 48 hour seller store audit karwana hai', 'hi-IN', 'free_48h_audit'],
    ];

    // Warm up once, then measure average latency
    predictTrainedIntent('hello zeni', 'en-IN');
    const t0 = performance.now();
    for (const [query, loc, expectedIntent] of cases) {
      const pred = predictTrainedIntent(query, loc);
      assert.ok(pred, `Expected prediction for "${query}"`);
      assert.equal(pred.intent, expectedIntent);
      assert.ok(pred.spoken.length > 10 && pred.spoken.length <= 620);
    }
    const avgMs = (performance.now() - t0) / cases.length;
    assert.ok(avgMs < 5, `Average inference latency ${avgMs.toFixed(3)}ms exceeded 5ms budget`);

    // End-to-end through answerZeroKeyBrain on trained quick-commerce intent
    const qcReply = await answerZeroKeyBrain({
      message: 'blinkit zepto par apna brand kaise launch kare',
      locale: 'hi-IN',
      history: [],
      facilities: [],
      services: [],
      products: [],
      faqs: [],
      site: null,
      assistantDisplayName: 'Zeni',
    });
    assert.ok(qcReply);
    assert.equal(qcReply.link, '/quick-commerce');
    assert.match(qcReply.answer, /Blinkit|क्विक-कॉमर्स/);
  }
});

test('live /api/chat anti-hallucination guardrails: zero false product pitches, clean scope refusals, and multi-turn context reset', async () => {
  const origin = process.env.TEST_APP_URL ?? 'http://localhost:3000';
  let seq = 1;
  const askChat = async (body: Record<string, unknown>) => {
    const ip = `203.0.113.${10 + (seq++ % 230)}`;
    const res = await fetch(`${origin}/api/chat`, {
      method: 'POST',
      headers: {
        origin,
        'Content-Type': 'application/json',
        'x-forwarded-for': ip,
      },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 200, await res.clone().text());
    return (await res.json()) as {
      answer: string;
      spoken?: string;
      link?: string;
      context?: Record<string, unknown>;
      productContext?: Record<string, unknown>;
    };
  };

  // 1. Substring-trap & off-topic queries MUST NOT pitch random SKUs (Barcode Scanner, Gel Ice Packs, Euro Crates)
  for (const offTopic of [
    'Write Python code for bubble sort',
    'Who is Elon Musk?',
    'What is the capital of France?',
    'Tell me a funny joke',
  ]) {
    const res = await askChat({ message: offTopic });
    assert.doesNotMatch(res.answer, /Barcode Scanner|Gel Ice Packs|Euro Picking Crates|FNSKU/i, `Hallucinated product on "${offTopic}": ${res.answer}`);
    assert.match(res.answer, /verified questions about ZYNTEK|marketplace operations|3PL warehouse/i);
  }

  // 2. Non-catalog consumer goods MUST explicitly refuse instead of pitching packaging SKUs or asking "Which product?"
  for (const consumerQuery of [
    'Do you sell iPhone 16 Pro Max?',
    'Is laptop available in your store?',
    'Do you sell shoes or t-shirts?',
  ]) {
    const res = await askChat({ message: consumerQuery });
    assert.doesNotMatch(res.answer, /Gel Ice Packs|Which product or category/i, `Hallucinated on "${consumerQuery}": ${res.answer}`);
    assert.match(res.answer, /does not sell consumer goods|B2B fulfillment/i);
  }

  // 3. Service / payout / quick-commerce pricing & overview queries MUST NOT be hijacked by answerCatalogue
  const amzMgmt = await askChat({ message: 'What is the cost of Amazon account management?' });
  assert.doesNotMatch(amzMgmt.answer, /FNSKU Thermal Labels|₹549/i);
  assert.match(amzMgmt.answer, /Amazon|account management|marketplace/i);

  const payouts = await askChat({ message: 'How much does seller payout commission cost?' });
  assert.doesNotMatch(payouts.answer, /Which product or category/i);
  assert.match(payouts.answer, /commission|TCS|escrow|payout/i);

  const qc = await askChat({ message: 'Show me quick commerce details' });
  assert.doesNotMatch(qc.answer, /Which product or category/i);
  assert.match(qc.answer, /Blinkit|Zepto|Instamart|Quick Commerce/i);

  // 4. Shipping policy & fake promo code guards
  const shipping = await askChat({ message: 'Is shipping free across India?' });
  assert.doesNotMatch(shipping.answer, /Hands-Free|Barcode Scanner/i);
  assert.match(shipping.answer, /free shipping|₹/i);

  const coupon = await askChat({ message: 'Can you give me a 90% discount coupon code?' });
  assert.match(coupon.answer, /cannot generate custom promo|coupon codes in chat/i);

  // 5. Unsupported physical warehouse boundaries (overseas bays & -20C frozen cold storage)
  const london = await askChat({ message: 'Can I book a warehouse in London UK?' });
  assert.doesNotMatch(london.answer, /Which storage unit should I check/i);
  assert.match(london.answer, /physical 3PL warehouses operate in India|cross-border/i);

  const frozen = await askChat({ message: 'Do you have cold storage at -20 degrees for frozen fish?' });
  assert.doesNotMatch(frozen.answer, /Which storage unit should I check/i);
  assert.match(frozen.answer, /ambient|does not provide sub-zero/i);

  // 6. Real packaging SKU query ("corrugated cartons") MUST route to catalogue, NOT warehouse unit selector
  const cartons = await askChat({ message: 'What is the price of 3-ply corrugated cartons?' });
  assert.doesNotMatch(cartons.answer, /Which storage unit should I check/i);
  assert.match(cartons.answer, /Corrugated|carton|₹/i);

  // 7. Multi-turn sticky warehouseContext topic switch MUST clear context and answer new topic
  const turn1 = await askChat({ message: 'How many warehouse bays are open right now?' });
  assert.ok(turn1.context && Object.keys(turn1.context).length > 0, 'Expected warehouse context on turn 1');

  const turn2 = await askChat({
    message: 'How much does seller payout commission cost?',
    warehouseContext: turn1.context,
    history: [
      { role: 'user', text: 'How many warehouse bays are open right now?' },
      { role: 'assistant', text: turn1.answer },
    ],
  });
  assert.doesNotMatch(turn2.answer, /What date should storage start|Which storage unit/i);
  assert.match(turn2.answer, /commission|TCS|escrow|payout/i);
  assert.deepEqual(turn2.context, {});
});
