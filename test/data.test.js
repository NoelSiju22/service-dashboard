'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { clean } = require('../lib/clean');
const { summarize } = require('../lib/metrics');
const row = (o) => ({ date: '2026-10-01', service: 'a', region: 'r', requests: 1000, errors: 10, p95_ms: 100, cost_usd: 5, ...o });

test('exact duplicates collapse to one row', () => {
  const { rows, issues } = clean([row(), row()]);
  assert.equal(rows.length, 1); assert.equal(issues[0].type, 'exact_duplicate');
});
test('service names are lower-cased; conflicting same-day row far from normal volume is excluded', () => {
  const base = [1, 2, 3, 4].map((d) => row({ date: `2026-10-0${d}` }));
  const { rows, issues } = clean([...base, row({ date: '2026-10-01', service: 'A', requests: 99999 })]);
  assert.equal(rows.filter((r) => r.date === '2026-10-01').length, 1);
  assert.equal(rows.find((r) => r.date === '2026-10-01').requests, 1000);
  assert.ok(issues.some((i) => i.type === 'conflicting_row_excluded'));
});
test('null p95 and negative cost become null, not zero, and keep the rest of the row', () => {
  const { rows } = clean([row({ p95_ms: null }), row({ date: '2026-10-02', cost_usd: -5 })]);
  assert.equal(rows[0].p95_ms, null); assert.equal(rows[0].requests, 1000);
  assert.equal(rows[1].cost_usd, null);
});
test('error rate is weighted by requests, and nulls do not drag averages down', () => {
  const { rows } = clean([row({ requests: 100, errors: 50 }), row({ date: '2026-10-02', requests: 900, errors: 0, p95_ms: null })]);
  const s = summarize(rows).rows[0];
  assert.equal(s.errorRate, 0.05); assert.equal(s.p95, 100);
});
test('a service whose last 7 days are much worse than the prior 7 is flagged; a steady one is not', () => {
  const days = Array.from({ length: 14 }, (_, i) => `2026-10-${String(i + 1).padStart(2, '0')}`);
  const raw = days.flatMap((date, i) => [
    row({ date, service: 'bad', errors: i < 7 ? 5 : 40 }), row({ date, service: 'steady' })]);
  const out = summarize(clean(raw).rows);
  assert.deepEqual(out.kpis.attentionServices, ['bad']);
});
test('under 14 days of data: no trend claims', () => {
  const out = summarize(clean([row(), row({ date: '2026-10-02' })]).rows);
  assert.equal(out.range.compared, false); assert.equal(out.flags.length, 0);
});
