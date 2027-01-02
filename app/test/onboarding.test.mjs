import test from 'node:test';
import assert from 'node:assert/strict';
process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_LOGIN_LIMIT = '1000'; process.env.BB_DEMO_PASSWORD = 'onboarding-tests-only';
process.env.BB_TODAY ||= '2027-01-24';
const { server } = await import('../server.js');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.closeAllConnections(); server.close(); });

function session(cookie = '') {
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  };
  return { call, post: (p, b) => call('POST', p, b), get: () => call('GET', '/api/state').then((r) => r.json.state) };
}
const login = async (email) => { const s = session(); assert.equal((await s.post('/api/login', { email, password: process.env.BB_DEMO_PASSWORD })).status, 200); return s; };

const phone = ['+966', '501234567'].join('');
const branch = { area: 'Al Nakheel', address: 'Building 4, Al Takhassusi Street, Al Nakheel, Riyadh', phone, lat: 24.7453, lng: 46.6465, openTime: 600, closeTime: 1200, closedDays: [5] };
const business = { name: 'Rose Room', category: 'Beauty salon', description: 'A small salon for hair and skin care.', legal: 'Sole establishment' };
const pdf = (body = 'x') => Buffer.from(`%PDF-1.4\n${body}\n%%EOF\n`).toString('base64');
const email = ['nadia', 'rose.test'].join('@');
const signup = { name: 'Nadia Rahman', email, password: 'a-long-password', phone, business, branch };

const owner = session();
let salon;

test('registration needs the code sent to the phone', async () => {
  const sent = await owner.post('/api/otp', { phone: signup.phone });
  assert.match(sent.json.demoCode, /^\d{6}$/);
  const wrong = await owner.post('/api/register-salon', { ...signup, otp: sent.json.demoCode === '000000' ? '111111' : '000000' });
  assert.equal(wrong.status, 400);
  const ok = await owner.post('/api/register-salon', { ...signup, otp: sent.json.demoCode });
  assert.equal(ok.status, 200, ok.text);
  salon = ok.json.salon;
  const S = await owner.get();
  assert.equal(S.seller, salon);
  const mine = S.salons.find((s) => s.id === salon);
  assert.equal(mine.area, 'Al Nakheel');
  assert.equal(mine.main, true);
  assert.equal(mine.verification, 'Draft');
});

test('a draft salon is hidden from the public and cannot be sent for review without documents', async () => {
  const guest = await session().call('GET', '/api/public');
  assert.ok(!guest.text.includes('Rose Room'));
  const S = await owner.get();
  const r = await owner.call('PUT', '/api/state', { ...S, salons: S.salons.map((s) => (s.id === salon ? { ...s, verification: 'Submitted' } : s)) });
  assert.ok(r.json.errors.some((e) => /documents/.test(e)), r.text);
});

test('documents are checked by content and stay private', async () => {
  const bad = await owner.post('/api/documents', { type: 'national_id', name: 'id.pdf', data: Buffer.from('not a pdf').toString('base64') });
  assert.equal(bad.status, 400);
  const locked = await owner.post('/api/documents', { type: 'national_id', name: 'id.pdf', data: pdf('/Encrypt 1 0 R') });
  assert.match(locked.json.error, /password/);
  assert.equal((await owner.post('/api/documents', { type: 'national_id', name: 'id.pdf', data: pdf() })).status, 200);
  assert.equal((await owner.post('/api/documents', { type: 'commercial_registration', name: 'cr.pdf', data: pdf() })).status, 200);
  assert.equal((await owner.post('/api/documents', { type: 'municipal_licence', name: 'licence.pdf', data: pdf() })).status, 200);
  const S = await owner.get();
  const doc = S.documents.find((d) => d.type === 'national_id' && d.status === 'Uploaded');
  assert.ok(doc);
  assert.equal((await owner.call('GET', '/api/documents/' + doc.id)).status, 200);
  assert.notEqual((await session().call('GET', '/api/documents/' + doc.id)).status, 200);
  const other = await login(['customer', 'beautybeauty.test'].join('@'));
  assert.notEqual((await other.call('GET', '/api/documents/' + doc.id)).status, 200);
  const r = await owner.call('PUT', '/api/state', { ...S, salons: S.salons.map((s) => (s.id === salon ? { ...s, verification: 'Submitted' } : s)) });
  assert.deepEqual(r.json.errors, []);
});

test('an admin can ask for one document again', async () => {
  const admin = await login('admin@beautybeauty.test');
  const doc = (await admin.get()).documents.find((d) => d.salonId === salon && d.type === 'municipal_licence');
  assert.equal((await admin.post('/api/admin/documents/reject', { id: doc.id, reason: 'The licence has expired.' })).status, 200);
  const S = await owner.get();
  assert.equal(S.salons.find((s) => s.id === salon).verification, 'More info required');
  assert.equal(S.documents.find((d) => d.id === doc.id).status, 'Rejected');
  assert.equal(S.documents.find((d) => d.type === 'national_id').status, 'Uploaded');
});

test('a second branch does not move the main branch until the owner says so', async () => {
  const added = await owner.post('/api/business/branches', { ...branch, area: 'Al Rawdah', address: 'Khurais Road, Al Rawdah, Riyadh' });
  assert.equal(added.status, 200, added.text);
  let S = await owner.get();
  assert.equal(S.salons.find((s) => s.id === salon).main, true);
  assert.equal(S.salons.find((s) => s.id === added.json.salon).main, false);
  assert.equal((await owner.post('/api/business/branches/main', { salon: added.json.salon })).status, 200);
  S = await owner.get();
  assert.deepEqual(S.salons.filter((s) => s.main && [salon, added.json.salon].includes(s.id)).map((s) => s.area), ['Al Rawdah']);
});

test('customers see the salon page details but not staff phones or documents', async () => {
  const c = await login(['customer', 'beautybeauty.test'].join('@'));
  const S = await c.get();
  assert.ok(S.salons.find((s) => s.id === 's1').lat);
  assert.ok(S.staff.filter((s) => s.salon === 's1').every((s) => !s.phone));
  assert.ok(S.reviews.some((r) => r.staff?.length));
  assert.ok(!S.documents?.length);
});
