'use strict';
// Turns raw rows into trustworthy rows + a list of what we changed and why.
const FIELDS = ['requests', 'errors', 'p95_ms', 'cost_usd'];
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

function clean(raw) {
  const issues = [];
  const note = (type, detail, row) => issues.push({ type, detail, row });

  // 1. Normalise service names ("Payments-API" -> "payments-api").
  let rows = raw.map((r) => {
    const service = String(r.service).trim().toLowerCase();
    if (service !== r.service) note('name_normalised', `"${r.service}" -> "${service}" on ${r.date}`, r);
    return { ...r, service };
  });

  // 2. Drop exact duplicates; resolve conflicting rows for the same service+day.
  const medReq = {};
  for (const s of new Set(rows.map((r) => r.service))) medReq[s] = median(rows.filter((r) => r.service === s).map((r) => r.requests));
  const groups = new Map();
  for (const r of rows) { const k = r.date + '|' + r.service; (groups.get(k) || groups.set(k, []).get(k)).push(r); }
  const kept = [];
  for (const g of groups.values()) {
    const uniq = [...new Map(g.map((r) => [JSON.stringify(r), r])).values()];
    if (g.length > uniq.length) note('exact_duplicate', `${g[0].service} ${g[0].date} appeared ${g.length}x with identical values; kept one`, g[0]);
    if (uniq.length === 1) { kept.push(uniq[0]); continue; }
    // Conflict: keep the row closest to this service's normal volume, quarantine the rest.
    uniq.sort((a, b) => Math.abs(a.requests - medReq[a.service]) - Math.abs(b.requests - medReq[b.service]));
    kept.push(uniq[0]);
    for (const bad of uniq.slice(1)) {
      const alt = Object.keys(medReq).filter((s) => s !== bad.service)
        .sort((a, b) => Math.abs(bad.requests - medReq[a]) - Math.abs(bad.requests - medReq[b]))[0];
      note('conflicting_row_excluded',
        `${bad.service} ${bad.date} had two different rows; excluded the one with ${bad.requests} requests (normal is ~${Math.round(medReq[bad.service])}). Its numbers look like ${alt}, so it may be mislabelled.`, bad);
    }
  }
  rows = kept;

  // 3. Bad values become null (excluded from that metric only), never silently zero.
  rows = rows.map((r) => {
    const out = { ...r };
    for (const f of FIELDS) {
      const v = out[f];
      if (v === null || v === undefined || typeof v !== 'number' || !Number.isFinite(v)) { out[f] = null; note('missing_value', `${r.service} ${r.date}: ${f} is missing; excluded from ${f} stats only`, r); }
      else if (v < 0) { out[f] = null; note('negative_value', `${r.service} ${r.date}: ${f} was ${v}; treated as missing`, r); }
    }
    if (out.requests !== null && out.errors !== null && out.errors > out.requests) { out.errors = null; note('errors_exceed_requests', `${r.service} ${r.date}: errors > requests; errors ignored`, r); }
    return out;
  });

  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));

  // 4. Report gaps (a service with no row on a day in the dataset's range).
  const dates = [...new Set(rows.map((r) => r.date))];
  const have = new Set(rows.map((r) => r.date + '|' + r.service));
  for (const s of Object.keys(medReq)) for (const d of dates) if (!have.has(d + '|' + s)) note('gap', `${s} has no row for ${d}`, { service: s, date: d });

  return { rows, issues };
}
module.exports = { clean, median };
