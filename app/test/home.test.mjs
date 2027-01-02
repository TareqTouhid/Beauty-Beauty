import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './page.mjs';
process.env.BB_TODAY ||= '2027-01-24'; process.env.BB_DB = ':memory:'; process.env.BB_NO_LISTEN = '1'; process.env.BB_DEMO_PASSWORD = 'home-page-only';
const { server, store } = await import('../server.js');
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ['customer', 'beautybeauty.test'].join('@'), password: 'home-page-only' }) });
const signedIn = await (await fetch(base + '/app', { headers: { cookie: login.headers.get('set-cookie').split(';')[0] } })).text();
const visitor = await (await fetch(base + '/app')).text();
const page = (html) => { const ctx = loadPage(html); return (js) => vm.runInContext(js, ctx); };
// 32 approved branches, more than a visitor may see.
const many = `S.salons=Array.from({length:32},(_,i)=>({id:'x'+i,name:'Branch '+i,area:'Area '+i,photo:'salon',rating:0,approved:true}));S.services=S.salons.map(s=>({id:'v-'+s.id,salon:s.id,name:'Cut',category:'Hair',price:100,active:true}));S.staff=[];S.reviews=[];S.bookings=[]`;
const cards = (html) => (html.match(/class="card cx-card"/g) || []).length;

test('a visitor sees 20 branches, then only the registration button', () => {
  const run = page(visitor);
  run(many);
  const html = run('customer()');
  assert.match(html, /Beauty, on your terms\./);
  assert.match(html, /Showing 20 salons/);
  assert.equal(cards(html), 20);
  assert.match(html, /Register to discover all salons/);
  assert.match(html, /Are you a salon owner\?/);
  assert.equal(run('directory().length'), 20);
});

test('the map and Explore keep the same limit, and the map has no gate or owner card', () => {
  const run = page(visitor);
  run(many + `;S.salons.forEach(s=>{s.lat=24.7;s.lng=46.69});HOME.view='map'`);
  const html = run('customer()');
  assert.equal((html.match(/class="map-marker"/g) || []).length, 20);
  assert.doesNotMatch(html, /Register to discover|salon owner/);
  run(`page='discover'`);
  assert.match(run('customer()'), /20 salons/);
});

test('a signed-in customer has no gate, no owner card, and sees the next appointment first', () => {
  const run = page(signedIn);
  run(many + `;S.bookings=[{id:'BB-H',salon:'x3',owner:'demo',date:dt(2),start:600,end:645,status:'Confirmed',items:[{name:'Cut'}]}]`);
  const html = run('customer()');
  assert.match(html, /Showing 32 salons/);
  assert.equal(cards(html), 10, 'the rest arrive on scroll');
  assert.doesNotMatch(html, /Register to discover|salon owner/);
  assert.ok(html.indexOf('Your upcoming appointment') < html.indexOf('Salons around you'));
  run('S.bookings=[]');
  assert.doesNotMatch(run('customer()'), /Your upcoming appointment/);
});

test('a service tile filters by branch and shows that service price; search and filters narrow the list', () => {
  const run = page(signedIn);
  run(many + `;S.services.push({id:'br',salon:'x1',name:'Brow shaping',category:'Skin',price:60,active:true});S.staff=[{id:'p',salon:'x2',name:'Noura',active:true,skills:[]}]`);
  run(`homeTile('Eyebrows')`);
  let html = run('customer()');
  assert.match(html, /Showing 1 salon for Eyebrows/);
  assert.match(html, /Eyebrows <b>60 SAR/);
  run(`homeTile('Eyebrows');homeSearch('noura')`);
  assert.equal(run(`JSON.stringify(homeResults().map(s=>s.id))`), '["x2"]');
  run(`homeReset();openHomeFilters();setHomeFilter('sort','price');homeFilterDraft.max='80';applyHomeFilters()`);
  assert.equal(run(`JSON.stringify([page,homeResults().map(s=>s.id)])`), '["home",["x1"]]');
});

test('a branch card opens that branch', () => {
  const run = page(signedIn);
  run(`openHomeBranch('s6')`);
  assert.equal(run('JSON.stringify([page,salonId,branchPending])'), '["salon","s6",false]');
});

test.after(() => { server.closeAllConnections(); server.close(); store.close?.(); });
