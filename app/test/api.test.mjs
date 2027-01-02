import test from 'node:test';
import assert from 'node:assert/strict';
process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_LOGIN_LIMIT = '1000'; process.env.BB_DEMO_PASSWORD = 'test-password-1';
process.env.BB_TODAY ||= '2027-01-24';
const { server, store } = await import('../server.js');
const { codeAt } = await import('../lib/totp.js');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;

async function login(email) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'test-password-1' }) });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, json: await res.json() };
  };
  return { cookie, get: () => call('GET', '/api/state').then((r) => r.json.state), put: (s) => call('PUT', '/api/state', s) };
}
const hm = (h, m = 0) => h * 60 + m;
// Counted, not random: a repeated id would update an earlier booking instead of making a new one.
let made = 0;
const newBooking = (S, over = {}) => ({
  id: 'BB-TEST' + (made += 1), salon: 's1', owner: 'demo', date: '2027-01-26', start: hm(10), end: hm(10, 45),
  items: [{ service: 'h1-s1', name: 'Hair styling', staff: 's1a', start: hm(10), end: hm(10, 45), price: 120, resource: 'Hair' }], total: 120, status: 'Confirmed', payment: 'Authorized', ...over,
});

test('anonymous users cannot read state', async () => {
  assert.equal((await fetch(base + '/api/state')).status, 401);
});
test('wrong password rejected', async () => {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'customer@beautybeauty.test', password: 'nope' }) });
  assert.equal(r.status, 401);
});
test('customer sees own booking details but only anonymised busy slots for others', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  const own = S.bookings.filter((b) => b.owner === 'demo'); const other = S.bookings.filter((b) => b.owner === 'other');
  assert.ok(own.length >= 1 && other.length >= 1);
  for (const b of other) { assert.equal(b.customer, ''); assert.equal(b.code, ''); assert.equal(b.total, 0); }
  assert.ok(own.every((b) => b.code));
});
test('booking is created server-side, then a conflicting one is rejected (double booking)', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  const b1 = newBooking(S);
  let r = await c.put({ ...S, bookings: [b1, ...S.bookings] });
  assert.deepEqual(r.json.errors, []);
  assert.ok(r.json.state.bookings.find((b) => b.id === b1.id && b.owner === 'demo' && /^\d{4}$/.test(b.code)));
  const S2 = r.json.state;
  const b2 = newBooking(S2, { start: hm(10, 15), end: hm(11), items: [{ ...b1.items[0], start: hm(10, 15), end: hm(11) }] });
  r = await c.put({ ...S2, bookings: [b2, ...S2.bookings] });
  assert.ok(r.json.errors.some((e) => /no longer available/.test(e)));
  assert.ok(!r.json.state.bookings.some((b) => b.id === b2.id));
});
test('client cannot lower prices or book outside shift', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  let b = newBooking(S, { total: 1, items: [{ service: 'h1-s1', name: 'x', staff: 's1a', start: hm(14), end: hm(14, 45), price: 1, resource: 'Hair' }], start: hm(14), end: hm(14, 45), date: '2027-01-27' });
  let r = await c.put({ ...S, bookings: [b, ...S.bookings] });
  assert.ok(r.json.errors.length && !r.json.state.bookings.some((x) => x.id === b.id));
  b = newBooking(S, { start: hm(3), end: hm(3, 45), date: '2027-01-27', items: [{ service: 'h1-s1', name: 'x', staff: 's1a', start: hm(3), end: hm(3, 45), price: 120, resource: 'Hair' }] });
  r = await c.put({ ...S, bookings: [b, ...S.bookings] });
  assert.ok(r.json.errors.some((e) => /opening hours|working hours/.test(e)));
});
test('customer cannot change catalogue, settings or approve salons', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  S.services[0].price = 1; S.settings.commission = 0; S.salons.find((s) => s.id === 's2').approved = false;
  await c.put(S);
  const after = await c.get();
  assert.notEqual(after.services[0].price, 1); assert.equal(after.settings.commission, 12); assert.ok(after.salons.find((s) => s.id === 's2').approved);
});
test('seller can advance own bookings with valid transitions only; sees no other salons', async () => {
  const s = await login(['salon','beautybeauty.test'].join('@')); const S = await s.get();
  assert.ok(S.bookings.every((b) => b.salon === 's1'));
  const b = S.bookings.find((x) => x.status === 'Confirmed');
  b.status = 'Completed';
  let r = await s.put(S);
  assert.ok(r.json.errors.length); assert.equal(r.json.state.bookings.find((x) => x.id === b.id).status, 'Confirmed');
  assert.equal(b.code, '', 'seller never receives the verification code');
  b.status = 'Checked in';
  r = await onDay(b.date, () => s.put(S));
  assert.ok(r.json.errors.some((e) => /verification code/i.test(e)), 'check-in without code is rejected');
  assert.equal(r.json.state.bookings.find((x) => x.id === b.id).status, 'Confirmed');
  b.checkCode = '0000';
  r = await onDay(b.date, () => s.put(S));
  assert.equal(r.json.state.bookings.find((x) => x.id === b.id).status, 'Confirmed', 'wrong code rejected');
  const c = await login(['customer','beautybeauty.test'].join('@')); const cs = await c.get();
  const mine = cs.bookings.find((x) => x.id === b.id);
  assert.ok(mine && mine.code, 'owning customer can see the code');
  b.checkCode = mine.code;
  r = await onDay(b.date, () => s.put(S));
  const upd = r.json.state.bookings.find((x) => x.id === b.id);
  assert.equal(upd.status, 'Checked in'); assert.equal(upd.payment, 'Authorized', 'check-in is attendance only');
  assert.ok(!r.json.state.ledger.some((l) => l.booking === b.id && /^Capture/.test(l.type)));
  r = await s.put({ ...r.json.state, bookings: r.json.state.bookings.map((x) => (x.id === b.id ? { ...x, capture: true } : x)) });
  assert.equal(r.json.state.bookings.find((x) => x.id === b.id).payment, 'Captured');
  r = await s.put({ ...r.json.state, bookings: r.json.state.bookings.map((x) => (x.id === b.id ? { ...x, capture: true } : x)) });
  assert.equal(r.json.state.ledger.filter((l) => l.booking === b.id && l.type === 'Capture (demo)').length, 1, 'a hold is captured once');
});
test('seller cannot edit another salon service', async () => {
  const s = await login(['salon','beautybeauty.test'].join('@')); const S = await s.get();
  const foreign = S.services.find((x) => x.salon === 's2'); foreign.price = 1;
  await s.put(S);
  assert.notEqual((await s.get()).services.find((x) => x.id === foreign.id).price, 1);
});
test('admin sees everything; non-admin does not see admin data', async () => {
  const a = await login('admin@beautybeauty.test'); const S = await a.get();
  assert.ok(S.salons.some((s) => !s.approved));
  const c = await login(['customer','beautybeauty.test'].join('@'));
  assert.ok(!(await c.get()).salons.some((s) => !s.approved));
});
test('registration creates a customer with an empty history', async () => {
  const r = await fetch(base + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'New Person', email: 'new@example.test', password: 'long-enough-pw' }) });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const st = await (await fetch(base + '/api/state', { headers: { cookie } })).json();
  assert.equal(st.state.bookings.filter((b) => b.owner === 'demo').length, 0);
  assert.equal(st.state.profile.name, 'New Person');
});

test('declined payment keeps the booking (held, blocks the slot); retry success confirms it and notifies the salon', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  const b = newBooking(S, { date: '2027-01-27', sim: 'fail' });
  let r = await c.put({ ...S, bookings: [b, ...S.bookings] });
  assert.deepEqual(r.json.errors, []);
  let mine = r.json.state.bookings.find((x) => x.id === b.id);
  assert.equal(mine.status, 'Payment pending'); assert.equal(mine.payment, 'Payment failed'); assert.ok(mine.heldUntil > Date.now());
  assert.ok(r.json.state.ledger.some((l) => l.booking === b.id && /failed/.test(l.type) && l.amount === 0));
  // the held slot blocks another booking
  const S2 = r.json.state;
  const clash = newBooking(S2, { date: '2027-01-27' });
  r = await c.put({ ...S2, bookings: [clash, ...S2.bookings] });
  assert.ok(r.json.errors.some((e) => /no longer available/.test(e)));
  // retry fails again, still held
  const S3 = r.json.state;
  r = await c.put({ ...S3, bookings: S3.bookings.map((x) => (x.id === b.id ? { ...x, retry: 'fail' } : x)) });
  mine = r.json.state.bookings.find((x) => x.id === b.id);
  assert.equal(mine.status, 'Payment pending'); assert.equal(mine.payAttempts, 2);
  // retry succeeds
  r = await c.put({ ...r.json.state, bookings: r.json.state.bookings.map((x) => (x.id === b.id ? { ...x, retry: 'success' } : x)) });
  mine = r.json.state.bookings.find((x) => x.id === b.id);
  assert.equal(mine.status, 'Confirmed'); assert.equal(mine.payment, 'Authorized');
  assert.ok(r.json.state.ledger.some((l) => l.booking === b.id && /Authorization/.test(l.type) && l.amount === 120));
  const s = await login(['salon','beautybeauty.test'].join('@')); const SS = await s.get();
  assert.ok(SS.bookings.some((x) => x.id === b.id && x.status === 'Confirmed'));
});
test('a declined booking can be cancelled and frees the slot', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  const b = newBooking(S, { date: '2027-01-28', sim: 'fail' });
  let r = await c.put({ ...S, bookings: [b, ...S.bookings] });
  r = await c.put({ ...r.json.state, bookings: r.json.state.bookings.map((x) => (x.id === b.id ? { ...x, status: 'Cancelled' } : x)) });
  assert.equal(r.json.state.bookings.find((x) => x.id === b.id).status, 'Cancelled');
  const again = newBooking(r.json.state, { date: '2027-01-28' });
  r = await c.put({ ...r.json.state, bookings: [again, ...r.json.state.bookings] });
  assert.deepEqual(r.json.errors, []);
});
test('a successful booking gets exactly one server-made ledger row (client ledger spam ignored)', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  const b = newBooking(S, { date: '2027-01-29' });
  const r = await c.put({ ...S, bookings: [b, ...S.bookings] });
  assert.equal(r.json.state.ledger.filter((l) => l.booking === b.id).length, 1);
});

test('admin can create a salon account; others cannot; new owner sees only their own empty salon', async () => {
  const mk = async (email) => { const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: process.env.BB_DEMO_PASSWORD }) }); return r.headers.get('set-cookie').split(';')[0]; };
  const post = (cookie, body) => fetch(base + '/api/admin/salon-accounts', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const cust = await mk('customer@beautybeauty.test');
  assert.equal((await post(cust, { email: 'x@y.test', ownerName: 'X', salonName: 'Y' })).status, 403);
  const admin = await mk('admin@beautybeauty.test');
  const r = await post(admin, { email: 'new.owner@beautybeauty.test', ownerName: 'New Owner', salonName: 'Fresh Studio', area: 'Al Malqa' });
  assert.equal(r.status, 200); const j = await r.json(); assert.ok(j.password.length >= 10);
  assert.equal((await post(admin, { email: 'new.owner@beautybeauty.test', ownerName: 'N', salonName: 'Z' })).status, 400);
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: j.email, password: j.password }) });
  assert.equal(login.status, 200);
  const st = await (await fetch(base + '/api/state', { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })).json();
  assert.equal(st.state.seller, j.salon); assert.equal(st.state.bookings.filter((b) => b.customer).length, 0);
});

test('images are negotiated by Accept, cached for a year, and unknown ones 404', async () => {
  const get = (path, accept) => fetch(base + path, { headers: accept ? { accept } : {} });
  const avif = await get('/img/salon-800?v=x', 'image/avif,image/webp,*/*');
  assert.equal(avif.status, 200); assert.equal(avif.headers.get('content-type'), 'image/avif');
  assert.match(avif.headers.get('cache-control'), /immutable/); assert.equal(avif.headers.get('vary'), 'Accept');
  assert.equal((await get('/img/salon-800', 'image/webp,*/*')).headers.get('content-type'), 'image/webp');
  assert.equal((await get('/img/salon-800', 'image/png')).headers.get('content-type'), 'image/jpeg');
  assert.equal((await get('/img/salon-999')).status, 404);
  assert.notEqual((await get('/img/..%2Fserver-800')).status, 200);
});

test('server applies the coupon code, keeps history and policy, and writes the money records itself', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  // A discount without a valid code is refused.
  const cheap = newBooking(S, { date: '2027-02-02', total: 108 });
  let r = await c.put({ ...S, bookings: [cheap, ...S.bookings] });
  assert.ok(r.json.errors.some((e) => /Total does not match/.test(e)));
  const b = newBooking(S, { date: '2027-02-02', total: 108, coupon: 'GLOW10', history: [{ type: 'forged' }] });
  r = await c.put({ ...S, bookings: [b, ...S.bookings], ledger: [{ id: 'TX-FAKE1', booking: b.id, type: 'Refund', amount: 999 }, ...S.ledger] });
  assert.deepEqual(r.json.errors, []);
  let mine = r.json.state.bookings.find((x) => x.id === b.id);
  assert.deepEqual(mine.promo, { code: 'GLOW10', percent: 10, funder: 'salon' });
  assert.equal(mine.policy.cancelHours, 24);
  assert.deepEqual(mine.history.map((e) => e.type), ['Booked']);
  assert.ok(!r.json.state.ledger.some((l) => l.id === 'TX-FAKE1'));
  // Outside the window: free cancellation, full release.
  r = await c.put({ ...r.json.state, bookings: r.json.state.bookings.map((x) => (x.id === b.id ? { ...x, status: 'Cancelled' } : x)) });
  mine = r.json.state.bookings.find((x) => x.id === b.id);
  assert.equal(mine.fee, 0);
  assert.ok(r.json.state.ledger.some((l) => l.booking === b.id && /Release/.test(l.type) && l.amount === 108));
  assert.deepEqual(mine.history.map((e) => e.type), ['Booked', 'Cancelled']);
});
test('a late cancellation keeps the fee agreed at booking time', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const S = await c.get();
  const times = { start: hm(16), end: hm(16, 45) };
  const b = newBooking(S, { date: '2027-01-24', ...times, items: [{ service: 'h1-s1', name: 'Hair styling', staff: 's1a', ...times, price: 120, resource: 'Hair' }] });
  let r = await c.put({ ...S, bookings: [b, ...S.bookings] });
  assert.deepEqual(r.json.errors, []);
  r = await c.put({ ...r.json.state, bookings: r.json.state.bookings.map((x) => (x.id === b.id ? { ...x, status: 'Cancelled' } : x)) });
  assert.equal(r.json.state.bookings.find((x) => x.id === b.id).fee, 20);
  assert.ok(r.json.state.ledger.some((l) => l.booking === b.id && /Cancellation fee/.test(l.type) && l.amount === 20));
  assert.ok(r.json.state.ledger.some((l) => l.booking === b.id && /Release/.test(l.type) && l.amount === 100));
});

test('verification and listing are separate, decisions need a reason and are audited', async () => {
  const a = await login('admin@beautybeauty.test'); let S = await a.get();
  const set = async (patch) => { const r = await a.put({ ...S, salons: S.salons.map((x) => (x.id === 's3' ? { ...x, ...patch } : x)) }); S = r.json.state; return r.json.errors; };
  assert.ok((await set({ listing: 'Suspended' })).some((e) => /reason/i.test(e)));
  assert.deepEqual(await set({ listing: 'Suspended', reason: 'Complaint under review' }), []);
  const s3 = S.salons.find((x) => x.id === 's3');
  assert.equal(s3.verification, 'Approved'); assert.equal(s3.approved, false);
  assert.ok(S.audit.some((x) => x.action === 'Salon status' && x.target === 's3'));
  assert.ok((await set({ verification: 'Rejected', listing: 'Listed', reason: 'x' })).some((e) => /verified/i.test(e)));
  assert.deepEqual(await set({ listing: 'Listed', reason: 'Cleared' }), []);
  const c = await login(['customer','beautybeauty.test'].join('@')); assert.equal((await c.get()).audit.length, 0);
});
test('support cases follow their own lifecycle', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); let S = await c.get();
  await c.put({ ...S, issues: [{ id: 'T-CASE1', subject: 'Late', detail: 'Waited', status: 'Closed' }, ...S.issues] });
  const a = await login('admin@beautybeauty.test'); S = await a.get();
  assert.equal(S.issues.find((i) => i.id === 'T-CASE1').status, 'New');
  const move = async (status, reply) => { const r = await a.put({ ...S, issues: S.issues.map((i) => (i.id === 'T-CASE1' ? { ...i, status, reply } : i)) }); S = r.json.state; return r.json.errors; };
  assert.ok((await move('Closed')).length);
  assert.deepEqual(await move('Resolved', 'Sorry about that'), []);
  assert.deepEqual(await move('Closed', 'Sorry about that'), []);
  assert.ok((await c.get()).notifs.some((n) => /T-CASE1/.test(n.text)));
});
test('refunds and payouts are separate processes with server-checked amounts', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); let S = await c.get();
  const ask = (amount, id) => c.put({ ...S, refunds: [{ id, booking: 'BB-0992', amount, reason: 'Chipped' }, ...S.refunds] });
  let r = await ask(500, 'RF-TOOBIG'); assert.ok(r.json.errors.some((e) => /more than was paid/.test(e)));
  r = await ask(30, 'RF-OK1'); assert.deepEqual(r.json.errors, []);
  const a = await login('admin@beautybeauty.test'); S = await a.get();
  const before = S.balances.s1.outstanding;
  const step = async (key, id, status) => { const x = await a.put({ ...S, [key]: S[key].map((v) => (v.id === id ? { ...v, status, ...(status === 'Approved' ? { decision: 'Chip confirmed' } : {}) } : v)) }); S = x.json.state; return x.json.errors; };
  assert.ok((await step('refunds', 'RF-OK1', 'Succeeded')).length, 'no skipping steps');
  for (const st of ['Under review', 'Approved', 'Processing', 'Succeeded']) assert.deepEqual(await step('refunds', 'RF-OK1', st), []);
  const b = S.bookings.find((x) => x.id === 'BB-0992');
  assert.equal(b.status, 'Completed'); assert.equal(b.payment, 'Partially refunded');
  assert.ok(S.balances.s1.outstanding < before);
  let x = await a.put({ ...S, payouts: [{ id: 'PO-BIG', salon: 's1', amount: 1e6 }] }); assert.ok(x.json.errors.length);
  x = await a.put({ ...S, payouts: [{ id: 'PO-ONE', salon: 's1', amount: S.balances.s1.outstanding }] }); assert.deepEqual(x.json.errors, []);
  S = x.json.state; assert.equal(S.balances.s1.outstanding, 0);
  for (const st of ['Processing', 'Paid']) assert.deepEqual(await step('payouts', 'PO-ONE', st), []);
});
test('categories are central: services must use one the admin manages', async () => {
  const s = await login(['salon','beautybeauty.test'].join('@')); let S = await s.get();
  const svc = { id: 'service-brow', salon: 's1', name: 'Brow shaping', category: 'Brows', duration: 30, price: 60, active: true, resource: 'Brows' };
  assert.ok((await s.put({ ...S, services: [...S.services, svc] })).json.errors.length);
  const a = await login('admin@beautybeauty.test'); const A = await a.get();
  await a.put({ ...A, categories: [...A.categories, 'Brows'] });
  S = await s.get();
  assert.deepEqual((await s.put({ ...S, services: [...S.services, svc] })).json.errors, []);
});

test('request-to-book, salon move and salon cancel need the salon and a reason', async () => {
  const s = await login(['salon','beautybeauty.test'].join('@')); let S = await s.get();
  await s.put({ ...S, salons: S.salons.map((x) => (x.id === 's1' ? { ...x, confirmMode: 'request' } : x)) });
  const c = await login(['customer','beautybeauty.test'].join('@')); const C = await c.get();
  const b = newBooking(C, { date: '2027-02-09' });
  let r = await c.put({ ...C, bookings: [b, ...C.bookings] });
  assert.equal(r.json.state.bookings.find((x) => x.id === b.id).status, 'Requested');
  S = await s.get();
  const set = async (patch) => { const x = await s.put({ ...S, bookings: S.bookings.map((v) => (v.id === b.id ? { ...v, ...patch } : v)) }); S = x.json.state; return x.json.errors; };
  assert.ok((await set({ status: 'Declined' })).some((e) => /reason/.test(e)));
  assert.deepEqual(await set({ status: 'Confirmed' }), []);
  assert.ok((await set({ date: '2027-02-10' })).some((e) => /reason/.test(e)));
  assert.deepEqual(await set({ date: '2027-02-10', reason: 'Stylist away' }), []);
  assert.equal(S.bookings.find((x) => x.id === b.id).salonMoved, true);
  assert.deepEqual(await set({ status: 'Cancelled', reason: 'Closed for repairs' }), []);
  assert.ok((await c.get()).notifs.some((n) => /cancelled by the salon/.test(n.text)));
  await s.put({ ...S, salons: S.salons.map((x) => (x.id === 's1' ? { ...x, confirmMode: 'instant' } : x)) });
});
test('opening hours are enforced and a deposit booking cannot close with money owing', async () => {
  const s = await login(['salon','beautybeauty.test'].join('@')); let S = await s.get();
  const salon = (patch) => s.put({ ...S, salons: S.salons.map((x) => (x.id === 's1' ? { ...x, ...patch } : x)) });
  S = (await salon({ openTime: 600, closeTime: 1200, closedDays: [5] })).json.state;
  const c = await login(['customer','beautybeauty.test'].join('@')); let C = await c.get();
  const early = newBooking(C, { date: '2027-02-12' });
  assert.ok((await c.put({ ...C, bookings: [early, ...C.bookings] })).json.errors.some((e) => /closed/.test(e)));
  const b = newBooking(C, { date: '2027-02-15', deposit: 20, payment: 'Deposit authorized' });
  let r = await c.put({ ...C, bookings: [b, ...C.bookings] }); assert.deepEqual(r.json.errors, []);
  const code = r.json.state.bookings.find((x) => x.id === b.id).code;
  S = await s.get();
  const set = async (patch) => { const x = await s.put({ ...S, bookings: S.bookings.map((v) => (v.id === b.id ? { ...v, ...patch } : v)) }); S = x.json.state; return x.json.errors; };
  assert.ok((await set({ status: 'Checked in', checkCode: code })).some((e) => /day of the appointment/.test(e)), 'not before the day');
  assert.deepEqual(await onDay(b.date, () => set({ status: 'Checked in', checkCode: code })), []);
  assert.deepEqual(await set({ status: 'In service' }), []);
  assert.deepEqual(await set({ items: S.bookings.find((v) => v.id === b.id).items.map((i) => ({ ...i, progress: 'Done' })) }), []);
  assert.ok((await set({ status: 'Completed' })).some((e) => /outstanding/.test(e)));
  assert.ok((await set({ status: 'Completed', collect: true })).some((e) => /outstanding/.test(e)), 'the online hold must be captured too');
  S = (await s.get());
  assert.deepEqual(await set({ status: 'Completed', capture: true, collect: true }), []);
  assert.ok(S.ledger.some((l) => l.booking === b.id && /Collected/.test(l.type) && l.amount === b.total - 20));
  S = (await salon({ closedDays: [] })).json.state;
});
test('optional notices can be switched off; booking notices cannot', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); let C = await c.get();
  await c.put({ ...C, favorites: ['s1'], profile: { ...C.profile, prefs: { offers: false, reviews: false } } });
  const s = await login(['salon','beautybeauty.test'].join('@')); const S = await s.get();
  await s.put({ ...S, coupons: [...S.coupons, { code: 'QUIET5', percent: 5, active: true, salon: 's1' }] });
  C = await c.get();
  assert.ok(!C.notifs.some((n) => /QUIET5/.test(n.text)));
  assert.equal(C.profile.prefs.offers, false);
  const a = await login('admin@beautybeauty.test'); const A = await a.get();
  const r = await a.put({ ...A, settings: { ...A.settings, currency: 'AED', region: 'UAE' } });
  assert.equal(r.json.state.settings.currency, 'AED');
  await a.put({ ...r.json.state, settings: { ...A.settings, currency: 'SAR' } });
});

test('admin roles limit what an admin can change', async () => {
  const a = await login('admin@beautybeauty.test');
  const made = await fetch(base + '/api/admin/accounts', { method: 'POST', headers: { 'content-type': 'application/json', cookie: a.cookie }, body: JSON.stringify({ name: 'Fin', email: 'fin@example.com', adminRole: 'finance' }) });
  assert.equal(made.status, 200);
  assert.equal(store.adminRole(store.userByEmail('fin@example.com').id), 'finance');
  const fin = store.userByEmail('fin@example.com');
  const S = store.stateFor(fin);
  store.applyState(fin, { ...S, settings: { ...S.settings, commission: 1 }, salons: S.salons.map((x) => ({ ...x, approved: false })) });
  const after = store.stateFor(fin);
  assert.equal(after.settings.commission, S.settings.commission);
  assert.deepEqual(after.salons.map((x) => x.approved), S.salons.map((x) => x.approved));
  assert.throws(() => store.createAdminAccount(fin, { name: 'x', email: 'x@example.com', adminRole: 'owner' }), /owner/);
});
test('a salon keeps private customer notes and can block online booking', async () => {
  const s = await login(['salon','beautybeauty.test'].join('@')); let S = await s.get();
  const mine = S.clients.find((x) => x.history.some((h) => h.id === 'BB-0992'));
  assert.ok(mine && !('owner' in mine));
  await s.put({ ...S, clients: S.clients.map((x) => (x.key === mine.key ? { ...x, note: 'Prefers quiet', blocked: true } : x)) });
  const c = await login(['customer','beautybeauty.test'].join('@')); const C = await c.get();
  assert.equal(C.clients.length, 0);
  const b = newBooking(C, { date: '2027-03-02' });
  assert.ok((await c.put({ ...C, bookings: [b, ...C.bookings] })).json.errors.some((e) => /not taking online bookings/.test(e)));
  S = await s.get();
  const open = async () => (await (await fetch(base + '/api/access', { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'client', id: mine.key }) })).json()).record;
  assert.ok(!('note' in S.clients.find((x) => x.key === mine.key)), 'a note is only sent when the record is opened');
  assert.equal((await open()).note, 'Prefers quiet');
  // Saving from the list, without opening, keeps the note.
  S = (await s.put({ ...S, clients: S.clients.map((x) => ({ ...x, blocked: false })) })).json.state;
  assert.equal((await open()).note, 'Prefers quiet');
  await s.put({ ...S, clients: S.clients.map((x) => (x.key === mine.key ? { ...x, note: 'Likes tea' } : x)) });
  const record = await open();
  assert.deepEqual(record.noteHistory.slice(0, 2).map((h) => h.note), ['Prefers quiet', 'Prefers quiet']);
  assert.ok(!JSON.stringify((await s.get()).audit).includes('Likes tea'), 'note text stays out of the audit log');
});

test('AI feedback, authored cases, release approval and rollback are stored and checked', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); const C = await c.get();
  await c.put({ ...C, feedback: { text: 'where is my booking', intent: 'status', helpful: false } });
  const a = await login('admin@beautybeauty.test'); let A = await a.get();
  assert.equal(A.feedbackLog[0].text, 'where is my booking');
  assert.ok(!('name' in A.feedbackLog[0]));
  const put = async (patch) => { const r = await a.put({ ...A, ...patch }); A = r.json.state; return r.json.errors; };
  assert.deepEqual(await put({ newCase: { text: 'where is my booking', expected: 'status' } }), []);
  assert.equal(A.evalCases.length, 1);
  assert.ok((await put({ release: { action: 'approve' } })).some((e) => /gate/.test(e)));
  const run = (variant, at) => ({ variant, at, scope: 'All', datasetVersion: 2, passed: 1, results: [{ id: 'E-001', pass: true }], gates: [{ name: 'x', pass: true }] });
  // The server scores the variant itself, so the weak one is refused whatever the browser claims.
  await put({ evalRun: run('loose', 'a') }); assert.ok((await put({ release: { action: 'approve' } })).some((e) => /gate/.test(e)));
  await put({ evalRun: run('grounded', 'b') }); assert.deepEqual(await put({ release: { action: 'approve' } }), []);
  await put({ evalRun: run('grounded', 'c') }); assert.deepEqual(await put({ release: { action: 'approve' } }), []);
  assert.equal(A.releases.length, 2);
  assert.equal(A.concierge.variant, 'grounded');
  assert.deepEqual(await put({ release: { action: 'rollback' } }), []);
  assert.equal(A.releases.length, 1);
  await put({ review: { id: 'E-001', verdict: 'Disagree', note: 'check' }, conciergeEnabled: false });
  assert.equal(A.evalReviews['E-001'].verdict, 'Disagree');
  assert.equal((await c.get()).concierge.enabled, false);
  assert.equal((await c.get()).feedbackLog, undefined);
  await put({ conciergeEnabled: true });
});

test('guest name, waitlist, paying the balance, salon messages and salon history', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); let C = await c.get();
  const b = newBooking(C, { date: '2027-03-09', deposit: 20, payment: 'Deposit authorized', guest: 'Dana' });
  C = (await c.put({ ...C, bookings: [b, ...C.bookings], waitlist: [{ id: 'W-TEST1', service: 'h1-s1', date: '2027-03-09' }] })).json.state;
  assert.equal(C.bookings.find((x) => x.id === b.id).guest, 'Dana');
  C = (await c.put({ ...C, bookings: C.bookings.map((x) => (x.id === b.id ? { ...x, payBalance: true } : x)) })).json.state;
  assert.equal(C.bookings.find((x) => x.id === b.id).deposit, b.total);
  const s = await login(['salon','beautybeauty.test'].join('@')); let S = await s.get();
  assert.ok(S.waitlist.some((w) => w.id === 'W-TEST1'));
  const key = S.clients.find((x) => x.history.some((h) => h.id === b.id)).key;
  S = (await s.put({ ...S, message: { key, text: 'See you soon' }, salons: S.salons.map((x) => (x.id === 's1' ? { ...x, slotStep: 30 } : x)) })).json.state;
  assert.ok((await c.get()).notifs.some((n) => /See you soon/.test(n.text)));
  assert.ok(S.audit.some((x) => x.action === 'Message sent') && S.audit.every((x) => x.role === 'seller'));
  C = await c.get();
  const odd = newBooking(C, { date: '2027-03-10', start: hm(10, 15), end: hm(11), items: [{ service: 'h1-s1', name: 'Hair styling', staff: 's1a', start: hm(10, 15), end: hm(11), price: 120, resource: 'Hair' }] });
  assert.ok((await c.put({ ...C, bookings: [odd, ...C.bookings] })).json.errors.some((e) => /every 30/.test(e)));
});

test('platform correction, account disable, booking rules and featured salons', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@')); let C = await c.get();
  const b = newBooking(C, { date: '2027-03-16' });
  await c.put({ ...C, bookings: [b, ...C.bookings] });
  const a = await login('admin@beautybeauty.test'); let A = await a.get();
  const put = async (patch) => { const r = await a.put({ ...A, ...patch }); A = r.json.state; return r.json.errors; };
  const cancel = (reason) => put({ bookings: A.bookings.map((x) => (x.id === b.id ? { ...x, status: 'Cancelled', reason } : x)) });
  assert.ok((await cancel('')).some((e) => /reason/.test(e)));
  assert.deepEqual(await cancel('Duplicate'), []);
  assert.ok(A.audit.some((x) => x.action === 'Booking corrected'));
  await put({ salons: A.salons.map((x) => (x.id === 's2' ? { ...x, featured: true } : x)), settings: { ...A.settings, maxDays: 30 } });
  assert.equal(A.salons.find((x) => x.id === 's2').featured, true);
  C = await c.get();
  const far = newBooking(C, { date: '2027-04-20' });
  assert.ok((await c.put({ ...C, bookings: [far, ...C.bookings] })).json.errors.some((e) => /30 days/.test(e)));
  A = await a.get();
  assert.ok(A.failures.some((x) => /30 days/.test(x.reason)));
  await put({ settings: { ...A.settings, maxDays: 180 } });
  const reg = await fetch(base + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'off@example.com', password: 'long-enough-1', name: 'Off' }) });
  assert.equal(reg.status, 200);
  A = await a.get();
  const acc = A.accounts.find((x) => x.name === 'Off');
  assert.ok((await put({ account: { id: acc.id, disabled: true } })).some((e) => /reason/.test(e)));
  assert.deepEqual(await put({ account: { id: acc.id, disabled: true, reason: 'Abuse' } }), []);
  const after = await fetch(base + '/api/state', { headers: { cookie: reg.headers.get('set-cookie').split(';')[0] } });
  assert.equal(after.status, 401);
});
/** Books one or more back-to-back hair services for the demo customer and returns the server's answer. */
/** Runs one step with the server's clock on that day: check-in opens only on the appointment day. */
async function onDay(date, step) {
  const usual = process.env.BB_TODAY;
  process.env.BB_TODAY = date;
  try { return await step(); } finally { process.env.BB_TODAY = usual; }
}
async function book(date, starts, over = {}) {
  const c = await login(['customer','beautybeauty.test'].join('@')); const C = await c.get();
  const items = starts.map((start) => ({ service: 'h1-s1', name: 'Hair styling', staff: 's1a', start, end: start + 45, price: 120, resource: 'Hair' }));
  const b = newBooking(C, { date, start: items[0].start, end: items.at(-1).end, items, total: 120 * items.length, ...over });
  const r = await c.put({ ...C, bookings: [b, ...C.bookings] });
  return { b, errors: r.json.errors, code: r.json.state.bookings.find((x) => x.id === b.id)?.code };
}
async function salonSession() {
  const s = await login(['salon','beautybeauty.test'].join('@')); let S = await s.get();
  return {
    state: () => S,
    async set(id, patch) { const r = await s.put({ ...S, bookings: S.bookings.map((v) => (v.id === id ? { ...v, ...patch } : v)) }); S = r.json.state; return r.json.errors; },
    async put(patch) { const r = await s.put({ ...S, ...patch }); S = r.json.state; return r.json.errors; },
    cookie: s.cookie,
  };
}

test('the server keeps the turnaround buffer between different bookings', async () => {
  const a = await login('admin@beautybeauty.test');
  const buffer = async (bufferMin) => { const A = await a.get(); await a.put({ ...A, settings: { ...A.settings, bufferMin } }); };
  await buffer(20);
  assert.deepEqual((await book('2027-04-05', [hm(10)])).errors, []);
  assert.ok((await book('2027-04-05', [hm(11)])).errors.some((e) => /no longer available/.test(e)), '15 minutes after is inside the buffer');
  assert.deepEqual((await book('2027-04-05', [hm(11, 30)])).errors, []);
  await buffer(10);
});
test('each service line is started and finished before a multi-service visit closes', async () => {
  const { b, errors, code } = await book('2027-04-06', [hm(10), hm(10, 55)]);
  assert.deepEqual(errors, []);
  const s = await salonSession();
  const mine = () => s.state().bookings.find((x) => x.id === b.id);
  const line = (k, progress) => s.set(b.id, { items: mine().items.map((i, n) => (n === k ? { ...i, progress } : i)) });
  assert.deepEqual(await onDay(b.date, () => s.set(b.id, { status: 'Checked in', checkCode: code })), []);
  assert.ok((await line(0, 'Done')).some((e) => /waiting to in service/.test(e)), 'no skipping steps');
  assert.deepEqual(await line(0, 'In service'), []);
  assert.equal(mine().status, 'In service');
  assert.ok(mine().items[0].startedAt);
  assert.deepEqual(await line(0, 'Done'), []);
  assert.ok((await s.set(b.id, { status: 'Completed', capture: true })).some((e) => /every service/.test(e)));
  assert.deepEqual(await line(1, 'In service'), []);
  assert.deepEqual(await line(1, 'Done'), []);
  assert.deepEqual(await s.set(b.id, { status: 'Completed', capture: true }), []);
});
test('commission owed stays at the rate agreed when the booking was made', async () => {
  const a = await login('admin@beautybeauty.test');
  const { b, code } = await book('2027-04-07', [hm(10)]);
  const s = await salonSession();
  await onDay(b.date, () => s.set(b.id, { status: 'Checked in', checkCode: code }));
  await s.set(b.id, { status: 'In service' });
  await s.set(b.id, { items: s.state().bookings.find((x) => x.id === b.id).items.map((i) => ({ ...i, progress: 'Done' })) });
  assert.deepEqual(await s.set(b.id, { status: 'Completed', capture: true }), []);
  let A = await a.get();
  const before = A.balances.s1;
  await a.put({ ...A, settings: { ...A.settings, commission: 50 } });
  A = await a.get();
  assert.deepEqual(A.balances.s1, before);
  assert.equal(A.bookings.find((x) => x.id === b.id).policy.commission, 12);
  await a.put({ ...A, settings: { ...A.settings, commission: 12 } });
});
test('catalogue edits keep before and after values; unchanged saves add nothing', async () => {
  const s = await salonSession();
  const staff = s.state().staff.find((x) => x.id === 's1a');
  const count = () => s.state().audit.filter((x) => x.action === 'Staff changed').length;
  const start = count();
  await s.put({});
  assert.equal(count(), start);
  await s.put({ staff: s.state().staff.map((x) => (x.id === 's1a' ? { ...x, end: staff.end - 30 } : x)) });
  assert.equal(count(), start + 1);
  assert.match(s.state().audit.find((x) => x.action === 'Staff changed').detail, new RegExp(`end: ${staff.end} → ${staff.end - 30}`));
  await s.put({ staff: s.state().staff.map((x) => (x.id === 's1a' ? { ...x, end: staff.end } : x)) });
});
test('opening a personal record is logged, and only for people who can see it', async () => {
  const s = await salonSession();
  const post = async (cookie, body) => (await fetch(base + '/api/access', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;
  const id = s.state().bookings[0].id;
  assert.equal(await post(s.cookie, { kind: 'booking', id }), 200);
  assert.equal(await post(s.cookie, { kind: 'account', id: 'u-customer' }), 403);
  const c = await login(['customer','beautybeauty.test'].join('@'));
  assert.equal(await post(c.cookie, { kind: 'booking', id }), 403);
  await s.put({});
  assert.ok(s.state().accessLog.some((x) => x.action === 'Viewed booking' && x.target === id));
  assert.equal((await c.get()).accessLog.length, 0);
});
test('open times come from the server, do not reserve, and follow holds through to expiry', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@'));
  const day = '2027-02-02';
  const open = async (staff = 's1a') => (await (await fetch(`${base}/api/slots?salon=s1&services=h1-s1&date=${day}&staff=${staff}`, { headers: { cookie: c.cookie } })).json());
  const first = await open();
  assert.equal(first.reserved, false);
  assert.ok(first.slots.length > 1);
  assert.deepEqual((await open()).slots, first.slots, 'asking for times reserves nothing');
  const slot = first.slots[0];
  const S = await c.get();
  const held = newBooking(S, { date: day, start: slot.start, end: slot.end, items: slot.items, total: slot.total, sim: 'fail' });
  let r = await c.put({ ...S, bookings: [held, ...S.bookings] });
  assert.deepEqual(r.json.errors, []);
  assert.ok(!(await open()).slots.some((s) => s.start === slot.start), 'a declined payment holds the time');
  const late = newBooking(r.json.state, { date: day, start: slot.start, end: slot.end, items: slot.items, total: slot.total });
  r = await c.put({ ...r.json.state, bookings: [late, ...r.json.state.bookings] });
  assert.ok(r.json.errors.length, 'a time taken before confirmation is refused');
  const row = store.all('bookings').find((b) => b.id === held.id);
  const { __id, __owner, __salon, __at, ...data } = row;
  store.put('bookings', held.id, { ...data, heldUntil: Date.now() - 1 }, 's1', __owner);
  assert.ok((await open()).slots.some((s) => s.start === slot.start), 'an expired hold frees the time');
  assert.equal((await c.get()).bookings.find((b) => b.id === held.id).payment, 'Hold expired');
});
test('open times respect closed days, opening hours and who may move a booking', async () => {
  const c = await login(['customer','beautybeauty.test'].join('@'));
  const ask = async (query, who = c) => (await (await fetch(`${base}/api/slots?${new URLSearchParams(query)}`, { headers: { cookie: who.cookie } })).json()).slots;
  const q = { salon: 's1', services: 'h1-s1', date: '2027-02-03' };
  const salon = store.all('salons').find((s) => s.id === 's1');
  const slots = await ask(q);
  assert.ok(slots.every((s) => s.start >= (salon.openTime ?? 0) && s.end <= (salon.closeTime ?? 1440)));
  assert.deepEqual(await ask({ ...q, date: '2027-01-01' }), [], 'no times in the past');
  assert.deepEqual(await ask({ ...q, services: 'nope' }), []);
  assert.deepEqual(await ask({ ...q, salon: 's2' }, await login(['salon','beautybeauty.test'].join('@'))), [], 'a salon cannot list another salon');
  const { __id, __owner, __salon, __at, ...data } = salon;
  store.put('salons', 's1', { ...data, closedDays: [new Date('2027-02-03T12:00:00Z').getUTCDay()] }, __salon, __owner);
  assert.deepEqual(await ask(q), [], 'closed days have no times');
  store.put('salons', 's1', data, __salon, __owner);
});

test('personal fields are left out of staff state, and the marketplace time zone is a checked setting', async () => {
  const a = await login('admin@beautybeauty.test'); let A = await a.get();
  assert.ok(A.accounts.every((x) => /^.\*\*\*@/.test(x.email)));
  const opened = await fetch(base + '/api/access', { method: 'POST', headers: { cookie: a.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'account', id: A.accounts[0].id }) });
  assert.ok(!(await opened.json()).record.email.includes('***'));
  assert.ok(A.issues.every((i) => !('detail' in i)));
  A = (await a.put({ ...A, settings: { ...A.settings, timeZone: 'Asia/Dubai' } })).json.state;
  assert.equal(A.settings.timeZone, 'Asia/Dubai');
  A = (await a.put({ ...A, settings: { ...A.settings, timeZone: 'Mars/Olympus' } })).json.state;
  assert.equal(A.settings.timeZone, 'Asia/Dubai');
});

test.after(() => server.close());

const post = async (who, path, body) => {
  const r = await fetch(base + path, { method: 'POST', headers: { cookie: who.cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
};
const salonEmail = ['salon', 'beautybeauty.test'].join('@'), customerEmail = ['customer', 'beautybeauty.test'].join('@');

test('existing data moves to one business per salon with an owner, and migrating again changes nothing', () => {
  const salons = store.all('salons');
  assert.ok(salons.every((s) => s.businessId));
  const before = [store.all('businesses').length, store.all('memberships').length];
  store.migrate();
  assert.deepEqual([store.all('businesses').length, store.all('memberships').length], before);
  assert.equal(store.branchesFor(store.userByEmail(salonEmail).id)[0].role, 'owner');
});

test('an owner adds a branch and switches to it; other branches stay separate', async () => {
  const owner = await login(salonEmail);
  let r = await post(owner, '/api/business/branches', { name: 'North Studio', area: 'Al Olaya' });
  assert.equal(r.status, 200);
  const branch = r.json.salon;
  assert.equal((await post(owner, '/api/context', { role: 'seller', salon: branch })).status, 200);
  let S = await owner.get();
  assert.equal(S.seller, branch);
  assert.equal(S.bookings.length, 0);
  assert.equal(S.salons.find((s) => s.id === branch).verification, 'Submitted');
  assert.equal(S.workspace.branches.length, 4); // three seeded branches plus this one
  assert.equal((await post(owner, '/api/context', { role: 'seller', salon: 's2' })).status, 403, 'not their branch');
  await post(owner, '/api/context', { role: 'seller', salon: 's1' });
  S = await owner.get();
  assert.equal(S.seller, 's1');
});

test('one account is both customer and staff, and each role can only do its own work', async () => {
  const owner = await login(salonEmail);
  let r = await post(owner, '/api/business/members', { email: customerEmail, role: 'professional', branches: ['s1'] });
  assert.equal(r.status, 200);
  assert.equal(r.json.password, undefined, 'an existing account keeps its password');
  assert.equal((await post(owner, '/api/business/members', { email: customerEmail, role: 'manager', branches: ['s1'] })).status, 400);
  assert.equal((await post(owner, '/api/business/members', { email: ['x', 'y.test'].join('@'), name: 'X', role: 'manager', branches: ['s2'] })).status, 400, 'cannot grant another business’s salon');

  const person = await login(customerEmail);
  let S = await person.get();
  assert.ok(!S.seller, 'starts as a customer');
  assert.equal((await post(person, '/api/context', { role: 'seller', salon: 's1' })).status, 200);
  S = await person.get();
  assert.equal(S.seller, 's1');
  assert.deepEqual(S.workspace.caps, ['bookings']);
  assert.deepEqual([S.clients, S.ledger, S.payouts, S.workspace.team], [[], [], [], []]);
  assert.equal((await post(person, '/api/business/branches', { name: 'Mine', area: 'Here' })).status, 400);
  const mine = S.services.find((s) => s.salon === 's1');
  const price = mine.price;
  mine.price = price + 50;
  await person.put(S);
  assert.equal(store.all('services').find((s) => s.id === mine.id).price, price, 'professionals cannot edit the menu');

  const member = S.workspace.branches[0];
  const team = (await owner.get()).workspace.team;
  const added = team.find((m) => m.email === customerEmail);
  const self = team.find((m) => m.me);
  assert.equal((await post(owner, '/api/business/members/remove', { userId: self.userId })).status, 400, 'last owner stays');
  assert.equal((await post(owner, '/api/business/members/remove', { userId: added.userId })).status, 200);
  S = await person.get();
  assert.ok(!S.seller, 'access ends at once');
  assert.ok(member.business);
});

test('a finance member handles payments but cannot change the schedule', async () => {
  const owner = await login(salonEmail);
  const email = ['finance', 'beautybeauty.test'].join('@');
  const r = await post(owner, '/api/business/members', { email, name: 'Fin', role: 'finance', branches: 'all' });
  assert.ok(r.json.password);
  const user = store.userByEmail(email);
  assert.ok(store.setContext(user.id, 'finance-test', { role: 'seller', salon: 's1' }));
  const acting = store.actingUser(user, store.getKv('ctx:finance-test'));
  const S = store.stateFor(acting);
  const b = S.bookings.find((x) => x.status === 'Confirmed');
  const res = store.applyState(acting, { ...S, bookings: S.bookings.map((x) => (x.id === b.id ? { ...x, status: 'Cancelled', reason: 'no' } : x)) });
  assert.ok(res.errors.some((e) => /role/.test(e)));
  assert.equal(store.stateFor(acting).bookings.find((x) => x.id === b.id).status, 'Confirmed');
});

test('a new salon account for an existing customer keeps one login', async () => {
  const admin = await login(['admin', 'beautybeauty.test'].join('@'));
  store.createCustomer({ name: 'Dual Person', email: ['dual', 'beautybeauty.test'].join('@'), password: 'a-long-password-1' });
  const r = await post(admin, '/api/admin/salon-accounts', { email: ['dual', 'beautybeauty.test'].join('@'), ownerName: 'Dual Person', salonName: 'Dual Studio', area: 'Malaz' });
  assert.equal(r.status, 200);
  assert.equal(r.json.password, undefined);
  const u = store.userByEmail(['dual', 'beautybeauty.test'].join('@'));
  assert.equal(u.role, 'customer');
  assert.equal(store.branchesFor(u.id)[0].name, 'Dual Studio');
  assert.ok((await admin.get()).workspace.businesses.some((b) => b.name === 'Dual Studio'));
});

test('blocked time, days off, leave and assigned services close times, and clashes are flagged', async () => {
  const { b, errors } = await book('2027-04-12', [hm(10)]);
  assert.deepEqual(errors, []);
  const s = await salonSession();
  const original = s.state().staff.find((x) => x.id === 's1a');
  const set = (patch) => s.put({ staff: s.state().staff.map((x) => (x.id === 's1a' ? { ...x, ...patch } : x)) });
  const conflict = () => s.state().bookings.find((x) => x.id === b.id).conflict;
  assert.equal(conflict(), '');
  const refused = async (pattern) => { const r = await book('2027-04-12', [hm(12)]); assert.ok(r.errors.some((e) => pattern.test(e)), `${pattern}: ${r.errors}`); };

  assert.deepEqual(await set({ blocks: [{ date: '2027-04-12', start: hm(9), end: hm(13), reason: 'Training day' }] }), []);
  assert.match(conflict(), /blocked/);
  assert.ok(s.state().notifs.some((n) => n.text.includes(`${b.id} no longer fits`)));
  await refused(/blocked/);

  await set({ blocks: [], leave: [{ from: '2027-04-11', to: '2027-04-13', reason: 'Family matter' }] });
  assert.match(conflict(), /away/);
  await refused(/away/);
  const c = await login(['customer', 'beautybeauty.test'].join('@'));
  assert.ok(!JSON.stringify(await c.get()).includes('Family matter'), 'customers never see why someone is away');

  await set({ leave: [], daysOff: [1] });
  await refused(/does not work/);
  await set({ daysOff: [], services: ['n1-s1'] });
  await refused(/does not offer/);
  assert.match(conflict(), /does not offer/);

  await set({ services: [] });
  assert.equal(conflict(), '');
  assert.ok((await set({ leave: [{ from: '2027-05-02', to: '2027-05-01' }] })).some((e) => /leave/.test(e)));
  assert.equal(s.state().staff.find((x) => x.id === 's1a').end, original.end);
});

test('a no-show can only be recorded after the grace period', async () => {
  const { b, errors } = await book('2027-01-24', [hm(16)]);
  assert.deepEqual(errors, []);
  const s = await salonSession();
  const mine = () => s.state().bookings.find((x) => x.id === b.id);
  try {
    process.env.BB_NOW_MIN = String(hm(16, 14));
    assert.ok((await s.set(b.id, { status: 'No-show' })).some((e) => /15 minutes after/.test(e)));
    assert.equal(mine().status, 'Confirmed');
    assert.equal(mine().noShowOpen, false);
    process.env.BB_NOW_MIN = String(hm(16, 15));
    assert.deepEqual(await s.set(b.id, { status: 'No-show' }), []);
    assert.equal(mine().status, 'No-show');
  } finally { delete process.env.BB_NOW_MIN; }
});

test('the salon can change services or professional on a confirmed booking without overcharging the hold', async () => {
  const { b, errors } = await book('2027-04-19', [hm(10)]);
  assert.deepEqual(errors, []);
  const s = await salonSession();
  const mine = () => s.state().bookings.find((x) => x.id === b.id);
  assert.ok((await s.set(b.id, { change: { services: ['h2-s1'], reason: '' } })).some((e) => /reason/.test(e)));
  assert.ok((await s.set(b.id, { change: { services: ['h1-s1a'], reason: 'x' } })).some((e) => /main service/.test(e)));
  assert.ok((await s.set(b.id, { change: { services: ['h1-s2'], reason: 'x' } })).some((e) => /unavailable/.test(e)), "another salon's service");

  assert.deepEqual(await s.set(b.id, { change: { services: ['h1-s1', 'n1-s1'], reason: 'Added a manicure' } }), []);
  assert.deepEqual(mine().items.map((i) => [i.service, i.price]), [['h1-s1', 120], ['n1-s1', 80]]);
  assert.equal(mine().total, 200);
  assert.equal(mine().deposit, 120, 'the extra is collected at the salon, not added to the hold');
  assert.equal(mine().items[1].start, hm(10, 55));

  assert.deepEqual(await s.set(b.id, { change: { services: ['n1-s1'], staff: 's1c', reason: 'Manicure only' } }), []);
  assert.equal(mine().total, 80);
  assert.equal(mine().deposit, 80);
  assert.equal(mine().items[0].staff, 's1c');
  assert.ok(store.all('ledger').some((l) => l.booking === b.id && l.type === 'Release (demo)' && l.amount === 40));
  assert.match(mine().history.at(-1).detail, /Hair styling \+ Signature manicure \(200 SAR\) to Signature manicure \(80 SAR\): Manicure only/);
  const c = await login(['customer', 'beautybeauty.test'].join('@')); const C = await c.get();
  assert.ok(C.notifs.some((n) => n.text.includes(`${b.id} was changed by the salon`) && /free of charge/.test(n.text)));
});

test('a package needs a professional with every skill, and only booking staff see contact details', async () => {
  const s = await salonSession();
  const service = { id: 'h1-pack', salon: 's1', name: 'Style and manicure', category: 'Hair', duration: 75, price: 180, active: true, resource: 'Hair' };
  assert.ok((await s.put({ services: [...s.state().services, { ...service, includes: ['h1-s1'] }] })).some((e) => /at least two/.test(e)));
  assert.deepEqual(await s.put({ services: [...s.state().services, { ...service, includes: ['h1-s1', 'n1-s1'] }] }), []);
  const slots = async () => (await (await fetch(`${base}/api/slots?salon=s1&date=2027-04-20&services=h1-pack&staff=s1a`, { headers: { cookie: s.cookie } })).json()).slots;
  assert.equal((await slots()).length, 0, 'hair skills alone are not enough');
  await s.put({ staff: s.state().staff.map((x) => (x.id === 's1a' ? { ...x, skills: ['Hair', 'Makeup', 'Nails'] } : x)) });
  assert.ok((await slots()).length > 0);
  await s.put({ staff: s.state().staff.map((x) => (x.id === 's1a' ? { ...x, skills: ['Hair', 'Makeup'] } : x)) });

  const { b } = await book('2027-06-02', [hm(10)], { note: 'Sensitive scalp' });
  const open = async (cookie) => (await (await fetch(base + '/api/access', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'booking', id: b.id }) })).json()).record;
  const record = await open(s.cookie);
  assert.equal(record.note, 'Sensitive scalp');
  assert.ok(record.contact.includes('@'));
  assert.equal((await open((await login(['admin', 'beautybeauty.test'].join('@'))).cookie)).contact, undefined);
});

const asRole = (role) => login([role, 'beautybeauty.test'].join('@'));

test('hiding a review needs a reason, and the author is told', async () => {
  const a = await asRole('admin');
  store.put('reviews', 'BB-REV1', { booking: 'BB-REV1', salon: 's1', rating: 2, text: 'Ask for Huda, not the other one', date: '2027-01-20' }, 's1', 'u-customer');
  let S = await a.get();
  const review = S.reviews.find((r) => r.booking === 'BB-REV1');
  const set = async (patch) => { const r = await a.put({ ...S, reviews: S.reviews.map((x) => (x.booking === review.booking ? { ...x, ...patch } : x)) }); S = r.json.state; return r.json.errors; };
  assert.ok((await set({ hidden: true })).some((e) => /reason/.test(e)));
  assert.ok(!S.reviews.find((r) => r.booking === review.booking).hidden);
  assert.deepEqual(await set({ hidden: true, moderation: 'Names a staff member' }), []);
  assert.equal(S.reviews.find((r) => r.booking === review.booking).moderation, 'Names a staff member');
  assert.ok(S.audit.some((x) => x.action === 'Review hidden' && x.target === review.booking && x.detail === 'Names a staff member'));
  assert.ok((await (await asRole('customer')).get()).notifs.some((n) => /was hidden: Names a staff member/.test(n.text)));
});

test('internal case notes are kept from the requester and the salon', async () => {
  const c = await asRole('customer'); const C = await c.get();
  await c.put({ ...C, issues: [{ id: 'T-NOTE1', subject: 'Late start', detail: 'Waited 20 minutes' }, ...C.issues] });
  const a = await asRole('admin'); const S = await a.get();
  const r = await a.put({ ...S, issues: S.issues.map((i) => (i.id === 'T-NOTE1' ? { ...i, note: 'Third time this month' } : i)) });
  assert.deepEqual(r.json.errors, []);
  const saved = r.json.state.issues.find((i) => i.id === 'T-NOTE1');
  assert.equal(saved.notes[0].text, 'Third time this month');
  assert.equal(saved.status, 'New', 'a note alone does not move the case');
  assert.ok(!JSON.stringify((await c.get()).issues).includes('Third time'));
  assert.ok(!JSON.stringify((await (await asRole('salon')).get()).issues).includes('Third time'));
});

test('the admin issue queue finds payment and ledger problems', async () => {
  const a = await asRole('admin');
  const queue = async () => (await a.get()).opsQueue;
  const base_ = { salon: 's1', date: '2027-05-01', total: 100, items: [], start: 600, end: 660 };
  store.put('bookings', 'BB-Q1', { ...base_, id: 'BB-Q1', status: 'Completed', payment: 'Captured' }, 's1', 'u-queue');
  store.put('bookings', 'BB-Q2', { ...base_, id: 'BB-Q2', status: 'Cancelled', payment: 'Authorized', fee: 0 }, 's1', 'u-queue');
  const found = await queue();
  assert.ok(found.some((x) => x.kind === 'Ledger mismatch' && x.ref === 'BB-Q1'));
  assert.ok(found.some((x) => x.kind === 'Stuck payment' && x.ref === 'BB-Q2'));
  assert.ok(found.some((x) => x.kind === 'Case'));
  store.put('ledger', 'TX-Q1', { id: 'TX-Q1', booking: 'BB-Q1', type: 'Capture (demo)', amount: 100 }, 's1');
  assert.ok(!(await queue()).some((x) => x.ref === 'BB-Q1'), 'the entry leaves once the records agree');
  assert.equal((await (await asRole('customer')).get()).opsQueue, undefined);
});

test('admins can search customers by email or phone; nobody else can', async () => {
  const a = await asRole('admin');
  const search = async (who, q) => { const r = await fetch(base + '/api/admin/customer-search', { method: 'POST', headers: { cookie: who.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q }) }); return { status: r.status, ...(await r.json()) }; };
  const found = await search(a, ['customer', 'beautybeauty.test'].join('@'));
  assert.equal(found.status, 200);
  assert.equal(found.ids.length, 1);
  const record = (await a.get()).accounts.find((x) => x.id === found.ids[0]);
  assert.ok(record.bookingIds.length > 0, 'the record links to bookings');
  assert.ok(!record.email.startsWith('customer@'), 'the address stays masked');
  store.q("UPDATE users SET phone=? WHERE id=?").run('+966 50 123 4567', 'u-customer');
  assert.deepEqual((await search(a, '501234567')).ids, ['u-customer']);
  assert.equal((await search(await asRole('customer'), 'customer')).status, 403);
  assert.equal((await search(await asRole('salon'), 'customer')).status, 403);
});

test('a refund decision needs a note and may approve part of the request', async () => {
  const c = await asRole('customer'); const C = await c.get();
  store.put('bookings', 'BB-RF1', { id: 'BB-RF1', salon: 's1', date: '2027-01-20', total: 100, items: [], start: 600, end: 660, status: 'Completed', payment: 'Captured' }, 's1', 'u-customer');
  store.put('ledger', 'TX-RF1', { id: 'TX-RF1', booking: 'BB-RF1', type: 'Capture (demo)', amount: 100, date: '2027-01-20' }, 's1');
  const asked = await c.put({ ...C, refunds: [{ id: 'RF-PART1', booking: 'BB-RF1', amount: 60, reason: 'Half done' }, ...C.refunds] });
  assert.deepEqual(asked.json.errors, []);
  const a = await asRole('admin'); let S = await a.get();
  const step = async (patch) => { const r = await a.put({ ...S, refunds: S.refunds.map((x) => (x.id === 'RF-PART1' ? { ...x, ...patch } : x)) }); S = r.json.state; return r.json.errors; };
  assert.deepEqual(await step({ status: 'Under review' }), []);
  assert.ok((await step({ status: 'Approved', approved: 40 })).some((e) => /note/.test(e)));
  assert.ok((await step({ status: 'Approved', approved: 90, decision: 'Too much' })).some((e) => /no more than/.test(e)));
  assert.deepEqual(await step({ status: 'Approved', approved: 40, decision: 'One service redone' }), []);
  for (const status of ['Processing', 'Succeeded']) assert.deepEqual(await step({ status }), []);
  assert.ok(store.all('ledger').some((l) => l.booking === 'BB-RF1' && l.type === 'Refund (demo)' && l.amount === 40 && l.at));
  assert.equal(S.bookings.find((b) => b.id === 'BB-RF1').payment, 'Partially refunded');
  assert.ok((await c.get()).notifs.some((n) => /40 of 60 SAR: One service redone/.test(n.text)));
});

test('an admin who turns on two-step sign-in needs a code to get in', async () => {
  const email = ['admin', 'beautybeauty.test'].join('@');
  const a = await login(email);
  const call = async (body, cookie = a.cookie) => { const r = await fetch(base + '/api/admin/two-step', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const signIn = async (code) => { const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: process.env.BB_DEMO_PASSWORD, code }) }); return { status: r.status, ...(await r.json()) }; };
  assert.equal((await call({ action: 'start', password: 'wrong' })).status, 401);
  const { secret } = await call({ action: 'start', password: process.env.BB_DEMO_PASSWORD });
  assert.equal((await signIn()).status, 200, 'not on until a code is confirmed');
  const now = () => Math.floor(Date.now() / 30000);
  assert.equal((await call({ action: 'confirm', code: codeAt(secret, now() - 1) })).enabled, true);
  const refused = await signIn();
  assert.equal(refused.status, 401); assert.equal(refused.twoStep, true);
  const code = codeAt(secret, now());
  assert.equal((await signIn(code)).status, 200);
  assert.equal((await signIn(code)).status, 401, 'a code works once');
  assert.equal((await call({ action: 'disable', code: codeAt(secret, now() + 1) })).enabled, false);
  assert.equal((await signIn()).status, 200);
  assert.equal((await call({ action: 'status' }, (await asRole('customer')).cookie)).status, 403);
});

test('a visitor gets approved salons, services and open times, and nothing personal', async () => {
  const page = await fetch(base + '/', { redirect: 'manual' });
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('set-cookie'), null);
  const html = await page.text();
  const boot = JSON.parse(html.match(/window\.__BOOT=(.*?)<\/script>/)[1]);
  assert.deepEqual(boot.me, { id: '', role: 'customer', name: 'Guest', guest: true });
  const S = boot.state;
  const all = store.all('salons');
  const approved = S.salons.map((s) => s.id);
  assert.ok(approved.length && approved.length < all.length, 'unapproved salons are left out');
  for (const list of [S.services, S.staff, S.bookings]) assert.ok(list.every((x) => approved.includes(x.salon)));
  assert.ok(S.reviews.length, 'reviews are public');
  const shown = ['author', 'kind', 'photo', 'rating', 'salon', 'services', 'staff', 'text', 'visit'];
  assert.ok(S.reviews.every((r) => approved.includes(r.salon) && Object.keys(r).every((k) => shown.includes(k))), 'no account or booking id');
  assert.ok(S.reviews.every((r) => r.visit && r.services.length), 'every review says when the visit was and what was done');
  for (const key of ['coupons', 'issues', 'ledger', 'waitlist', 'notifs', 'favorites', 'clients', 'complaints', 'refunds', 'payouts', 'audit', 'accessLog']) assert.deepEqual(S[key], [], key);
  assert.ok(S.bookings.length, 'taken times are still known');
  for (const b of S.bookings) {
    assert.match(b.id, /^busy-\d+$/);
    assert.deepEqual([b.customer, b.code, b.total, b.payment], ['', '', 0, '']);
    assert.ok(b.items.every((i) => !i.service && !i.name && !i.price));
  }
  const stored = JSON.stringify(boot);
  for (const u of store.db.prepare('SELECT id, email, name FROM users').all()) {
    assert.ok(!stored.includes(`"${u.id}"`) && !stored.includes(u.email), 'no account details');
  }
  for (const b of store.all('bookings')) assert.ok(!stored.includes(`"${b.id}"`), 'no booking references');
});
test('a visitor can search open times but cannot reach anything else', async () => {
  const slots = async (salon, services) => (await fetch(`${base}/api/slots?salon=${salon}&services=${services}&date=2027-01-26`)).json();
  assert.ok((await slots('s1', 'h1-s1')).slots.length);
  const hidden = store.all('salons').find((s) => !store.publicState().salons.some((p) => p.id === s.id));
  const offered = store.all('services').find((x) => x.salon === hidden.id);
  assert.deepEqual((await slots(hidden.id, offered?.id || 'h1-s1')).slots, []);
  for (const [method, path] of [['GET', '/api/state'], ['PUT', '/api/state'], ['GET', '/api/events'], ['POST', '/api/slots'], ['POST', '/api/concierge'], ['POST', '/api/admin/salon-accounts']]) {
    assert.equal((await fetch(base + path, { method, headers: { 'content-type': 'application/json' } })).status, 401, `${method} ${path}`);
  }
});

test('starting a visit starts a service, and it closes only once that service is finished', async () => {
  const { b, code } = await book('2027-05-26', [hm(14)]);
  const s = await salonSession();
  const mine = () => s.state().bookings.find((x) => x.id === b.id);
  await onDay(b.date, () => s.set(b.id, { status: 'Checked in', checkCode: code }));
  await s.set(b.id, { status: 'In service' });
  assert.equal(mine().items[0].progress, 'In service');
  assert.ok((await s.set(b.id, { status: 'Completed', capture: true })).some((e) => /done/.test(e)));
  await s.set(b.id, { items: mine().items.map((i) => ({ ...i, progress: 'Done' })) });
  assert.deepEqual(await s.set(b.id, { status: 'Completed', capture: true }), []);
});

test('the salon can cancel a checked-in visit before it starts, and money taken goes back', async () => {
  const { b, code, errors } = await book('2027-06-16', [hm(15)]);
  assert.deepEqual(errors, []);
  const s = await salonSession();
  await onDay(b.date, () => s.set(b.id, { status: 'Checked in', checkCode: code }));
  await s.set(b.id, { capture: true });
  assert.deepEqual(await s.set(b.id, { status: 'Cancelled', reason: 'Specialist unwell' }), []);
  const after = s.state().bookings.find((x) => x.id === b.id);
  assert.deepEqual([after.status, after.payment, after.fee], ['Cancelled', 'Refunded', 0]);
  const money = s.state().ledger.filter((l) => l.booking === b.id);
  const sum = (re) => money.filter((l) => re.test(l.type)).reduce((n, l) => n + l.amount, 0);
  assert.equal(sum(/^Refund/), sum(/^Capture/));

  const started = await book('2027-06-23', [hm(15)]);
  await s.put({});
  await onDay(started.b.date, () => s.set(started.b.id, { status: 'Checked in', checkCode: started.code }));
  await s.set(started.b.id, { status: 'In service' });
  await s.set(started.b.id, { status: 'Cancelled', reason: 'Too late' });
  assert.equal(s.state().bookings.find((x) => x.id === started.b.id).status, 'In service');
});

test('a customer cannot move a booking once the free cancellation period has passed', async () => {
  const c = await login(['customer', 'beautybeauty.test'].join('@'));
  let C = await c.get();
  const near = C.bookings.find((x) => x.owner === 'demo' && x.status === 'Confirmed' && x.date === process.env.BB_TODAY && !x.salonMoved);
  assert.ok(near, 'the seed has a confirmed booking today');
  const moved = { ...near, date: '2027-05-05' };
  const r = await c.put({ ...C, bookings: C.bookings.map((x) => (x.id === near.id ? moved : x)) });
  assert.ok(r.json.errors.some((e) => /no longer be moved/.test(e)));
  assert.equal(r.json.state.bookings.find((x) => x.id === near.id).date, near.date);
});

test('a refund cannot be requested before the visit is over', async () => {
  const { b, code } = await book('2027-06-30', [hm(15)]);
  const s = await salonSession();
  await onDay(b.date, () => s.set(b.id, { status: 'Checked in', checkCode: code }));
  await s.set(b.id, { capture: true });
  const c = await login(['customer', 'beautybeauty.test'].join('@'));
  const C = await c.get();
  const r = await c.put({ ...C, refunds: [{ id: 'RF-EARLY1', booking: b.id, amount: 10, reason: 'Too early' }, ...C.refunds] });
  assert.ok(r.json.errors.some((e) => /once the visit is over/.test(e)));
  assert.ok(!r.json.state.refunds.some((x) => x.id === 'RF-EARLY1'));
});

test('free cancellation is counted from now, not from midnight', async () => {
  const c = await login(['customer', 'beautybeauty.test'].join('@'));
  const { b } = await book('2027-07-07', [hm(10)]);
  // 8 PM the evening before is 14 hours ahead: inside the 24 hour window.
  process.env.BB_NOW_MIN = String(hm(20));
  try {
    await onDay('2027-07-06', async () => {
      const C = await c.get();
      assert.equal(C.bookings.find((x) => x.id === b.id).lateCancel, true);
      const r = await c.put({ ...C, bookings: C.bookings.map((x) => (x.id === b.id ? { ...x, status: 'Cancelled' } : x)) });
      assert.ok(r.json.state.bookings.find((x) => x.id === b.id).fee > 0);
    });
  } finally { delete process.env.BB_NOW_MIN; }
});

test('five wrong check-in codes block entry for 15 minutes', async () => {
  const { b, code } = await book('2027-07-14', [hm(10)]);
  const s = await salonSession();
  const wrong = code === '1111' ? '2222' : '1111';
  const tryCode = (checkCode) => onDay(b.date, () => s.set(b.id, { status: 'Checked in', checkCode }));
  assert.ok((await tryCode('')).some((e) => /Incorrect/.test(e)), 'an empty code is not a try');
  for (let i = 0; i < 4; i++) assert.ok((await tryCode(wrong)).some((e) => /Incorrect/.test(e)));
  assert.ok((await tryCode(wrong)).some((e) => /15 minutes/.test(e)));
  assert.ok((await tryCode(code)).some((e) => /Too many/.test(e)), 'even the right code waits');
  const now = Date.now;
  Date.now = () => now() + 16 * 60000;
  try { assert.deepEqual(await tryCode(code), []); } finally { Date.now = now; }
});
