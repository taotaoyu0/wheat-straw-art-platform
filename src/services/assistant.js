// AI 定制顾问 / AI custom advisor.
//
// `chat()` is a deliberately local, deterministic assistant: keyword rules, no network, no stored
// chat. `advise()` is the same engine with an optional parameter pass from an OpenAI-compatible
// model, inert until ASSISTANT_LLM_API_KEY is set (see src/services/advisor-llm.js). Either way the
// numbers, the photograph and the shipment come from this process, never from the model.
// It reads the visitor's sentence, picks the closest straw motif, prices it with the very same
// model the quote page uses, and returns a freshly rendered straw-inlay concept drawing (SVG).
// The point is the loop "say something → see a drawing → see a price", which is what a buyer
// abroad cannot get from a static catalogue.
const { strawPanel, hash } = require('../art');
const pricing = require('./pricing');
const logistics = require('./logistics');
const images = require('../images');
const workData = require('../data/works.json');
const i18n = require('../i18n');
const advisorLlm = require('./advisor-llm');

const COUNTRY_CODES = pricing.listCountries().map((entry) => entry.code);

const MAX_INPUT = 480;
const DEFAULT_MOTIF = 'chrysanthemum-bird';
const DEFAULT_SIZE = { width: 45, height: 60 };
const DEFAULT_GRADE = 'AA';
const DEFAULT_FRAMING = 'museum';
const DEFAULT_COUNTRY = 'DE';
const ART = { width: 560, height: 380 };

// Keyword tables are intentionally stem-based: "chrysanthem", "pájaro", "cheval" all match the
// inflected forms a real visitor types. Chinese uses single characters where they are unambiguous.
const MOTIF_KEYWORDS = {
  'chrysanthemum-bird': ['菊', '花鸟', '鲜花', '花朵', '花', '小鸟', 'chrysanthem', 'flower', 'floral', 'bird', 'fleur', 'oiseau', 'flor', 'pájaro', 'pajaro', 'blume', '花鳥', '小鳥', '鳥', '국화', '화조', '새', '꽃'],
  'panda-bamboo': ['熊猫', '竹', 'panda', 'bamboo', 'bambú', 'bambu', 'パンダ', '판다', '대나무'],
  horse: ['骏马', '八骏', '马到', 'horse', 'steed', 'cheval', 'caballo', '馬', '駿馬', '준마', '팔준마'],
  huangshan: ['山水', '云海', '黄山', '山峦', '风景', 'mountain', 'landscape', 'montagne', 'paysage', 'paisaje', 'berg', '雲海', '黄山', '산수', '운해', '황산'],
  apsara: ['飞天', '敦煌', '舞蹈', 'apsara', 'dunhuang', 'dance', 'danse', 'danza', '飛天', '비천', '둔황'],
  'opera-mask': ['脸谱', '京剧', 'opera', 'mask', 'masque', 'máscara', 'maschera', '隈取', '京劇', 'お面', '분장', '경극', '가면'],
  'river-bridge': ['清明上河', '虹桥', '古镇', 'bridge', 'river', 'pont', 'puente', 'brücke', '虹橋', '청명상하', '홍교'],
  geometric: ['几何', '抽象', '现代', 'geometric', 'abstract', 'géométrie', 'geometría', 'abstrakt', '幾何', '抽象', '기하', '추상'],
  logo: ['logo', '标志', '徽标', '品牌', '商标', 'brand', 'monogram', 'marque', 'marca', 'empresa', 'ロゴ', 'ブランド', 'マーク', '로고', '브랜드', '마크'],
};

// Intent cues, checked in priority order. Tracking numbers are handled separately.
const INTENT_CUES = [
  { intent: 'price', words: ['报价', '价格', '多少钱', '费用', '贵不贵', 'price', 'cost', 'quote', 'how much', 'prix', 'combien', 'tarif', 'precio', 'cuánto', 'cuanto', '価格', '値段', 'いくら', '見積', '料金', '가격', '얼마', '견적', '비용'] },
  { intent: 'craft', words: ['工艺', '材质', '材料', '怎么做', '制作过程', '麦秆', 'craft', 'material', 'technique', 'how is it made', 'paille', 'matériau', 'fabrication', 'paja', 'técnica', 'tecnica', '工芸', '素材', '技法', '作り方', '공예', '재료', '기법'] },
  { intent: 'gift', words: ['送礼', '礼物', '纪念日', '婚礼', '乔迁', 'gift', 'present', 'wedding', 'anniversary', 'cadeau', 'mariage', 'regalo', 'boda', 'aniversario', '贈り物', 'ギフト', 'プレゼント', '記念', '선물', '기념', '결혼'] },
  { intent: 'wholesale', words: ['批发', '批量', '企业', '团购', 'b2b', 'wholesale', 'bulk', 'corporate', 'grossiste', 'entreprise', 'mayorista', 'empresa', '卸', '法人', '大量', '도매', '법인', '대량'] },
  { intent: 'size', words: ['尺寸', '多大', '规格', 'size', 'dimension', 'taille', 'tamaño', 'tamano', 'サイズ', '寸法', '大きさ', '크기', '사이즈'] },
  { intent: 'draw', words: ['画', '绘制', '生成', '来一张', '看看效果', 'draw', 'sketch', 'paint', 'dessin', 'dibuj', '描', '見せ', '作って', '그려', '보여', '만들어'] },
  { intent: 'human', words: ['人工', '真人', '客服', 'human', 'agent', 'person', 'personne', 'persona', 'humano', '担当', 'オペレーター', '상담원', '담당', '직원'] },
  { intent: 'greeting', words: ['你好', '您好', '在吗', 'hi', 'hello', 'hey', 'bonjour', 'salut', 'hola', 'buenos', 'こんにちは', 'こんばんは', 'はじめまして', '안녕', '반가'] },
];

// Motif → pricing theme. A motif missing here gets an undefined theme, which makes
// pricing.quote() fail and the reply silently drop to assistant.replies.priceFallback.
const MOTIF_THEME = {
  'chrysanthemum-bird': 'floral',
  'panda-bamboo': 'floral',
  horse: 'figure',
  huangshan: 'landscape',
  apsara: 'figure',
  'opera-mask': 'abstract',
  'river-bridge': 'figure',
  geometric: 'abstract',
  logo: 'logo',
};

// `tracking` is deliberately absent: answering it needs the literal WSA number from the
// sentence, so no external pass may claim that intent on its own.
const INTENT_IDS = ['price', 'craft', 'gift', 'wholesale', 'size', 'draw', 'human', 'greeting', 'fallback'];

const TRACKING_RE = /\bWSA-\d{4}-\d{4}\b/i;
const SIZE_RE = /(\d{2,3})\s*(?:cm)?\s*[x×*]\s*(\d{2,3})/i;
const QTY_RE = /(\d{1,3})\s*(?:件|pcs|pieces|pièces|piezas)/i;

function clampMessage(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .trim()
    .slice(0, MAX_INPUT);
}

function detectMotif(text) {
  const lowered = text.toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const [motif, words] of Object.entries(MOTIF_KEYWORDS)) {
    let score = 0;
    for (const word of words) if (lowered.includes(word)) score += word.length > 2 ? 2 : 1;
    if (score > bestScore) {
      best = motif;
      bestScore = score;
    }
  }
  return best;
}

function detectIntent(text) {
  const lowered = text.toLowerCase();
  for (const cue of INTENT_CUES) {
    if (cue.words.some((word) => lowered.includes(word))) return cue.intent;
  }
  return 'fallback';
}

// Country detection uses the localized country names plus ISO codes, longest name first so that
// "United Kingdom" wins over a stray "king" style partial match.
function detectCountry(text, locale) {
  const lowered = text.toLowerCase();
  const countries = pricing.listCountries();
  const candidates = [];
  for (const country of countries) {
    const names = [country.names[locale], country.names.en, country.code].filter(Boolean);
    for (const name of names) candidates.push({ code: country.code, name: String(name).toLowerCase() });
  }
  candidates.sort((a, b) => b.name.length - a.name.length);
  const hit = candidates.find((entry) => entry.name.length > 1 && lowered.includes(entry.name));
  return hit ? hit.code : null;
}

function detectSize(text) {
  const match = SIZE_RE.exec(text.replace(/\s+/g, ' '));
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (width < 10 || width > 200 || height < 10 || height > 200) return null;
  return { width, height };
}

function chips(locale) {
  return [0, 1, 2, 3].map((index) => i18n.translate(locale, `assistant.chips.${index}`));
}

function quoteHref(locale, spec) {
  const params = new URLSearchParams({
    width: String(spec.width),
    height: String(spec.height),
    grade: spec.grade,
    theme: spec.theme,
    framing: spec.framing,
    country: spec.country,
    quantity: String(spec.quantity || 1),
  });
  return `/${locale}/custom?${params.toString()}`;
}

// The advisor shows a real archive photo of the closest genre rather than a vector sketch.
function pickReference(motif) {
  const exact = workData.find((work) => work.motif === motif);
  if (exact) return exact;
  return workData.find((work) => work.id === 'peacock') || workData[0];
}

function buildArtwork(locale, message, motif, size) {
  const work = pickReference(motif);
  const artInfo = images.resolveArt(work);
  const motifName = i18n.translate(locale, `assistant.motifs.${motif}`);
  const title = i18n.translate(locale, `works.items.${work.id}.title`);
  const base = { motif, motifName, cm: { width: size.width, height: size.height } };

  // Prefer a real photograph of an archived piece: the advisor answers with a picture the visitor
  // could actually receive, not a vector mock-up. The parametric SVG stays as the fallback for a
  // deployment where the photo archive has not been filled in yet.
  if (artInfo.kind === 'photo') {
    return {
      ...base,
      mode: 'photo',
      photo: { src: artInfo.src, workId: work.id, title, credit: artInfo.credit },
    };
  }

  const seed = `assistant:${locale}:${motif}:${size.width}x${size.height}:${hash(message)}`;
  return {
    ...base,
    mode: 'concept',
    width: ART.width,
    height: ART.height,
    svg: strawPanel(seed, { width: ART.width, height: ART.height, motif, alt: title }),
  };
}

// `hints` is the optional parameter pass from a language model (see advise). Everything in it is
// validated by src/services/advisor-llm.js first, and any field the model did not answer falls back
// to the keyword rules, so the engine keeps working with no model configured at all.
function chat({ message, lang, hints } = {}) {
  const locale = i18n.isSupported(lang) ? lang : i18n.DEFAULT_LOCALE;
  const text = clampMessage(message);
  if (!text) {
    return { ok: false, status: 400, error: 'assistant.errors.empty', lang: locale };
  }

  const t = (key, vars) => i18n.translate(locale, key, vars);
  const picked = (value, fallback) => (value == null ? fallback : value);
  const motif = picked(hints && hints.motif, detectMotif(text)) || DEFAULT_MOTIF;
  const size = picked(hints && hints.size, detectSize(text)) || { ...DEFAULT_SIZE };
  const country = picked(hints && hints.country, detectCountry(text, locale)) || DEFAULT_COUNTRY;
  const quantityMatch = QTY_RE.exec(text);
  const quantity = picked(
    hints && hints.quantity,
    quantityMatch ? Math.min(50, Math.max(1, Number(quantityMatch[1]))) : 1
  );
  const trackingMatch = TRACKING_RE.exec(text);
  const intent = trackingMatch ? 'tracking' : picked(hints && hints.intent, detectIntent(text));

  const theme = MOTIF_THEME[motif];
  const spec = { width: size.width, height: size.height, grade: DEFAULT_GRADE, theme, framing: DEFAULT_FRAMING, country, quantity };

  const estimate = pricing.quote(spec);
  const countryRecord = pricing.country(country);
  const currency = (i18n.dictionary(locale).meta || {}).currencyPrimary || 'CNY';
  const vars = {
    w: size.width,
    h: size.height,
    motif: i18n.translate(locale, `assistant.motifs.${motif}`),
    grade: i18n.translate(locale, `custom.grades.${DEFAULT_GRADE}`),
    theme: i18n.translate(locale, `custom.themes.${theme}`),
    framing: i18n.translate(locale, `custom.framingOptions.${DEFAULT_FRAMING}`),
    country: i18n.countryName(countryRecord, locale),
    quantity,
  };

  if (estimate.ok) {
    vars.price = i18n.formatMoney(estimate.lines.total, currency, locale);
    vars.days = estimate.days.production;
    vars.transit = `${estimate.days.transitMin}–${estimate.days.transitMax}`;
    vars.arrival = i18n.formatDate(estimate.arrival.earliest, locale);
  }

  let reply;
  let artwork = null;
  let shipment = null;

  if (intent === 'tracking') {
    const tracked = logistics.track(trackingMatch[0].toUpperCase(), locale);
    if (tracked.ok) {
      shipment = tracked.shipment;
      const status = i18n.translate(locale, `logistics.statuses.${shipment.status}`);
      reply = t('assistant.replies.track', {
        no: shipment.trackingNo,
        status,
        eta: i18n.formatDate(shipment.eta, locale),
      });
    } else {
      reply = t('assistant.replies.trackMissing');
    }
  } else if (intent === 'price' || intent === 'gift' || intent === 'wholesale') {
    reply = t(`assistant.replies.${intent}`, vars);
    if (!estimate.ok) reply = t('assistant.replies.priceFallback');
    artwork = buildArtwork(locale, text, motif, size);
  } else if (intent === 'craft' || intent === 'size' || intent === 'human' || intent === 'greeting' || intent === 'fallback') {
    reply = intent === 'fallback' ? t('assistant.replies.fallback', vars) : t(`assistant.replies.${intent}`, vars);
    artwork = buildArtwork(locale, text, motif, size);
  } else {
    reply = t('assistant.replies.draw', vars);
    artwork = buildArtwork(locale, text, motif, size);
  }

  const result = {
    ok: true,
    lang: locale,
    intent,
    reply,
    motif,
    motifName: vars.motif,
    artwork,
    chips: chips(locale),
    links: {
      custom: quoteHref(locale, spec),
      track: `/${locale}/track`,
      works: `/${locale}/works`,
    },
  };

  // The quote card only rides along when the visitor actually asked about a piece (or asked to see
  // one); a greeting or a tracking answer should not be upsold.
  if (estimate.ok && ['price', 'gift', 'wholesale', 'draw'].includes(intent)) {
    result.quote = {
      currency,
      totalCny: estimate.lines.total,
      totalFormatted: vars.price,
      productionDays: estimate.days.production,
      transitDays: [estimate.days.transitMin, estimate.days.transitMax],
      arrival: { earliest: estimate.arrival.earliest, latest: estimate.arrival.latest },
      country,
      countryLabel: vars.country,
      width: size.width,
      height: size.height,
      grade: DEFAULT_GRADE,
      theme,
      framing: DEFAULT_FRAMING,
      quantity,
    };
  }
  if (shipment) result.shipment = { trackingNo: shipment.trackingNo, status: shipment.status, eta: shipment.eta };

  return result;
}

// One model pass over the same sentence, then straight back into chat(). The model is only ever
// asked for the four parameters the keyword rules can misread; price, photo and shipment stay
// server-local. Returns the pure rule result whenever no model is configured, the call fails, or
// the payload does not validate — and stores nothing either way.
async function advise({ message, lang } = {}) {
  const text = clampMessage(message);
  if (!text || !advisorLlm.enabled()) return chat({ message: text, lang });

  const locale = i18n.isSupported(lang) ? lang : i18n.DEFAULT_LOCALE;
  let hints = null;
  try {
    hints = await advisorLlm.extract({
      text,
      locale,
      motifs: Object.keys(MOTIF_KEYWORDS),
      intents: INTENT_IDS,
      countries: COUNTRY_CODES,
    });
  } catch (err) {
    console.warn('[advisor] model pass skipped:', err && err.message);
  }
  return chat({ message: text, lang: locale, hints });
}

module.exports = {
  chat,
  advise,
  detectMotif,
  detectIntent,
  detectSize,
  detectCountry,
  clampMessage,
  MAX_INPUT,
  DEFAULT_MOTIF,
  MOTIF_THEME,
  INTENT_IDS,
};