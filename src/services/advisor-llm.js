// Optional parameter pass for the AI advisor, against any OpenAI-compatible chat endpoint.
//
// Inert unless ASSISTANT_LLM_API_KEY is set, so the local rule engine (and CI, which has no
// secrets) behaves exactly as before. This module only ever extracts parameters: prices, transit
// days, photographs and shipments are computed by the calling service, and any other field the
// model returns is dropped here rather than passed on.
//
// Environment:
//   ASSISTANT_LLM_API_KEY    absent  → the whole model pass is skipped
//   ASSISTANT_LLM_BASE_URL   default https://api.openai.com/v1
//   ASSISTANT_LLM_MODEL      default gpt-4o-mini
//   ASSISTANT_LLM_TIMEOUT_MS default 4000 (keep it below the serverless wall clock)
//   ASSISTANT_LLM_MAX_TOKENS default 200
const DEFAULTS = {
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  timeoutMs: 4000,
  maxTokens: 200,
};

const SIZE_LIMITS = { min: 10, max: 200 };
const QUANTITY_LIMITS = { min: 1, max: 50 };

function enabled(env = process.env) {
  return Boolean(env.ASSISTANT_LLM_API_KEY);
}

function config(env = process.env) {
  return {
    apiKey: env.ASSISTANT_LLM_API_KEY || '',
    baseUrl: (env.ASSISTANT_LLM_BASE_URL || DEFAULTS.baseUrl).replace(/\/$/, ''),
    model: env.ASSISTANT_LLM_MODEL || DEFAULTS.model,
    timeoutMs: Number(env.ASSISTANT_LLM_TIMEOUT_MS) > 0 ? Number(env.ASSISTANT_LLM_TIMEOUT_MS) : DEFAULTS.timeoutMs,
    maxTokens: Number(env.ASSISTANT_LLM_MAX_TOKENS) > 0 ? Number(env.ASSISTANT_LLM_MAX_TOKENS) : DEFAULTS.maxTokens,
  };
}

const SYSTEM_PROMPT = [
  'You extract structured parameters for a wheat-straw-art (麦秆画) commissioning advisor.',
  'Answer with a single JSON object and nothing else. Allowed keys:',
  'motif, size {width,height} in cm, country (ISO-3166 alpha-2), quantity (integer), intent.',
  'Use only values from the allowed lists and omit a key when the visitor did not state it.',
  'Never produce prices, totals, discounts or delivery dates: those are computed by other code.',
].join(' ');

function buildMessages({ text, locale, motifs, intents, countries }) {
  const request = {
    locale,
    allowed_motifs: motifs,
    allowed_intents: intents,
    allowed_countries: countries,
    visitor_message: text,
  };
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: JSON.stringify(request) },
  ];
}

const wholeNumber = (value) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : NaN);
const inRange = (value, { min, max }) => Number.isFinite(value) && value >= min && value <= max;
const oneOf = (value, list) => (typeof value === 'string' && list.includes(value) ? value : undefined);

// Tolerates a fenced block or surrounding prose, because smaller hosted models add both.
function readJsonObject(content) {
  if (content && typeof content === 'object') return content;
  if (typeof content !== 'string' || !content.trim()) return null;
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (err) {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1));
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (inner) {
      return null;
    }
  }
}

// Pure so the validation rules are testable without touching the network.
function parseResponse(content, { motifs, intents, countries }) {
  const raw = readJsonObject(content);
  if (!raw) return null;

  const hints = {};

  const motif = oneOf(raw.motif, motifs);
  if (motif) hints.motif = motif;

  if (raw.size && typeof raw.size === 'object') {
    const width = wholeNumber(Number(raw.size.width));
    const height = wholeNumber(Number(raw.size.height));
    if (inRange(width, SIZE_LIMITS) && inRange(height, SIZE_LIMITS)) hints.size = { width, height };
  }

  const country = typeof raw.country === 'string' ? raw.country.toUpperCase().slice(0, 2) : null;
  if (country && countries.includes(country)) hints.country = country;

  const quantity = wholeNumber(Number(raw.quantity));
  if (inRange(quantity, QUANTITY_LIMITS)) hints.quantity = quantity;

  const intent = oneOf(raw.intent, intents);
  if (intent) hints.intent = intent;

  return Object.keys(hints).length ? hints : null;
}

async function extract({ text, locale, motifs, intents, countries, env = process.env, fetchImpl = fetch } = {}) {
  if (!enabled(env)) return null;
  const cfg = config(env);

  const response = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      messages: buildMessages({ text, locale, motifs, intents, countries }),
      temperature: 0,
      response_format: { type: 'json_object' },
      max_tokens: cfg.maxTokens,
    }),
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });

  if (!response.ok) {
    const error = new Error(`model answered ${response.status}`);
    error.name = 'AdvisorHttpStatus';
    throw error;
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  return parseResponse(content, { motifs, intents, countries });
}

module.exports = { enabled, config, extract, parseResponse, buildMessages, DEFAULTS, SYSTEM_PROMPT };
