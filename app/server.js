// Beauty Beauty — zero-dependency server (Node 22+). Serves the app and a role-scoped JSON API.
import { newSecret, matchStep } from './lib/totp.js';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Store, TODAY, checkPassword, sha } from './lib/store.js';
import { browserRules } from './lib/browser-rules.js';
import { loadPage } from './lib/page-sandbox.js';
import vm from 'node:vm';

const PORT = Number(process.env.PORT || 3000);
const DB_FILE = process.env.BB_DB || fileURLToPath(new URL('./data/beauty.db', import.meta.url));
const SECURE = process.env.NODE_ENV === 'production';
const store = new Store(DB_FILE);

const creds = store.seedIfEmpty();
if (creds) {
  console.log('\nFirst run: demo accounts created (shown once).');
  creds.users.forEach((u) => console.log(`  ${u}`));
  console.log(`  password: ${creds.password}\n`);
  if (SECURE) console.warn('WARNING: demo accounts exist in production. Delete them or change their passwords.');
}

const IMG_DIR = new URL('./public/img/', import.meta.url);
const IMG_MANIFEST = JSON.parse(readFileSync(new URL('manifest.json', IMG_DIR), 'utf8'));
const ONBOARDING_JS = ['salon', 'home'].map((n) => readFileSync(new URL(`./public/${n}.js`, import.meta.url), 'utf8')).join('\n');
const CSS_LINKS = ['tokens', 'components'].map((n) => `<link rel="stylesheet" href="/css/${n}.css">`).join('');
const APP_HTML = readFileSync(new URL('./public/app.html', import.meta.url), 'utf8').replace('/*IMG_MANIFEST*/{}', JSON.stringify(IMG_MANIFEST))
  .replace('/*BB_RULES*/', () => browserRules(readFileSync(new URL('./lib/booking.js', import.meta.url), 'utf8'))).replace('</head>', () => `<script>${ONBOARDING_JS}</script>` + CSS_LINKS + '</head>');
// Release scores are computed here, not taken from the admin's browser.
store.scorer = (variant, user) => {
  const page = loadPage(APP_HTML.replace('</head>', () => bootScript(user, store.stateFor(user)) + '</head>'));
  return JSON.parse(vm.runInContext(`JSON.stringify(scoreRun(${JSON.stringify(variant === 'loose' ? 'loose' : 'grounded')}))`, page));
};
const SIM_HTML = readFileSync(new URL('./public/simulator.html', import.meta.url), 'utf8');
const LOGIN_HTML = readFileSync(new URL('./public/login.html', import.meta.url), 'utf8');

const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://tile.openstreetmap.org; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'",
};
const send = (res, code, body, type = 'application/json', extra = {}) => {
  res.writeHead(code, { 'Content-Type': type + (type.startsWith('text') || type === 'application/json' ? '; charset=utf-8' : ''), 'Cache-Control': 'no-store', ...HEADERS, ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const cookie = (req, n) => (req.headers.cookie || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === n)?.[1];
const AS = ['customer', 'seller', 'admin', 'customer2'];
const cname = (url) => { const a = url.searchParams.get('as'); return AS.includes(a) ? 'bb_session_' + a : 'bb_session'; };
const setCookie = (name, v, maxAge) => `${name}=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${SECURE ? '; Secure' : ''}`;

const clients = new Set(); // live-sync subscribers (server-sent events)
const broadcast = (tab) => { for (const c of clients) c.res.write('data: ' + JSON.stringify({ tab, at: Date.now() }) + '\n\n'); };
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 25000).unref();
const hits = new Map(); // naive per-IP limiter for auth endpoints
const limited = (ip) => {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > Number(process.env.BB_LOGIN_LIMIT || 10);
};

async function body(req, max = 1_500_000) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw Object.assign(new Error('Request too large'), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}
const VISITOR = { id: '', role: 'customer', name: 'Guest', guest: true };
const VISITOR_SEARCH = { id: 'visitor', role: 'visitor' };
const bootScript = (user, state) =>
  `<script>window.__BOOT=${JSON.stringify({ me: { id: user.id, role: user.role, name: user.name, guest: user.guest }, today: TODAY, state }).replace(/</g, '\\u003c')}</script>`;

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const user = store.sessionUser(cookie(req, cname(url)));
    const ip = req.socket.remoteAddress || '';

    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/app')) {
      // A simulator frame with no session goes back to the simulator; anyone else browses as a visitor.
      if (!user && url.searchParams.get('as')) return send(res, 302, '', 'text/plain', { Location: '/simulator' });
      if (!user) return send(res, 200, APP_HTML.replace('</head>', () => bootScript(VISITOR, store.publicState()) + '</head>'), 'text/html');
      let html = APP_HTML.replace('</head>', bootScript(user, store.stateFor(user)) + '</head>');
      if (user.role === 'admin') html = html.replace('<html data-mode="app-light"', '<html data-mode="admin-light"').replace(/class="benchmark-mobile"/g, '');
      return send(res, 200, html, 'text/html');
    }
    if (req.method === 'GET' && url.pathname === '/simulator') return send(res, 200, SIM_HTML, 'text/html');
    // Design system stylesheets: /css/<name>.css
    const css = url.pathname.match(/^\/css\/([a-z0-9-]+\.css)$/);
    if (req.method === 'GET' && css) {
      const f = fileURLToPath(new URL('./public/css/' + css[1], import.meta.url));
      if (!existsSync(f)) return send(res, 404, { error: 'Not found' });
      return send(res, 200, readFileSync(f), 'text/css', { 'Cache-Control': 'no-cache' });
    }
    // The street map library, loaded only when somebody opens the map.
    const vendor = url.pathname.match(/^\/vendor\/(leaflet\.(js|css))$/);
    if (req.method === 'GET' && vendor) {
      return send(res, 200, readFileSync(new URL('./public/vendor/' + vendor[1], import.meta.url)), vendor[2] === 'js' ? 'text/javascript' : 'text/css', { 'Cache-Control': 'public, max-age=86400' });
    }
    const font = url.pathname.match(/^\/fonts\/([A-Za-z0-9._-]+\.(woff2|ttf))$/);
    if (req.method === 'GET' && font) {
      const f = fileURLToPath(new URL('./public/fonts/' + font[1], import.meta.url));
      if (!existsSync(f)) return send(res, 404, { error: 'Not found' });
      return send(res, 200, readFileSync(f), font[2] === 'woff2' ? 'font/woff2' : 'font/ttf', { 'Cache-Control': 'public, max-age=86400' });
    }
    // Images: /img/<key>-<width>?v=<hash>. Serves AVIF or WebP when the browser accepts it, else JPEG. Content-hashed, so cache for a year.
    const img = url.pathname.match(/^\/img\/([a-z0-9]+)-(\d+)$/);
    if (req.method === 'GET' && img) {
      const m = IMG_MANIFEST[img[1]];
      if (!m || !m.widths.includes(Number(img[2]))) return send(res, 404, { error: 'Not found' });
      const accept = req.headers.accept || '';
      const [ext, type] = accept.includes('image/avif') ? ['avif', 'image/avif'] : accept.includes('image/webp') ? ['webp', 'image/webp'] : ['jpg', 'image/jpeg'];
      return send(res, 200, readFileSync(new URL(`${img[1]}-${img[2]}.${ext}`, IMG_DIR)), type, { 'Cache-Control': 'public, max-age=31536000, immutable', Vary: 'Accept' });
    }
    if (req.method === 'GET' && url.pathname === '/login') return user ? send(res, 302, '', 'text/plain', { Location: '/' }) : send(res, 200, LOGIN_HTML, 'text/html');
    if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, { ok: true });

    // Mutating API calls must be JSON (blocks plain cross-site form posts) and same-origin.
    if (url.pathname.startsWith('/api/') && req.method !== 'GET') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Cross-origin request blocked.' });
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'JSON required.' });
    }

    if (req.method === 'POST' && url.pathname === '/api/login') {
      if (limited(ip)) return send(res, 429, { error: 'Too many attempts. Try again in a minute.' });
      const { email, password, code } = await body(req, 10_000);
      const u = store.userByEmail(email || '');
      // Always run a hash comparison so timing does not reveal whether the account exists.
      const ok = checkPassword(String(password || ''), u?.pw || 'scrypt$00$00');
      if (!u || !ok) return send(res, 401, { error: 'Incorrect email or password.' });
      if (store.isDisabled(u.id)) return send(res, 403, { error: 'This account is disabled. Contact support.' });
      const two = u.role === 'admin' ? store.getKv(`twostep:${u.id}`) : null;
      if (two?.enabled) {
        const step = matchStep(two.secret, code, two.used);
        if (!step) return send(res, 401, { error: code ? 'That code is not right. Wait for the next one and try again.' : 'Enter the code from your authenticator app.', twoStep: true });
        store.setKv(`twostep:${u.id}`, { ...two, used: step });
      }
      if (u.role === 'admin') store.audit(u, 'Signed in', u.id);
      return send(res, 200, { ok: true, role: u.role }, 'application/json', { 'Set-Cookie': setCookie(cname(url), store.newSession(u.id), 30 * 86400) });
    }
    if (req.method === 'POST' && url.pathname === '/api/register') {
      if (limited(ip)) return send(res, 429, { error: 'Too many attempts. Try again in a minute.' });
      let u;
      try { u = store.createCustomer(await body(req, 10_000)); } catch (e) { if (e.status) throw e; return send(res, 400, { error: e.message }); }
      return send(res, 200, { ok: true, role: u.role }, 'application/json', { 'Set-Cookie': setCookie(cname(url), store.newSession(u.id), 30 * 86400) });
    }
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const t = cookie(req, cname(url)); if (t) store.endSession(t);
      return send(res, 200, { ok: true }, 'application/json', { 'Set-Cookie': setCookie(cname(url), '', 0) });
    }

    // Salon registration: a visitor creates the account with it, a signed-in person adds a business to theirs.
    if (req.method === 'POST' && (url.pathname === '/api/otp' || url.pathname === '/api/register-salon')) {
      if (limited(ip)) return send(res, 429, { error: 'Too many attempts. Try again in a minute.' });
      const input = await body(req, 20_000);
      try {
        if (url.pathname === '/api/otp') return send(res, 200, { ok: true, ...store.sendOtp(input.phone) });
        const made = store.registerSalon(input, user);
        const token = user ? cookie(req, cname(url)) : store.newSession(made.userId);
        store.setContext(made.userId, sha(token), { role: 'seller', salon: made.salon });
        broadcast('');
        return send(res, 200, { ok: true, salon: made.salon }, 'application/json', user ? {} : { 'Set-Cookie': setCookie(cname(url), token, 30 * 86400) });
      } catch (e) { if (e.status) throw e; return send(res, 400, { error: e.message }); }
    }

    // Open times are public. A visitor holds no booking, so none can be left out of the search.
    if (!user && req.method === 'GET' && url.pathname === '/api/slots') return send(res, 200, store.slots(VISITOR_SEARCH, { ...Object.fromEntries(url.searchParams), ignore: null }));
    if (!user) return send(res, 401, { error: 'Sign in required.' });
    if (req.method === 'POST' && url.pathname === '/api/admin/salon-accounts') {
      if (user.role !== 'admin') return send(res, 403, { error: 'Admins only.' });
      if (!['owner', 'moderator'].includes(store.adminRole(user.id))) return send(res, 403, { error: 'Your admin role cannot create salon accounts.' });
      let r;
      try { r = store.createSalonAccount(await body(req, 10_000), user); } catch (e) { if (e.status) throw e; return send(res, 400, { error: e.message }); }
      broadcast('');
      return send(res, 200, { ok: true, ...r });
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/accounts') {
      if (user.role !== 'admin') return send(res, 403, { error: 'Admins only.' });
      let r;
      try { r = store.createAdminAccount(user, await body(req, 10_000)); } catch (e) { if (e.status) throw e; return send(res, 400, { error: e.message }); }
      return send(res, 200, { ok: true, ...r });
    }
    // Two-step sign-in is opt-in per admin. Turning it on needs the password, so a borrowed session cannot lock the owner out.
    if (req.method === 'POST' && url.pathname === '/api/admin/two-step') {
      if (user.role !== 'admin') return send(res, 403, { error: 'Admins only.' });
      if (limited(ip)) return send(res, 429, { error: 'Too many attempts. Try again in a minute.' });
      const { action, password, code } = await body(req, 2_000);
      const key = `twostep:${user.id}`, two = store.getKv(key), account = store.userById(user.id);
      if (action === 'start') {
        if (two?.enabled) return send(res, 400, { error: 'Two-step sign-in is already on.' });
        if (!checkPassword(String(password || ''), store.userByEmail(account.email).pw)) return send(res, 401, { error: 'That password is not right.' });
        const secret = newSecret();
        store.setKv(key, { secret, enabled: false, used: 0 });
        return send(res, 200, { ok: true, secret, uri: `otpauth://totp/Beauty%20Beauty:${encodeURIComponent(account.email)}?secret=${secret}&issuer=Beauty%20Beauty` });
      }
      if (action === 'confirm' || action === 'disable') {
        const step = two && matchStep(two.secret, code, two.used);
        if (!step) return send(res, 401, { error: 'That code is not right.' });
        const enabled = action === 'confirm';
        store.setKv(key, enabled ? { ...two, enabled, used: step } : null);
        store.audit(user, enabled ? 'Two-step sign-in turned on' : 'Two-step sign-in turned off', user.id);
        return send(res, 200, { ok: true, enabled });
      }
      return send(res, 200, { ok: true, enabled: !!two?.enabled });
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/customer-search') {
      const ids = store.customerSearch(user, (await body(req, 1_000)).q);
      return ids ? send(res, 200, { ok: true, ids }) : send(res, 403, { error: 'Admins only.' });
    }
    if (req.method === 'POST' && url.pathname === '/api/context') {
      const ok = store.setContext(user.id, sha(cookie(req, cname(url))), await body(req, 1_000));
      return ok ? send(res, 200, { ok: true }) : send(res, 403, { error: 'You do not have that role.' });
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/business/')) {
      let r;
      try { r = store.businessAction(user, url.pathname.slice('/api/business/'.length), await body(req, 10_000)); } catch (e) { if (e.status) throw e; return send(res, 400, { error: e.message }); }
      broadcast('');
      return send(res, 200, { ok: true, ...r });
    }
    if (req.method === 'POST' && url.pathname === '/api/access') {
      const r = await body(req, 1_000);
      const record = store.openRecord(user, r.kind, r.id);
      return record ? send(res, 200, { ok: true, record }) : send(res, 403, { error: 'Not allowed.' });
    }
    const docFile = url.pathname.match(/^\/api\/documents\/(DOC-[A-F0-9]+)$/);
    if (req.method === 'GET' && docFile) {
      const f = store.documentFile(user, docFile[1]);
      if (!f) return send(res, 404, { error: 'Not found.' });
      // Always a download, never shown as a page on this origin.
      return send(res, 200, Buffer.from(f.data, 'base64'), f.mime, { 'Content-Disposition': `attachment; filename="${f.name.replace(/[^\w. -]/g, '_')}"` });
    }
    if (req.method === 'POST' && (url.pathname.startsWith('/api/documents') || url.pathname === '/api/admin/documents/reject')) {
      // 10 MB of file is about 14 MB once encoded.
      const input = await body(req, 15_000_000);
      try {
        let r;
        if (url.pathname === '/api/documents') r = store.addDocument(user, input, Buffer.from(String(input.data || ''), 'base64'));
        else if (url.pathname === '/api/documents/remove') r = store.removeDocument(user, input);
        else if (url.pathname === '/api/admin/documents/reject') r = store.rejectDocument(user, input);
        else return send(res, 404, { error: 'Not found.' });
        broadcast('');
        return send(res, 200, { ok: true, ...r });
      } catch (e) { if (e.status) throw e; return send(res, 400, { error: e.message }); }
    }
    if (req.method === 'GET' && url.pathname === '/api/events') {
      if (clients.size >= 200) return send(res, 503, { error: 'Too many live connections.' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', ...HEADERS });
      res.write('retry: 2000\n\n');
      const c = { res, uid: user.id }; clients.add(c);
      req.on('close', () => clients.delete(c));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/slots') return send(res, 200, store.slots(user, Object.fromEntries(url.searchParams)));
    if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, { state: store.stateFor(user) });
    if (req.method === 'PUT' && url.pathname === '/api/state') {
      const { errors } = store.applyState(user, await body(req));
      broadcast(String(req.headers['x-tab'] || '').slice(0, 40));
      return send(res, 200, { ok: errors.length === 0, errors, state: store.stateFor(user) });
    }
    return send(res, 404, { error: 'Not found.' });
  } catch (e) {
    if (!e.status) console.error(e);
    send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong.' });
  }
});

if (process.env.BB_NO_LISTEN !== '1') server.listen(PORT, () => console.log(`Beauty Beauty running at http://localhost:${PORT}`));
export { store };
