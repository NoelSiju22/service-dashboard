'use strict';
const { median } = require('./clean');
const WINDOW = 7;                 // compare last 7 days vs the 7 before
const ERR_RATIO = 1.5, ERR_ABS = 0.003, P95_RATIO = 1.25; // flag thresholds (documented in README)

const sum = (a) => a.reduce((t, x) => t + x, 0);
function agg(rows) {
  const e = rows.filter((r) => r.requests !== null && r.errors !== null);
  const c = rows.filter((r) => r.requests !== null && r.cost_usd !== null);
  const reqE = sum(e.map((r) => r.requests));
  const cost = sum(c.map((r) => r.cost_usd)), reqC = sum(c.map((r) => r.requests));
  return {
    requests: sum(rows.filter((r) => r.requests !== null).map((r) => r.requests)),
    errors: sum(e.map((r) => r.errors)),
    errorRate: reqE ? sum(e.map((r) => r.errors)) / reqE : null,   // weighted, not average of daily rates
    p95: median(rows.map((r) => r.p95_ms).filter((v) => v !== null)),
    cost: sum(rows.filter((r) => r.cost_usd !== null).map((r) => r.cost_usd)),
    costPer1k: reqC ? (cost / reqC) * 1000 : null,
  };
}

function summarize(rows, { service, from, to } = {}) {
  const allServices = [...new Set(rows.map((r) => r.service))].sort();
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  let sel = rows.filter((r) => (!from || r.date >= from) && (!to || r.date <= to) && (!service || r.service === service));
  const selDates = [...new Set(sel.map((r) => r.date))].sort();
  const canCompare = selDates.length >= WINDOW * 2;
  const recentSet = new Set(canCompare ? selDates.slice(-WINDOW) : []);
  const priorSet = new Set(canCompare ? selDates.slice(-WINDOW * 2, -WINDOW) : []);
  const pct = (a, b) => (a !== null && b ? (a - b) / b : null);

  const services = [], flags = [];
  for (const s of allServices) {
    const rs = sel.filter((r) => r.service === s);
    if (!rs.length) continue;
    const total = agg(rs), recent = agg(rs.filter((r) => recentSet.has(r.date))), prior = agg(rs.filter((r) => priorSet.has(r.date)));
    const row = { service: s, region: rs[0].region, ...total, recent: canCompare ? recent : null, prior: canCompare ? prior : null,
      errorDelta: canCompare ? pct(recent.errorRate, prior.errorRate) : null, p95Delta: canCompare ? pct(recent.p95, prior.p95) : null,
      series: rs.map((r) => ({ date: r.date, errorRate: r.requests && r.errors !== null ? r.errors / r.requests : null, p95: r.p95_ms })) };
    if (canCompare) {
      if (recent.errorRate >= prior.errorRate * ERR_RATIO && recent.errorRate - prior.errorRate >= ERR_ABS)
        flags.push({ service: s, kind: 'errors', severity: recent.errorRate / prior.errorRate,
          message: `Error rate is ${(recent.errorRate * 100).toFixed(2)}% over the last ${WINDOW} days, up from ${(prior.errorRate * 100).toFixed(2)}% the week before.` });
      if (recent.p95 >= prior.p95 * P95_RATIO)
        flags.push({ service: s, kind: 'latency', severity: recent.p95 / prior.p95,
          message: `Median p95 latency is ${Math.round(recent.p95)} ms, up from ${Math.round(prior.p95)} ms the week before.` });
    }
    services.push(row);
  }
  flags.sort((a, b) => b.severity - a.severity);

  const all = agg(sel), rec = agg(sel.filter((r) => recentSet.has(r.date))), pri = agg(sel.filter((r) => priorSet.has(r.date)));
  return {
    services: allServices, dateMin: dates[0], dateMax: dates[dates.length - 1],
    range: { from: selDates[0] || null, to: selDates[selDates.length - 1] || null, days: selDates.length, compared: canCompare },
    kpis: {
      attentionCount: new Set(flags.map((f) => f.service)).size, attentionServices: [...new Set(flags.map((f) => f.service))], serviceCount: services.length,
      errorRate: canCompare ? rec.errorRate : all.errorRate, errorRatePrior: canCompare ? pri.errorRate : null,
      spend: all.cost, costPer1k: all.costPer1k, costPer1kRecent: canCompare ? rec.costPer1k : null, costPer1kPrior: canCompare ? pri.costPer1k : null,
    },
    flags, rows: services,
  };
}
module.exports = { summarize, agg };
