// SQLite persistence, role-scoped state projection and server-side validation.
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { validateBooking, listSlots, isLive, cancellationFee, insideCancelWindow, SELLER_TRANSITIONS, scheduleIssue, noShowOpen, LATE_GRACE_MIN, planChange, customerBusy, CODE_TRIES, CODE_LOCK_MIN } from './booking.js';

import { DEFAULT_CATEGORIES, VERIFICATION, LISTING, salonStatus, caseStatus, canMoveCase, REFUND_NEXT, PAYOUT_NEXT, collected, salonBalance, ADMIN_ROLES, MEMBER_ROLES } from './governance.js';
import { BUSINESS_TYPES, LEGAL_TYPES, DOC_TYPES, MAX_DOC_BYTES, docTypesFor, cleanPhone, validPhone, cleanBranch, cleanBusiness, checkDocument } from './onboarding.js';

const SEED = JSON.parse(readFileSync(new URL('./seed.json', import.meta.url), 'utf8'));
/** The date where the marketplace is. BB_TODAY pins it for tests and screenshots. */
const realToday = () => process.env.BB_TODAY || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
export let TODAY = realToday();
/** The seed file is written around this day; seeding moves its dates to today. */
const SEED_DAY = '2027-01-24';
/** First name and initial, which is what other customers see. */
const publicName = (name) => { const [first, ...rest] = String(name || '').trim().split(/\s+/); return rest.length ? `${first} ${rest.at(-1)[0]}.` : first || 'Verified customer'; };
/** What a review says about its visit, read from the booking so the writer cannot change it. */
const reviewDetail = (r, b) => ({
  staff: r.staff || [...new Set((b?.items || []).map((i) => i.staff))],
  visit: b?.date || r.visit,
  services: b ? [...new Set(b.items.filter((i) => r.kind !== 'staff' || r.staff.includes(i.staff)).map((i) => i.name))] : r.services || [],
});
const fromSeedDay = (date) => new Date(Date.parse(date) + Date.parse(TODAY) - Date.parse(SEED_DAY)).toISOString().slice(0, 10);
/** Zones the marketplace can show its timestamps in. Appointment times are salon wall-clock and are never converted. */
export const TIME_ZONES = ['Asia/Riyadh', 'Asia/Dubai', 'Asia/Qatar', 'Asia/Kuwait', 'Asia/Bahrain', 'Asia/Muscat', 'Asia/Amman', 'Africa/Cairo', 'Europe/London', 'UTC'];
const PUBLIC_SALON = ['id', 'name', 'area', 'distance', 'photo', 'rating', 'description', 'featured', 'openTime', 'closeTime', 'closedDays', 'slotStep', 'address', 'phone', 'email', 'policyText', 'confirmMode', 'lat', 'lng', 'category', 'businessId', 'main'];
const PUBLIC_SERVICE = ['id', 'salon', 'name', 'category', 'duration', 'price', 'photo', 'active', 'resource', 'description', 'variantOf', 'addonFor', 'needs', 'includes'];
const PUBLIC_STAFF = ['id', 'salon', 'name', 'role', 'photo', 'skills', 'services', 'start', 'end', 'breakStart', 'breakEnd', 'active', 'daysOff', 'leave', 'blocks'];
const ONBOARDING = { types: BUSINESS_TYPES, legal: LEGAL_TYPES, docs: DOC_TYPES, maxBytes: MAX_DOC_BYTES };
const maskEmail = (e) => String(e).replace(/^(.).*(@.*)$/, '$1***$2');

const HOLD_MS = 15 * 60 * 1000;
const rid = (p, n = 6) => p + randomBytes(8).toString('hex').slice(0, n).toUpperCase();
const clip = (s, n) => String(s ?? '').slice(0, n);
/** Opaque handle for a salon's customer: the salon never sees the account id. */
const clientKey = (salon, userId) => createHash('sha256').update(salon + ':' + userId).digest('hex').slice(0, 16);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** "field: before → after" for every field that differs, or '' when nothing changed. */
const changes = (old, next) => Object.keys(next).filter((k) => JSON.stringify(old?.[k]) !== JSON.stringify(next[k]))
  .map((k) => `${k}: ${old ? JSON.stringify(old[k]) ?? 'unset' : 'new'} → ${JSON.stringify(next[k])}`).join('; ');
/** Appends to a booking's history. Only the server writes history; clients cannot edit it. */
const logged = (booking, by, type, detail = '') => ({ ...booking, history: [...(booking.history || []), { at: new Date().toISOString(), by, type, detail }] });

export function hashPassword(pw) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(pw, salt, 64).toString('hex')}`;
}
export function checkPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const h = scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  const want = Buffer.from(hashHex, 'hex');
  return h.length === want.length && timingSafeEqual(h, want);
}
export const sha = (t) => createHash('sha256').update(t).digest('hex');

/** Traces and test cases keep no email addresses or phone numbers. Dates are too short to match. */
const redact = (text) => String(text)
  .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
  .replace(/\+?\d[\d ()-]{7,}\d/g, (m) => (m.replace(/\D/g, '').length >= 9 ? '[phone]' : m));

export class Store {
  constructor(file) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, phone TEXT DEFAULT '',
        pw TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN('customer','seller','admin')), salon TEXT, created TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS records(coll TEXT NOT NULL, id TEXT NOT NULL, salon TEXT, owner TEXT, at INTEGER NOT NULL DEFAULT 0,
        data TEXT NOT NULL, PRIMARY KEY(coll,id));
      CREATE INDEX IF NOT EXISTS rec_salon ON records(coll,salon);
      CREATE INDEX IF NOT EXISTS rec_owner ON records(coll,owner);
      CREATE TABLE IF NOT EXISTS favorites(user_id TEXT NOT NULL, salon_id TEXT NOT NULL, PRIMARY KEY(user_id,salon_id));
      CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
    `);
    this.q = (sql) => this.db.prepare(sql);
  }

  // ---------- seeding ----------
  /** Seeds demo data on first run. Returns generated credentials (once) or null. */
  seedIfEmpty() {
    const first = this.seed();
    this.migrate();
    return first;
  }
  /** Brings older data up to the business, branch and membership model. Safe to run on every start. */
  migrate() {
    for (const s of this.all('salons')) {
      if (s.businessId) continue;
      const id = 'biz-' + s.__id;
      this.put('businesses', id, { id, name: s.name, createdAt: new Date().toISOString() });
      this.put('salons', s.__id, { ...this.strip(s), businessId: id }, s.__salon, s.__owner);
    }
    for (const b of this.all('businesses')) {
      if (!b.mainBranch) this.saveBusiness(b.id, { mainBranch: this.mainBranch(b, this.all('salons')) });
    }
    for (const u of this.q("SELECT id,salon FROM users WHERE role='seller'").all()) {
      const salon = this.all('salons').find((s) => s.__id === u.salon);
      // A removed member keeps an inactive row, so the migration never hands access back.
      if (salon && !this.all('memberships').some((m) => m.userId === u.id)) this.addMember(salon.businessId, u.id, 'owner', 'all');
    }
  }
  seed() {
    if (this.q('SELECT COUNT(*) c FROM users').get().c) return null;
    const pw = process.env.BB_DEMO_PASSWORD || randomBytes(9).toString('base64url');
    const mk = (id, email, name, role, salon) =>
      this.q('INSERT INTO users(id,email,name,role,salon,pw,created) VALUES(?,?,?,?,?,?,?)').run(id, email, name, role, salon, hashPassword(pw), new Date().toISOString());
    mk('u-customer', 'customer@beautybeauty.test', 'Mariam A.', 'customer', null);
    mk('u-seller', 'salon@beautybeauty.test', 'The Violet Room', 'seller', 's1');
    mk('u-admin', 'admin@beautybeauty.test', 'Platform Admin', 'admin', null);
    const put = (coll, o, salon = null, owner = null, at = 0) => this.put(coll, o.id ?? o.code, o, salon, owner, at);
    SEED.salons.forEach((o) => put('salons', o));
    SEED.services.forEach((o) => put('services', o, o.salon));
    SEED.staff.forEach((o) => put('staff', o, o.salon));
    SEED.bookings.forEach((o) => {
      o = { ...o, date: fromSeedDay(o.date) };
      const owner = o.owner === 'demo' ? 'u-customer' : null;
      delete o.owner;
      // Every booking carries the terms it was made under, so later policy changes do not rewrite history.
      o.policy ||= { cancelHours: SEED.settings.cancelHours, fee: SEED.settings.deposit, commission: SEED.settings.commission };
      put('bookings', o, o.salon, owner);
    });
    SEED.coupons.forEach((o) => this.put('coupons', `${o.salon}:${o.code}`, o, o.salon));
    SEED.issues.forEach((o) => put('issues', { ...o, owner: undefined }, null, o.owner === 'demo' ? 'u-customer' : o.owner));
    SEED.ledger.forEach((o) => put('ledger', { ...o, date: fromSeedDay(o.date) }, null, null));
    SEED.waitlist.forEach((o) => put('waitlist', { ...o, date: fromSeedDay(o.date) }, o.service.split('-')[1] ?? null));
    SEED.notifs.forEach((n, i) => this.put('notifs', rid('N'), { role: n.role, text: n.text, read: false, user: 'u-customer' }, null, null, Date.now() + i));
    SEED.favorites.forEach((f) => this.q('INSERT OR IGNORE INTO favorites VALUES(?,?)').run('u-customer', f));
    SEED.pastReviews.forEach((r) => this.put('reviews', r.id || r.booking, { ...r, visit: fromSeedDay(r.visit) }, r.salon));
    this.setKv('settings', SEED.settings);
    return { password: pw, users: ['customer@beautybeauty.test', 'salon@beautybeauty.test', 'admin@beautybeauty.test'] };
  }

  // ---------- low level ----------
  put(coll, id, data, salon = null, owner = null, at = 0) {
    this.q('INSERT INTO records(coll,id,salon,owner,at,data) VALUES(?,?,?,?,?,?) ON CONFLICT(coll,id) DO UPDATE SET salon=excluded.salon,owner=excluded.owner,data=excluded.data')
      .run(coll, String(id), salon, owner, at || Date.now(), JSON.stringify(data));
  }
  all(coll) {
    return this.q('SELECT id,salon,owner,at,data FROM records WHERE coll=? ORDER BY at DESC, id').all(coll)
      .map((r) => ({ ...JSON.parse(r.data), __id: r.id, __owner: r.owner, __salon: r.salon, __at: r.at }));
  }
  getKv(k, d = null) { const r = this.q('SELECT v FROM kv WHERE k=?').get(k); return r ? JSON.parse(r.v) : d; }
  setKv(k, v) { this.q('INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)); }
  strip(o) { const { __id, __owner, __salon, __at, ...rest } = o; return rest; }

  // Only optional messages can be switched off; booking, payment and security notices are always delivered.
  prefs(userId) { return { reviews: true, offers: true, ...this.getKv('prefs:' + userId, {}) }; }
  concierge() { return { enabled: true, variant: 'grounded', ...this.getKv('concierge', {}) }; }
  isDisabled(userId) { return !!this.getKv('disabled:' + userId); }
  accounts(bookings) {
    return this.q("SELECT id,name,email,created FROM users WHERE role='customer'").all().map((u) => {
      const mine = bookings.filter((b) => b.__owner === u.id);
      const ids = new Set(mine.map((b) => b.id));
      return { bookingIds: [...ids], caseIds: this.all('issues').filter((i) => i.__owner === u.id || ids.has(i.booking)).map((i) => i.id), id: u.id, name: u.name, email: u.email, joined: String(u.created).slice(0, 10), bookings: mine.length, noShows: mine.filter((b) => b.status === 'No-show').length, cancelled: mine.filter((b) => b.status === 'Cancelled').length, last: mine.map((b) => b.date).sort().at(-1) || '', disabled: this.isDisabled(u.id) };
    });
  }
  /** Everything that needs an admin to look at it, worked out from the records each time so it cannot go stale. */
  opsQueue() {
    const out = [], add = (kind, ref, text) => out.push({ kind, ref, text });
    const ledger = this.all('ledger');
    for (const s of this.all('salons')) {
      const { verification } = salonStatus(s);
      if (['Submitted', 'Under review'].includes(verification)) add('Verification', s.id, `${s.name} is ${verification.toLowerCase()}`);
    }
    for (const b of this.all('bookings')) {
      const ended = ['Cancelled', 'Declined', 'No-show'].includes(b.status), taken = collected(b.id, ledger);
      const settled = !['Refunded', 'Partially refunded'].includes(b.payment);
      if (b.status === 'Payment pending') add('Stuck payment', b.id, 'The customer\'s payment has not gone through; the time is held.');
      else if (ended && ['Authorized', 'Deposit authorized'].includes(b.payment)) add('Stuck payment', b.id, `${b.status}, but the hold was never released.`);
      else if (b.status !== 'Completed' && !ended && b.date < TODAY && b.payment !== 'Captured') add('Stuck payment', b.id, `${b.date} has passed and the visit was never closed.`);
      // Online money only: walk-ins are paid at the salon's own counter.
      if (!b.__owner || !settled) continue;
      if (b.status === 'Completed' && Math.abs(taken - b.total) > 0.005) add('Ledger mismatch', b.id, `Completed for ${b.total} SAR, ledger shows ${taken} SAR.`);
      if (ended && Math.abs(taken - (b.fee || 0)) > 0.005) add('Ledger mismatch', b.id, `${b.status} with a ${b.fee || 0} SAR fee, ledger shows ${taken} SAR.`);
    }
    for (const f of this.getKv('failures', []).slice(0, 10)) add('Failed booking', f.salon, `${f.date}: ${f.reason}`);
    for (const r of this.all('refunds')) if (['Requested', 'Under review', 'Failed'].includes(r.status)) add('Refund', r.id, `${r.booking}: ${r.status.toLowerCase()}`);
    for (const i of this.all('issues')) if (!['Resolved', 'Closed'].includes(caseStatus(i.status))) add('Case', i.id, `${i.subject}: ${caseStatus(i.status).toLowerCase()}`);
    return out;
  }
  /** Admin search by name, email or phone. Matching uses the full values; the answer holds only ids. */
  customerSearch(user, q) {
    if (user.role !== 'admin') return null;
    const needle = clip(q, 80).trim().toLowerCase(), digits = needle.replace(/[^0-9]/g, '');
    if (needle.length < 2) return [];
    return this.q("SELECT id,name,email,phone FROM users WHERE role='customer'").all()
      .filter((u) => u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle) || (digits.length >= 4 && String(u.phone || '').replace(/[^0-9]/g, '').includes(digits)))
      .map((u) => u.id);
  }
  adminRole(userId) { return this.getKv('adminrole:' + userId, 'owner'); }
  /** Customers who have booked this salon, with the salon's own notes. */
  clients(salon, bookings) {
    const by = new Map();
    for (const b of bookings) {
      if (b.salon !== salon || !b.__owner) continue;
      const key = clientKey(salon, b.__owner);
      const c = by.get(key) || { key, name: b.customer, visits: 0, spend: 0, noShows: 0, last: '', history: [], ...this.getKv(`client:${salon}:${key}`, {}) };
      if (b.status === 'Completed') { c.visits += 1; c.spend += b.total; if (b.date > c.last) c.last = b.date; }
      if (b.status === 'No-show') c.noShows += 1;
      c.history.push({ id: b.id, date: b.date, status: b.status });
      by.set(key, c);
    }
    return [...by.values()];
  }
  createAdminAccount(actor, { email, name, adminRole }) {
    email = String(email || '').trim().toLowerCase(); name = clip(name, 80).trim();
    if (this.adminRole(actor.id) !== 'owner') throw new Error('Only an owner can add admin accounts.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) throw new Error('Enter a valid email address.');
    if (!name || !Object.hasOwn(ADMIN_ROLES, adminRole)) throw new Error('Enter a name and choose a role.');
    if (this.userByEmail(email)) throw new Error('An account with this email already exists.');
    const password = randomBytes(9).toString('base64url'), id = rid('u-', 10);
    this.q('INSERT INTO users(id,email,name,role,pw,salon,created) VALUES(?,?,?,?,?,?,?)').run(id, email, name, 'admin', hashPassword(password), null, new Date().toISOString());
    this.setKv('adminrole:' + id, adminRole);
    this.audit(actor, 'Admin account created', id, adminRole);
    return { email, password };
  }
  /** Opens a record holding personal data: logs the view and returns the fields that state leaves out. Null when not allowed. */
  openRecord(user, kind, id) {
    if (!this.recordAccess(user, kind, id)) return null;
    id = clip(id, 40);
    if (kind === 'client') { const { note = '', noteHistory = [] } = this.getKv(`client:${user.salon}:${id}`, {}); return { note, noteHistory }; }
    if (kind === 'account') return { email: this.accounts([]).find((a) => a.id === id).email };
    if (kind === 'case') return { detail: this.all('issues').find((i) => i.id === id).detail || '' };
    const { note, guest, __owner } = this.all('bookings').find((b) => b.id === id);
    const record = { note: note || '', guest: guest || '' };
    // Contact details go only to salon staff who run the booking.
    if (user.role === 'seller' && __owner && MEMBER_ROLES[user.memberRole || 'owner'].includes('bookings')) {
      const u = this.q('SELECT email, phone FROM users WHERE id=?').get(__owner);
      record.contact = [u?.phone, u?.email].filter(Boolean).join(' · ');
    }
    return record;
  }
  /** Records that a salon or admin user opened a record with personal data. False when they cannot see it. */
  recordAccess(user, kind, id) {
    id = clip(id, 40);
    if (user.role !== 'seller' && user.role !== 'admin') return false;
    const admin = user.role === 'admin';
    const ok = kind === 'booking' ? this.all('bookings').some((b) => b.id === id && (admin || b.salon === user.salon))
      : kind === 'case' ? this.all('issues').some((i) => i.id === id && (admin || i.__salon === user.salon || i.salon === user.salon))
        : kind === 'client' ? !admin && MEMBER_ROLES[user.memberRole || 'owner'].includes('clients') && this.clients(user.salon, this.all('bookings')).some((c) => c.key === id)
          : kind === 'account' ? admin && this.accounts([]).some((a) => a.id === id) : false;
    if (!ok) return false;
    const key = rid('V-', 10);
    this.put('access', key, { id: key, at: new Date().toISOString(), actor: user.name, role: user.role, action: `Viewed ${kind}`, target: id }, user.salon || null, user.id);
    return true;
  }
  addMember(businessId, userId, role, branches) {
    const id = `${businessId}:${userId}`;
    this.put('memberships', id, { id, businessId, userId, role, branches, active: true }, null, userId);
  }
  memberships(userId) { return this.all('memberships').filter((m) => m.userId === userId && m.active); }
  /** Every branch this account can work in, with the role it holds there. */
  branchesFor(userId) {
    const salons = this.all('salons').reverse(), names = new Map(this.all('businesses').map((b) => [b.id, b.name]));
    return this.memberships(userId).flatMap((m) => {
      // The main branch comes first, so it is the one a seller lands in.
      const main = this.mainBranch(this.business(m.businessId), salons);
      return salons
      .filter((s) => s.businessId === m.businessId && (m.branches === 'all' || m.branches.includes(s.__id)))
      .sort((x, y) => (y.__id === main) - (x.__id === main))
      .map((s) => ({ salon: s.__id, name: s.name, businessId: m.businessId, business: names.get(m.businessId) || '', role: m.role }));
    });
  }
  /**
   * The same person acting as a customer, in one branch, or as an admin. `want` is what they last picked;
   * anything they no longer hold falls back safely. Admin accounts stay separate from the other two.
   */
  actingUser(u, want) {
    if (!u || u.role === 'admin') return u;
    const branches = this.branchesFor(u.id);
    const role = want?.role || (u.role === 'seller' ? 'seller' : 'customer');
    const branch = role === 'seller' ? branches.find((b) => b.salon === want?.salon) || branches[0] : null;
    return branch ? { ...u, role: 'seller', salon: branch.salon, memberRole: branch.role, businessId: branch.businessId } : { ...u, role: 'customer', salon: null };
  }
  /** Stores which app and branch a session is using. Returns false for anything the account does not hold. */
  setContext(userId, key, { role, salon } = {}) {
    const u = this.userById(userId);
    if (!u || u.role === 'admin') return false;
    if (role !== 'customer' && !(role === 'seller' && this.branchesFor(userId).some((b) => b.salon === salon))) return false;
    this.setKv('ctx:' + key, { role, salon: role === 'seller' ? salon : null });
    return true;
  }
  /** Branch and team changes. Only a business owner, acting in one of its branches, may make them. */
  businessAction(user, action, input = {}) {
    if (user.role !== 'seller' || !MEMBER_ROLES[user.memberRole]?.includes('team')) throw new Error('Only a business owner can do that.');
    const businessId = user.businessId;
    const members = () => this.all('memberships').filter((m) => m.businessId === businessId && m.active);
    const branchIds = () => this.all('salons').filter((s) => s.businessId === businessId).map((s) => s.__id);
    if (action === 'branches') {
      const business = this.business(businessId);
      // Fix the main branch before a second one exists, so adding a branch never moves it.
      if (!business.mainBranch) this.saveBusiness(businessId, { mainBranch: this.mainBranch(business, this.all('salons')) });
      const name = clip(input.name, 80).trim() || business.name, area = clip(input.area, 60).trim();
      if (!area) throw new Error('Enter the branch name and area.');
      // A registered business enters the whole branch; the shorter form only names it.
      const details = business.requiresDocs || input.address ? cleanBranch(input) : { area };
      if (this.all('salons').some((s) => s.businessId === businessId && s.name.toLowerCase() === name.toLowerCase() && String(s.area).toLowerCase() === area.toLowerCase())) throw new Error('This business already has a branch with that name.');
      if (branchIds().length >= 20) throw new Error('A business can have up to 20 branches here.');
      const id = 's-' + rid('', 6).toLowerCase();
      this.put('salons', id, { id, businessId, name, ...details, distance: '—', photo: 'salon', rating: 0, approved: false, verification: business.requiresDocs ? 'Draft' : 'Submitted', listing: 'Unlisted', description: business.description || 'New branch — awaiting verification.' }, null);
      this.audit(user, 'Branch added', id, area);
      return { salon: id };
    }
    if (action === 'branches/main') {
      if (!branchIds().includes(input.salon)) throw new Error('That branch is not part of this business.');
      this.saveBusiness(businessId, { mainBranch: input.salon });
      this.audit(user, 'Main branch changed', input.salon);
      return {};
    }
    if (action === 'profile') {
      const next = cleanBusiness(input);
      this.saveBusiness(businessId, next);
      for (const s of this.all('salons').filter((s) => s.businessId === businessId)) this.put('salons', s.__id, { ...this.strip(s), name: next.name, description: next.description }, s.__salon, s.__owner);
      this.audit(user, 'Business changed', businessId, next.name);
      return {};
    }
    if (action === 'members') {
      const email = String(input.email || '').trim().toLowerCase(), name = clip(input.name, 80).trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) throw new Error('Enter a valid email address.');
      if (!Object.hasOwn(MEMBER_ROLES, input.role)) throw new Error('Choose a role.');
      const branches = input.branches === 'all' ? 'all' : (Array.isArray(input.branches) ? input.branches.filter((b) => branchIds().includes(b)) : []);
      if (!branches.length) throw new Error('Choose at least one branch.');
      let account = this.userByEmail(email), password;
      if (account?.role === 'admin') throw new Error('Platform admin accounts cannot join a business.');
      if (account && members().some((m) => m.userId === account.id)) throw new Error('This person is already on the team.');
      if (members().length >= 50) throw new Error('A business can have up to 50 members here.');
      if (!account) {
        if (!name) throw new Error('Enter their name.');
        password = randomBytes(9).toString('base64url');
        const id = rid('u-', 10);
        this.q('INSERT INTO users(id,email,name,role,pw,created) VALUES(?,?,?,?,?,?)').run(id, email, name, 'customer', hashPassword(password), new Date().toISOString());
        account = this.userById(id);
      }
      this.addMember(businessId, account.id, input.role, branches);
      this.put('notifs', rid('N'), { role: 'customer', text: `You were added to a business as ${input.role}. Switch to it from the top of the app.`, read: false, user: account.id }, null, null, Date.now());
      this.audit(user, 'Team member added', account.id, `${input.role}, ${branches === 'all' ? 'all branches' : branches.join(', ')}`);
      return { email, password };
    }
    if (action === 'members/remove') {
      const m = members().find((x) => x.userId === input.userId);
      if (!m) throw new Error('That person is not on the team.');
      if (m.role === 'owner' && members().filter((x) => x.role === 'owner').length === 1) throw new Error('A business needs at least one owner.');
      this.put('memberships', m.id, { ...this.strip(m), active: false }, null, m.userId);
      this.audit(user, 'Team member removed', m.userId, m.role);
      return {};
    }
    throw new Error('Unknown action.');
  }
  // ---------- salon registration and verification ----------
  business(id) { return this.all('businesses').find((b) => b.id === id) || { id, name: '' }; }
  saveBusiness(id, patch) { this.put('businesses', id, { ...this.strip(this.business(id)), ...patch }); }
  /** Each business has exactly one main branch: the one chosen, or else its first. */
  mainBranch(business, salons) {
    const mine = salons.filter((s) => s.businessId === business.id);
    return (mine.find((s) => s.id === business.mainBranch) || mine.sort((a, b) => (a.id < b.id ? -1 : 1))[0])?.id;
  }
  withBusiness(salons) {
    const businesses = new Map(this.all('businesses').map((b) => [b.id, b]));
    const mains = new Map([...businesses.values()].map((b) => [b.id, this.mainBranch(b, salons)]));
    return salons.map((s) => ({ ...s, category: businesses.get(s.businessId)?.category || s.category || 'Beauty salon', main: mains.get(s.businessId) === s.id }));
  }
  /** Sends a one-time code. No SMS provider is connected, so the demo hands the code back to show on screen. */
  sendOtp(phone) {
    if (!validPhone(phone)) throw new Error('Enter a valid phone number.');
    const code = String(100000 + (randomBytes(4).readUInt16BE() * 13) % 900000);
    this.setKv('otp:' + cleanPhone(phone), { hash: sha(code), expires: Date.now() + 5 * 60000, tries: 0 });
    return { demoCode: code };
  }
  useOtp(phone, code) {
    const key = 'otp:' + cleanPhone(phone), otp = this.getKv(key);
    if (!otp || otp.expires < Date.now() || otp.tries >= 5) throw new Error('That code has expired. Send a new one.');
    if (sha(String(code ?? '').trim()) !== otp.hash) { this.setKv(key, { ...otp, tries: otp.tries + 1 }); throw new Error('That code is not right.'); }
    this.setKv(key, { ...otp, expires: 0 });
  }
  /**
   * Account, business and main branch in one step. The salon starts as a Draft: documents are added and sent for
   * review from the salon app, so an owner who stops halfway loses nothing. `user` is set when already signed in.
   */
  registerSalon(input = {}, user = null) {
    const business = cleanBusiness(input.business), branch = cleanBranch(input.branch), phone = cleanPhone(input.phone);
    if (user?.role === 'admin') throw new Error('Platform admin accounts cannot own a salon.');
    const name = user ? user.name : clip(input.name, 80).trim(), email = user ? user.email : String(input.email || '').trim().toLowerCase();
    if (!user) {
      if (!name) throw new Error('Enter your full name.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) throw new Error('Enter a valid email address.');
      if (String(input.password || '').length < 8) throw new Error('Password must be at least 8 characters.');
      if (this.userByEmail(email)) throw new Error('An account with this email already exists. Sign in first, then register your salon.');
    }
    this.useOtp(phone, input.otp);
    const salonId = 's-' + rid('', 6).toLowerCase(), businessId = 'biz-' + salonId, userId = user?.id || rid('u-', 10);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (!user) this.q('INSERT INTO users(id,email,name,role,pw,created) VALUES(?,?,?,?,?,?)').run(userId, email, name, 'customer', hashPassword(String(input.password)), new Date().toISOString());
      this.q('UPDATE users SET name=?,email=?,phone=? WHERE id=?').run(name, email, phone, userId);
      this.put('businesses', businessId, { id: businessId, ...business, mainBranch: salonId, requiresDocs: true, createdAt: new Date().toISOString() });
      this.put('salons', salonId, { id: salonId, businessId, name: business.name, description: business.description, ...branch, distance: '—', photo: 'salon', rating: 0, approved: false, verification: 'Draft', listing: 'Unlisted' }, null);
      this.addMember(businessId, userId, 'owner', 'all');
      this.audit({ id: userId, name, role: 'seller', salon: salonId }, 'Salon registered', salonId, `${business.name}, ${branch.area}`);
      this.db.exec('COMMIT');
    } catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
    return { salon: salonId, userId };
  }
  /** Documents that belong to one branch: its own, plus the ones shared by the whole business. */
  documentsFor(salon) {
    return this.all('documents').filter((d) => d.salonId === salon.id || (d.scope === 'business' && d.businessId === salon.businessId));
  }
  missingDocuments(salon) {
    const business = this.business(salon.businessId);
    if (!business.requiresDocs) return [];
    const have = new Set(this.documentsFor(salon).filter((d) => d.status === 'Uploaded').map((d) => d.type));
    return docTypesFor(business.legal).filter((t) => t.required && !have.has(t.id)).map((t) => t.id);
  }
  /** `bytes` is the decoded file. The static demo passes keep=false and stores only its name and size. */
  addDocument(user, { type, name }, bytes, keep = true) {
    if (user.role !== 'seller' || !MEMBER_ROLES[user.memberRole]?.includes('team')) throw new Error('Only a business owner can upload documents.');
    const salon = this.all('salons').find((s) => s.id === user.salon);
    const kind = docTypesFor(this.business(user.businessId).legal).find((t) => t.id === type);
    if (!salon || !kind) throw new Error('Choose which document this is.');
    const mime = checkDocument(bytes);
    // The earlier version stays in the history, so what an admin reviewed is never overwritten.
    for (const d of this.documentsFor(salon)) if (d.type === type && ['Uploaded', 'Rejected'].includes(d.status)) this.put('documents', d.id, { ...this.strip(d), status: 'Replaced' }, d.__salon);
    if (this.documentsFor(salon).filter((d) => d.type === type).length >= 10) throw new Error('This document has been replaced too many times. Contact support.');
    const id = 'DOC-' + rid('', 8);
    this.put('documents', id, { id, salonId: salon.id, businessId: user.businessId, scope: kind.scope, type, name: clip(name, 120) || 'document', mime, size: bytes.length, status: 'Uploaded', at: new Date().toISOString(), stored: keep }, salon.id);
    if (keep) this.put('files', id, { data: Buffer.from(bytes).toString('base64') }, salon.id);
    this.audit(user, 'Document uploaded', salon.id, `${kind.label}: ${clip(name, 80)}`);
    return { id };
  }
  removeDocument(user, { id }) {
    if (user.role !== 'seller' || !MEMBER_ROLES[user.memberRole]?.includes('team')) throw new Error('Only a business owner can remove documents.');
    const doc = this.all('documents').find((d) => d.id === id && d.businessId === user.businessId);
    const salon = this.all('salons').find((s) => s.id === doc?.salonId);
    if (!doc || doc.status !== 'Uploaded') throw new Error('That document cannot be removed.');
    if (!['Draft', 'More info required', 'Rejected'].includes(salonStatus(salon).verification)) throw new Error('This document is already with the reviewer. Upload a newer one instead.');
    this.put('documents', id, { ...this.strip(doc), status: 'Removed' }, doc.__salon);
    return {};
  }
  rejectDocument(user, { id, reason }) {
    if (user.role !== 'admin' || !ADMIN_ROLES[this.adminRole(user.id)]?.includes('salons')) throw new Error('Your admin role cannot review documents.');
    const doc = this.all('documents').find((d) => d.id === id && d.status === 'Uploaded');
    const why = clip(reason, 300).trim();
    if (!doc) throw new Error('That document is not waiting for review.');
    if (!why) throw new Error('Give a reason, so the owner knows what to upload instead.');
    this.put('documents', id, { ...this.strip(doc), status: 'Rejected', reason: why }, doc.__salon);
    const salon = this.all('salons').find((s) => s.id === doc.salonId), state = salonStatus(salon);
    if (['Submitted', 'Under review'].includes(state.verification)) this.put('salons', salon.id, { ...this.strip(salon), verification: 'More info required', reason: why }, null);
    const label = DOC_TYPES.find((t) => t.id === doc.type).label;
    this.put('notifs', rid('N'), { role: 'seller', text: `Upload your ${label} again: ${why}`, read: false, salon: salon.id }, null, null, Date.now());
    this.audit(user, 'Document rejected', salon.id, `${label}: ${why}`);
    return {};
  }
  /** The file itself, for the reviewing admin or the business owner. Nobody else can reach it. */
  documentFile(user, id) {
    const doc = this.all('documents').find((d) => d.id === id);
    const allowed = doc && (user.role === 'admin' ? ADMIN_ROLES[this.adminRole(user.id)]?.includes('salons') : user.role === 'seller' && doc.businessId === user.businessId && MEMBER_ROLES[user.memberRole]?.includes('team'));
    const file = allowed && this.all('files').find((f) => f.__id === id);
    if (!file) return null;
    if (user.role === 'admin') this.audit(user, 'Document opened', doc.salonId, doc.name);
    return { name: doc.name, mime: doc.mime, data: file.data };
  }
  /** What the app needs to show the role switcher, and the team list for owners. */
  workspace(user) {
    if (user.role === 'admin') {
      const salons = this.all('salons'), members = this.all('memberships').filter((m) => m.active);
      return { businesses: this.all('businesses').map((b) => ({ id: b.id, name: b.name, members: members.filter((m) => m.businessId === b.id).length, branches: salons.filter((s) => s.businessId === b.id).map((s) => s.__id) })) };
    }
    const branches = this.branchesFor(user.id);
    const caps = user.role === 'seller' ? MEMBER_ROLES[user.memberRole || 'owner'] : [];
    const team = caps.includes('team') ? this.all('memberships').filter((m) => m.businessId === user.businessId && m.active).map((m) => {
      const u = this.userById(m.userId);
      return { userId: m.userId, name: u?.name || '', email: u?.email || '', role: m.role, branches: m.branches, me: m.userId === user.id };
    }) : [];
    const business = caps.includes('team') ? (({ __id, __owner, __salon, __at, ...b }) => b)(this.business(user.businessId)) : null;
    return { branches, caps, memberRole: user.memberRole || '', team, business };
  }
  categories() { return this.getKv('categories', DEFAULT_CATEGORIES); }
  /** Append-only record of privileged actions. Nothing in the API can edit or delete it. */
  audit(user, action, target, detail = '') {
    const id = rid('A-', 10);
    this.put('audit', id, { id, at: new Date().toISOString(), actor: user.name, role: user.role, action, target, detail: clip(detail, 300) }, user.salon || null, user.id);
  }

  // ---------- users / sessions ----------
  userByEmail(e) { return this.q('SELECT * FROM users WHERE email=?').get(String(e).trim().toLowerCase()); }
  userById(id) { return this.q('SELECT * FROM users WHERE id=?').get(id); }
  createCustomer({ name, email, password }) {
    email = String(email || '').trim().toLowerCase();
    name = clip(name, 80).trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) throw new Error('Enter a valid email address.');
    if (!name) throw new Error('Enter your name.');
    if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters.');
    if (this.userByEmail(email)) throw new Error('An account with this email already exists.');
    const id = rid('u-', 10);
    this.q('INSERT INTO users(id,email,name,role,pw,created) VALUES(?,?,?,?,?,?)').run(id, email, name, 'customer', hashPassword(password), new Date().toISOString());
    return this.userById(id);
  }
  /** Admin-only: creates a (pending) salon plus its owner login. Returns the one-time temporary password. */
  createSalonAccount({ email, ownerName, salonName, area }, actor = null) {
    email = String(email || '').trim().toLowerCase();
    ownerName = clip(ownerName, 80).trim(); salonName = clip(salonName, 80).trim(); area = clip(area, 60).trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) throw new Error('Enter a valid email address.');
    if (!ownerName || !salonName) throw new Error('Enter the owner and salon names.');
    const existing = this.userByEmail(email);
    if (existing && existing.role !== 'customer') throw new Error('An account with this email already exists.');
    const salonId = 's-' + rid('', 6).toLowerCase(), businessId = 'biz-' + salonId, userId = existing?.id || rid('u-', 10);
    // A customer keeps their own password and simply gains the salon role.
    const password = existing ? undefined : randomBytes(9).toString('base64url');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.put('businesses', businessId, { id: businessId, name: salonName, createdAt: new Date().toISOString() });
      this.put('salons', salonId, { id: salonId, businessId, name: salonName, area: area || 'Riyadh', distance: '—', photo: 'salon', rating: 0, approved: false, verification: 'Submitted', listing: 'Unlisted', description: 'New salon — awaiting verification.' }, null);
      if (!existing) this.q('INSERT INTO users(id,email,name,role,pw,salon,created) VALUES(?,?,?,?,?,?,?)').run(userId, email, ownerName, 'seller', hashPassword(password), salonId, new Date().toISOString());
      this.addMember(businessId, userId, 'owner', 'all');
      if (actor) this.audit(actor, 'Salon account created', salonId, salonName);
      this.db.exec('COMMIT');
    } catch (e) { try { this.db.exec('ROLLBACK'); } catch {} throw e; }
    return { email, password, salon: salonId };
  }
  newSession(userId) {
    const token = randomBytes(32).toString('base64url');
    this.q('INSERT INTO sessions VALUES(?,?,?)').run(sha(token), userId, Date.now() + 30 * 864e5);
    return token;
  }
  sessionUser(token) {
    if (!token) return null;
    const s = this.q('SELECT * FROM sessions WHERE token=?').get(sha(token));
    if (!s || s.expires < Date.now()) return null;
    if (this.getKv('disabled:' + s.user_id)) return null;
    return this.actingUser(this.userById(s.user_id), this.getKv('ctx:' + sha(token)));
  }
  endSession(token) { this.q('DELETE FROM sessions WHERE token=?').run(sha(token)); }

  /** Releases slots held by unpaid bookings after the hold window. */
  expireHolds() {
    for (const b of this.all('bookings')) {
      if (b.status === 'Payment pending' && b.heldUntil && b.heldUntil < Date.now()) {
        const { __id, __owner, __salon, __at, ...cur } = b;
        const n = logged({ ...cur, status: 'Cancelled', payment: 'Hold expired' }, 'system', 'Hold expired'); delete n.heldUntil;
        this.put('bookings', b.id, n, b.salon, __owner);
        if (__owner) this.put('notifs', rid('N'), { role: 'customer', text: `Your held time for ${b.id} expired because payment was not completed.`, read: false, user: __owner }, null, null, Date.now());
      }
    }
  }

  /** Bookable start times, computed here so that search and enforcement cannot disagree. Nothing is reserved. */
  slots(user, { salon, services, date, staff = 'any', ignore = null }) {
    TODAY = realToday();
    this.expireHolds();
    const none = { slots: [], reserved: false, asOf: new Date().toISOString() };
    if (user.role === 'seller' && salon !== user.salon) return none;
    const ids = String(services || '').split(',').filter(Boolean).slice(0, 8);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return none;
    const map = (c) => new Map(this.all(c).map((x) => [x.id, x]).reverse());
    const salons = new Map(this.all('salons').map((s) => [s.id, { ...s, ...salonStatus(s) }]));
    const bookings = this.all('bookings'), settings = this.getKv('settings', SEED.settings);
    // Only the person or salon that holds a booking may ask for times as if it were not there.
    const own = bookings.find((b) => b.id === ignore && (user.role === 'admin' || (user.role === 'seller' ? b.salon === user.salon : b.__owner === user.id)));
    const ctx = { today: TODAY, services: map('services'), staff: map('staff'), salons, bookings, coupons: [], buffer: settings.bufferMin, maxDays: settings.maxDays };
    return { ...none, slots: listSlots(ctx, { salon, services: ids, date, staff, ignore: own ? own.id : null }) };
  }

  /** Minutes since midnight where the marketplace is. BB_NOW_MIN pins it, the way BB_TODAY pins the date. */
  nowMin() {
    const pinned = globalThis.process?.env?.BB_NOW_MIN;
    if (pinned) return Number(pinned);
    const zone = this.getKv('settings', SEED.settings).timeZone || 'Asia/Riyadh';
    const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number);
    return h * 60 + m;
  }
  scheduleBooks() {
    const map = (c) => new Map(this.all(c).map((x) => [x.id, x]));
    return { services: map('services'), staff: map('staff'), salons: map('salons') };
  }
  /** Upcoming bookings that no longer fit their salon's hours or their professional's schedule. */
  scheduleConflicts() {
    const books = this.scheduleBooks();
    return new Map(this.all('bookings').filter((b) => b.date >= TODAY && ['Confirmed', 'Requested'].includes(b.status))
      .map((b) => [b.id, { salon: b.salon, issue: scheduleIssue(b, books) }]).filter(([, c]) => c.issue));
  }

  // ---------- projection: server data -> the shape the UI expects ----------
  stateFor(user) {
    TODAY = realToday();
    this.expireHolds();
    const role = user.role, me = user.id;
    const D = (c) => this.all(c);
    const salons = this.withBusiness(D('salons').map((s) => ({ ...this.strip(s), ...salonStatus(s) }))).reverse();
    const services = D('services').map((s) => this.strip(s)).reverse();
    // Why someone is away is for their own salon and the platform, not for customers or other salons.
    const bare = (list) => list?.map(({ reason, ...x }) => x);
    const staff = D('staff').map((s) => this.strip(s)).reverse()
      .map((s) => (role === 'admin' || (role === 'seller' && s.salon === user.salon) ? s : { ...s, phone: undefined, leave: bare(s.leave), blocks: bare(s.blocks) }));
    const schedule = role === 'customer' ? null : this.scheduleBooks(), nowMin = this.nowMin();
    const policyNow = this.getKv('settings', SEED.settings);
    const bookingsAll = D('bookings');
    const mine = (b) => role === 'admin' || (role === 'seller' && b.salon === user.salon) || (role === 'customer' && b.__owner === me);
    const bookings = bookingsAll.filter((b) => role !== 'seller' || b.salon === user.salon).map((b) => {
      if (mine(b)) {
        const seen = { ...this.strip(b), ...(role === 'seller' ? { code: '', noCode: b.code === '0000' } : {}), owner: b.__owner === me ? 'demo' : b.__owner ? 'other' : 'walkin' };
        // The app shows the fee and the move button from this, so both use the server's clock.
        if (['Confirmed', 'Requested'].includes(b.status)) seen.lateCancel = insideCancelWindow(b, b.policy || policyNow, TODAY, nowMin);
        if (role !== 'customer') {
          delete seen.note; delete seen.guest; // returned by openRecord
          if (b.date >= TODAY && ['Confirmed', 'Requested'].includes(b.status)) seen.conflict = scheduleIssue(b, schedule) || '';
          if (b.status === 'Confirmed') seen.noShowOpen = noShowOpen(b, TODAY, nowMin);
        }
        return seen;
      }
      // Other people's bookings: only the facts needed to compute availability.
      return { id: b.id, salon: b.salon, owner: 'other', customer: '', date: b.date, start: b.start, end: b.end, status: b.status, delay: b.delay || 0, total: 0, payment: '', code: '',
        items: b.items.map((i) => ({ service: i.service, name: '', staff: i.staff, start: i.start, end: i.end, price: 0, resource: i.resource })) };
    });
    // A salon sees the money and refunds of its own bookings, including customers'.
    const visBookingIds = new Set(bookings.filter((b) => role === 'admin' || (role === 'seller' ? b.salon === user.salon : b.owner !== 'other')).map((b) => b.id));
    const issues = D('issues').filter((i) => role === 'admin' || i.__owner === me || (role === 'seller' && i.__owner === user.salon))
      .map((i) => ({ ...this.strip(i), status: caseStatus(i.status), owner: i.__owner === me ? 'demo' : i.__owner }))
      .map((i) => { if (role !== 'customer' && !(role === 'seller' && i.owner === user.salon)) delete i.detail; if (role !== 'admin') delete i.notes; return i; });
    // Hidden reviews stay visible to their author and salon so they can appeal.
    const visit = new Map(bookingsAll.map((b) => [b.id, b]));
    // A review counts for whoever did the work on that visit.
    const reviews = D('reviews').filter((r) => role === 'admin' || !r.hidden || r.__owner === me || (role === 'seller' && r.__salon === user.salon))
      .map((r) => ({ ...this.strip(r), ...reviewDetail(r, visit.get(r.booking)) }));
    const ledger = D('ledger').filter((l) => role === 'admin' || visBookingIds.has(l.booking)).map((l) => this.strip(l));
    const waitlist = D('waitlist').filter((w) => role === 'admin' || (role === 'seller' && w.__salon === user.salon)).map((w) => this.strip(w));
    const notifs = D('notifs').filter((n) => n.role === role && (role === 'admin' || (role === 'seller' ? n.salon === user.salon : n.user === me)))
      .map((n) => ({ id: n.id, role: n.role, text: n.text, read: !!n.read }));
    const coupons = role === 'customer' ? D('coupons').filter((c) => c.active).map((c) => this.strip(c)) : D('coupons').filter((c) => role === 'admin' || c.salon === user.salon).map((c) => this.strip(c));
    const favorites = this.q('SELECT salon_id FROM favorites WHERE user_id=?').all(me).map((r) => r.salon_id);
    const refunds = D('refunds').filter((r) => role === 'admin' || visBookingIds.has(r.booking)).map((r) => this.strip(r));
    const payouts = D('payouts').filter((p) => role === 'admin' || (role === 'seller' && p.salon === user.salon)).map((p) => this.strip(p));
    const priceHistory = role === 'customer' ? [] : D('pricehistory').filter((p) => role === 'admin' || p.salon === user.salon).map((p) => this.strip(p)).reverse();
    let balances = {};
    if (role !== 'customer') {
      const allLedger = D('ledger'), allPayouts = D('payouts'), commission = this.getKv('settings', SEED.settings).commission;
      for (const s of salons) if (role === 'admin' || s.id === user.salon) balances[s.id] = salonBalance(s.id, bookingsAll, allLedger, allPayouts, commission);
    }
    const can = (cap) => role !== 'seller' || MEMBER_ROLES[user.memberRole || 'owner'].includes(cap);
    return {
      workspace: this.workspace(user),
      onboarding: ONBOARDING,
      // Verification papers are for the business owner and the reviewing admin only.
      documents: role === 'admin' || (role === 'seller' && MEMBER_ROLES[user.memberRole || 'owner'].includes('team'))
        ? D('documents').filter((d) => role === 'admin' || d.businessId === user.businessId).map((d) => this.strip(d)) : [],
      // A salon learns that one of its bookings has an open complaint, never what the customer wrote.
      complaints: role === 'seller' ? D('issues').filter((i) => i.booking && i.__owner !== user.salon && !['Resolved', 'Closed'].includes(caseStatus(i.status)) && visBookingIds.has(i.booking)).map((i) => ({ id: i.id, booking: i.booking, status: caseStatus(i.status) })) : [],
      clients: role === 'seller' && can('clients') ? this.clients(user.salon, bookingsAll).map(({ note, noteHistory, ...c }) => c) : [],
      adminRole: role === 'admin' ? this.adminRole(user.id) : '',
      concierge: this.concierge(),
      ...(role === 'admin' ? { evalCases: this.getKv('evalCases', []), evalReviews: this.getKv('evalReviews', {}), releases: this.getKv('releases', []), feedbackLog: this.getKv('feedback', []), opsQueue: this.opsQueue(), accounts: this.accounts(bookingsAll).map((a) => ({ ...a, email: maskEmail(a.email) })), failures: this.getKv('failures', []) } : {}),
      refunds: can('money') ? refunds : [], payouts: can('money') ? payouts : [], priceHistory, balances: can('money') ? balances : {}, categories: this.categories(), accessLog: role === 'customer' ? [] : D('access').filter((a) => role === 'admin' || a.__salon === user.salon).slice(0, 200).map((a) => this.strip(a)),
      audit: role === 'customer' ? [] : D('audit').filter((a) => role === 'admin' || a.__salon === user.salon).slice(0, 200).map((a) => this.strip(a)),
      salons: role === 'customer' ? salons.filter((s) => s.approved) : salons,
      services, staff, bookings, coupons, issues, reviews, ledger: can('money') ? ledger : [], waitlist, notifs, favorites,
      profile: { name: user.name, email: user.email, phone: user.phone || '', prefs: this.prefs(user.id) },
      seller: user.salon || '', evalRun: role === 'admin' ? this.getKv('evalRun') : null, evalHistory: role === 'admin' ? this.getKv('evalHistory', []) : [],
      settings: this.getKv('settings', SEED.settings),
    };
  }

  // ---------- what a visitor who is not signed in may see ----------
  /** Listed salons, their services and team, and when they are busy. Every field is named here, so a new one stays private until added. */
  publicState() {
    TODAY = realToday();
    this.expireHolds();
    const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
    const salons = this.withBusiness(this.all('salons')).filter((s) => salonStatus(s).approved).reverse().map((s) => ({ ...pick(s, PUBLIC_SALON), approved: true }));
    const listed = new Set(salons.map((s) => s.id));
    const offered = (coll, keys) => this.all(coll).filter((x) => listed.has(x.salon) && x.active).reverse().map((x) => pick(x, keys));
    const span = (list, keys) => (list || []).map((x) => pick(x, keys)); // never why someone is away
    const staff = offered('staff', PUBLIC_STAFF).map((s) => ({ ...s, leave: span(s.leave, ['from', 'to']), blocks: span(s.blocks, ['date', 'start', 'end']) }));
    // Taken times with nothing about who holds them or what for, so the page can work out what is open.
    const bookings = this.all('bookings').filter((b) => listed.has(b.salon) && b.date >= TODAY && isLive(b)).map((b, i) => ({
      id: 'busy-' + i, salon: b.salon, owner: 'other', customer: '', date: b.date, start: b.start, end: b.end, status: 'Confirmed', delay: b.delay || 0, total: 0, payment: '', code: '',
      items: b.items.map((x) => ({ service: '', name: '', staff: x.staff, start: x.start, end: x.end, price: 0, resource: x.resource })),
    }));
    // Reviews are public: rating, words, branch, visit date, services and the name the writer agreed to show. Never a booking or account id.
    const visit = new Map(this.all('bookings').map((b) => [b.id, b]));
    const reviews = this.all('reviews').filter((r) => listed.has(r.salon) && !r.hidden)
      .map((r) => ({ salon: r.salon, rating: r.rating, text: r.text, ...(r.kind ? { kind: r.kind } : {}), ...(r.author ? { author: r.author } : {}), ...(r.photo ? { photo: r.photo } : {}), ...reviewDetail(r, visit.get(r.booking)) }));
    return {
      salons, services: offered('services', PUBLIC_SERVICE), staff, bookings, categories: this.categories(), onboarding: ONBOARDING,
      settings: pick(this.getKv('settings', SEED.settings), ['cancelHours', 'deposit', 'bufferMin', 'maxDays', 'timeZone']),
      profile: { name: 'Guest', email: 'guest', phone: '', prefs: {} }, concierge: { enabled: false }, workspace: { branches: [] }, adminRole: '', seller: '',
      coupons: [], issues: [], reviews, ledger: [], waitlist: [], notifs: [], favorites: [], complaints: [], clients: [], refunds: [], payouts: [], priceHistory: [], accessLog: [], audit: [], balances: {}, evalRun: null, evalHistory: [],
    };
  }

  // ---------- applying a client state, with per-role authorization ----------
  /** Applies the client's proposed state. Always returns { errors } and never throws on bad input. */
  applyState(user, inc) {
    TODAY = realToday();
    const errors = [];
    const role = user.role;
    const perms = role === 'admin' ? ADMIN_ROLES[this.adminRole(user.id)] || [] : [];
    const err = (m) => errors.length < 5 && errors.push(m);
    if (!inc || typeof inc !== 'object') return { errors: ['Invalid request.'] };
    this.db.exec('BEGIN IMMEDIATE');
    this.expireHolds();
    try {
      const services = new Map(this.all('services').map((s) => [s.id, s]));
      const staff = new Map(this.all('staff').map((s) => [s.id, s]));
      const salons = new Map(this.all('salons').map((s) => [s.id, s]));
      const coupons = this.all('coupons');
      const clashed = this.scheduleConflicts();
      const list = (k) => (Array.isArray(inc[k]) ? inc[k].slice(0, 2000) : []);
      const notifySalon = (salon, text) => this.put('notifs', rid('N'), { role: 'seller', text, read: false, salon }, null, null, Date.now());
      const notifyUser = (uid, text, optional) => uid && (!optional || this.prefs(uid)[optional]) && this.put('notifs', rid('N'), { role: 'customer', text, read: false, user: uid }, null, null, Date.now());
      const ownSalon = user.salon;
      const can = (cap) => role !== 'seller' || MEMBER_ROLES[user.memberRole || 'owner'].includes(cap);
      const refuse = () => err('Your role in this business does not allow that.');
      const settings = this.getKv('settings', SEED.settings);
      const currentPolicy = { cancelHours: settings.cancelHours, fee: settings.deposit, commission: settings.commission };
      // Money records are written by the server only.
      const round2 = (n) => Math.round(n * 100) / 100;
      /** The part of an online authorisation that has not been captured yet. */
      const heldAmount = (b, online) => {
        if (!online || !['Checked in', 'In service', 'Completed'].includes(b.status) || !['Authorized', 'Deposit authorized', 'Deposit captured'].includes(b.payment)) return 0;
        const rows = this.all('ledger');
        if (rows.some((l) => l.booking === b.id && l.type === 'Capture (demo)')) return 0;
        return Math.max(0, Math.min(b.deposit ?? b.total, round2(b.total - collected(b.id, rows))));
      };
      const settled = (b) => (collected(b.id, this.all('ledger')) >= b.total ? 'Captured' : 'Deposit captured');
      const ledger = (b, type, amount) => { const id = 'TX-' + rid('', 7); this.put('ledger', id, { id, booking: b.id, type, amount, date: TODAY, at: new Date().toISOString() }, b.salon); };

      // --- bookings (the critical path) ---
      const current = new Map(this.all('bookings').map((b) => [b.id, b]));
      /** One person cannot be in two places, so this looks across every salon. */
      const ownClash = (b, owner) => (customerBusy(b, owner, [...current.values()]) ? `You already have an appointment ${b.guest ? 'for this guest ' : ''}at this time.` : null);
      const CUSTOMER_BUSY = 'The customer is not free at this time.';
      for (let raw of list('bookings')) {
        if (!raw || typeof raw.id !== 'string') continue;
        const ex = current.get(raw.id);
        const allForSalon = () => [...current.values()].filter((b) => b.salon === (ex?.salon ?? raw.salon));
        if (!ex) {
          if (!/^BB-[A-Z0-9]{4,10}$/.test(raw.id)) continue;
          const isCust = role === 'customer' && raw.owner === 'demo';
          const isWalk = role === 'seller' && can('bookings') && raw.salon === ownSalon && raw.owner === 'walkin';
          if (!isCust && !isWalk) { if (raw.owner !== 'other') err('Not allowed.'); continue; }
          const nb = {
            id: raw.id, salon: raw.salon, customer: isCust ? user.name : clip(raw.customer || 'Walk-in', 60), date: raw.date, start: raw.start, end: raw.end,
            items: Array.isArray(raw.items) ? raw.items.map((i) => ({ service: i.service, name: services.get(i.service)?.name ?? '', staff: i.staff, start: i.start, end: i.end, price: i.price, resource: i.resource })) : [],
            total: raw.total, status: isCust ? (raw.sim === 'fail' ? 'Payment pending' : salons.get(raw.salon)?.confirmMode === 'request' ? 'Requested' : 'Confirmed') : (raw.status === 'Checked in' && raw.date === TODAY ? 'Checked in' : 'Confirmed'),
            payment: isCust ? (raw.sim === 'fail' ? 'Payment failed' : raw.payment === 'Deposit authorized' ? 'Deposit authorized' : 'Authorized') : clip(raw.payment || 'Pay at salon', 30),
            code: isCust ? String(1000 + (randomBytes(2).readUInt16BE() % 9000)) : '0000', delay: 0, note: clip(raw.note, 300),
          };
          if (isCust && raw.deposit !== undefined) nb.deposit = isNum(raw.deposit) && raw.deposit >= 0 && raw.deposit <= nb.total ? raw.deposit : nb.total;
          nb.policy = currentPolicy;
          if (isCust && clip(raw.guest, 60).trim()) nb.guest = clip(raw.guest, 60).trim();
          if (raw.coupon) nb.coupon = clip(raw.coupon, 20).toUpperCase();
          if (isCust && this.getKv(`client:${nb.salon}:${clientKey(nb.salon, user.id)}`, {}).blocked) { err('This salon is not taking online bookings from this account. Contact the salon.'); continue; }
          const bad = validateBooking(nb, { today: TODAY, services, staff, salons, bookings: allForSalon(), coupons, buffer: settings.bufferMin, maxDays: settings.maxDays })
            || (isCust ? ownClash(nb, user.id) : null);
          if (bad) { err(bad); this.setKv('failures', [{ at: new Date().toISOString(), salon: clip(nb.salon, 40), date: clip(nb.date, 10), reason: bad }, ...this.getKv('failures', [])].slice(0, 100)); continue; }
          const failed = isCust && nb.status === 'Payment pending';
          if (nb.coupon) { const c = coupons.find((x) => x.salon === nb.salon && x.code === nb.coupon); nb.promo = { code: c.code, percent: c.percent, funder: 'salon' }; }
          Object.assign(nb, logged(nb, role, isCust ? 'Booked' : 'Walk-in added', `${nb.date} ${hhmm(nb.start)}`));
          if (failed) Object.assign(nb, logged(nb, 'system', 'Payment declined'));
          if (failed) { nb.heldUntil = Date.now() + HOLD_MS; nb.payAttempts = 1; }
          this.put('bookings', nb.id, nb, nb.salon, isCust ? user.id : null);
          current.set(nb.id, { ...nb, __owner: isCust ? user.id : null });
          if (isCust) ledger(nb, failed ? 'Payment failed (demo)' : 'Authorization (demo)', failed ? 0 : (nb.deposit ?? nb.total));
          if (failed) { notifyUser(user.id, `Payment for ${nb.id} was declined (simulated). Your time is held for 15 minutes — retry from Appointments.`); continue; }
          notifySalon(nb.salon, `New booking ${nb.id} — ${nb.date} ${String(Math.floor(nb.start / 60)).padStart(2, '0')}:${String(nb.start % 60).padStart(2, '0')}`);
          if (isCust) notifyUser(user.id, nb.status === 'Requested' ? `Request sent to ${salons.get(nb.salon).name}. You will hear when the salon confirms.` : `You're booked at ${salons.get(nb.salon).name}!`);
          continue;
        }
        const { __id, __owner, __salon, __at, ...cur } = ex;
        let next = { ...cur }, changed = false;
        if (role === 'customer' && __owner === user.id && cur.status === 'Payment pending') {
          if (raw.status === 'Cancelled') { next = logged({ ...next, status: 'Cancelled', payment: 'Released' }, role, 'Cancelled', 'Before payment'); delete next.heldUntil; changed = true; }
          else if (raw.retry === 'success') {
            next.status = salons.get(cur.salon)?.confirmMode === 'request' ? 'Requested' : 'Confirmed'; next.payment = (cur.deposit ?? cur.total) < cur.total ? 'Deposit authorized' : 'Authorized'; delete next.heldUntil; changed = true;
            next = logged(next, role, 'Payment succeeded');
            ledger(cur, 'Authorization (demo)', cur.deposit ?? cur.total);
            notifyUser(user.id, `Payment for ${cur.id} succeeded — you're booked!`); notifySalon(cur.salon, `New booking ${cur.id} — ${cur.date} ${String(Math.floor(cur.start / 60)).padStart(2, '0')}:${String(cur.start % 60).padStart(2, '0')}`);
          } else if (raw.retry === 'fail') {
            next = logged({ ...next, payAttempts: (cur.payAttempts || 1) + 1 }, role, 'Payment declined'); changed = true; ledger(cur, 'Payment failed (demo)', 0);
            notifyUser(user.id, `Payment for ${cur.id} was declined again (simulated). Your time is still held.`);
          }
        } else if (role === 'customer' && __owner === user.id) {
          if (raw.payBalance && ['Confirmed', 'Checked in', 'In service'].includes(cur.status)) {
            const covered = cur.status === 'Confirmed' ? cur.deposit ?? cur.total : collected(cur.id, this.all('ledger')) + heldAmount(cur, true);
            const due = round2(cur.total - covered);
            if (due > 0) {
              if (cur.status === 'Confirmed') { ledger(cur, 'Authorization (demo)', due); next = logged({ ...next, deposit: cur.total, payment: 'Authorized' }, role, 'Balance paid', `${due}`); }
              else { ledger(cur, 'Capture balance (demo)', due); next = logged({ ...next, payment: settled(cur) }, role, 'Balance paid', `${due}`); }
              changed = true;
            }
          }
          // Self check-in: the customer says they are here or running late. The salon still checks them in.
          if (cur.status === 'Confirmed' && cur.date === TODAY && Number.isInteger(raw.arrive) && raw.arrive >= 0 && raw.arrive <= 60 && cur.arrival?.lateMin !== raw.arrive) {
            next = logged({ ...next, arrival: { lateMin: raw.arrive } }, role, raw.arrive ? 'Running late' : 'Arrived', raw.arrive ? `${raw.arrive} min` : ''); changed = true;
            notifySalon(cur.salon, raw.arrive ? `${cur.id}: customer is running ${raw.arrive} min late.` : `${cur.id}: customer has arrived.`);
          }
          if (raw.status === 'Cancelled' && ['Confirmed', 'Requested'].includes(cur.status)) {
            // Free while the salon has not confirmed, or after the salon moved the appointment.
            const fee = cur.status === 'Requested' || cur.salonMoved ? 0 : cancellationFee(cur, cur.policy || currentPolicy, TODAY, this.nowMin());
            const paid = cur.deposit ?? cur.total;
            next = logged({ ...next, status: 'Cancelled', payment: 'Released', fee }, role, 'Cancelled', fee ? `Late cancellation fee ${fee} SAR` : 'Free cancellation');
            changed = true;
            ledger(cur, 'Release (demo)', paid - fee);
            if (fee) ledger(cur, 'Cancellation fee (demo)', fee);
            notifySalon(cur.salon, `Booking ${cur.id} cancelled; slot released.`);
          } else if (cur.status === 'Confirmed' && raw.status === 'Confirmed' && (raw.date !== cur.date || raw.start !== cur.start) && !cur.salonMoved && insideCancelWindow(cur, cur.policy || currentPolicy, TODAY, this.nowMin())) {
            err('The free cancellation period has passed, so this appointment can no longer be moved. You can still cancel it.');
          } else if (cur.status === 'Confirmed' && raw.status === 'Confirmed' && (raw.date !== cur.date || raw.start !== cur.start)) {
            const cand = { ...cur, date: raw.date, start: raw.start, end: raw.end, delay: 0,
              items: Array.isArray(raw.items) ? raw.items.map((i) => ({ service: i.service, name: services.get(i.service)?.name ?? '', staff: i.staff, start: i.start, end: i.end, price: i.price, resource: i.resource })) : [], total: raw.total };
            const bad = validateBooking(cand, { today: TODAY, services, staff, salons, bookings: allForSalon(), coupons, existing: cur, buffer: settings.bufferMin, maxDays: settings.maxDays })
              || ownClash(cand, __owner);
            if (bad) err(bad); else { next = logged(cand, role, 'Rescheduled', `${cur.date} ${hhmm(cur.start)} to ${cand.date} ${hhmm(cand.start)}`); changed = true; notifyUser(user.id, `${cur.id} rescheduled to ${cand.date}.`); notifySalon(cur.salon, `Booking ${cur.id} rescheduled to ${cand.date}.`); }
          }
        } else if (role === 'seller' && cur.salon === ownSalon) {
          let ask = raw;
          if (!can('money') && (raw.capture || raw.collect)) { refuse(); ask = { ...ask, capture: false, collect: false }; }
          if (!can('bookings')) {
            // Finance roles handle the money on a visit, never its schedule or progress.
            if (raw.status !== cur.status || raw.start !== cur.start || raw.date !== cur.date) refuse();
            ask = { id: raw.id, capture: ask.capture, collect: ask.collect };
          }
          raw = ask;
          const reason = clip(raw.reason, 300).trim();
          const online = !!__owner;
          // Starting the visit starts its first service, so the appointment is never "In service" with nothing in progress.
          if (cur.status === 'Checked in' && raw.status === 'In service' && !raw.items?.some((i) => i?.progress && i.progress !== 'Waiting')) {
            const first = cur.items.findIndex((i) => (i.progress || 'Waiting') === 'Waiting');
            raw = { ...raw, items: cur.items.map((i, k) => ({ ...i, progress: k === first ? 'In service' : i.progress })) };
          }
          if (Array.isArray(raw.items) && ['Checked in', 'In service'].includes(cur.status)) {
            const STEP = { Waiting: 'In service', 'In service': 'Done' };
            const moved = [];
            const items = cur.items.map((i, k) => {
              const want = raw.items[k]?.progress, have = i.progress || 'Waiting';
              if (!want || want === have) return i;
              if (STEP[have] !== want) { err('A service goes from waiting to in service to done.'); return i; }
              moved.push(`${i.name}: ${want}`);
              return { ...i, progress: want, [want === 'Done' ? 'doneAt' : 'startedAt']: new Date().toISOString() };
            });
            if (moved.length) {
              next = logged({ ...next, items }, role, 'Service progress', moved.join(', ')); changed = true;
              if (next.status === 'Checked in') { next = logged({ ...next, status: 'In service' }, role, 'In service'); notifyUser(__owner, `${cur.id}: In service`); }
            }
          }
          const unstarted = cur.status === 'Checked in' && !cur.items.some((i) => i.progress && i.progress !== 'Waiting');
          if (raw.status === 'Cancelled' && (['Confirmed', 'Requested'].includes(cur.status) || unstarted)) {
            if (!reason) err('Give a reason for cancelling.');
            else {
              // Nothing is charged: money already taken goes back, and what is only held is released.
              const taken = collected(cur.id, this.all('ledger'));
              next = logged({ ...next, status: 'Cancelled', payment: taken > 0 ? 'Refunded' : 'Released', fee: 0, reason }, role, 'Cancelled', `By the salon: ${reason}`); changed = true;
              if (online && round2((cur.deposit ?? cur.total) - taken) > 0) ledger(cur, 'Release (demo)', round2((cur.deposit ?? cur.total) - taken));
              if (taken > 0) ledger(cur, 'Refund (demo)', taken);
              notifyUser(__owner, `${cur.id} was cancelled by the salon: ${reason}. Nothing is charged.`);
            }
          } else if (raw.change && cur.status === 'Confirmed') {
            const why = clip(raw.change.reason, 300).trim();
            const plan = planChange({ today: TODAY, services, staff, salons, bookings: allForSalon(), coupons, buffer: settings.bufferMin, maxDays: settings.maxDays }, cur, raw.change.services, raw.change.staff || 'any');
            if (!why) err('Give a reason for changing the appointment.');
            else if (cur.date < TODAY) err('A past appointment cannot be changed.');
            else if (plan.error) err(plan.error);
            else if (plan.end > cur.end && customerBusy({ ...cur, end: plan.end }, __owner, [...current.values()])) err(CUSTOMER_BUSY);
            else {
              // A discount agreed at booking applies to the new list too.
              const was = cur.items.reduce((n, i) => n + i.price, 0);
              const total = round2(plan.sum * (was ? cur.total / was : 1));
              const names = (items) => items.map((i) => i.name).join(' + ');
              const changedTo = { ...cur, items: plan.items, end: plan.end, total, salonMoved: true };
              if (online) {
                // Never more than the customer authorised: anything extra is collected at the salon.
                const authorised = cur.deposit ?? cur.total;
                changedTo.deposit = Math.min(authorised, total);
                if (authorised > total) ledger(cur, 'Release (demo)', round2(authorised - total));
              }
              next = logged(changedTo, role, 'Appointment changed', `${names(cur.items)} (${cur.total} SAR) to ${names(plan.items)} (${total} SAR): ${why}`); changed = true;
              notifyUser(__owner, `${cur.id} was changed by the salon: ${names(plan.items)}, ${total} SAR. ${why}. You can cancel free of charge.`);
            }
          } else if (cur.status === 'Confirmed' && (!raw.status || raw.status === 'Confirmed') && ((raw.date && raw.date !== cur.date) || (isNum(raw.start) && raw.start !== cur.start))) {
            const shift = raw.start - cur.start;
            const cand = { ...cur, date: raw.date, start: raw.start, end: cur.end + shift, delay: 0, items: cur.items.map((i) => ({ ...i, start: i.start + shift, end: i.end + shift })) };
            const bad = reason ? validateBooking(cand, { today: TODAY, services, staff, salons, bookings: allForSalon(), coupons, existing: cur, buffer: settings.bufferMin, maxDays: settings.maxDays })
              || (customerBusy(cand, __owner, [...current.values()]) ? CUSTOMER_BUSY : null) : 'Give a reason for moving the appointment.';
            if (bad) err(bad);
            else {
              next = logged({ ...cand, salonMoved: true }, role, 'Rescheduled', `${cur.date} ${hhmm(cur.start)} to ${cand.date} ${hhmm(cand.start)}: ${reason}`); changed = true;
              notifyUser(__owner, `${cur.id} was moved by the salon to ${cand.date} ${hhmm(cand.start)}: ${reason}. You can cancel free of charge.`);
            }
          } else if (raw.status && raw.status !== cur.status) {
            const pay = SELLER_TRANSITIONS[cur.status]?.[raw.status];
            // What is still owed after whatever this same request captures or collects.
            const due = Math.max(0, round2(cur.total - collected(cur.id, this.all('ledger'))));
            const held = heldAmount(cur, online);
            const left = round2(due - (raw.capture ? held : 0) - (raw.collect ? due - held : 0));
            if (pay === undefined) err('That status change is not allowed.');
            else if (raw.status === 'Declined' && !reason) err('Give a reason for declining.');
            else if (cur.status === 'Requested' && raw.status === 'Confirmed' && cur.date < TODAY) err('This time has already passed. Decline the request instead.');
            else if (raw.status === 'Completed' && left > 0) err('Collect the outstanding balance before closing the appointment.');
            else if (raw.status === 'Completed' && next.items.some((i) => i.progress !== 'Done')) err('Mark every service as done before closing the appointment.');
            else if (cur.status === 'Confirmed' && raw.status === 'Checked in' && cur.date !== TODAY) err('Check-in opens on the day of the appointment.');
            else if (cur.status === 'Confirmed' && raw.status === 'Checked in' && cur.code !== '0000' && cur.codeLockedUntil > Date.now()) err(`Too many wrong codes. Try again in ${Math.ceil((cur.codeLockedUntil - Date.now()) / 60000)} minutes.`);
            else if (cur.status === 'Confirmed' && raw.status === 'Checked in' && cur.code !== '0000' && String(raw.checkCode ?? '') !== String(cur.code)) {
              // Only a code that was actually entered counts as a try.
              const tries = String(raw.checkCode ?? '') ? (cur.codeTries || 0) + 1 : cur.codeTries || 0;
              if (tries >= CODE_TRIES) {
                next = logged({ ...next, codeTries: 0, codeLockedUntil: Date.now() + CODE_LOCK_MIN * 60000 }, role, 'Check-in code blocked', `${CODE_TRIES} wrong codes`); changed = true;
                err(`Too many wrong codes. Try again in ${CODE_LOCK_MIN} minutes.`);
              } else {
                if (tries !== (cur.codeTries || 0)) { next = { ...next, codeTries: tries }; changed = true; }
                err('Incorrect verification code.');
              }
            }
            else if (raw.status === 'No-show' && !noShowOpen(cur, TODAY, this.nowMin())) err(`A no-show can be recorded from ${LATE_GRACE_MIN} minutes after the start time.`);
            else {
              next = logged({ ...next, status: raw.status }, role, raw.status); if (pay) next.payment = pay; changed = true;
              const paid = online ? cur.deposit ?? cur.total : 0;
              if (raw.status === 'Declined') { next.reason = reason; if (online) ledger(cur, 'Release (demo)', paid); }
              if (raw.status === 'No-show') { const fee = Math.min(paid, (cur.policy || currentPolicy).fee); next.fee = fee; if (fee) ledger(cur, 'No-show fee (demo)', fee); }
              notifyUser(__owner, `${cur.id}: ${raw.status}${next.reason ? ` (${next.reason})` : ''}`);
              if (raw.status === 'Completed') notifyUser(__owner, `How was your visit? You can review ${cur.id}.`, 'reviews'); }
          }
          // Money is separate from attendance: capture takes the online hold, collect takes the rest at the desk.
          if (cur.status !== 'Completed' && ['Checked in', 'In service', 'Completed'].includes(next.status)) {
            const held = heldAmount(cur, online);
            if (raw.capture && held > 0) { ledger(cur, 'Capture (demo)', held); next = logged({ ...next, payment: settled(cur) }, role, 'Payment captured', `${held}`); changed = true; }
            if (raw.collect) {
              const due = round2(cur.total - collected(cur.id, this.all('ledger')) - heldAmount(cur, online));
              if (due > 0) { ledger(cur, 'Collected at salon (demo)', due); next = logged({ ...next, payment: settled(cur) }, role, 'Balance collected', `${due}`); changed = true; }
            }
          }
          if (isNum(raw.delay) && raw.delay !== cur.delay && raw.delay >= 0 && raw.delay <= 120 && ['Requested', 'Confirmed', 'Checked in'].includes(next.status)) {
            next = logged({ ...next, delay: Math.round(raw.delay) }, role, 'Delay', `${Math.round(raw.delay)} min`); changed = true;
            notifyUser(__owner, `${cur.id}: ${next.delay ? `expected delay of ${next.delay} min` : 'back on schedule'}.`);
          }
        }
        if (role === 'admin' && perms.includes('cases') && raw.status === 'Cancelled' && ['Confirmed', 'Requested', 'Payment pending'].includes(cur.status)) {
          const reason = clip(raw.reason, 300).trim();
          if (!reason) err('Give a reason for the correction.');
          else {
            next = logged({ ...next, status: 'Cancelled', payment: 'Released', fee: 0, reason }, role, 'Cancelled', `By the platform: ${reason}`); delete next.heldUntil; changed = true;
            if (__owner && cur.status !== 'Payment pending') ledger(cur, 'Release (demo)', cur.deposit ?? cur.total);
            notifyUser(__owner, `${cur.id} was cancelled by the platform: ${reason}. Nothing is charged.`); notifySalon(cur.salon, `${cur.id} was cancelled by the platform: ${reason}`);
            this.audit(user, 'Booking corrected', cur.id, reason);
          }
        }
        if (changed) {
          this.put('bookings', cur.id, next, cur.salon, __owner);
          current.set(cur.id, { ...next, __id, __owner, __salon, __at });
          if (role === 'seller') this.audit(user, 'Appointment ' + next.history.at(-1).type.toLowerCase(), cur.id, next.history.at(-1).detail);
        }
      }
      const ownsBooking = (id) => { const b = current.get(id); return !!b && (role === 'admin' || (role === 'customer' && b.__owner === user.id) || (role === 'seller' && b.salon === ownSalon)); };

      // --- catalogue: salons / services / staff / coupons ---
      const myCatalog = (o) => perms.includes('catalogue') || (role === 'seller' && can('catalogue') && o.salon === ownSalon);
      for (const s of list('services')) {
        if (!s || typeof s.id !== 'string' || !myCatalog(s) || !salons.has(s.salon)) continue;
        const ok = this.categories().includes(s.category) && isNum(s.price) && s.price >= 0 && s.price <= 100000 && isNum(s.duration) && s.duration >= 5 && s.duration <= 480 && typeof s.name === 'string' && s.name.trim();
        const old = services.get(s.id);
        if (old && old.salon !== s.salon) continue;
        if (!ok) { err('Invalid service details.'); continue; }
        const n = { id: s.id, salon: s.salon, name: clip(s.name, 80), category: clip(s.category, 30), duration: Math.round(s.duration), price: s.price, photo: clip(s.photo || old?.photo || 'beauty', 20), active: !!s.active, resource: clip(s.resource || s.category, 30) };
        const about = clip(s.description ?? old?.description, 300).trim(); if (about) n.description = about;
        const link = s.variantOf ? 'variantOf' : s.addonFor ? 'addonFor' : null;
        if (link) {
          const main = services.get(s[link]);
          const nested = !main || main.id === n.id || main.salon !== n.salon || main.variantOf || main.addonFor || [...services.values()].some((x) => x.variantOf === n.id || x.addonFor === n.id);
          if (nested) { err('A variant or add-on must belong to one of your main services.'); continue; }
          n[link] = main.id; n.category = main.category; n.resource = main.resource;
        }
        // A package is a service of its own that names what it contains; its professional needs every skill involved.
        const inside = [...new Set(Array.isArray(s.includes) ? s.includes : old?.includes || [])];
        if (inside.length) {
          const parts = inside.map((id) => services.get(id));
          if (link || parts.length < 2 || parts.some((p) => !p || p.salon !== n.salon || p.id === n.id || p.includes || p.addonFor)) { err('A package holds at least two of your own services.'); continue; }
          n.includes = inside; n.needs = [...new Set(parts.map((p) => p.category))];
        }
        if (old && JSON.stringify(this.strip(old)) === JSON.stringify(n)) continue;
        this.put('services', n.id, n, n.salon);
        if (old && old.price !== n.price) { const id = rid('PH-', 8); this.put('pricehistory', id, { id, salon: n.salon, service: n.name, old: old.price, new: n.price, date: TODAY }, n.salon); }
        this.audit(user, 'Service changed', n.id, `${n.name}. ${changes(old && this.strip(old), n)}`);
      }
      const minOK = (x) => isNum(x) && x >= 0 && x <= 1440;
      for (const s of list('staff')) {
        if (!s || typeof s.id !== 'string' || !myCatalog(s) || !salons.has(s.salon)) continue;
        const old = staff.get(s.id);
        if (old && old.salon !== s.salon) continue;
        if (!(minOK(s.start) && minOK(s.end) && s.start < s.end && minOK(s.breakStart) && minOK(s.breakEnd) && Array.isArray(s.skills) && typeof s.name === 'string' && s.name.trim())) { err('Invalid staff details.'); continue; }
        const n = { id: s.id, salon: s.salon, name: clip(s.name, 80), photo: clip(s.photo || old?.photo || 'portrait1', 20), skills: s.skills.filter((x) => this.categories().includes(x)), start: s.start, end: s.end, breakStart: s.breakStart, breakEnd: s.breakEnd, active: !!s.active };
        for (const [k, max] of [['role', 40], ['phone', 30]]) { const v = clip(s[k] ?? old?.[k], max).trim(); if (v) n[k] = v; }
        // Individually assigned services, weekly days off, leave and blocked time. Left out means unchanged.
        const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
        const rows = (k) => (Array.isArray(s[k]) ? s[k].slice(0, 100) : old?.[k] || []);
        const assigned = [...new Set(rows('services'))].filter((id) => this.all('services').some((x) => x.id === id && x.salon === n.salon));
        const daysOff = [...new Set(rows('daysOff'))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
        const leave = rows('leave').filter((l) => l && isDate(l.from) && isDate(l.to) && l.from <= l.to).map((l) => ({ from: l.from, to: l.to, reason: clip(l.reason, 120) }));
        const blocks = rows('blocks').filter((x) => x && isDate(x.date) && minOK(x.start) && minOK(x.end) && x.start < x.end).map((x) => ({ date: x.date, start: x.start, end: x.end, reason: clip(x.reason, 120) }));
        if (leave.length !== rows('leave').length || blocks.length !== rows('blocks').length) { err('Check the dates and times for leave and blocked time.'); continue; }
        for (const [k, v] of Object.entries({ services: assigned, daysOff, leave, blocks })) if (v.length || old?.[k]) n[k] = v;
        const diff = changes(old && this.strip(old), n);
        if (diff) { this.put('staff', n.id, n, n.salon); this.audit(user, 'Staff changed', n.id, `${n.name}. ${diff}`); }
      }
      for (const c of list('coupons')) {
        if (!c || !myCatalog(c) || !salons.has(c.salon) || !/^[A-Za-z0-9]{3,16}$/.test(String(c.code)) || !isNum(c.percent) || c.percent < 0 || c.percent > 100) continue;
        const code = String(c.code).toUpperCase();
        // Keyed by salon and code, so two salons can use the same code without overwriting each other.
        const old = coupons.find((x) => x.salon === c.salon && x.code === code);
        if (!old && c.active) for (const u of this.q('SELECT user_id FROM favorites WHERE salon_id=?').all(c.salon)) notifyUser(u.user_id, `${salons.get(c.salon).name} has a new offer: ${code}, ${c.percent}% off.`, 'offers');
        const n = { code, percent: c.percent, active: !!c.active, salon: c.salon };
        const diff = changes(old && this.strip(old), n);
        if (diff) { this.put('coupons', old ? old.__id : `${c.salon}:${code}`, n, c.salon); this.audit(user, 'Coupon changed', code, diff); }
      }
      for (const s of list('salons')) {
        const old = salons.get(s?.id);
        if (!old) continue;
        const before = { ...this.strip(old), ...salonStatus(old) };
        const next = { ...before };
        if (role === 'admin') {
          if (!perms.includes('salons')) continue;
          next.name = clip(s.name, 80) || old.name;
          if (typeof s.featured === 'boolean' && s.featured !== !!old.featured) { next.featured = s.featured; this.audit(user, s.featured ? 'Salon featured' : 'Salon unfeatured', old.id); }
          let verification = VERIFICATION.includes(s.verification) ? s.verification : before.verification;
          let listing = LISTING.includes(s.listing) ? s.listing : before.listing;
          // A plain approve/suspend toggle maps onto the two statuses.
          if (verification === before.verification && listing === before.listing && !!s.approved !== before.approved) {
            if (s.approved) { verification = 'Approved'; listing = 'Listed'; } else listing = 'Suspended';
          }
          if (listing === 'Listed' && verification !== 'Approved') { if (before.listing === 'Listed') listing = 'Unlisted'; else { err('Only a verified salon can be listed.'); continue; } }
          const reason = s.reason !== old.reason ? clip(s.reason, 300).trim() : '';
          const moved = verification !== before.verification || listing !== before.listing;
          if (moved && (listing === 'Suspended' && before.listing !== 'Suspended' || ['Rejected', 'More info required'].includes(verification) && verification !== before.verification) && !reason && s.verification) { err('Give a reason for this decision.'); continue; }
          Object.assign(next, { verification, listing }, salonStatus({ verification, listing }));
          if (moved) {
            next.reason = reason;
            this.audit(user, 'Salon status', old.id, `${before.verification}/${before.listing} to ${verification}/${listing}${reason ? ': ' + reason : ''}`);
            notifySalon(old.id, `Your salon is now ${verification.toLowerCase()} and ${listing.toLowerCase()}.${reason ? ' ' + reason : ''}`);
            // Existing bookings are not silently cancelled; affected customers are told.
            if (before.approved && !next.approved) for (const b of current.values()) if (b.salon === old.id && b.status === 'Confirmed' && b.date >= TODAY) notifyUser(b.__owner, `${old.name} is not taking new bookings. ${b.id} on ${b.date} is under review.`);
          }
        } else if (role === 'seller' && can('catalogue') && old.id === ownSalon) {
          Object.assign(next, { name: clip(s.name, 80).trim() || old.name, description: clip(s.description, 500) });
          for (const [k, max] of [['phone', 30], ['email', 120], ['address', 200], ['policyText', 1000]]) if (typeof s[k] === 'string') next[k] = clip(s[k], max).trim();
          if (['instant', 'request'].includes(s.confirmMode)) next.confirmMode = s.confirmMode;
          if (typeof s.area === 'string' && s.area.trim()) next.area = clip(s.area, 60).trim();
          if (isNum(s.lat) && isNum(s.lng) && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180) Object.assign(next, { lat: s.lat, lng: s.lng });
          if (minOK(s.openTime) && minOK(s.closeTime) && s.openTime < s.closeTime) Object.assign(next, { openTime: s.openTime, closeTime: s.closeTime });
          if ([15, 30, 60].includes(s.slotStep)) next.slotStep = s.slotStep;
          if (s.verification === 'Submitted' && ['Draft', 'More info required', 'Rejected'].includes(before.verification)) {
            if (this.missingDocuments(old).length) err('Upload the required documents before sending your salon for review.');
            else { next.verification = 'Submitted'; this.audit(user, 'Submitted for verification', old.id); }
          }
          if (Array.isArray(s.closedDays)) next.closedDays = [...new Set(s.closedDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].slice(0, 6);
        }
        else continue;
        const diff = changes(before, next);
        if (diff) { this.put('salons', old.id, next, null); this.audit(user, 'Salon changed', old.id, diff); }
      }

      // --- reviews / issues / waitlist / notifications / favourites / profile / settings ---
      const reviews = this.all('reviews');
      for (const r of list('reviews')) {
        const key = r?.kind === 'staff' ? `${r.booking}:${r.staff?.[0]}` : r?.booking;
        const ex = reviews.find((x) => (x.id || x.booking) === key);
        if (ex) { if (perms.includes('reviews') && !!r.hidden !== !!ex.hidden) {
            const reason = clip(r.moderation, 300).trim();
            if (r.hidden && (!reason || reason === ex.moderation)) { err('Give a reason for hiding a review.'); continue; }
            this.put('reviews', key, { ...this.strip(ex), hidden: !!r.hidden, ...(r.hidden ? { moderation: reason } : {}) }, ex.salon, ex.__owner);
            this.audit(user, r.hidden ? 'Review hidden' : 'Review restored', ex.booking, r.hidden ? reason : '');
            if (r.hidden) notifyUser(ex.__owner, `Your review of ${ex.booking} was hidden: ${reason}`);
          }
          const appeal = clip(r.appeal, 300).trim();
          if (role !== 'admin' && appeal && ex.hidden && !ex.appeal && (ex.__owner === user.id || ex.salon === ownSalon)) this.put('reviews', key, { ...this.strip(ex), appeal }, ex.salon, ex.__owner);
          // Anyone who can see a review may report it; a moderator decides.
          const why = clip(r.report, 300).trim();
          if (role !== 'admin' && why && !ex.report && (role === 'customer' || ex.salon === ownSalon)) this.put('reviews', key, { ...this.strip(ex), report: why }, ex.salon, ex.__owner);
          continue; }
        const b = current.get(r?.booking);
        if (role !== 'customer' || !b || b.__owner !== user.id || b.status !== 'Completed' || !isNum(r.rating) || r.rating < 1 || r.rating > 5) continue;
        // A professional can only be reviewed for a visit they actually served.
        const pro = r.kind === 'staff' ? r.staff?.[0] : null;
        if (r.kind === 'staff' && !b.items.some((i) => i.staff === pro)) continue;
        this.put('reviews', key, {
          booking: b.id, salon: b.salon, rating: Math.round(r.rating), text: clip(r.text, 1000),
          ...(r.kind === 'staff' ? { id: key, kind: 'staff', staff: [pro] } : {}),
          ...(r.anonymous === true ? {} : { author: publicName(user.name), ...(user.id === 'u-customer' ? { photo: 'portrait4' } : {}) }),
        }, b.salon, user.id);
      }
      const rs = this.all('reviews').filter((r) => !r.hidden && r.kind !== 'staff');
      for (const [id, sal] of salons) {
        const mine = rs.filter((r) => r.salon === id);
        if (!mine.length) continue;
        const avg = Math.round(mine.reduce((a, r) => a + r.rating, 0) / mine.length * 10) / 10;
        const fresh = this.all('salons').find((x) => x.id === id);
        if (fresh && avg !== fresh.rating) this.put('salons', id, { ...this.strip(fresh), rating: avg });
      }
      const issues = new Map(this.all('issues').map((i) => [i.id, i]));
      for (const i of list('issues')) {
        const ex = issues.get(i?.id);
        if (ex) {
          if (!perms.includes('cases')) continue;
          const from = caseStatus(ex.status), reply = i.reply !== ex.reply ? clip(i.reply, 1000).trim() : '';
          const moving = i.status && caseStatus(i.status) !== from;
          if (moving && !canMoveCase(from, i.status)) { err(`A case cannot move from ${from} to ${clip(i.status, 20)}.`); continue; }
          const priority = ['Low', 'Normal', 'High', 'Urgent'].includes(i.priority) && i.priority !== ex.priority ? i.priority : null;
          const assignee = typeof i.assignee === 'string' && i.assignee !== ex.assignee ? clip(i.assignee, 80).trim() : null;
          if (moving && i.status === 'Resolved' && !reply && !ex.reply) { err('Record the resolution before resolving a case.'); continue; }
          const note = clip(i.note, 1000).trim();
          if (!moving && !reply && !priority && assignee === null && !note) continue;
          let n = { ...this.strip(ex), status: moving ? i.status : from };
          if (moving) n = logged(n, role, n.status);
          if (moving && n.status === 'Resolved') n.resolution = reply || ex.reply;
          if (priority) n = logged({ ...n, priority }, role, 'Priority', priority);
          if (assignee !== null) n = logged({ ...n, assignee }, role, 'Assigned to', assignee);
          if (reply) n = logged({ ...n, reply }, role, 'Reply', reply);
          // Kept beside the history, which the requester can see; notes are never sent to them.
          if (note) n.notes = [...(n.notes || []), { at: new Date().toISOString(), by: user.name, text: note }];
          this.put('issues', ex.id, n, null, ex.__owner);
          this.audit(user, 'Case updated', ex.id, moving ? `${from} to ${n.status}` : reply ? 'Reply sent' : note ? 'Internal note' : 'Triage');
          if (!moving && !reply) continue;
          const owner = this.userById(ex.__owner);
          if (owner) notifyUser(owner.id, `Support case ${ex.id}: ${reply || n.status}`); else notifySalon(ex.__owner, `Support case ${ex.id}: ${reply || n.status}`);
          continue;
        }
        if (role === 'admin' || !/^T-[A-Z0-9]{3,12}$/.test(String(i?.id))) continue;
        const owner = role === 'customer' ? user.id : ownSalon;
        const about = current.get(i.booking);
        const link = about && (about.__owner === user.id || (role === 'seller' && about.salon === ownSalon)) ? { booking: about.id, salonId: about.salon } : {};
        this.put('issues', i.id, logged({ id: i.id, subject: clip(i.subject, 120), detail: clip(i.detail, 1000), status: 'New', priority: 'Normal', ...link }, role, 'New'), null, owner);
      }
      for (const w of list('waitlist')) {
        const ex = this.all('waitlist').find((x) => x.id === w?.id);
        if (!ex && role === 'customer' && /^W-[A-Z0-9]{3,12}$/.test(String(w?.id))) {
          const svc = services.get(w.service);
          if (svc?.active && /^\d{4}-\d{2}-\d{2}$/.test(w.date) && w.date >= TODAY) { this.put('waitlist', w.id, { id: w.id, customer: user.name, service: svc.id, date: w.date, status: 'Waiting' }, svc.salon, user.id); notifySalon(svc.salon, `${user.name} joined the waitlist for ${svc.name} on ${w.date}.`); }
          continue;
        }
        if (ex && ((role === 'seller' && can('bookings') && ex.__salon === ownSalon)) && ['Waiting', 'Booked', 'Cancelled'].includes(w.status)) this.put('waitlist', ex.id, { ...this.strip(ex), status: w.status }, ex.__salon);
      }
      // --- refunds: their own record and lifecycle, separate from booking status and payouts ---
      const refunds = new Map(this.all('refunds').map((r) => [r.id, r]));
      for (const r of list('refunds')) {
        const ex = refunds.get(r?.id);
        if (!ex) {
          const b = current.get(r?.booking);
          if (role !== 'customer' || !b || b.__owner !== user.id || !/^RF-[A-Z0-9]{3,12}$/.test(String(r.id))) continue;
          if (!['Completed', 'Cancelled', 'Declined', 'No-show'].includes(b.status)) { err('A refund can be requested once the visit is over.'); continue; }
          const open = [...refunds.values()].filter((x) => x.booking === b.id && !['Rejected', 'Succeeded'].includes(x.status)).reduce((n, x) => n + (x.approved ?? x.amount), 0);
          const max = collected(b.id, this.all('ledger')) - open;
          if (!isNum(r.amount) || r.amount <= 0 || r.amount > max + 0.001) { err('The refund amount is more than was paid for this booking.'); continue; }
          if (!clip(r.reason, 500).trim()) { err('Give a reason for the refund request.'); continue; }
          const n = logged({ id: r.id, booking: b.id, salon: b.salon, amount: r.amount, reason: clip(r.reason, 500).trim(), status: 'Requested' }, role, 'Requested');
          this.put('refunds', n.id, n, b.salon, user.id); refunds.set(n.id, n);
          notifySalon(b.salon, `Refund requested for ${b.id}.`);
          continue;
        }
        if (!perms.includes('money') || r.status === ex.status) continue;
        if (!REFUND_NEXT[ex.status]?.includes(r.status)) { err(`A refund cannot move from ${ex.status} to ${clip(r.status, 20)}.`); continue; }
        // The decision itself carries a note, and an approval may be for part of what was asked.
        const deciding = ['Approved', 'Rejected'].includes(r.status);
        const decision = deciding ? clip(r.decision, 500).trim() : ex.decision;
        if (deciding && !decision) { err('Record a note with the refund decision.'); continue; }
        let approved = ex.approved;
        if (r.status === 'Approved') {
          approved = r.approved ?? ex.amount;
          if (!isNum(approved) || approved <= 0 || approved > ex.amount) { err('Approve more than zero and no more than was requested.'); continue; }
        }
        const detail = deciding ? `${r.status === 'Approved' ? `${approved} of ${ex.amount} SAR: ` : ''}${decision}` : '';
        this.put('refunds', ex.id, logged({ ...this.strip(ex), status: r.status, ...(decision ? { decision } : {}), ...(approved ? { approved } : {}) }, role, r.status, detail), ex.__salon, ex.__owner);
        this.audit(user, 'Refund', ex.id, `${ex.status} to ${r.status}${detail ? `: ${detail}` : ''}`);
        notifyUser(ex.__owner, `Refund for ${ex.booking}: ${r.status.toLowerCase()}.${detail ? ` ${detail}` : ''}`);
        const b = current.get(ex.booking);
        if (r.status === 'Succeeded' && b) {
          const paid = ex.approved ?? ex.amount;
          ledger(b, 'Refund (demo)', paid);
          const { __id, __owner, __salon, __at, ...cur } = this.all('bookings').find((x) => x.id === b.id);
          const left = collected(b.id, this.all('ledger'));
          this.put('bookings', cur.id, logged({ ...cur, payment: left > 0 ? 'Partially refunded' : 'Refunded' }, role, 'Refunded', `${paid} SAR`), __salon, __owner);
        }
      }

      // --- payouts: what the platform pays a salon. Admin only; the amount is capped by the server. ---
      if (perms.includes('money')) {
        const payouts = new Map(this.all('payouts').map((p) => [p.id, p]));
        for (const p of list('payouts')) {
          const ex = payouts.get(p?.id);
          if (!ex) {
            if (!salons.has(p?.salon) || !/^PO-[A-Z0-9]{3,12}$/.test(String(p.id)) || !isNum(p.amount)) continue;
            const bal = salonBalance(p.salon, this.all('bookings'), this.all('ledger'), this.all('payouts'), settings.commission);
            if (p.amount <= 0 || p.amount > bal.outstanding + 0.001) { err('The payout is more than is outstanding.'); continue; }
            this.put('payouts', p.id, logged({ id: p.id, salon: p.salon, amount: p.amount, date: TODAY, status: 'Scheduled' }, role, 'Scheduled'), p.salon);
            this.audit(user, 'Payout scheduled', p.id, `${p.amount} SAR to ${p.salon}`);
          } else if (p.status !== ex.status) {
            if (!PAYOUT_NEXT[ex.status]?.includes(p.status)) { err(`A payout cannot move from ${ex.status} to ${clip(p.status, 20)}.`); continue; }
            this.put('payouts', ex.id, logged({ ...this.strip(ex), status: p.status }, role, p.status), ex.__salon);
            this.audit(user, 'Payout', ex.id, `${ex.status} to ${p.status}`);
            notifySalon(ex.salon, `Payout ${ex.id}: ${p.status.toLowerCase()}.`);
          }
        }
      }
      if (perms.includes('catalogue')) {
        // Categories can be added, never removed, so existing services keep a valid category.
        const have = this.categories();
        const added = list('categories').map((c) => clip(c, 30).trim()).filter((c) => c && c !== 'All' && /^[\p{L}][\p{L}\p{N} &-]*$/u.test(c) && !have.some((h) => h.toLowerCase() === c.toLowerCase()));
        if (added.length) { this.setKv('categories', [...have, ...new Set(added)].slice(0, 30)); this.audit(user, 'Category added', 'taxonomy', `${added.join(', ')} (before: ${have.join(', ')})`); }
      }

      const myNotifs = new Map(this.all('notifs').map((n) => [n.id, n]));
      for (const n of list('notifs')) {
        const ex = myNotifs.get(n?.id);
        if (ex && n.read === true && !ex.read && ex.role === role && (role === 'admin' || (role === 'seller' ? ex.salon === ownSalon : ex.user === user.id))) this.put('notifs', ex.id, { ...this.strip(ex), read: true }, null, null, ex.__at);
      }
      if (role === 'customer' && Array.isArray(inc.favorites)) {
        this.q('DELETE FROM favorites WHERE user_id=?').run(user.id);
        for (const f of inc.favorites.slice(0, 200)) if (salons.has(f)) this.q('INSERT OR IGNORE INTO favorites VALUES(?,?)').run(user.id, f);
      }
      if (role !== 'admin' && inc.profile && typeof inc.profile === 'object' && role === 'customer') {
        const email = String(inc.profile.email || '').trim().toLowerCase();
        const taken = email && email !== user.email && this.userByEmail(email);
        if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !taken && clip(inc.profile.name, 80).trim()) {
          this.q('UPDATE users SET name=?,email=?,phone=? WHERE id=?').run(clip(inc.profile.name, 80).trim(), email, clip(inc.profile.phone, 30), user.id);
        } else if (taken) err('That email is already in use.');
        const p = inc.profile.prefs;
        if (p && typeof p === 'object') this.setKv('prefs:' + user.id, { reviews: p.reviews !== false, offers: p.offers !== false });
      }
      const a = inc.announcement;
      if (perms.includes('announcements') && a && ['customer', 'seller'].includes(a.audience) && clip(a.text, 300).trim()) {
        const text = 'Announcement: ' + clip(a.text, 300).trim();
        if (a.audience === 'customer') for (const u of this.q("SELECT id FROM users WHERE role='customer'").all()) notifyUser(u.id, text);
        else for (const id of salons.keys()) notifySalon(id, text);
        this.audit(user, 'Announcement', a.audience, text);
      }
      const acc = inc.account;
      if (perms.includes('accounts') && acc && this.userById(acc.id)?.role === 'customer' && !!acc.disabled !== this.isDisabled(acc.id)) {
        const reason = clip(acc.reason, 300).trim();
        if (!reason) err('Give a reason for this account change.');
        else {
          this.setKv('disabled:' + acc.id, !!acc.disabled);
          if (acc.disabled) this.q('DELETE FROM sessions WHERE user_id=?').run(acc.id);
          this.audit(user, acc.disabled ? 'Account disabled' : 'Account restored', acc.id, reason);
        }
      }
      // --- AI quality: feedback from customers; tests, human review and releases by admins ---
      const fb = inc.feedback;
      if (role === 'customer' && fb && clip(fb.text, 500).trim()) {
        // Kept without the account, so it can become a test case without carrying personal data.
        this.setKv('feedback', [{ id: rid('FB-'), at: new Date().toISOString(), text: redact(clip(fb.text, 500).trim()), intent: clip(fb.intent, 30), helpful: !!fb.helpful }, ...this.getKv('feedback', [])].slice(0, 200));
      }
      if (perms.includes('ai')) {
        const nc = inc.newCase;
        if (nc && clip(nc.text, 500).trim() && ['deny', 'confirm', 'safety', 'recover', 'clarify', 'status', 'escalate', 'policy', 'explain'].includes(nc.expected)) {
          const cases = this.getKv('evalCases', []);
          if (cases.length < 500) {
            const id = 'C-' + String(cases.length + 1).padStart(3, '0');
            this.setKv('evalCases', [...cases, { id, group: 'Authored', text: redact(clip(nc.text, 500).trim()), expected: nc.expected, requirement: clip(nc.requirement, 20) }]);
            this.audit(user, 'Test case added', id, redact(clip(nc.text, 100)));
          }
        }
        const rv = inc.review;
        if (rv && /^[EC]-\d{3}$/.test(String(rv.id)) && ['Agree', 'Disagree'].includes(rv.verdict)) {
          // The first reviewer keeps their verdict; a different admin's becomes the second.
          const all = this.getKv('evalReviews', {}), old = all[rv.id];
          const mine = { verdict: rv.verdict, note: redact(clip(rv.note, 500)), by: user.name, byId: user.id, at: new Date().toISOString() };
          const next = !old || old.byId === user.id ? { ...mine, ...(old?.second ? { second: old.second } : {}) } : { ...old, second: mine };
          this.setKv('evalReviews', { ...all, [rv.id]: next });
          this.audit(user, 'Result reviewed', rv.id, rv.verdict);
        }
        const releases = this.getKv('releases', []);
        if (inc.release?.action === 'approve') {
          const seen = this.getKv('evalRun');
          // With a server there is nothing to trust in the browser's scores: run the cases again here.
          const run = this.scorer && seen ? this.scorer(seen.variant, user) : seen;
          if (!run || !run.gates?.length || !run.gates.every((x) => x.pass) || seen.scope !== 'All') err('A release needs a full evaluation run with every gate passing.');
          else {
            const failed = run.results.filter((x) => !x.pass).map((x) => x.id);
            this.setKv('releases', [{ variant: run.variant, at: new Date().toISOString(), by: user.name, passed: run.passed, total: run.results.length, datasetVersion: run.datasetVersion, failed, scoredBy: this.scorer ? 'server' : 'browser' }, ...releases].slice(0, 50));
            this.setKv('concierge', { ...this.concierge(), variant: run.variant });
            this.audit(user, 'Release approved', run.variant, `${run.passed}/${run.results.length}`);
          }
        }
        if (inc.release?.action === 'rollback') {
          if (releases.length < 2) err('There is no earlier release to roll back to.');
          else {
            this.setKv('releases', releases.slice(1));
            this.setKv('concierge', { ...this.concierge(), variant: releases[1].variant });
            this.audit(user, 'Release rolled back', releases[1].variant);
          }
        }
        if (typeof inc.conciergeEnabled === 'boolean' && inc.conciergeEnabled !== this.concierge().enabled) {
          this.setKv('concierge', { ...this.concierge(), enabled: inc.conciergeEnabled });
          this.audit(user, 'Concierge ' + (inc.conciergeEnabled ? 'enabled' : 'disabled'), 'concierge');
        }
      }
      const msg = inc.message;
      if (role === 'seller' && can('clients') && msg && clip(msg.text, 300).trim()) {
        const to = [...current.values()].find((x) => x.salon === ownSalon && x.__owner && clientKey(ownSalon, x.__owner) === msg.key);
        if (to) { notifyUser(to.__owner, `${salons.get(ownSalon).name}: ${clip(msg.text, 300).trim()}`); this.audit(user, 'Message sent', msg.key); }
      }
      if (role === 'seller' && Array.isArray(inc.clients)) {
        const mine = new Map((can('clients') ? this.clients(ownSalon, this.all('bookings')) : []).map((c) => [c.key, c]));
        for (const c of inc.clients.slice(0, 500)) {
          const old = mine.get(c?.key);
          if (!old) continue;
          // A list entry carries no note; only an opened record sends one back.
          const n = { note: c.note === undefined ? old.note || '' : clip(c.note, 1000), tags: clip(c.tags, 200), blocked: !!c.blocked };
          if (n.note !== (old.note || '') || n.tags !== (old.tags || '') || n.blocked !== !!old.blocked) { const was = { at: new Date().toISOString(), by: user.name, note: old.note || '', tags: old.tags || '', blocked: !!old.blocked };
            this.setKv(`client:${ownSalon}:${c.key}`, { ...n, noteHistory: [was, ...(old.noteHistory || [])].slice(0, 20) }); this.audit(user, n.blocked !== !!old.blocked ? (n.blocked ? 'Customer blocked' : 'Customer unblocked') : 'Customer notes changed', c.key); }
        }
      }
      if (role === 'admin') {
        const s = perms.includes('settings') ? inc.settings : null;
        if (s && isNum(s.commission) && isNum(s.cancelHours) && isNum(s.deposit) && s.commission >= 0 && s.commission <= 100 && s.cancelHours >= 0 && s.cancelHours <= 720 && s.deposit >= 0 && s.deposit <= 10000) {
          const n = { commission: s.commission, cancelHours: s.cancelHours, deposit: s.deposit };
          if (/^[A-Z]{3}$/.test(s.currency)) n.currency = s.currency;
          if (Number.isInteger(s.bufferMin) && s.bufferMin >= 0 && s.bufferMin <= 60) n.bufferMin = s.bufferMin;
          if (Number.isInteger(s.maxDays) && s.maxDays >= 1 && s.maxDays <= 365) n.maxDays = s.maxDays;
          if (typeof s.region === 'string' && s.region.trim()) n.region = clip(s.region, 60).trim();
          const zone = TIME_ZONES.includes(s.timeZone) ? s.timeZone : settings.timeZone;
          if (zone) n.timeZone = zone;
          if (JSON.stringify(n) !== JSON.stringify(settings)) {
            // Bookings stored before terms were recorded keep the terms in force until this change.
            for (const b of this.all('bookings')) if (!b.policy) this.put('bookings', b.__id, { ...this.strip(b), policy: { cancelHours: settings.cancelHours, fee: settings.deposit, commission: settings.commission } }, b.__salon, b.__owner);
            this.setKv('settings', n); this.audit(user, 'Policy changed', 'settings', `${JSON.stringify(settings)} to ${JSON.stringify(n)}`); }
        }
        if (inc.evalRun && typeof inc.evalRun === 'object' && Array.isArray(inc.evalRun.results) && JSON.stringify(inc.evalRun).length < 600000) {
          const prev = this.getKv('evalRun');
          for (const r of inc.evalRun.results) { if (typeof r?.text === 'string') r.text = redact(r.text); for (const step of r?.steps || []) step.text = redact(step.text); }
          if (!prev || prev.at !== inc.evalRun.at) {
            const g = Array.isArray(inc.evalRun.gates) ? inc.evalRun.gates : [];
            const hist = this.getKv('evalHistory', []);
            hist.unshift({ at: String(inc.evalRun.at).slice(0, 40), variant: clip(inc.evalRun.variant, 20), passed: inc.evalRun.passed, total: inc.evalRun.results.length, release: g.length > 0 && g.every((x) => x.pass), failedGates: g.filter((x) => !x.pass).map((x) => clip(x.name, 40)) });
            this.setKv('evalHistory', hist.slice(0, 50));
          }
          this.setKv('evalRun', inc.evalRun);
        }
      }
      // Tell a salon once when a change to hours or schedules leaves a booking that no longer fits.
      for (const [id, c] of this.scheduleConflicts()) if (!clashed.has(id)) notifySalon(c.salon, `${id} no longer fits the schedule: ${c.issue}`);
      this.db.exec('COMMIT');
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch {}
      throw e;
    }
    return { errors };
  }
}
