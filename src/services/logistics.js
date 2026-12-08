const countryData = require('../data/countries.json');
const shipmentSeeds = require('../data/shipments.json').shipments;
const pricing = require('./pricing');

const TRACKING_PATTERN = /^WSA-(\d{4})-(\d{4})$/i;
const MILESTONES = countryData.milestones;
const COUNTRIES = countryData.countries;
const CARRIERS = countryData.carriers;
const SAFE_HUMIDITY = { min: 45, max: 60 };
const SAFE_TEMPERATURE = { min: 15, max: 25 };
const SHOCK_ALERT_G = 3;
const PLACE_KEYS = { origin: 'origin', transit: 'linehaul', destination: 'destination' };

// Day offsets from "order confirmed": production steps are fixed, the international leg follows
// the destination's transit band, so a Tokyo and a Cape Town shipment drift apart realistically.
function anchorsFor(transitMin) {
  const lineHaul = 10;
  return [0, 6, 8, 9, lineHaul, lineHaul + transitMin, lineHaul + transitMin + 1, lineHaul + transitMin + 2];
}

function seedFrom(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function prng(seedValue) {
  let a = seedValue;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRandom(trackingNo) {
  return prng(seedFrom(normalise(trackingNo)));
}

function normalise(trackingNo) {
  return String(trackingNo || '').trim().toUpperCase().replace(/\s+/g, '');
}

function isValidFormat(trackingNo) {
  return TRACKING_PATTERN.test(normalise(trackingNo));
}

function resolveName(value, locale) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  return value[locale] || value.en || value['zh-CN'] || null;
}

function addDays(base, days, hourShift = 0) {
  const date = new Date(base);
  date.setDate(date.getDate() + days);
  date.setHours(date.getHours() + hourShift);
  return date.toISOString();
}

function deriveStatus(progressIndex, override) {
  if (override) return override;
  if (progressIndex <= 1) return 'production';
  if (progressIndex <= 3) return 'packed';
  if (progressIndex === 4) return 'in_transit';
  if (progressIndex <= 6) return 'out_for_delivery';
  return 'delivered';
}

function buildTimeline({ start, progressIndex, country, rand, ageDays, productionExtra }) {
  const anchors = anchorsFor(country.transitDays[0]);
  const now = Date.now();
  return MILESTONES.map((milestone, index) => {
    const done = index <= progressIndex;
    const shift = index >= 4 ? productionExtra : 0;
    const jitter = Math.round(rand() * 2);
    // Completed steps may never sit in the future, so the offset is capped just inside the age
    // of the shipment; anything still pending keeps its planned date.
    const offset = done ? Math.min(anchors[index] + jitter, Math.max(ageDays - 0.5, 0)) + shift : anchors[index] + jitter + shift;
    let time = start.getTime() + offset * 86400000 + (9 + index) * 3600000;
    if (done && time > now) time = now - (MILESTONES.length - index) * 3600000;
    const stamp = new Date(time).toISOString();
    return {
      key: milestone.key,
      placeKey: PLACE_KEYS[milestone.place] || 'destination',
      at: done ? stamp : null,
      plannedAt: done ? null : stamp,
      done,
      current: index === progressIndex,
    };
  });
}

function buildCondition(condition, status) {
  const value = condition || {};
  const temperature = Number(value.temperatureC ?? 21);
  const humidity = Number(value.humidityPct ?? 52);
  const shock = Number(value.peakShockG ?? 1.2);

  const outOfRange = [];
  if (humidity > SAFE_HUMIDITY.max || humidity < SAFE_HUMIDITY.min) outOfRange.push('humidity');
  if (temperature > SAFE_TEMPERATURE.max || temperature < SAFE_TEMPERATURE.min) outOfRange.push('temperature');
  if (shock >= SHOCK_ALERT_G) outOfRange.push('shock');

  const alerts = [];
  if (status === 'customs_hold') alerts.push('customs_hold');
  if (outOfRange.includes('humidity')) alerts.push('humidity_high');
  if (outOfRange.includes('shock')) alerts.push('shock');
  if (!alerts.length) alerts.push('on_time');

  const trend = Array.from({ length: 6 }, (_, i) => {
    const drift = Math.sin((i + 1) / 1.7) * (outOfRange.includes('humidity') ? 6 : 2.4);
    return {
      hoursAgo: (5 - i) * 6,
      temperatureC: Math.round((temperature + drift * 0.4) * 10) / 10,
      humidityPct: Math.round((humidity + drift) * 10) / 10,
    };
  });

  return {
    temperatureC: temperature,
    humidityPct: humidity,
    peakShockG: shock,
    shockNote: value.shockEvent || null,
    safeRange: { temperatureC: SAFE_TEMPERATURE, humidityPct: SAFE_HUMIDITY, shockAlertG: SHOCK_ALERT_G },
    outOfRange,
    alerts,
    requiresAction: alerts.some((alert) => alert !== 'on_time'),
    trend,
  };
}

function assemble(seed, { locale, sample }) {
  const trackingNo = normalise(seed.trackingNo);
  const country = pricing.country(seed.country) || COUNTRIES[0];
  const carrier = CARRIERS.find((entry) => entry.id === seed.carrier) || CARRIERS[0];
  const rand = makeRandom(trackingNo);
  const pieces = seed.pieces || 1;
  const framing = seed.framing || 'wood';
  const depthCm = pricing.FRAMING_DEPTH[framing];
  const progressIndex = Math.min(seed.progressIndex, MILESTONES.length - 1);
  const anchors = anchorsFor(country.transitDays[0]);

  const start = new Date();
  // Completed events must never sit in the future, so the origin date is pushed back
  // to at least two days after the last completed milestone.
  const productionExtra = seed.productionExtra || 0;
  const minAge = progressIndex >= 2 ? anchors[progressIndex] + 2 : seed.daysAgo;
  const ageDays = Math.max(seed.daysAgo, minAge);
  start.setDate(start.getDate() - ageDays);

  const status = deriveStatus(progressIndex, seed.status || (seed.customsStatus === 'hold' ? 'customs_hold' : undefined));
  const timeline = buildTimeline({ start, progressIndex, country, rand, ageDays, productionExtra });
  if (status === 'customs_hold') {
    // A held shipment is stuck *at* clearance: the milestone is current, not completed.
    const pending = timeline.find((event) => event.key === 'import_customs' && !event.done);
    if (pending) {
      timeline.forEach((event) => { event.current = false; });
      pending.current = true;
    }
  }
  const completed = timeline.filter((event) => event.done);
  const lastUpdate = completed.length ? completed[completed.length - 1].at : timeline[0].plannedAt;
  const deliveredAt = timeline[timeline.length - 1].at;
  const eta = progressIndex === MILESTONES.length - 1 && deliveredAt ? deliveredAt : addDays(start, anchors[anchors.length - 1] + productionExtra, 9);

  const areaM2 = (seed.width * seed.height) / 10000;
  const actualKg = Math.round(((0.35 + areaM2 * 1.6 + pricing.FRAMING_WEIGHT[framing]) * pieces) * 100) / 100;
  const volumetricKg = Math.round((((seed.width + 8) * (seed.height + 8) * depthCm * pieces) / 6000) * 100) / 100;

  return {
    trackingNo,
    locale,
    sample,
    source: seed.source || (sample ? 'synthetic' : 'demo'),
    createdAt: start.toISOString(),
    lastUpdate,
    eta,
    status,
    carrier: carrier.name,
    carrierService: resolveName(carrier.service, locale),
    awb: `${900 + Math.floor(rand() * 99)}-${Math.floor(rand() * 90000000) + 10000000}`,
    origin: { city: resolveName(countryData.originCity, locale), country: 'CN' },
    destination: { city: country.city, country: country.code, countryName: resolveName(country.names, locale), zone: country.zone },
    artwork: { theme: seed.theme, grade: seed.grade, framing, widthCm: seed.width, heightCm: seed.height },
    pieces,
    weight: { actualKg, volumetricKg, chargeableKg: Math.max(actualKg, volumetricKg), unit: 'kg' },
    box: { widthCm: seed.width + 8, heightCm: seed.height + 8, depthCm },
    customs: {
      hsCode: countryData.hsCode,
      declaredCny: seed.declaredCny ?? null,
      status: seed.customsStatus === 'hold' || status === 'customs_hold' ? 'hold' : completed.some((event) => event.key === 'import_customs') ? 'released' : 'declared',
      note: resolveName(seed.customsNote, locale),
      fumigation: 'ISPM 15 (HT)',
      broker: 'Platform customs desk',
    },
    timeline,
    condition: buildCondition(seed.condition, status),
  };
}

// A well-formed ID outside the demo set is synthesised from its own hash and priced through the
// same model as the quote form, so the two screens never disagree for the same artwork.
function synthesise(trackingNo) {
  const rand = makeRandom(trackingNo);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const country = pick(COUNTRIES);
  const grade = pick(['A', 'AA', 'AAA']);
  const theme = pick(Object.keys(pricing.THEME_FACTOR));
  const framing = pick(Object.keys(pricing.FRAMING_COST));
  const width = 30 + Math.floor(rand() * 12) * 5;
  const height = 40 + Math.floor(rand() * 12) * 5;
  const pieces = 1 + Math.floor(rand() * 4);
  const progressIndex = Math.floor(rand() * 8);
  const rush = rand() > 0.75;
  const estimate = pricing.quote({ width, height, grade, theme, framing, quantity: pieces, country: country.code, rush });
  const customsHold = progressIndex >= 4 && rand() > 0.75;

  return {
    trackingNo,
    country: country.code,
    carrier: pick(CARRIERS).id,
    progressIndex,
    daysAgo: 2 + Math.floor(rand() * 28),
    theme,
    grade,
    framing,
    width,
    height,
    pieces,
    declaredCny: estimate.ok ? estimate.lines.subtotal : Math.round(width * height * 0.9),
    status: customsHold ? 'customs_hold' : undefined,
    customsNote: customsHold
      ? {
          'zh-CN': '海关要求补充作品材质与产地说明',
          en: 'Additional material and origin statement requested',
          fr: "Déclaration complémentaire de matière et d'origine demandée",
          es: 'Se pide declaración adicional de material y origen',
        }
      : null,
    condition: {
      temperatureC: 16 + Math.round(rand() * 14),
      humidityPct: 42 + Math.round(rand() * 30),
      peakShockG: Math.round((0.6 + rand() * 4.4) * 10) / 10,
    },
  };
}

const demoIndex = new Map(shipmentSeeds.map((seed) => [normalise(seed.trackingNo), seed]));
const sessionOrders = new Map();

function registerOrder(order) {
  sessionOrders.set(normalise(order.trackingNo), { ...order, source: 'session' });
}

function getOrder(trackingNo) {
  return sessionOrders.get(normalise(trackingNo)) || null;
}

function track(rawNo, locale = 'zh-CN') {
  const trackingNo = normalise(rawNo);
  if (!trackingNo) return { ok: false, errorKey: 'logistics.errors.empty' };
  if (!isValidFormat(trackingNo)) return { ok: false, errorKey: 'logistics.errors.invalidFormat', trackingNo };

  const seed = demoIndex.get(trackingNo);
  if (seed) return { ok: true, shipment: assemble({ ...seed, trackingNo }, { locale, sample: false }) };

  const order = sessionOrders.get(trackingNo);
  if (order) return { ok: true, shipment: assemble({ ...order, trackingNo }, { locale, sample: false }) };

  return { ok: true, shipment: assemble(synthesise(trackingNo), { locale, sample: true }) };
}

function trackMany(numbers, locale) {
  const list = Array.isArray(numbers) ? numbers.slice(0, 20) : [];
  return list.map((number) => ({ input: normalise(number), result: track(number, locale) }));
}

module.exports = {
  track,
  trackMany,
  isValidFormat,
  normalise,
  registerOrder,
  getOrder,
  demoNumbers: shipmentSeeds.map((seed) => seed.trackingNo),
  TRACKING_PATTERN: TRACKING_PATTERN.source,
  SAFE_HUMIDITY,
  SAFE_TEMPERATURE,
};
