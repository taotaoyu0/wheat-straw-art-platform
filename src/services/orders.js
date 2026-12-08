const logistics = require('./logistics');
const pricing = require('./pricing');

const orders = [];

function nextTrackingNo(random = Math.random) {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const serial = String(Math.floor(random() * 9000) + 1000);
    const trackingNo = `WSA-${year}-${serial}`;
    if (!logistics.getOrder(trackingNo) && !logistics.demoNumbers.includes(trackingNo)) return trackingNo;
  }
  return `WSA-${year}-${String(Date.now()).slice(-4)}`;
}

// Creating an order runs the same quote model, then registers the artwork ID with the tracking
// service so the buyer can follow it immediately (progress 0 = order confirmed).
function createOrder(params) {
  const estimate = pricing.quote(params);
  if (!estimate.ok) return estimate;

  const trackingNo = nextTrackingNo();
  const order = {
    trackingNo,
    country: estimate.country.code,
    carrier: 'sf-intl',
    progressIndex: 0,
    daysAgo: 0,
    // The tracking timeline places the export leg around day 10; slower grades push everything
    // after it so the timeline ETA matches the arrival window on the quote.
    productionExtra: Math.max(0, estimate.days.production - 10),
    theme: estimate.input.theme,
    grade: estimate.input.grade,
    framing: estimate.input.framing,
    width: estimate.input.width,
    height: estimate.input.height,
    pieces: estimate.input.pieces,
    declaredCny: estimate.lines.subtotal,
    condition: { temperatureC: 20.5, humidityPct: 50, peakShockG: 0.3 },
  };

  logistics.registerOrder(order);
  const record = {
    trackingNo,
    createdAt: new Date().toISOString(),
    estimate,
    notes: typeof params.notes === 'string' ? params.notes.slice(0, 500) : '',
  };
  orders.push(record);
  if (orders.length > 200) orders.shift();

  return { ok: true, order: record };
}

function listOrders() {
  return orders.map((record) => record.trackingNo);
}

function getOrder(trackingNo) {
  const wanted = logistics.normalise(trackingNo);
  return orders.find((record) => record.trackingNo === wanted) || null;
}

module.exports = { createOrder, listOrders, getOrder, nextTrackingNo };
