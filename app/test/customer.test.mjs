import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './page.mjs';
process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_DEMO_PASSWORD = 'customer-page-only';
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

test.after(() => { server.closeAllConnections(); server.close(); store.close?.(); });
