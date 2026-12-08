// Deterministic SVG "straw inlay" renderer.
//
// Real 麦秆画 pieces are almost always bleached/dyed wheat straw inlaid on a dark lacquer or silk
// ground, so the panels are drawn that way: dark base, gold straw shapes, burnt-brown shading.
// Each motif is authored in its own unit space and scaled to fit the panel without distortion.
function prng(seedValue) {
  let a = seedValue >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const n2 = (value) => Number(value).toFixed(2).replace(/\.00$/, '');
const r1 = (value) => Number(value).toFixed(1).replace(/\.0$/, '');

const STRAW = ['#f2e4bd', '#e8cd8a', '#d9b451', '#c9a227', '#b8860b', '#e3c98f', '#c08b2e'];
const BURN = ['#8b5a2b', '#6b4423', '#4a3520', '#7a5230'];
const DYE = { red: '#b5402f', rose: '#cf6f6a', green: '#5c6b3c', ink: '#2a1d12' };

function pick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

// ---------------------------------------------------------------- panel ground
function lacquerGround(rand, w, h, id) {
  const sheen = [];
  for (let i = 0; i < 26; i += 1) {
    const x = rand() * w;
    sheen.push(`<rect x="${n2(x)}" y="0" width="${n2(0.6 + rand() * 1.8)}" height="${n2(h)}" fill="#c9a227" opacity="${n2(0.02 + rand() * 0.05)}" transform="rotate(${n2(-6 + rand() * 12)} ${n2(x)} ${n2(h / 2)})" />`);
  }
  return `<defs>
    <radialGradient id="ground-${id}" cx="42%" cy="34%" r="86%">
      <stop offset="0%" stop-color="#2b211a" />
      <stop offset="55%" stop-color="#1a130d" />
      <stop offset="100%" stop-color="#0d0a07" />
    </radialGradient>
    <linearGradient id="sheen-${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffe9b0" stop-opacity="0.16" />
      <stop offset="48%" stop-color="#ffffff" stop-opacity="0.02" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0.28" />
    </linearGradient>
  </defs>
  <rect width="${n2(w)}" height="${n2(h)}" fill="url(#ground-${id})" />
  <g clip-path="url(#clip-${id})">${sheen.join('')}</g>
  <rect width="${n2(w)}" height="${n2(h)}" fill="url(#sheen-${id})" clip-path="url(#clip-${id})" />`;
}

// ---------------------------------------------------------------- primitives
function petalRing(cx, cy, count, inner, outer, width, tone, opacity, curl = 0) {
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + curl;
    const x1 = cx + Math.cos(angle) * inner;
    const y1 = cy + Math.sin(angle) * inner;
    const x2 = cx + Math.cos(angle) * outer;
    const y2 = cy + Math.sin(angle) * outer;
    const bow = outer * 0.22;
    const nx = Math.cos(angle + Math.PI / 2) * bow;
    const ny = Math.sin(angle + Math.PI / 2) * bow;
    parts.push(
      `<path d="M${r1(x1)},${r1(y1)} Q${r1((x1 + x2) / 2 + nx)},${r1((y1 + y2) / 2 + ny)} ${r1(x2)},${r1(y2)}" stroke="${tone}" stroke-width="${r1(width)}" fill="none" stroke-linecap="round" opacity="${r1(opacity)}" />`
    );
  }
  return parts.join('');
}

function chrysanthemum(rand, cx, cy, size, tones) {
  const rings = [
    { count: 26, inner: size * 0.1, outer: size, width: size * 0.055, tone: tones[0], op: 0.95 },
    { count: 20, inner: size * 0.08, outer: size * 0.78, width: size * 0.06, tone: tones[1], op: 0.9 },
    { count: 14, inner: size * 0.05, outer: size * 0.5, width: size * 0.07, tone: tones[2] || tones[0], op: 0.85 },
  ];
  const body = rings.map((ring, index) => petalRing(cx, cy, ring.count, ring.inner, ring.outer, ring.width, ring.tone, ring.op, index * 0.24 + rand() * 0.3)).join('');
  const core = `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(size * 0.12)}" fill="${tones[1]}" opacity="0.85" />`;
  return `<g>${body}${core}</g>`;
}

function leaf(cx, cy, len, angle, tone, width = 0.32, opacity = 0.9) {
  const rad = (angle * Math.PI) / 180;
  const tipX = cx + Math.cos(rad) * len;
  const tipY = cy + Math.sin(rad) * len;
  const mx = (cx + tipX) / 2;
  const my = (cy + tipY) / 2;
  const nx = Math.cos(rad + Math.PI / 2) * len * width;
  const ny = Math.sin(rad + Math.PI / 2) * len * width;
  return `<path d="M${r1(cx)},${r1(cy)} Q${r1(mx + nx)},${r1(my + ny)} ${r1(tipX)},${r1(tipY)} Q${r1(mx - nx)},${r1(my - ny)} ${r1(cx)},${r1(cy)} Z" fill="${tone}" opacity="${r1(opacity)}" />`;
}

function wheatEar(rand, x, y, len, angle, tone) {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const px = -dy;
  const py = dx;
  const grains = [];
  const rows = 7;
  for (let i = 0; i < rows; i += 1) {
    const t = 0.32 + (i / rows) * 0.68;
    const gx = x + dx * len * t;
    const gy = y + dy * len * t;
    for (const side of [-1, 1]) {
      grains.push(
        `<ellipse cx="${r1(gx + px * 3.4 * side)}" cy="${r1(gy + py * 3.4 * side)}" rx="${r1(len * 0.075)}" ry="${r1(len * 0.032)}" fill="${tone}" opacity="0.92" transform="rotate(${r1(angle + side * 34)} ${r1(gx + px * 3.4 * side)} ${r1(gy + py * 3.4 * side)})" />`
      );
      grains.push(`<path d="M${r1(gx + px * 5 * side)},${r1(gy + py * 5 * side)} l${r1(dx * len * 0.22 + px * side * len * 0.1)},${r1(dy * len * 0.22 + py * side * len * 0.1)}" stroke="${tone}" stroke-width="0.5" opacity="0.6" />`);
    }
  }
  const tipX = x + dx * len;
  const tipY = y + dy * len;
  return `<g><path d="M${r1(x)},${r1(y)} L${r1(tipX)},${r1(tipY)}" stroke="${tone}" stroke-width="1.1" opacity="0.85" />${grains.join('')}</g>`;
}

function bird(rand, cx, cy, size, tone, darkTone) {
  const s = size;
  return `<g>
    <path d="M${r1(cx - s * 0.1)},${r1(cy - s * 0.18)} q${r1(-s * 0.5)},${r1(-s * 0.42)} ${r1(-s * 0.95)},${r1(-s * 0.62)} q${r1(s * 0.4)},${r1(s * 0.34)} ${r1(s * 0.62)},${r1(s * 0.2)} Z" fill="${tone}" opacity="0.9" />
    <ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(s * 0.46)}" ry="${r1(s * 0.3)}" fill="${tone}" opacity="0.95" transform="rotate(${r1(-18 + rand() * 12)} ${r1(cx)} ${r1(cy)})" />
    <path d="M${r1(cx - s * 0.1)},${r1(cy - s * 0.02)} q${r1(s * 0.28)},${r1(s * 0.3)} ${r1(s * 0.5)},${r1(s * 0.02)} q${r1(-s * 0.2)},${r1(-s * 0.26)} ${r1(-s * 0.42)},${r1(-s * 0.12)} Z" fill="${darkTone}" opacity="0.55" />
    <circle cx="${r1(cx + s * 0.42)}" cy="${r1(cy - s * 0.26)}" r="${r1(s * 0.19)}" fill="${tone}" />
    <path d="M${r1(cx + s * 0.58)},${r1(cy - s * 0.28)} l${r1(s * 0.2)},${r1(s * 0.06)} l${r1(-s * 0.19)},${r1(s * 0.09)} Z" fill="${DYE.ink}" opacity="0.85" />
    <circle cx="${r1(cx + s * 0.47)}" cy="${r1(cy - s * 0.3)}" r="${r1(s * 0.04)}" fill="${DYE.ink}" />
    <path d="M${r1(cx - s * 0.05)},${r1(cy + s * 0.28)} l${r1(-s * 0.02)},${r1(s * 0.22)} M${r1(cx + s * 0.14)},${r1(cy + s * 0.27)} l${r1(s * 0.03)},${r1(s * 0.23)}" stroke="${darkTone}" stroke-width="${r1(s * 0.035)}" opacity="0.8" />
  </g>`;
}

function branch(rand, x1, y1, x2, y2, tone, leaves = 6) {
  const mx = (x1 + x2) / 2 + (rand() - 0.5) * 24;
  const my = (y1 + y2) / 2 - 14;
  const parts = [`<path d="M${r1(x1)},${r1(y1)} Q${r1(mx)},${r1(my)} ${r1(x2)},${r1(y2)}" stroke="${tone}" stroke-width="1.5" fill="none" opacity="0.85" />`];
  for (let i = 0; i < leaves; i += 1) {
    const t = 0.15 + (i / leaves) * 0.8;
    const bx = x1 + (x2 - x1) * t;
    const by = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * 10;
    parts.push(leaf(bx, by, 7 + rand() * 7, -30 - rand() * 60, tone, 0.3, 0.8));
    parts.push(leaf(bx, by, 6 + rand() * 6, 40 + rand() * 50, tone, 0.3, 0.7));
  }
  return `<g>${parts.join('')}</g>`;
}

// ---------------------------------------------------------------- motifs
function motifChrysanthemumBird(rand, space) {
  const [w, h] = space;
  return [
    chrysanthemum(rand, w * 0.34, h * 0.3, h * 0.3, [STRAW[1], STRAW[0], STRAW[3]]),
    chrysanthemum(rand, w * 0.13, h * 0.72, h * 0.2, [STRAW[2], STRAW[0], STRAW[4]]),
    branch(rand, w * 0.02, h * 0.95, w * 0.62, h * 0.5, BURN[1], 7),
    wheatEar(rand, w * 0.9, h * 0.96, h * 0.62, -96, STRAW[2]),
    wheatEar(rand, w * 0.97, h * 0.98, h * 0.5, -78, STRAW[4]),
    bird(rand, w * 0.66, h * 0.62, h * 0.26, STRAW[0], BURN[2]),
  ].join('');
}

function quadPoint(p0, control, p2, t) {
  const mt = 1 - t;
  return [mt * mt * p0[0] + 2 * mt * t * control[0] + t * t * p2[0], mt * mt * p0[1] + 2 * mt * t * control[1] + t * t * p2[1]];
}

function tiledRoof(cx, eaveY, width, rise, tone) {
  const half = width / 2;
  return `<path d="M${r1(cx - half)},${r1(eaveY - rise * 0.18)}
    Q${r1(cx - half * 0.72)},${r1(eaveY + rise * 0.2)} ${r1(cx - half * 0.56)},${r1(eaveY - rise)}
    L${r1(cx + half * 0.56)},${r1(eaveY - rise)}
    Q${r1(cx + half * 0.72)},${r1(eaveY + rise * 0.2)} ${r1(cx + half)},${r1(eaveY - rise * 0.18)}
    Q${r1(cx)},${r1(eaveY + rise * 0.55)} ${r1(cx - half)},${r1(eaveY - rise * 0.18)} Z" fill="${tone}" opacity="0.92" />`;
}

function motifRiverBridge(rand, space) {
  const [w, h] = space;
  const gold = STRAW[1];
  const cream = STRAW[0];
  const dark = BURN[1];

  const deckStart = [w * 0.08, h * 0.66];
  const deckControl = [w * 0.5, h * 0.12];
  const deckEnd = [w * 0.92, h * 0.66];
  const underStart = [w * 0.12, h * 0.78];
  const underControl = [w * 0.5, h * 0.3];
  const underEnd = [w * 0.88, h * 0.78];

  const deckPath = `M${r1(deckStart[0])},${r1(deckStart[1])} Q${r1(deckControl[0])},${r1(deckControl[1])} ${r1(deckEnd[0])},${r1(deckEnd[1])}`;
  const underPath = `M${r1(underStart[0])},${r1(underStart[1])} Q${r1(underControl[0])},${r1(underControl[1])} ${r1(underEnd[0])},${r1(underEnd[1])}`;
  const railPath = `M${r1(deckStart[0])},${r1(deckStart[1] - h * 0.07)} Q${r1(deckControl[0])},${r1(deckControl[1] - h * 0.07)} ${r1(deckEnd[0])},${r1(deckEnd[1] - h * 0.07)}`;

  const struts = Array.from({ length: 15 }, (_, i) => {
    const t = 0.06 + (i / 14) * 0.88;
    const a = quadPoint(deckStart, deckControl, deckEnd, t);
    const b = quadPoint(underStart, underControl, underEnd, t);
    return `<path d="M${r1(a[0])},${r1(a[1] + h * 0.02)} L${r1(b[0])},${r1(b[1])}" stroke="${STRAW[3]}" stroke-width="0.7" opacity="0.8" />`;
  }).join('');

  const crossBrace = `<path d="M${r1(underStart[0])},${r1(underStart[1])} L${r1(underEnd[0])},${r1(underEnd[1])}" stroke="${dark}" stroke-width="0.8" opacity="0.6" />`;

  const posts = Array.from({ length: 21 }, (_, i) => {
    const t = 0.04 + (i / 20) * 0.92;
    const a = quadPoint(deckStart, deckControl, deckEnd, t);
    return `<path d="M${r1(a[0])},${r1(a[1])} L${r1(a[0])},${r1(a[1] - h * 0.07)}" stroke="${gold}" stroke-width="0.55" opacity="0.85" />`;
  }).join('');

  const crowd = Array.from({ length: 13 }, () => {
    const t = 0.12 + rand() * 0.76;
    const p = quadPoint(deckStart, deckControl, deckEnd, t);
    const y = p[1] - h * 0.02;
    return `<g opacity="0.9"><circle cx="${r1(p[0])}" cy="${r1(y - h * 0.05)}" r="${r1(h * 0.016)}" fill="${cream}" /><path d="M${r1(p[0])},${r1(y - h * 0.036)} l0,${r1(h * 0.036)}" stroke="${cream}" stroke-width="${r1(h * 0.014)}" /></g>`;
  }).join('');

  const boat = (x, y, scale, withSail) => `<g>
      <path d="M${r1(x - w * 0.07 * scale)},${r1(y)} q${r1(w * 0.07 * scale)},${r1(h * 0.05)} ${r1(w * 0.14 * scale)},0 q${r1(-w * 0.02 * scale)},${r1(h * 0.035)} ${r1(-w * 0.14 * scale)},${r1(h * 0.03)} Z" fill="${STRAW[2]}" opacity="0.92" />
      <path d="M${r1(x - w * 0.02 * scale)},${r1(y - h * 0.01)} q${r1(w * 0.03 * scale)},${r1(-h * 0.05)} ${r1(w * 0.06 * scale)},${r1(-h * 0.005)}" fill="${dark}" opacity="0.7" />
      ${withSail ? `<path d="M${r1(x + w * 0.02 * scale)},${r1(y - h * 0.012)} l0,${r1(-h * 0.2)}" stroke="${dark}" stroke-width="1" /><path d="M${r1(x + w * 0.026 * scale)},${r1(y - h * 0.2)} q${r1(w * 0.05 * scale)},${r1(h * 0.08)} ${r1(w * 0.008 * scale)},${r1(h * 0.16)} Z" fill="${cream}" opacity="0.85" />` : ''}
    </g>`;

  const buildings = [
    { cx: w * 0.82, eave: h * 0.34, width: w * 0.17, wall: h * 0.14 },
    { cx: w * 0.68, eave: h * 0.44, width: w * 0.13, wall: h * 0.1 },
  ]
    .map((b) => `<g>
      ${tiledRoof(b.cx, b.eave, b.width, h * 0.07, dark)}
      <rect x="${r1(b.cx - b.width * 0.34)}" y="${r1(b.eave)}" width="${r1(b.width * 0.68)}" height="${r1(b.wall)}" fill="${STRAW[4]}" opacity="0.7" />
      ${Array.from({ length: 4 }, (_, i) => `<path d="M${r1(b.cx - b.width * 0.34 + (i * b.width * 0.68) / 3)},${r1(b.eave)} l0,${r1(b.wall)}" stroke="${dark}" stroke-width="0.5" opacity="0.7" />`).join('')}
      <path d="M${r1(b.cx - b.width * 0.34)},${r1(b.eave + b.wall * 0.55)} l${r1(b.width * 0.68)},0" stroke="${dark}" stroke-width="0.5" opacity="0.7" />
    </g>`)
    .join('');

  const willow = (() => {
    const base = [w * 0.05, h * 0.72];
    const crown = [w * 0.085, h * 0.24];
    const fronds = Array.from({ length: 11 }, (_, i) => {
      const t = i / 10;
      const sx = crown[0] + (t - 0.5) * w * 0.05;
      const sy = crown[1] + Math.abs(t - 0.5) * h * 0.06;
      const drop = h * (0.3 + 0.12 * Math.sin(t * Math.PI));
      const sway = (t - 0.5) * w * 0.06;
      return `<path d="M${r1(sx)},${r1(sy)} q${r1(sway * 0.6)},${r1(drop * 0.6)} ${r1(sway)},${r1(drop)}" stroke="${STRAW[1]}" stroke-width="0.9" fill="none" opacity="0.72" />`;
    }).join('');
    return `<g>
      <path d="M${r1(base[0])},${r1(base[1])} q${r1(w * 0.012)},${r1(-(base[1] - crown[1]) * 0.5)} ${r1(crown[0])},${r1(crown[1])}" stroke="${dark}" stroke-width="${r1(h * 0.022)}" fill="none" opacity="0.95" />
      <path d="M${r1(crown[0] - w * 0.006)},${r1(crown[1] + h * 0.03)} l${r1(w * 0.028)},${r1(-h * 0.02)}" stroke="${dark}" stroke-width="${r1(h * 0.012)}" opacity="0.9" />
      ${fronds}
    </g>`;
  })();

  const water = Array.from({ length: 6 }, (_, i) => `<path d="M${r1(w * 0.04)},${r1(h * (0.84 + i * 0.028))} q${r1(w * 0.08)},${r1(-h * 0.02)} ${r1(w * 0.16)},0 t${r1(w * 0.16)},0 t${r1(w * 0.16)},0 t${r1(w * 0.16)},0" stroke="${cream}" stroke-width="0.7" fill="none" opacity="${r1(0.3 - i * 0.035)}" />`).join('');

  return [
    water,
    willow,
    `<path d="${underPath}" stroke="${STRAW[4]}" stroke-width="${r1(h * 0.035)}" fill="none" opacity="0.85" />`,
    struts,
    crossBrace,
    `<path d="${deckPath}" stroke="${gold}" stroke-width="${r1(h * 0.055)}" fill="none" stroke-linecap="round" />`,
    `<path d="${railPath}" stroke="${cream}" stroke-width="0.9" fill="none" opacity="0.8" />`,
    posts,
    crowd,
    buildings,
    boat(w * 0.34, h * 0.9, 1, true),
    boat(w * 0.72, h * 0.96, 0.8, false),
  ].join('');
}

function motifApsara(rand, space) {
  const [w, h] = space;
  const gold = STRAW[1];
  const cream = STRAW[0];
  const dark = BURN[1];
  const head = { x: w * 0.62, y: h * 0.34 };

  const ribbons = Array.from({ length: 5 }, (_, i) => {
    const spread = (i - 2) * h * 0.1;
    const weight = 1.4 + (i % 2) * 0.9;
    return `<path d="M${r1(head.x - w * 0.06)},${r1(h * 0.44 + spread * 0.1)}
       C${r1(w * 0.34)},${r1(h * 0.2 + spread)} ${r1(w * 0.1)},${r1(h * 0.5 + spread)} ${r1(w * 0.24)},${r1(h * 0.82 + spread)}"
       stroke="${i % 2 ? gold : cream}" stroke-width="${r1(weight)}" fill="none" opacity="${r1(0.75 - i * 0.05)}" stroke-linecap="round" />`;
  }).join('');

  const figure = `<g>
    ${polyline([[w * 0.58, h * 0.44], [w * 0.48, h * 0.56], [w * 0.4, h * 0.7]], w * 0.055, gold)}
    ${polyline([[w * 0.42, h * 0.68], [w * 0.3, h * 0.76], [w * 0.2, h * 0.86]], w * 0.03, gold)}
    ${polyline([[w * 0.42, h * 0.68], [w * 0.34, h * 0.82], [w * 0.26, h * 0.92]], w * 0.026, gold)}
    ${polyline([[w * 0.56, h * 0.46], [w * 0.68, h * 0.36], [w * 0.78, h * 0.24]], w * 0.022, gold)}
    ${polyline([[w * 0.54, h * 0.5], [w * 0.42, h * 0.48], [w * 0.32, h * 0.54]], w * 0.02, gold)}
    <circle cx="${r1(head.x)}" cy="${r1(head.y)}" r="${r1(h * 0.07)}" fill="${cream}" />
    <circle cx="${r1(head.x + w * 0.02)}" cy="${r1(head.y - h * 0.08)}" r="${r1(h * 0.03)}" fill="${dark}" />
    <path d="M${r1(head.x + w * 0.05)},${r1(head.y - h * 0.02)} q${r1(w * 0.03)},${r1(h * 0.02)} ${r1(w * 0.01)},${r1(h * 0.05)}" stroke="${dark}" stroke-width="0.9" fill="none" opacity="0.7" />
  </g>`;

  const lotus = `<g transform="translate(${r1(w * 0.79)} ${r1(h * 0.22)})">${petalRing(0, 0, 7, h * 0.008, h * 0.055, 1.6, cream, 0.95)}<circle r="${r1(h * 0.014)}" fill="${DYE.rose}" /></g>`;
  const halo = `<circle cx="${r1(head.x)}" cy="${r1(head.y)}" r="${r1(h * 0.12)}" fill="none" stroke="${STRAW[3]}" stroke-width="0.9" opacity="0.5" />`;
  const clouds = [0.12, 0.66].map((t) => `<path d="M${r1(w * t)},${r1(h * 0.94)} q${r1(w * 0.05)},${r1(-h * 0.08)} ${r1(w * 0.1)},${r1(-h * 0.01)} q${r1(w * 0.05)},${r1(-h * 0.07)} ${r1(w * 0.1)},${r1(h * 0.01)}" stroke="${STRAW[2]}" stroke-width="1" fill="none" opacity="0.55" />`).join('');
  return [halo, ribbons, clouds, figure, lotus].join('');
}

function motifOperaMask(rand, space) {
  const [w, h] = space;
  const cx = w / 2;
  const cy = h * 0.56;
  const fw = w * 0.2;
  const fh = h * 0.3;
  const faceOval = `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(fw)}" ry="${r1(fh)}" fill="${STRAW[0]}" opacity="0.96" />`;
  const brow = (side) => `<path d="M${r1(cx + side * fw * 0.62)},${r1(cy - fh * 0.28)} q${r1(side * fw * 0.2)},${r1(-fh * 0.3)} ${r1(side * fw * 0.66)},${r1(-fh * 0.12)} q${r1(-side * fw * 0.3)},${r1(-fh * 0.06)} ${r1(-side * fw * 0.62)},${r1(fh * 0.12)} Z" fill="${DYE.ink}" opacity="0.88" />`;
  const eye = (side) => {
    const x = cx + side * fw * 0.18;
    const y = cy - fh * 0.06;
    return `<g transform="rotate(${r1(side * -14)} ${r1(x)} ${r1(y)})">
      <ellipse cx="${r1(x + side * fw * 0.2)}" cy="${r1(y)}" rx="${r1(fw * 0.24)}" ry="${r1(fh * 0.12)}" fill="${DYE.ink}" opacity="0.9" />
      <ellipse cx="${r1(x + side * fw * 0.26)}" cy="${r1(y)}" rx="${r1(fw * 0.08)}" ry="${r1(fh * 0.06)}" fill="${STRAW[0]}" opacity="0.95" />
    </g>`;
  };
  const nose = `<path d="M${r1(cx)},${r1(cy + fh * 0.02)} l${r1(-fw * 0.1)},${r1(fh * 0.3)} l${r1(fw * 0.2)},0 Z" fill="${BURN[1]}" opacity="0.55" />`;
  const mouth = `<path d="M${r1(cx - fw * 0.26)},${r1(cy + fh * 0.56)} q${r1(fw * 0.26)},${r1(fh * 0.16)} ${r1(fw * 0.52)},0 q${r1(-fw * 0.26)},${r1(fh * 0.1)} ${r1(-fw * 0.52)},0 Z" fill="${DYE.red}" opacity="0.9" />`;
  const forehead = `<path d="M${r1(cx)},${r1(cy - fh * 0.86)} l${r1(-fw * 0.3)},${r1(fh * 0.2)} l${r1(fw * 0.6)},0 Z" fill="${DYE.red}" opacity="0.8" />`;
  const headdress = `<g>
      <path d="M${r1(cx - fw * 1.1)},${r1(cy - fh * 0.72)} q${r1(fw * 1.1)},${r1(-fh * 0.5)} ${r1(fw * 2.2)},0 q${r1(-fw * 0.6)},${r1(fh * 0.28)} ${r1(-fw * 2.2)},${r1(fh * 0.12)} Z" fill="${STRAW[3]}" opacity="0.92" />
      ${[-0.8, -0.4, 0, 0.4, 0.8].map((t) => `<circle cx="${r1(cx + fw * t)}" cy="${r1(cy - fh * (0.92 + Math.abs(t) * 0.1))}" r="${r1(fw * 0.09)}" fill="${DYE.rose}" opacity="0.9" />`).join('')}
      ${wheatEar(rand, cx - fw * 1.3, cy - fh * 0.5, fh * 0.5, -104, STRAW[1])}
      ${wheatEar(rand, cx + fw * 1.3, cy - fh * 0.5, fh * 0.5, -76, STRAW[1])}
    </g>`;
  const cheek = (side) => `<path d="M${r1(cx + side * fw * 0.5)},${r1(cy + fh * 0.2)} q${r1(side * fw * 0.3)},${r1(fh * 0.2)} ${r1(side * fw * 0.1)},${r1(fh * 0.5)}" stroke="${DYE.red}" stroke-width="${r1(fh * 0.06)}" fill="none" opacity="0.7" />`;
  return [headdress, faceOval, brow(-1) + brow(1), eye(-1) + eye(1), forehead, nose, cheek(-1) + cheek(1), mouth].join('');
}

function motifPandaBamboo(rand, space) {
  const [w, h] = space;
  const stalk = (x, tone, leafNodes) => {
    const parts = [`<path d="M${r1(x)},${r1(h * 0.99)} L${r1(x - w * 0.004)},${r1(h * 0.02)}" stroke="${tone}" stroke-width="${r1(w * 0.016)}" fill="none" stroke-linecap="round" opacity="0.95" />`];
    const nodes = 7;
    for (let i = 0; i < nodes; i += 1) {
      const y = h * (0.9 - (i * 0.86) / (nodes - 1));
      const nx = x - (w * 0.004 * i) / (nodes - 1);
      parts.push(`<path d="M${r1(nx - w * 0.011)},${r1(y)} l${r1(w * 0.022)},0" stroke="${BURN[2]}" stroke-width="${r1(h * 0.014)}" opacity="0.9" />`);
      if (!leafNodes.includes(i)) continue;
      const dirs = i % 2 ? [1, 1, 1.4, 0.6] : [-1, -1, -1.4, -0.6];
      dirs.forEach((dir, k) => {
        const angle = dir > 0 ? -18 - k * 22 : 198 + k * 22;
        parts.push(leaf(nx, y, w * (0.055 + k * 0.014), angle, k % 2 ? STRAW[1] : STRAW[2], 0.16, 0.9));
      });
    }
    return `<g>${parts.join('')}</g>`;
  };
  const stalks = [stalk(w * 0.07, STRAW[1], [1, 3, 5]), stalk(w * 0.15, STRAW[2], [2, 4]), stalk(w * 0.9, STRAW[1], [1, 4, 6]), stalk(w * 0.96, STRAW[3], [2, 5])].join('');
  const cx = w * 0.55;
  const cy = h * 0.52;
  const s = h * 0.26;
  const panda = `<g>
    <ellipse cx="${r1(cx)}" cy="${r1(cy + s * 0.72)}" rx="${r1(s * 0.78)}" ry="${r1(s * 0.6)}" fill="${STRAW[0]}" opacity="0.95" />
    <ellipse cx="${r1(cx - s * 0.5)}" cy="${r1(cy + s * 1.1)}" rx="${r1(s * 0.28)}" ry="${r1(s * 0.18)}" fill="${BURN[2]}" opacity="0.9" />
    <ellipse cx="${r1(cx + s * 0.5)}" cy="${r1(cy + s * 1.12)}" rx="${r1(s * 0.28)}" ry="${r1(s * 0.18)}" fill="${BURN[2]}" opacity="0.9" />
    <circle cx="${r1(cx)}" cy="${r1(cy - s * 0.1)}" r="${r1(s * 0.62)}" fill="${STRAW[0]}" />
    <circle cx="${r1(cx - s * 0.52)}" cy="${r1(cy - s * 0.58)}" r="${r1(s * 0.22)}" fill="${BURN[2]}" />
    <circle cx="${r1(cx + s * 0.52)}" cy="${r1(cy - s * 0.58)}" r="${r1(s * 0.22)}" fill="${BURN[2]}" />
    <ellipse cx="${r1(cx - s * 0.24)}" cy="${r1(cy - s * 0.14)}" rx="${r1(s * 0.19)}" ry="${r1(s * 0.24)}" fill="${BURN[2]}" transform="rotate(-18 ${r1(cx - s * 0.24)} ${r1(cy - s * 0.14)})" />
    <ellipse cx="${r1(cx + s * 0.24)}" cy="${r1(cy - s * 0.14)}" rx="${r1(s * 0.19)}" ry="${r1(s * 0.24)}" fill="${BURN[2]}" transform="rotate(18 ${r1(cx + s * 0.24)} ${r1(cy - s * 0.14)})" />
    <circle cx="${r1(cx - s * 0.24)}" cy="${r1(cy - s * 0.16)}" r="${r1(s * 0.07)}" fill="${STRAW[0]}" />
    <circle cx="${r1(cx + s * 0.24)}" cy="${r1(cy - s * 0.16)}" r="${r1(s * 0.07)}" fill="${STRAW[0]}" />
    <ellipse cx="${r1(cx)}" cy="${r1(cy + s * 0.14)}" rx="${r1(s * 0.11)}" ry="${r1(s * 0.08)}" fill="${BURN[2]}" />
    <path d="M${r1(cx)},${r1(cy + s * 0.22)} q${r1(-s * 0.14)},${r1(s * 0.14)} ${r1(-s * 0.2)},0 M${r1(cx)},${r1(cy + s * 0.22)} q${r1(s * 0.14)},${r1(s * 0.14)} ${r1(s * 0.2)},0" stroke="${BURN[2]}" stroke-width="${r1(s * 0.045)}" fill="none" />
  </g>`;
  return [stalks, panda].join('');
}

function polyline(points, width, tone, opacity = 0.95) {
  const d = points.map((p, index) => `${index === 0 ? 'M' : 'L'}${r1(p[0])},${r1(p[1])}`).join(' ');
  return `<path d="${d}" stroke="${tone}" stroke-width="${r1(width)}" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${r1(opacity)}" />`;
}

function motifHorse(rand, space) {
  const [w, h] = space;
  const tone = STRAW[1];
  const light = STRAW[0];
  const dark = BURN[1];
  const body = `<g>
    <ellipse cx="${r1(w * 0.46)}" cy="${r1(h * 0.5)}" rx="${r1(w * 0.15)}" ry="${r1(h * 0.14)}" fill="${tone}" opacity="0.95" />
    <ellipse cx="${r1(w * 0.33)}" cy="${r1(h * 0.48)}" rx="${r1(w * 0.085)}" ry="${r1(h * 0.12)}" fill="${tone}" opacity="0.95" />
    <ellipse cx="${r1(w * 0.585)}" cy="${r1(h * 0.5)}" rx="${r1(w * 0.075)}" ry="${r1(h * 0.11)}" fill="${tone}" opacity="0.95" />
    <path d="M${r1(w * 0.6)},${r1(h * 0.44)} L${r1(w * 0.68)},${r1(h * 0.24)} L${r1(w * 0.73)},${r1(h * 0.26)} L${r1(w * 0.65)},${r1(h * 0.52)} Z" fill="${tone}" opacity="0.95" />
    <ellipse cx="${r1(w * 0.71)}" cy="${r1(h * 0.21)}" rx="${r1(w * 0.05)}" ry="${r1(h * 0.035)}" fill="${tone}" transform="rotate(-26 ${r1(w * 0.71)} ${r1(h * 0.21)})" />
    <path d="M${r1(w * 0.745)},${r1(h * 0.2)} l${r1(w * 0.045)},${r1(h * 0.03)} l${r1(-w * 0.05)},${r1(h * 0.02)} Z" fill="${tone}" />
    <path d="M${r1(w * 0.695)},${r1(h * 0.16)} l${r1(w * 0.012)},${r1(-h * 0.06)} l${r1(w * 0.02)},${r1(h * 0.05)} Z" fill="${tone}" />
    <path d="M${r1(w * 0.72)},${r1(h * 0.155)} l${r1(w * 0.022)},${r1(-h * 0.055)} l${r1(w * 0.012)},${r1(h * 0.055)} Z" fill="${tone}" />
    <circle cx="${r1(w * 0.712)}" cy="${r1(h * 0.2)}" r="${r1(w * 0.008)}" fill="${DYE.ink}" />
  </g>`;
  const legs = [
    [[w * 0.61, h * 0.56], [w * 0.68, h * 0.68], [w * 0.74, h * 0.84]],
    [[w * 0.56, h * 0.58], [w * 0.55, h * 0.74], [w * 0.52, h * 0.88]],
    [[w * 0.35, h * 0.56], [w * 0.27, h * 0.66], [w * 0.22, h * 0.82]],
    [[w * 0.31, h * 0.55], [w * 0.26, h * 0.72], [w * 0.3, h * 0.88]],
  ]
    .map((pts) => polyline(pts, w * 0.026, tone))
    .join('');
  const hooves = legs + [[w * 0.74, h * 0.84], [w * 0.52, h * 0.88], [w * 0.22, h * 0.82], [w * 0.3, h * 0.88]].map((p) => `<path d="M${r1(p[0])},${r1(p[1])} l${r1(w * 0.018)},${r1(h * 0.02)}" stroke="${dark}" stroke-width="${r1(w * 0.012)}" stroke-linecap="round" />`).join('');
  const mane = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const x = w * (0.6 + t * 0.1);
    const y = h * (0.44 - t * 0.2);
    return `<path d="M${r1(x)},${r1(y)} q${r1(-w * 0.03)},${r1(-h * 0.04)} ${r1(-w * 0.055)},${r1(-h * 0.01)}" stroke="${dark}" stroke-width="${r1(w * 0.008)}" fill="none" opacity="0.85" stroke-linecap="round" />`;
  }).join('');
  const tail = Array.from({ length: 8 }, (_, i) => {
    const spread = (i - 3.5) * h * 0.035;
    return `<path d="M${r1(w * 0.29)},${r1(h * 0.42)} q${r1(-w * 0.07)},${r1(spread * 0.4 - h * 0.02)} ${r1(-w * 0.1)},${r1(spread + h * 0.2)}" stroke="${dark}" stroke-width="${r1(w * 0.007)}" fill="none" opacity="0.8" stroke-linecap="round" />`;
  }).join('');
  const belly = `<path d="M${r1(w * 0.36)},${r1(h * 0.6)} q${r1(w * 0.1)},${r1(h * 0.06)} ${r1(w * 0.2)},${r1(-h * 0.02)}" stroke="${light}" stroke-width="${r1(w * 0.008)}" fill="none" opacity="0.5" />`;
  const dust = Array.from({ length: 4 }, (_, i) => `<path d="M${r1(w * (0.14 + i * 0.06))},${r1(h * (0.92 + rand() * 0.04))} q${r1(w * 0.04)},${r1(-h * 0.03)} ${r1(w * 0.08)},0" stroke="${STRAW[4]}" stroke-width="0.8" fill="none" opacity="0.4" />`).join('');
  return [dust, tail, hooves, body, mane, belly].join('');
}

function motifHuangshan(rand, space) {
  const [w, h] = space;
  const peaks = [
    { tone: BURN[2], op: 0.55, base: 0.62, points: [[0, 0.6], [0.18, 0.3], [0.3, 0.44], [0.46, 0.12], [0.62, 0.4], [0.78, 0.24], [1, 0.5]] },
    { tone: BURN[1], op: 0.7, base: 0.74, points: [[0, 0.72], [0.14, 0.46], [0.28, 0.62], [0.44, 0.34], [0.6, 0.58], [0.76, 0.42], [1, 0.66]] },
    { tone: STRAW[4], op: 0.8, base: 0.86, points: [[0, 0.86], [0.2, 0.62], [0.36, 0.78], [0.54, 0.56], [0.72, 0.74], [0.88, 0.6], [1, 0.82]] },
  ]
    .map((layer) => {
      const d = layer.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${r1(w * p[0])},${r1(h * p[1])}`).join(' ');
      return `<path d="${d} L${r1(w)},${r1(h)} L0,${r1(h)} Z" fill="${layer.tone}" opacity="${r1(layer.op)}" />`;
    })
    .join('');
  const sea = Array.from({ length: 6 }, (_, i) => `<path d="M${r1(-w * 0.05)},${r1(h * (0.66 + i * 0.055))} q${r1(w * 0.12)},${r1(-h * 0.035)} ${r1(w * 0.26)},0 t${r1(w * 0.26)},0 t${r1(w * 0.26)},0 t${r1(w * 0.26)},0" stroke="${STRAW[0]}" stroke-width="${r1(1.4 - i * 0.12)}" fill="none" opacity="${r1(0.5 - i * 0.06)}" />`).join('');
  const pine = `<g>
    <path d="M${r1(w * 0.2)},${r1(h * 0.66)} q${r1(w * 0.01)},${r1(-h * 0.22)} ${r1(w * 0.22)},${r1(-h * 0.36)}" stroke="${BURN[1]}" stroke-width="${r1(h * 0.02)}" fill="none" opacity="0.95" />
    ${[0, 1, 2, 3].map((i) => {
      const y = h * (0.3 + i * 0.09);
      const spread = w * (0.05 + i * 0.016);
      const cx = w * (0.218 - i * 0.004);
      return `<path d="M${r1(cx - spread)},${r1(y)} q${r1(spread)},${r1(-h * 0.05)} ${r1(spread * 2)},${r1(h * 0.006)} q${r1(-spread)},${r1(h * 0.03)} ${r1(-spread * 2)},0 Z" fill="${STRAW[2]}" opacity="${r1(0.92 - i * 0.06)}" />`;
    }).join('')}
  </g>`;
  const sun = `<circle cx="${r1(w * 0.82)}" cy="${r1(h * 0.2)}" r="${r1(h * 0.09)}" fill="${STRAW[0]}" opacity="0.75" />`;
  return [sun, peaks, sea, pine].join('');
}

function motifGeometric(rand, space) {
  const [w, h] = space;
  const cols = 6;
  const rows = 4;
  const cw = w / cols;
  const ch = h / rows;
  const cells = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (rand() > 0.7) continue;
      const x = c * cw + cw * 0.14;
      const y = r * ch + ch * 0.14;
      const bw = cw * 0.72;
      const bh = ch * 0.72;
      const tone = pick(rand, STRAW);
      const kind = rand();
      if (kind < 0.3) cells.push(`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(bw)}" height="${r1(bh)}" fill="none" stroke="${tone}" stroke-width="${r1(1 + rand() * 2)}" opacity="0.8" />`);
      else if (kind < 0.55) cells.push(`<circle cx="${r1(x + bw / 2)}" cy="${r1(y + bh / 2)}" r="${r1(Math.min(bw, bh) * 0.42)}" fill="${tone}" opacity="0.55" />`);
      else if (kind < 0.8) cells.push(`<path d="M${r1(x)},${r1(y + bh)} L${r1(x + bw)},${r1(y)} L${r1(x + bw)},${r1(y + bh)} Z" fill="${tone}" opacity="0.6" />`);
      else cells.push(petalRing(x + bw / 2, y + bh / 2, 10, bh * 0.06, bh * 0.42, 1.2, tone, 0.75, rand()));
    }
  }
  return `<g>${cells.join('')}</g>`;
}

function motifLogo(rand, space) {
  const [w, h] = space;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.34;
  const ring = `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" fill="none" stroke="${STRAW[1]}" stroke-width="${r1(r * 0.06)}" opacity="0.9" />
    <circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r * 0.82)}" fill="none" stroke="${STRAW[3]}" stroke-width="1" opacity="0.55" stroke-dasharray="${r1(r * 0.1)} ${r1(r * 0.08)}" />`;
  const ears = [-0.5, 0.5].map((side) => wheatEar(rand, cx + r * side * 0.9, cy + r * 0.9, r * 1.1, side > 0 ? -66 : -114, STRAW[0])).join('');
  const monogram = `<g>
    <path d="M${r1(cx - r * 0.34)},${r1(cy + r * 0.3)} l${r1(r * 0.34)},${r1(-r * 0.72)} l${r1(r * 0.34)},${r1(r * 0.72)}" fill="none" stroke="${STRAW[0]}" stroke-width="${r1(r * 0.1)}" stroke-linecap="round" opacity="0.95" />
    <path d="M${r1(cx - r * 0.18)},${r1(cy + r * 0.02)} l${r1(r * 0.36)},0" stroke="${STRAW[0]}" stroke-width="${r1(r * 0.08)}" opacity="0.9" />
  </g>`;
  return [ring, monogram, ears].join('');
}

const MOTIFS = {
  'chrysanthemum-bird': { space: [150, 100], draw: motifChrysanthemumBird },
  'river-bridge': { space: [150, 100], draw: motifRiverBridge },
  apsara: { space: [120, 100], draw: motifApsara },
  'opera-mask': { space: [110, 100], draw: motifOperaMask },
  'panda-bamboo': { space: [150, 100], draw: motifPandaBamboo },
  horse: { space: [150, 100], draw: motifHorse },
  huangshan: { space: [150, 100], draw: motifHuangshan },
  geometric: { space: [150, 100], draw: motifGeometric },
  logo: { space: [110, 100], draw: motifLogo },
};

const DEFAULT_MOTIF = 'chrysanthemum-bird';

function strawPanel(seedText, options = {}) {
  const width = options.width || 480;
  const height = options.height || 320;
  const rand = prng(hash(String(seedText)));
  const id = String(seedText).replace(/[^a-zA-Z0-9]/g, '') || 'art';
  const definition = MOTIFS[options.motif] || MOTIFS[DEFAULT_MOTIF];
  const [spaceW, spaceH] = definition.space;
  const scale = Math.min(width / spaceW, height / spaceH);
  const offsetX = (width - spaceW * scale) / 2;
  const offsetY = (height - spaceH * scale) / 2;
  const inner = definition.draw(rand, [spaceW, spaceH]);

  return `<svg class="straw-art" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${options.alt || 'wheat straw inlay artwork'}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs><clipPath id="clip-${id}"><rect width="${width}" height="${height}" rx="6" /></clipPath></defs>
  ${lacquerGround(rand, width, height, id)}
  <g clip-path="url(#clip-${id})" transform="translate(${r1(offsetX)} ${r1(offsetY)}) scale(${r1(scale)})">${inner}</g>
</svg>`;
}

function sparkline(values, options = {}) {
  const list = (Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite);
  if (list.length < 2) return '';
  const width = options.width || 280;
  const height = options.height || 60;
  const pad = 6;
  const min = Math.min(...list, ...(options.band ? [options.band[0]] : []));
  const max = Math.max(...list, ...(options.band ? [options.band[1]] : []));
  const span = max - min || 1;
  const x = (index) => pad + (index * (width - pad * 2)) / (list.length - 1);
  const y = (value) => height - pad - ((value - min) / span) * (height - pad * 2);
  const points = list.map((value, index) => `${r1(x(index))},${r1(y(value))}`).join(' ');
  const band = options.band
    ? `<rect x="0" y="${r1(y(options.band[1]))}" width="${width}" height="${r1(Math.max(0, y(options.band[0]) - y(options.band[1])))}" fill="${options.bandFill || '#e8f0e2'}" opacity="0.7" />`
    : '';
  const dots = list.map((value, index) => `<circle cx="${r1(x(index))}" cy="${r1(y(value))}" r="2.4" fill="${options.stroke || '#a87c3d'}" />`).join('');
  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${options.alt || 'trend'}" xmlns="http://www.w3.org/2000/svg">
  ${band}<polyline points="${points}" fill="none" stroke="${options.stroke || '#a87c3d'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />${dots}
</svg>`;
}

module.exports = { strawPanel, sparkline, MOTIF_IDS: Object.keys(MOTIFS), hash, prng };
