const countryData = require('../data/countries.json');

const COUNTRIES = countryData.countries;
const COUNTRY_INDEX = new Map(COUNTRIES.map((country) => [country.code, country]));

// Sample pricing model — CNY. Rates are per cm² of panel area and encode "hours of hand work",
// which is why grade and subject both scale the labour line.
const GRADE_RATE = { A: 0.55, AA: 1.15, AAA: 2.35 };
const GRADE_DAYS = { A: 7, AA: 12, AAA: 20 };
const THEME_FACTOR = {
  floral: 1.0,
  landscape: 1.1,
  figure: 1.45,
  calligraphy: 0.95,
  abstract: 1.0,
  logo: 1.25,
  photo: 1.35,
};
const FRAMING_COST = { none: 0, wood: 180, metal: 320, museum: 560 };
const FRAMING_WEIGHT = { none: 0.2, wood: 1.8, metal: 2.4, museum: 3.6 };
const FRAMING_DEPTH = { none: 5, wood: 8, metal: 8, museum: 10 };
const FX = { CNY: 1, USD: 7.15, EUR: 7.75, JPY: 0.048, KRW: 0.0053 };
const PACKING_BASE = 90;
const PACKING_PER_M2 = 120;
const RUSH_LABOUR_RATE = 0.18;
const MIN_FREIGHT_CNY = 180;
const LIMITS = { minSide: 10, maxSide: 200, minQty: 1, maxQty: 500 };

function round(value) {
  return Math.round(value);
}

function volumeWeightCm3(width, height, depth, pieces) {
  return (width + 8) * (height + 8) * depth * pieces;
}

function discountRate(qty) {
  if (qty >= 10) return 0.88;
  if (qty >= 5) return 0.93;
  if (qty >= 2) return 0.97;
  return 1;
}

function toNumber(value, fallback) {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function validate(params) {
  const errors = [];
  const width = toNumber(params.width, NaN);
  const height = toNumber(params.height, NaN);
  const qty = toNumber(params.quantity, 1);

  if (!Number.isFinite(width) || !Number.isFinite(height) || width < LIMITS.minSide || width > LIMITS.maxSide || height < LIMITS.minSide || height > LIMITS.maxSide) {
    errors.push({ field: 'size', messageKey: 'custom.errors.size' });
  }
  if (!Number.isFinite(qty) || qty < LIMITS.minQty || qty > LIMITS.maxQty) {
    errors.push({ field: 'quantity', messageKey: 'custom.errors.quantity' });
  }
  if (!GRADE_RATE[params.grade]) errors.push({ field: 'grade', messageKey: 'custom.errors.grade' });
  if (!THEME_FACTOR[params.theme]) errors.push({ field: 'theme', messageKey: 'custom.errors.theme' });
  if (!Object.prototype.hasOwnProperty.call(FRAMING_COST, params.framing)) errors.push({ field: 'framing', messageKey: 'custom.errors.framing' });
  if (!COUNTRY_INDEX.has(String(params.country || '').toUpperCase())) errors.push({ field: 'country', messageKey: 'custom.errors.country' });
  return errors;
}

function quote(params = {}) {
  const errors = validate(params);
  if (errors.length) return { ok: false, errors };

  const country = COUNTRY_INDEX.get(String(params.country).toUpperCase());
  const width = toNumber(params.width, 0);
  const height = toNumber(params.height, 0);
  const pieces = Math.max(1, round(toNumber(params.quantity, 1)));
  const grade = params.grade;
  const theme = params.theme;
  const framing = params.framing;
  const rush = Boolean(params.rush);

  const areaCm2 = width * height;
  const areaM2 = areaCm2 / 10000;

  const labourPerPiece = round(areaCm2 * GRADE_RATE[grade] * THEME_FACTOR[theme]);
  const framingPerPiece = FRAMING_COST[framing];
  const goods = (labourPerPiece + framingPerPiece) * pieces;
  const rate = discountRate(pieces);
  const discount = round(goods * (1 - rate));
  const rushFee = rush ? round(labourPerPiece * pieces * RUSH_LABOUR_RATE) : 0;
  const packing = round((PACKING_BASE + PACKING_PER_M2 * areaM2) * pieces);
  const subtotal = goods - discount + rushFee + packing;

  const actualWeight = round(((0.35 + areaM2 * 1.6 + FRAMING_WEIGHT[framing]) * pieces) * 100) / 100;
  const volumetricWeight = round((volumeWeightCm3(width, height, FRAMING_DEPTH[framing], pieces) / 6000) * 100) / 100;
  const chargeableWeight = Math.max(actualWeight, volumetricWeight);
  const freight = Math.max(MIN_FREIGHT_CNY, round(chargeableWeight * country.freightRate));
  const duty = round((subtotal + freight) * country.dutyRate);
  const total = subtotal + freight + duty;

  // Lead time: area sub-linearly (a bigger panel is not proportionally slower), subject adds
  // detail work, and a series gains from repeated motifs. Rush compresses the schedule.
  const areaFactor = Math.pow(areaCm2 / 1200, 0.45);
  const detailFactor = 1 + (THEME_FACTOR[theme] - 1) * 0.5;
  const seriesFactor = 1 + 0.18 * Math.pow(pieces - 1, 0.6);
  let production = Math.ceil(GRADE_DAYS[grade] * areaFactor * detailFactor * seriesFactor);
  if (rush) production = Math.max(5, Math.ceil(production * 0.75));

  const speedFactor = rush ? 0.8 : 1;
  const transitMin = Math.max(3, Math.round(country.transitDays[0] * speedFactor));
  const transitMax = Math.max(transitMin, Math.round(country.transitDays[1] * speedFactor));

  const start = new Date();
  const addDays = (days) => {
    const date = new Date(start);
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  };

  return {
    ok: true,
    input: { width, height, pieces, grade, theme, framing, country: country.code, rush },
    country: {
      code: country.code,
      city: country.city,
      zone: country.zone,
      dutyRate: country.dutyRate,
      freightRate: country.freightRate,
    },
    perPiece: { areaCm2, areaM2: Math.round(areaM2 * 1000) / 1000, labourCny: labourPerPiece, framingCny: framingPerPiece },
    lines: {
      labor: labourPerPiece * pieces,
      framing: framingPerPiece * pieces,
      packing,
      subtotal: goods,
      discount: -discount,
      rush: rushFee,
      freight,
      duty,
      total,
    },
    discountRate: rate,
    weight: { actualKg: actualWeight, volumetricKg: volumetricWeight, chargeableKg: chargeableWeight },
    days: { production, transitMin, transitMax },
    arrival: { earliest: addDays(production + transitMin), latest: addDays(production + transitMax) },
    fx: FX,
    generatedAt: start.toISOString(),
  };
}

function convert(amountCny, currency) {
  return round(amountCny / (FX[currency] || 1));
}

function listCountries() {
  return COUNTRIES.map(({ code, names, city, zone, transitDays, freightRate, dutyRate }) => ({
    code,
    names,
    city,
    zone,
    transitDays,
    freightRate,
    dutyRate,
  }));
}

module.exports = {
  quote,
  validate,
  listCountries,
  convert,
  country: (code) => COUNTRY_INDEX.get(String(code || '').toUpperCase()) || null,
  FX,
  GRADE_RATE,
  GRADE_DAYS,
  THEME_FACTOR,
  FRAMING_COST,
  FRAMING_WEIGHT,
  FRAMING_DEPTH,
  LIMITS,
};
