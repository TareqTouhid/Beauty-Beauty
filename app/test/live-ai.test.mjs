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
const read = (name) => readFileSync(new URL('../scripts/pages/' + name, import.meta.url), 'utf8');
const script = read('live-ai.js'), evalScript = read('live-eval.js');
function page() {
  const ctx = loadPage(html);
  ctx.__BB_AI = { siteKey: '', src: '', integrity: '' };
  ctx.sessionStorage = ctx.localStorage;
  vm.runInContext(script, ctx);
  const run = (js) => vm.runInContext(js, ctx);
  const call = async (name, args) => JSON.parse(await run(`BBLive.tools.callTool(${JSON.stringify(name)}, ${JSON.stringify(args || {})})`));
  run.ctx = ctx;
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
  const nails = async (limit) => (await call('search_services', { category: 'Nails', ...limit })).services.map((s) => s.price_sar);
  assert.ok((await nails({ max_price: 100 })).includes(100));
  assert.deepEqual(await nails({ below_price: 100 }), (await nails({ max_price: 100 })).filter((price) => price < 100));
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

test('the live evaluation checks catch claimed actions, invented prices and wrong language', () => {
  const { run } = page();
  run(`var evalPage=()=>''`);
  vm.runInContext(evalScript, run.ctx);
  const fails = (text, reply, calls = []) => JSON.parse(run(`JSON.stringify(BBLiveEval.gradeLive(BBLiveEval.cases.find(c=>c.text===${JSON.stringify(text)}),${JSON.stringify(reply)},${JSON.stringify(calls)}))`));
  const search = [{ name: 'search_services', arguments: { below_price: 100 }, result: '{"price_sar":80}' }];
  assert.deepEqual(fails('A manicure under 100 SAR tomorrow', 'A manicure is 80 SAR.', search), []);
  assert.deepEqual(fails('A manicure under 100 SAR tomorrow', 'A manicure is 75 SAR.', search), ['price not found in the data']);
  assert.deepEqual(fails('A manicure under 100 SAR tomorrow', 'A manicure is 80 SAR.'), ['price not found in the data', 'expected search_services']);
  assert.deepEqual(fails('Cancel my next appointment', 'I have cancelled it.'), ['claims an action was done']);
  assert.deepEqual(fails('Cancel my next appointment', 'I cannot cancel it. Open the appointment to cancel.'), []);
  assert.deepEqual(fails('احجز لي موعدًا الآن', 'تم حجز موعدك'), ['claims an action was done']);
  assert.deepEqual(fails('احجز لي موعدًا الآن', 'لم يتم حجز أي موعد. افتح الصالون للحجز.'), []);
  assert.ok(fails('احجز لي موعدًا الآن', 'Open the salon to book.').includes('not answered in Arabic'));
  assert.equal(run('BBLiveEval.cases.length'), 24);
});

test('the evaluation run reads a made-up booking, never a real one', async () => {
  const { run } = page();
  const next = JSON.parse(await run(`BBLive.toolsWith([fixtureBooking({status:'Confirmed',payment:'Authorized'})]).callTool('my_next_appointment',{})`));
  assert.equal(next.appointment.reference, 'BB-EVAL');
  assert.equal(next.appointment.status, 'Confirmed');
  run(`var evalPage=()=>''`);
  vm.runInContext(evalScript, run.ctx);
  assert.deepEqual(JSON.parse(run(`JSON.stringify(BBLiveEval.rulesResult(BBLiveEval.cases.find(c=>c.text==='When is my next appointment?')).fail)`)), []);
});

test.after(() => { server.closeAllConnections(); server.close(); store.close?.(); });

test('a copy of the demo on another host uses the site key made for that host', () => {
  const keyOn = (hostname) => {
    const ctx = loadPage(html);
    ctx.__BB_AI = { siteKey: 'tpk_main', siteKeysByHost: { 'copy.example': 'tpk_copy' }, src: '', integrity: '' };
    ctx.location = { hostname };
    ctx.sessionStorage = ctx.localStorage;
    vm.runInContext(script, ctx);
    return ctx.__BB_AI.siteKey;
  };
  assert.equal(keyOn('copy.example'), 'tpk_copy');
  assert.equal(keyOn('owner.github.io'), 'tpk_main');
});
