// Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../api/bus.js');

function call(query, method) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      setHeader() {},
      json(body) { resolve({ status: this.statusCode, body }); },
      send(body) { resolve({ status: this.statusCode, body }); }
    };
    handler({ method: method || 'GET', query }, res);
  });
}

test.beforeEach(() => { process.env.TRANSIT_API_KEY = 'test-key'; });

test('a stop that is not one of the two Route 31 stops is rejected before any upstream call', async () => {
  let fetched = false;
  const realFetch = global.fetch;
  global.fetch = async () => { fetched = true; return { status: 200, text: async () => '{}' }; };
  try {
    const r = await call({ global_stop_id: 'PVTAMA:99999' });
    assert.strictEqual(r.status, 400);
    assert.strictEqual(fetched, false);
  } finally { global.fetch = realFetch; }
});

test('both allowed stops are forwarded with the key', async () => {
  const seen = [];
  const realFetch = global.fetch;
  global.fetch = async (url, opts) => { seen.push([url, opts.headers.apiKey]); return { status: 200, text: async () => '{"ok":1}' }; };
  try {
    for (const id of ['PVTAMA:23184', 'PVTAMA:23222']) {
      const r = await call({ global_stop_id: id });
      assert.strictEqual(r.status, 200);
    }
    assert.strictEqual(seen.length, 2);
    assert.ok(seen.every(([u, k]) => u.startsWith('https://external.transitapp.com/v4/public/stop_departures?') && k === 'test-key'));
  } finally { global.fetch = realFetch; }
});

test('a missing stop id is still a 400', async () => {
  assert.strictEqual((await call({})).status, 400);
});

test('the allowlist matches BUS_STOP_HOME and BUS_STOP_CAMPUS in index.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const home = /var BUS_STOP_HOME = '([^']+)'/.exec(html)[1];
  const campus = /var BUS_STOP_CAMPUS = '([^']+)'/.exec(html)[1];
  const src = fs.readFileSync(path.join(__dirname, '..', 'api', 'bus.js'), 'utf8');
  const list = /ALLOWED_STOP_IDS = \[([^\]]*)\]/.exec(src)[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1));
  assert.deepStrictEqual(list.sort(), [home, campus].sort());
});
