import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './page.mjs';
process.env.BB_TODAY ||= '2027-01-24'; process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_DEMO_PASSWORD = 'customer-page-only';
const { server, store } = await import('../server.js');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ['customer', 'beautybeauty.test'].join('@'), password: 'customer-page-only' }) });
const html = await (await fetch(base + '/app', { headers: { cookie: r.headers.get('set-cookie').split(';')[0] } })).text();
const page = () => { const ctx = loadPage(html); return (js) => vm.runInContext(js, ctx); };

test('appointments are split into upcoming and past', () => {
  const run = page();
  run(`S.bookings=[{id:'BB-A',salon:'s1',owner:'demo',date:dt(2),start:600,end:645,status:'Confirmed',items:[{name:'Later'}]},{id:'BB-B',salon:'s1',owner:'demo',date:dt(-2),start:600,end:645,status:'Completed',items:[{name:'Earlier'}]},{id:'BB-C',salon:'s1',owner:'demo',date:dt(3),start:600,end:645,status:'Declined',items:[{name:'Refused'}]}];page='bookings'`);
  const [upcoming, past] = run('customer()').split('Completed, cancelled and earlier visits.');
  assert.ok(upcoming.includes('Later') && !upcoming.includes('Earlier') && !upcoming.includes('Refused'));
  assert.ok(past.includes('Earlier') && past.includes('Refused'));
});

test('checkout shows the policy and survives a reload of the page', () => {
  const run = page();
  run(`resetBooking('s1');toggleService('h1-s1');startCheckout();setDate(dt(3));addonNote='Window seat';saveDraft()`);
  assert.match(run('customer()'), /Cancellation and booking policy.*Free cancellation until 24 hours/s);
  run(`chosen=[];addonNote='';bookDate=DAY;page='home'`);
  assert.match(run('draftCard()'), /Continue your booking/);
  run('resumeDraft()');
  assert.deepEqual(JSON.parse(run('JSON.stringify([page,chosen,bookDate===dt(3),addonNote])')), ['checkout', ['h1-s1'], true, 'Window seat']);
  run('discardDraft()');
  assert.equal(run('draftCard()'), '');
});

test('the confirmation screen claims a booking only once the server has recorded it', () => {
  const run = page();
  run(`S.bookings=[{id:'BB-N',salon:'s1',owner:'demo',date:dt(2),start:600,end:645,total:120,status:'Confirmed',payment:'Authorized',items:[]}];confirmRef='BB-N';confirming=true`);
  assert.match(run('confirmationPage()'), /Confirming/);
  run('confirming=false');
  assert.match(run('confirmationPage()'), /Not confirmed/);
  run(`S.bookings[0].history=[{type:'Booked'}]`);
  assert.match(run('confirmationPage()'), /Reference BB-N.*You are booked.*Free cancellation/s);
});

test('search forgives a small typo, filters by price, rating and open day, and remembers searches', () => {
  const run = page();
  const names = () => JSON.parse(run(`JSON.stringify(findSalons(S.salons.filter(s=>s.approved)).map(s=>s.name))`));
  const all = names();
  run(`search('manicrue')`);
  assert.equal(names().length, all.length);
  run(`search('zzzz')`);
  assert.deepEqual(names(), []);
  assert.match(run('recentChips()'), /zzzz.*manicrue/s);
  run(`clearFilters();filters.rating='4.8';filters.sort='price'`);
  assert.deepEqual(names(), ['The Violet Room', 'Maison Bloom']);
  run(`clearFilters();filters.date='2027-01-01'`);
  assert.deepEqual(names(), [], 'no open times in the past');
  assert.match(run('searchBox()'), /<datalist id="suggest">.*The Violet Room/s);
});

test('options replace their service and add-ons travel with it, on the server too', async () => {
  const run = page();
  run(`resetBooking('s1');toggleService('h1-s1a')`);
  assert.equal(run('JSON.stringify(chosen)'), '["h1-s1","h1-s1a"]');
  run(`toggleService('h1-s1v')`);
  assert.equal(run('JSON.stringify(chosen)'), '["h1-s1v","h1-s1a"]');
  assert.ok(run(`available('s1',chosen,dt(3)).length`) > 0);
  assert.equal(run(`available('s1',['h1-s1a'],dt(3)).length`), 0, 'an add-on cannot be booked alone');
  run(`toggleService('h1-s1v')`);
  assert.equal(run('JSON.stringify(chosen)'), '[]');
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const slots = async (services) => (await (await fetch(`${base}/api/slots?salon=s1&services=${services}&date=2027-02-09`, { headers: { cookie } })).json()).slots;
  assert.equal((await slots('h1-s1a')).length, 0);
  assert.equal((await slots('h1-s1,h1-s1a'))[0].total, 160);
});

test('a customer can say they have arrived or are late, only for their own appointment today', async () => {
  const headers = { cookie: r.headers.get('set-cookie').split(';')[0], 'content-type': 'application/json' };
  const get = async () => (await (await fetch(base + '/api/state', { headers })).json()).state;
  const put = async (patch) => { const S = await get(); await fetch(base + '/api/state', { method: 'PUT', headers, body: JSON.stringify({ ...S, bookings: S.bookings.map((b) => (patch[b.id] !== undefined ? { ...b, arrive: patch[b.id] } : b)) }) }); return get(); };
  let S = await put({ 'BB-1001': 20, 'BB-0992': 0 });
  assert.equal(S.bookings.find((b) => b.id === 'BB-1001').arrival.lateMin, 20);
  assert.equal(S.bookings.find((b) => b.id === 'BB-1001').status, 'Confirmed', 'only the salon checks a customer in');
  assert.equal(S.bookings.find((b) => b.id === 'BB-0992').arrival, undefined);
  S = await put({ 'BB-1001': 0 });
  assert.equal(S.bookings.find((b) => b.id === 'BB-1001').arrival.lateMin, 0);
});

test.after(() => { server.closeAllConnections(); server.close(); store.close?.(); });

test('a customer books one branch: a single nearby branch is picked, two nearby are a choice', () => {
  const run = page();
  run(`setDemoLocation('malqa');openBusiness('s1')`);
  assert.deepEqual(JSON.parse(run('JSON.stringify([salonId,branchPending])')), ['s5', false]);
  run(`setDemoLocation('olaya');openBusiness('s1')`);
  assert.equal(run('branchPending'), true, 'Al Olaya and Al Sulaimaniyah are both near');
  assert.match(run('customer()'), /2 branches are near Al Olaya/);
  run('startCheckout()');
  assert.equal(run('page'), 'salon');
  assert.equal(run('onePerBusiness(S.salons.filter(s=>s.approved)).filter(s=>s.businessId==="biz-s1").length'), 1);
});

test('changing branch keeps only what that branch offers, at its price, and says so', () => {
  const run = page();
  run(`resetBooking('s1');toggleService('h1-s1');toggleService('f1-s1');openBranch('s6')`);
  assert.equal(run('JSON.stringify(chosen)'), '["b6-s1"]');
  assert.match(run('branchNote'), /Al Sulaimaniyah.*Not offered here: Hydrating facial.*135 SAR/);
});

test('the salon and the professional are reviewed separately after a visit', async () => {
  const headers = { cookie: r.headers.get('set-cookie').split(';')[0], 'content-type': 'application/json' };
  const get = async () => (await (await fetch(base + '/api/state', { headers })).json()).state;
  const put = async (reviews) => { const S = await get(); await fetch(base + '/api/state', { method: 'PUT', headers, body: JSON.stringify({ ...S, reviews: [...S.reviews, ...reviews] }) }); return get(); };
  const before = await get(), visit = before.bookings.find((b) => b.id === 'BB-0992'), pro = visit.items[0].staff;
  const S = await put([
    { id: 'BB-0992', booking: 'BB-0992', salon: 's1', rating: 2, text: 'Room was cold', visit: '2001-01-01', services: ['Invented'] },
    { booking: 'BB-0992', salon: 's1', kind: 'staff', staff: [pro], rating: 5, text: 'Lovely work', anonymous: true },
    { booking: 'BB-0992', salon: 's1', kind: 'staff', staff: ['s2a'], rating: 1, text: 'Never served me' },
  ]);
  const mine = S.reviews.filter((x) => x.booking === 'BB-0992');
  assert.equal(mine.length, 2, 'no review for someone who did not serve the visit');
  const salonOne = mine.find((x) => !x.kind), proOne = mine.find((x) => x.kind === 'staff');
  assert.deepEqual([salonOne.visit, salonOne.services], [visit.date, visit.items.map((i) => i.name)], 'visit facts come from the booking');
  assert.ok(salonOne.author && !proOne.author, 'the name is shown only when the writer agrees');
  const own = S.reviews.filter((x) => x.salon === 's1' && !x.kind && !x.hidden), avg = Math.round(own.reduce((a, x) => a + x.rating, 0) / own.length * 10) / 10;
  assert.equal(S.salons.find((s) => s.id === 's1').rating, avg, 'professional ratings never move the salon rating');
});
