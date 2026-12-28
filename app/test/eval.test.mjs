// Runs the Evaluation Lab cases against the page script the server actually sends, with a stand-in DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_DEMO_PASSWORD = 'eval-lab-only';
const { server, store } = await import('../server.js');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

function loadPage(html) {
  const element = () => new Proxy(function () {}, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : (t[k] = k === 'length' ? 0 : element())),
    set: (t, k, v) => { t[k] = v; return true; },
    apply: () => element(), construct: () => element(),
  });
  const ctx = vm.createContext({ console, URLSearchParams, URL, setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, fetch: () => new Promise(() => {}), document: element(), localStorage: element(), location: { search: '', href: '' }, history: element(), navigator: { language: 'en' }, EventSource: function () { return element(); }, MutationObserver: function () { return element(); }, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), scrollTo() {} });
  ctx.window = ctx;
  for (const [, js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(js, ctx);
  return ctx;
}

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
