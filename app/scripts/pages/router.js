// ---------- persistence (localStorage, shared by every frame of the demo) ----------
const KEY = 'bb-demo-v3';
const ROLE_USER = { customer: 'u-customer', seller: 'u-seller', admin: 'u-admin', customer2: 'u-customer2' };
let memory = null;
function open() {
  let raw = null, db = null;
  try { raw = localStorage.getItem(KEY); } catch { raw = memory; }
  try { db = raw && JSON.parse(raw); } catch { db = null; }
  TABLES = db || emptyTables();
  let store = new Store(':memory:');
  // Demo bookings are dated around "today", so data saved on an earlier day starts over.
  if (db && store.getKv('demoDay') !== TODAY) { db = null; TABLES = emptyTables(); store = new Store(':memory:'); }
  if (db) { store.migrate(); commit(store); }
  if (!db) {
    store.seedIfEmpty();
    store.setKv('demoDay', TODAY);
    store.q('INSERT INTO users(id,email,name,role,pw,created) VALUES(?,?,?,?,?,?)').run('u-customer2', 'second.shopper@example.test', 'Second Customer', 'customer', '', new Date().toISOString());
    commit(store);
  }
  return store;
}
function commit(store) {
  if (!store.db.dirty) return;
  const text = JSON.stringify(store.db.t);
  try { localStorage.setItem(KEY, text); } catch { memory = text; }
  store.db.dirty = false;
}

/** The demo account behind ?as=, acting in whichever app and branch was last picked. */
function acting(store, as) { return store.actingUser(store.userById((as === 'seller' && store.getKv('demoOwner')) || ROLE_USER[as] || ROLE_USER.customer), store.getKv('ctx:demo:' + as)); }

// ---------- live sync between frames (stands in for server-sent events) ----------
const listeners = new Set();
let channel = null;
try { channel = new BroadcastChannel('bb-live'); channel.onmessage = (e) => listeners.forEach((f) => f(e.data)); } catch { channel = null; }
if (!channel) window.addEventListener('storage', (e) => { if (e.key === KEY) listeners.forEach((f) => f({ tab: '', at: Date.now() })); });
function broadcast(tab) { const m = { tab, at: Date.now() }; listeners.forEach((f) => f(m)); channel?.postMessage(m); }
window.EventSource = class {
  constructor() { this.onmessage = null; this.f = (m) => this.onmessage?.({ data: JSON.stringify(m) }); listeners.add(this.f); }
  close() { listeners.delete(this.f); }
};

// ---------- /api/* (the same routes as server.js, minus sign-in) ----------
const realFetch = window.fetch?.bind(window);
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
function handle(url, init) {
  const method = String(init.method || 'GET').toUpperCase();
  const path = url.pathname.replace(/^.*\/api\//, '/api/');
  const as = url.searchParams.get('as') || new URLSearchParams(location.search).get('as') || 'customer';
  const tab = String(init.headers?.['x-tab'] || '').slice(0, 40);
  if (path === '/api/logout' && method === 'POST') return reply(200, { ok: true });
  try {
    const store = open();
    if (as === 'visitor') {
      const out = path === '/api/slots' && method === 'GET' ? reply(200, store.slots({ id: 'visitor', role: 'visitor' }, { ...Object.fromEntries(url.searchParams), ignore: null })) : reply(401, { error: 'Sign in required.' });
      commit(store);
      return out;
    }
    const user = acting(store, as);
    if (store.isDisabled(user.id)) return reply(403, { error: 'This demo account is disabled. Reset the demo data to restore it.' });
    const body = () => JSON.parse(init.body || '{}');
    let out = reply(404, { error: 'Not found.' });
    if (path === '/api/slots' && method === 'GET') out = reply(200, store.slots(user, Object.fromEntries(url.searchParams)));
    if (path === '/api/state' && method === 'GET') out = reply(200, { state: store.stateFor(user) });
    if (path === '/api/state' && method === 'PUT') {
      const { errors } = store.applyState(user, body());
      out = reply(200, { ok: errors.length === 0, errors, state: store.stateFor(user) });
      commit(store); broadcast(tab);
    }
    if (method === 'POST' && path === '/api/context') out = store.setContext(user.id, 'demo:' + as, body()) ? reply(200, { ok: true }) : reply(403, { error: 'You do not have that role.' });
    if (method === 'POST' && path === '/api/otp') { try { out = reply(200, { ok: true, ...store.sendOtp(body().phone) }); } catch (e) { out = reply(400, { error: e.message }); } }
    if (method === 'POST' && path === '/api/register-salon') {
      // There is no sign-in here: whoever is registering owns the salon, and the demo's salon app becomes theirs.
      try {
        const made = store.registerSalon(body(), user.role === 'admin' ? null : user);
        store.setKv('demoOwner', made.userId);
        store.setContext(made.userId, 'demo:seller', { role: 'seller', salon: made.salon });
        commit(store); broadcast('');
        out = reply(200, { ok: true, salon: made.salon });
      } catch (e) { out = reply(400, { error: e.message }); }
    }
    if (method === 'POST' && (path.startsWith('/api/documents') || path === '/api/admin/documents/reject')) {
      try {
        const input = body(), bytes = Uint8Array.from(atob(String(input.data || '')), (c) => c.charCodeAt(0));
        const r = path === '/api/documents' ? store.addDocument(user, input, bytes, false) : path === '/api/documents/remove' ? store.removeDocument(user, input) : store.rejectDocument(user, input);
        out = reply(200, { ok: true, ...r }); commit(store); broadcast('');
      } catch (e) { out = reply(400, { error: e.message }); }
    }
    if (method === 'POST' && path.startsWith('/api/business/')) {
      try { out = reply(200, { ok: true, ...store.businessAction(user, path.slice('/api/business/'.length), body()) }); commit(store); broadcast(''); } catch (e) { out = reply(400, { error: e.message }); }
    }
    if (method === 'POST' && path === '/api/admin/customer-search') { const ids = store.customerSearch(user, body().q); out = ids ? reply(200, { ok: true, ids }) : reply(403, { error: 'Admins only.' }); }
    if (method === 'POST' && path === '/api/access') { const r = body(), record = store.openRecord(user, r.kind, r.id); out = record ? reply(200, { ok: true, record }) : reply(403, { error: 'Not allowed.' }); }
    if (method === 'POST' && (path === '/api/admin/salon-accounts' || path === '/api/admin/accounts')) {
      if (user.role !== 'admin') return reply(403, { error: 'Admins only.' });
      if (path === '/api/admin/salon-accounts' && !['owner', 'moderator'].includes(store.adminRole(user.id))) return reply(403, { error: 'Your admin role cannot create salon accounts.' });
      try {
        const made = path === '/api/admin/accounts' ? store.createAdminAccount(user, body()) : store.createSalonAccount(body(), user);
        out = reply(200, { ok: true, ...made });
        commit(store); broadcast('');
      } catch (e) { out = reply(400, { error: e.message }); }
    }
    commit(store);
    return out;
  } catch (e) {
    console.error(e);
    return reply(500, { error: 'Something went wrong.' });
  }
}
window.fetch = (input, init) => {
  let url;
  try { url = new URL(typeof input === 'string' ? input : input.url, location.href); } catch { return realFetch(input, init); }
  // Only this site's own /api/ is the demo backend. Other hosts, such as an AI provider's /api/, go to the network.
  if (url.origin !== new URL(location.href).origin || !url.pathname.includes('/api/')) return realFetch(input, init);
  return Promise.resolve().then(() => handle(url, init || {}));
};

window.BB = {
  reset() { try { localStorage.removeItem(KEY); localStorage.removeItem('bb-demo-v1'); localStorage.removeItem('bb-demo-v2'); } catch {} memory = null; },
  roles: Object.keys(ROLE_USER),
};

// ---------- boot data for the app page (what the server inlines into the HTML) ----------
if (window.__BB_APP) {
  const as = new URLSearchParams(location.search).get('as') || (window.__BB_APP === 'admin' ? 'admin' : 'customer');
  const role = ROLE_USER[as] || as === 'visitor' ? as : 'customer';
  if ((role === 'admin') !== (window.__BB_APP === 'admin')) {
    location.replace((role === 'admin' ? 'admin.html' : 'app.html') + '?as=' + role);
  } else if (role === 'visitor') {
    const store = open();
    window.__BOOT = { me: { id: '', role: 'customer', name: 'Guest', guest: true }, today: TODAY, state: store.publicState() };
    commit(store);
  } else {
    const store = open(), user = acting(store, role);
    if (store.isDisabled(user.id)) {
      addEventListener('DOMContentLoaded', () => { document.body.textContent = 'This demo account is disabled. '; const b = document.createElement('button'); b.textContent = 'Reset demo data'; b.onclick = () => { window.BB.reset(); location.reload(); }; document.body.append(b); });
    }
    window.__BOOT = { me: { id: user.id, role: user.role, name: user.name }, today: TODAY, state: store.stateFor(user) };
    commit(store);
  }
}
