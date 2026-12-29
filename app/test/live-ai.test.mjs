// The Live AI Concierge of the Pages demo: its tools can only read, and only what the customer may see.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadPage } from './page.mjs';
process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_DEMO_PASSWORD = 'live-ai-only';
const { server, store } = await import('../server.js');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ['customer', 'beautybeauty.test'].join('@'), password: process.env.BB_DEMO_PASSWORD }) });
const html = await (await fetch(base + '/app', { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })).text();
const script = readFileSync(new URL('../scripts/pages/live-ai.js', import.meta.url), 'utf8');
function page() {
  const ctx = loadPage(html);
  ctx.__BB_AI = { siteKey: '', src: '', integrity: '' };
  ctx.sessionStorage = ctx.localStorage;
  vm.runInContext(script, ctx);
  const run = (js) => vm.runInContext(js, ctx);
  const call = async (name, args) => JSON.parse(await run(`BBLive.tools.callTool(${JSON.stringify(name)}, ${JSON.stringify(args || {})})`));
  return { run, call };
}

test('every live tool is read only and none of them changes the demo data', async () => {
  const { run, call } = page();
  const listed = JSON.parse(await run('BBLive.tools.listTools().then(JSON.stringify)'));
  assert.deepEqual(listed.map((t) => t.name), ['search_services', 'check_availability', 'my_next_appointment', 'salon_policies']);
  assert.ok(listed.every((t) => t.annotations.readOnlyHint));
  const before = run('JSON.stringify(S)');
  const { services } = await call('search_services', { category: 'Nails', max_price: 100 });
  assert.ok(services.length && services.every((s) => s.category === 'Nails' && s.price_sar <= 100));
  const open = await call('check_availability', { service_id: services[0].service_id, date: run('dt(1)'), earliest: '14:00', latest: '18:00' });
  assert.ok(open.open_times.length && open.open_times.every((t) => t >= '14:00' && t < '18:00'));
  assert.match((await call('salon_policies', {})).payment, /simulated/);
  assert.equal(run('JSON.stringify(S)'), before);
  await assert.rejects(call('cancel_booking', {}), /Unknown tool/);
  await assert.rejects(call('constructor', {}), /Unknown tool/);
});

test('the tools hide unapproved salons, other customers and dates that cannot be booked', async () => {
  const { run, call } = page();
  run(`S.salons.find(s=>s.id==='s1').approved=false`);
  assert.ok((await call('search_services', {})).services.every((s) => s.salon_id !== 's1'));
  assert.ok((await call('salon_policies', { salon_id: 's1' })).salons.length === 0);
  assert.match((await call('check_availability', { service_id: 'h1-s1', date: run('dt(1)') })).error, /Unknown/);
  assert.match((await call('check_availability', { service_id: 'h1-s2', date: run('dt(-1)') })).error, /date must be/);
  run(`S.bookings=[{id:'BB-OTHER',owner:'other',salon:'s2',date:dt(1),start:600,end:645,total:1,status:'Confirmed',payment:'Authorized',items:[{name:'Private'}]}]`);
  assert.equal((await call('my_next_appointment')).appointment, null);
});

test('the rules engine stays the default, with a switch to Live AI', () => {
  const { run } = page();
  assert.match(run(`page='concierge';conciergePage()`), /Rules-based prototype.*/s);
  run(`BBLive.show('live')`);
  const live = run('conciergePage()');
  assert.match(live, /id="bb-live".*cannot book, change or pay/s);
  assert.doesNotMatch(live, /Free answers/);
  assert.match(run('BBLive.system()'), /You cannot book/);
});

test.after(() => { server.closeAllConnections(); server.close(); store.close?.(); });
