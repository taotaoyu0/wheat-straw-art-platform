// Response types for wheat-straw-art-platform's /api/v1, written against the served payloads
// (measured on the live local instance), not against assumptions.
//
// Two rules the shapes follow:
//   1. every reply is a wrapped object - `{ ok, ... }` - so nothing here is a bare array;
//   2. failures carry a dictionary KEY, never prose. The strings live in the backend repo at
//      src/locales/<code>.json, and a third-party client has to own the subtrees it renders.
//
// NOTE: this repo has no TypeScript toolchain, so nothing here has been through a compiler. The field
// names were verified against real responses; run tsc in the consuming app.

export type Locale = 'zh-CN' | 'en' | 'fr' | 'es' | 'ja' | 'ko';
export type Localised = Record<Locale, string>;

/** Failure reply. `error` is a key such as 'logistics.errors.invalidFormat'. */
export interface ApiError {
  ok: false;
  error: string;
  /** which form field the failure belongs to, when the failure is field-shaped (auth only) */
  field?: string | null;
  /** present on 422 from /api/v1/track */
  trackingNo?: string | null;
  /** present on 429 */
  retryAfterMs?: number;
  /** present on the quote endpoints instead of `error` */
  errors?: { field: string; messageKey: string }[];
}

// ---------------------------------------------------------------- logistics

/** status is an enum KEY: production | packed | in_transit | customs_hold | out_for_delivery | delivered | exception */
export type ShipmentStatus =
  | 'production'
  | 'packed'
  | 'in_transit'
  | 'customs_hold'
  | 'out_for_delivery'
  | 'delivered'
  | 'exception';

/** key is an enum under logistics.milestones.*, placeKey under logistics.place.* */
export interface TimelineEvent {
  key:
    | 'order_confirmed'
    | 'quality_check'
    | 'packed'
    | 'export_customs'
    | 'line_haul'
    | 'import_customs'
    | 'out_for_delivery'
    | 'delivered';
  placeKey: 'origin' | 'linehaul' | 'destination';
  at: string | null;
  plannedAt: string | null;
  done: boolean;
  current: boolean;
}

export interface Shipment {
  trackingNo: string;
  locale: Locale;
  /** true when the number is well formed but unknown, so the timeline is synthesised demo data */
  sample: boolean;
  source: string;
  createdAt: string;
  lastUpdate: string;
  eta: string;
  status: ShipmentStatus;
  carrier: string;
  carrierService: string;
  awb: string;
  origin: { city: string; country: string };
  destination: { city: string; country: string; countryName: string; zone: string };
  artwork: { theme: string; grade: string; framing: string; widthCm: number; heightCm: number };
  pieces: number;
  weight: { actualKg: number; volumetricKg: number; chargeableKg: number; unit: string };
  box: { widthCm: number; heightCm: number; depthCm: number };
  customs: {
    hsCode: string;
    declaredCny: number;
    status: string;
    note: string | null;
    fumigation: string;
    broker: string;
  };
  timeline: TimelineEvent[];
  condition: {
    temperatureC: number;
    humidityPct: number;
    peakShockG: number;
    shockNote: string | null;
    safeRange: {
      temperatureC: { min: number; max: number };
      humidityPct: { min: number; max: number };
      shockAlertG: number;
    };
    /** keys of the readings outside safeRange */
    outOfRange: string[];
    /** keys under logistics.alerts.* */
    alerts: string[];
    requiresAction: boolean;
    trend: { hoursAgo: number; temperatureC: number; humidityPct: number }[];
  };
}

export interface TrackResponse {
  ok: true;
  shipment: Shipment;
}

/** POST /api/v1/track: capped at 20 numbers per call. Per-item failures stay inside results. */
export interface BatchTrackResponse {
  ok: true;
  requested: number;
  returned: number;
  results: {
    input: string;
    ok: boolean;
    shipment: Shipment | null;
    error: string | null;
  }[];
}

// ---------------------------------------------------------------- countries

export interface Country {
  code: string;
  /** all six names ship in the payload; displayName is the one for the ?lang= you asked for */
  names: Localised;
  city: string;
  zone: string;
  transitDays: [number, number];
  /** CNY per chargeable kg */
  freightRate: number;
  /** fraction, e.g. 0.08 = 8% */
  dutyRate: number;
  displayName: string;
}

export interface CountryListResponse {
  origin: { city: Localised; country: string };
  count: number;
  countries: Country[];
  fx: Record<string, number>;
}

// ---------------------------------------------------------------- quoting

export interface QuoteResponse {
  ok: true;
  input: {
    width: number;
    height: number;
    pieces: number;
    grade: string;
    theme: string;
    framing: string;
    country: string;
    rush: boolean;
  };
  country: Pick<Country, 'code' | 'city' | 'zone' | 'dutyRate' | 'freightRate'>;
  perPiece: { areaCm2: number; areaM2: number; labourCny: number; framingCny: number };
  lines: {
    labor: number;
    framing: number;
    packing: number;
    subtotal: number;
    discount: number;
    rush: number;
    freight: number;
    duty: number;
    total: number;
  };
  discountRate: number;
  weight: { actualKg: number; volumetricKg: number; chargeableKg: number };
  days: { production: number; transitMin: number; transitMax: number };
  arrival: { earliest: string; latest: string };
  fx: Record<string, number>;
  generatedAt: string;
}
