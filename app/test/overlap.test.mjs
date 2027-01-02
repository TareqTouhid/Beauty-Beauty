// One person cannot be in two places: a customer's own appointments must not overlap, whichever salon or branch.
// Professional and room conflicts are separate checks, covered in api.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const secret = randomUUID();
process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_DEMO_PASSWORD = secret;
process.env.BB_TODAY ||= '2027-01-24';
const { server, store } = await import('../server.js');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.closeAllConnections(); server.close(); store.close?.(); });

async function login(name) {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: [name, 'beautybeauty.test'].join('@'), password: secret }) });
  assert.equal(r.status, 200);
  const headers = { cookie: r.headers.get('set-cookie').split(';')[0], 'content-type': 'application/json' };
  const get = async () => (await (await fetch(base + '/api/state', { headers })).json()).state;
  const put = async (state) => (await fetch(base + '/api/state', { method: 'PUT', headers, body: JSON.stringify(state) })).json();
  /** Sends one new or changed booking the way the app does: inside the whole state. */
  const send = async (b) => { const S = await get(); const known = S.bookings.some((x) => x.id === b.id); return put({ ...S, bookings: known ? S.bookings.map((x) => (x.id === b.id ? { ...x, ...b } : x)) : [b, ...S.bookings] }); };
  return { get, put, send };
}
const customer = await login('customer'), seller = await login('salon');
const setSalon = (id, patch) => { const s = store.strip(store.all('salons').find((x) => x.id === id)); store.put('salons', id, { ...s, ...patch }, id); };

// A Hair service at salon s1, at another branch of the same business (s5), and at another business (s2).
const AT = {
  s1: { service: 'h1-s1', staff: 's1a', price: 120 },
  s5: { service: 'b5-s1', staff: 's5a', price: 110 },
  s2: { service: 'h1-s2', staff: 's2a', price: 130 },
};
const hm = (h, m = 0) => h * 60 + m;
const item = (salon, start) => ({ ...AT[salon], start, end: start + 45, resource: 'Hair' });
const at = (salon, start) => ({ start, end: start + 45, items: [item(salon, start)] });
let made = 0;
const booking = (salon, date, start, over = {}) => ({ id: 'BB-OVL' + (made += 1), salon, owner: 'demo', date, ...at(salon, start), total: AT[salon].price, status: 'Confirmed', payment: 'Authorized', ...over });
const REFUSED = /already have an appointment/;
const saved = (r, b) => r.state.bookings.find((x) => x.id === b.id);
async function accepted(b) { const r = await customer.send(b); assert.deepEqual(r.errors, []); assert.ok(saved(r, b)); return b; }
async function refused(b) { const r = await customer.send(b); assert.match(r.errors.join(' '), REFUSED); assert.equal(saved(r, b), undefined); }

test('a second booking at the same time at a different salon is refused', async () => {
  await accepted(booking('s1', '2027-02-01', hm(11)));
  await refused(booking('s2', '2027-02-01', hm(11)));
});
test('the same applies at a different branch of one business', async () => {
  await accepted(booking('s1', '2027-02-02', hm(11)));
  await refused(booking('s5', '2027-02-02', hm(11)));
});
test('partly overlapping times are refused, before or after', async () => {
  await accepted(booking('s1', '2027-02-03', hm(11)));
  await refused(booking('s2', '2027-02-03', hm(11, 30)));
  await refused(booking('s2', '2027-02-03', hm(10, 30)));
});
test('back-to-back appointments are allowed', async () => {
  await accepted(booking('s1', '2027-02-04', hm(11)));
  await accepted(booking('s5', '2027-02-04', hm(11, 45)));
  await accepted(booking('s2', '2027-02-04', hm(10, 15)));
});
test('a request still waiting for the salon occupies the time', async () => {
  setSalon('s2', { confirmMode: 'request' });
  const first = await accepted(booking('s2', '2027-02-05', hm(11)));
  assert.equal((await customer.get()).bookings.find((b) => b.id === first.id).status, 'Requested');
  await refused(booking('s1', '2027-02-05', hm(11)));
  setSalon('s2', { confirmMode: undefined });
});
test('a cancelled appointment no longer blocks the time', async () => {
  const first = await accepted(booking('s1', '2027-02-06', hm(11)));
  assert.deepEqual((await customer.send({ id: first.id, status: 'Cancelled' })).errors, []);
  await accepted(booking('s2', '2027-02-06', hm(11)));
});
test('a declined request no longer blocks the time', async () => {
  setSalon('s1', { confirmMode: 'request' });
  const first = await accepted(booking('s1', '2027-02-08', hm(11)));
  assert.deepEqual((await seller.send({ id: first.id, status: 'Declined', reason: 'Fully booked' })).errors, []);
  setSalon('s1', { confirmMode: undefined });
  await accepted(booking('s2', '2027-02-08', hm(11)));
});
test('rescheduling into an occupied time is refused', async () => {
  await accepted(booking('s1', '2027-02-09', hm(11)));
  const second = await accepted(booking('s2', '2027-02-09', hm(15)));
  const r = await customer.send({ id: second.id, ...at('s2', hm(11)) });
  assert.match(r.errors.join(' '), REFUSED);
  assert.equal(saved(r, second).start, hm(15));
});
test('of two requests sent at once, only one is accepted', async () => {
  const S = await customer.get();
  const pair = [booking('s1', '2027-02-10', hm(11)), booking('s2', '2027-02-10', hm(11))];
  const replies = await Promise.all(pair.map((b) => customer.put({ ...S, bookings: [b, ...S.bookings] })));
  assert.equal(replies.flatMap((r) => r.errors).length, 1);
  assert.equal((await customer.get()).bookings.filter((b) => b.date === '2027-02-10' && b.owner === 'demo').length, 1);
});
test('several services in one appointment are one booking, gap included', async () => {
  const items = [item('s1', hm(11)), item('s1', hm(11, 55))];
  await accepted(booking('s1', '2027-02-11', hm(11), { items, end: hm(12, 40), total: 240 }));
  await refused(booking('s2', '2027-02-11', hm(11, 55)));
});
test('a booking for a named guest is that person, not the account holder', async () => {
  await accepted(booking('s1', '2027-02-12', hm(11)));
  await accepted(booking('s2', '2027-02-12', hm(11), { guest: 'Dana' }));
  await refused(booking('s5', '2027-02-12', hm(11), { guest: 'dana ' }));
});
test('the salon cannot move a customer onto their own other appointment', async () => {
  const mine = await accepted(booking('s1', '2027-02-13', hm(15)));
  await accepted(booking('s2', '2027-02-13', hm(11)));
  const r = await seller.send({ id: mine.id, start: hm(11), reason: 'Running short of staff' });
  assert.match(r.errors.join(' '), /customer is not free/);
  assert.equal(r.state.bookings.find((b) => b.id === mine.id).start, hm(15));
});
