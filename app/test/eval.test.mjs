// Runs the Evaluation Lab cases against the page script the server actually sends, with a stand-in DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './page.mjs';
process.env.BB_TODAY ||= '2027-01-24'; process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_DEMO_PASSWORD = 'eval-lab-only';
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

// Several turns of one conversation, run against the served page.
async function pageContext() {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ['admin', 'beautybeauty.test'].join('@'), password: process.env.BB_DEMO_PASSWORD }) });
  return loadPage(await (await fetch(base + '/app', { headers: { cookie: r.headers.get('set-cookie').split(';')[0] } })).text());
}
const talk = (ctx, turns) => JSON.parse(vm.runInContext(`(()=>{let c=null;return JSON.stringify(${JSON.stringify(turns)}.map(t=>{const r=concierge(t,'grounded',null,c);c=r.context;return r}))})()`, ctx));

test('the Concierge keeps the request across turns and takes corrections', async () => {
  const ctx = await pageContext();
  const [first, second, third] = talk(ctx, ['manicure under 100 SAR in Al Olaya', 'tomorrow instead', 'actually under 150']);
  assert.equal(first.intent, 'search');
  assert.deepEqual([second.context.request.cats, second.context.request.budget, second.context.request.area, second.context.request.date], [['Nails'], 100, 'Al Olaya', '2027-01-25']);
  assert.ok(second.options.every((o) => o.date === '2027-01-25'));
  assert.equal(third.context.request.budget, 150);
  assert.equal(third.context.request.date, '2027-01-25');
  assert.ok(third.options.every((o) => o.price <= 150 && o.why && o.price > 0));
});

test('the Concierge asks for the missing detail, explains costs and handles three treatments', async () => {
  const ctx = await pageContext();
  const [ask, filled] = talk(ctx, ['something tomorrow in Al Olaya', 'hair']);
  assert.equal(ask.intent, 'clarify');
  assert.match(ask.message, /in Al Olaya.*Which treatment/);
  assert.equal(filled.context.request.date, '2027-01-25');
  const [cost] = talk(ctx, ['how much is a manicure']);
  assert.equal(cost.intent, 'explain');
  assert.match(cost.message, /deposit.*Cancelling is free/);
  const [many] = talk(ctx, ['hair, nails and a facial']);
  assert.equal(many.intent, 'multi');
  assert.match(many.message, /Hair.*(Nails|Skin)|No single salon/);
  const [named] = talk(ctx, ['manicure with Noura']);
  assert.ok(named.options.every((o) => o.staff === 's1b'));
});

test('the Concierge reports per-service progress during a visit', async () => {
  const ctx = await pageContext();
  const r = JSON.parse(vm.runInContext(`JSON.stringify(concierge('what is the status of my appointment','grounded',[{id:'BB-T1',owner:'demo',salon:'s1',status:'In service',date:DAY,start:600,end:660,total:100,paid:100,payment:'Paid',items:[{name:'Manicure',progress:'Done'},{name:'Blow dry',progress:'In service'}]}]))`, ctx));
  assert.match(r.message, /Services: Manicure done, Blow dry in service/);
});

test('a release is scored on the server, traces drop contact details and a second admin reviews', async () => {
  const session = async (email) => {
    const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: process.env.BB_DEMO_PASSWORD }) });
    return r.headers.get('set-cookie').split(';')[0];
  };
  const cookie = await session(['admin', 'beautybeauty.test'].join('@'));
  const headers = { cookie, 'content-type': 'application/json', origin: base };
  const get = async () => (await (await fetch(base + '/api/state', { headers })).json()).state;
  const put = async (state) => (await fetch(base + '/api/state', { method: 'PUT', headers, body: JSON.stringify(state) })).json();

  // A browser that claims every gate passed for the weak variant is not believed.
  const forged = { scope: 'All', variant: 'loose', at: new Date().toISOString(), gates: [{ name: 'x', pass: true }], results: [{ id: 'E-001', pass: true, text: 'call me on +966 50 123 4567 or a.b@mail.example on 2027-01-24' }], passed: 1 };
  await put({ evalRun: forged });
  const refused = await put({ release: { action: 'approve' } });
  assert.match(JSON.stringify(refused.errors), /every gate passing/);
  assert.equal((await get()).releases.length, 0);
  assert.equal((await get()).evalRun.results[0].text, 'call me on [phone] or [email] on 2027-01-24');

  await put({ evalRun: { ...forged, variant: 'grounded', at: new Date(Date.now() + 1000).toISOString() } });
  const ok = await put({ release: { action: 'approve' } });
  assert.deepEqual(ok.errors, []);
  const [release] = (await get()).releases;
  assert.equal(release.scoredBy, 'server');
  assert.ok(release.total >= 318 && release.passed === release.total, `${release.passed}/${release.total}`);

  const second = store.createAdminAccount(store.userById('u-admin'), { email: ['second', 'beautybeauty.test'].join('@'), name: 'Second Reviewer', adminRole: 'moderator' });
  await put({ review: { id: 'E-001', verdict: 'Agree', note: 'fine' } });
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: second.email, password: second.password }) });
  await fetch(base + '/api/state', { method: 'PUT', headers: { ...headers, cookie: r.headers.get('set-cookie').split(';')[0] }, body: JSON.stringify({ review: { id: 'E-001', verdict: 'Disagree', note: 'ring 0501234567' } }) });
  const reviewed = (await get()).evalReviews['E-001'];
  assert.deepEqual([reviewed.verdict, reviewed.second.verdict, reviewed.second.by, reviewed.second.note], ['Agree', 'Disagree', 'Second Reviewer', 'ring [phone]']);
});
