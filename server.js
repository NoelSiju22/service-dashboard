'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { clean } = require('./lib/clean');
const { summarize } = require('./lib/metrics');

const { rows, issues } = clean(JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'service-usage.json'), 'utf8')));
const known = new Set(rows.map((r) => r.service));
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/api/summary') {
    const service = u.searchParams.get('service') || undefined, from = u.searchParams.get('from') || undefined, to = u.searchParams.get('to') || undefined;
    if (service && !known.has(service)) return send(res, 400, { error: `unknown service "${service}"` });
    if ((from && !isDate(from)) || (to && !isDate(to))) return send(res, 400, { error: 'from/to must be YYYY-MM-DD' });
    return send(res, 200, summarize(rows, { service, from, to }));
  }
  if (u.pathname === '/api/quality') return send(res, 200, issues.map(({ type, detail }) => ({ type, detail })));
  if (u.pathname === '/') return send(res, 200, fs.readFileSync(path.join(__dirname, 'public', 'index.html')), 'text/html; charset=utf-8');
  send(res, 404, { error: 'not found' });
});
const port = process.env.PORT || 3000;
if (require.main === module) server.listen(port, () => console.log(`Dashboard: http://localhost:${port}  (${rows.length} clean rows, ${issues.length} data notes)`));
module.exports = server;
