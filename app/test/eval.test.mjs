// Runs the Evaluation Lab cases against the page script the server actually sends, with a stand-in DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './page.mjs';
process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_DEMO_PASSWORD = 'eval-lab-only';
const { server, store } = await import('../server.js');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

test('every Evaluation Lab case passes, including the booking states', async () => {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ['admin', 'beautybeauty.test'].join('@'), password: 'eval-lab-only' }) });
  const page = await (await fetch(base + '/app', { headers: { cookie: r.headers.get('set-cookie').split(';')[0] } })).text();
  const ctx = loadPage(page);
  const out = vm.runInContext(`JSON.stringify(DATASET.map(t=>({id:t.id,group:t.group,text:t.text,scenario:t.scenario,...judge(t,runCase(t,'grounded'))})))`, ctx);
  const results = JSON.parse(out);
  assert.ok(results.length >= 309, `only ${results.length} cases`);
  assert.equal(results.filter((x) => x.group === 'Booking states').length, 9);
  assert.deepEqual(results.filter((x) => !x.pass), []);
});

test.after(() => { server.closeAllConnections(); server.close(); store.close?.(); });
