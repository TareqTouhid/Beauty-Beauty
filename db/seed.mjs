// Deterministic demo data for Beauty Beauty (Postgres). Same inputs always give the same rows.
//
// Usage:  DATABASE_URL=postgres://... node db/seed.mjs [--reset]
//         (or `cd app && npm run seed`)   needs `psql` on PATH; no npm dependencies.
//
// - Refuses to touch a database that already has users unless you pass --reset (which empties every table first).
// - Dates are relative to today (override with SEED_TODAY=YYYY-MM-DD): bookings span the 90 days before and 30 days after.
// - No passwords are stored in the repo. One random password is generated per run (or set BB_DEMO_PASSWORD),
//   hashed with scrypt, applied to all demo accounts and printed once at the end.
import { spawnSync } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';

const url = process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL'); process.exit(1); }
const reset = process.argv.includes('--reset');
const psql = (args, input) => {
  const r = spawnSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-qtA', ...args], { input, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) { console.error(r.stderr || r.stdout); process.exit(1); }
  return r.stdout.trim();
};

// ---------- deterministic helpers ----------
let state = 0x5eed1234;
const rnd = () => { // mulberry32
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const weighted = (items, weights) => { let r = rnd() * weights.reduce((s, w) => s + w, 0); for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; } return items.at(-1); };
const pad = (n, w = 2) => String(n).padStart(w, '0');
const lit = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return `ARRAY[${v.map(lit).join(',')}]::text[]`;
  if (typeof v === 'object') return `${lit(JSON.stringify(v))}::jsonb`;
  return `'${String(v).replace(/'/g, "''")}'`;
};
const insert = (table, cols, rows) => rows.length
  ? `INSERT INTO ${table}(${cols.join(',')}) VALUES\n${rows.map((r) => `(${cols.map((c) => (r[c] && r[c].raw) ? r[c].raw : lit(r[c])).join(',')})`).join(',\n')};\n`
  : '';
const raw = (sql) => ({ raw: sql });

const todayStr = process.env.SEED_TODAY || new Date().toISOString().slice(0, 10);
const day0 = Date.parse(`${todayStr}T00:00:00Z`);
const dateOf = (offset) => new Date(day0 + offset * 864e5).toISOString().slice(0, 10);

// ---------- reference data ----------
const SALONS = [
  ['The Violet Room', 'Riyadh', 'Al Olaya', 'salon', 1.15, 'A considered space for hair, skin and nails. Slow beauty, exceptional craft.'],
  ['Maison Bloom', 'Riyadh', 'Al Malqa', 'studio', 1.1, 'Independent stylists and a thoughtful ritual for every guest.'],
  ['Studio Nude', 'Riyadh', 'Al Nakheel', 'beauty', 1.0, 'Quiet luxury, soft textures and skilled hands.'],
  ['Saffron & Sage', 'Riyadh', 'Hittin', 'salon', 1.05, 'Warm, botanical treatments with a focus on healthy hair and skin.'],
  ['Lumière Beauty', 'Riyadh', 'Al Yasmin', 'beauty', 0.95, 'New salon awaiting verification.'],
  ['Pearl & Petal', 'Jeddah', 'Al Rawdah', 'studio', 1.1, 'Seaside calm in the heart of Jeddah: bridal, color and nails.'],
  ['Atelier Noor', 'Jeddah', 'Al Shati', 'salon', 1.2, 'A boutique atelier for transformative color and styling.'],
  ['The Glow Lab', 'Jeddah', 'Al Zahra', 'beauty', 1.0, 'Clinical-grade skin treatments in a relaxed setting.'],
  ['Rose Quartz Spa', 'Jeddah', 'Al Hamra', 'studio', 1.05, 'Massage, hammam rituals and glowing facials.'],
  ['Dune Beauty House', 'Khobar', 'Al Aqrabiyah', 'salon', 1.0, 'Modern salon with the best blowouts on the Eastern coast.'],
  ['Mirage Studio', 'Khobar', 'Al Rakah', 'beauty', 0.95, 'Makeup artistry and everyday beauty, done properly.'],
  ['Amber Lounge', 'Khobar', 'Al Thuqbah', 'studio', 1.05, 'Nails, lashes and a quiet lounge to unwind in.'],
];
const PENDING_SALON = 4; // index of the one salon still awaiting approval

// [name, category, base duration (min), base price (SAR)]
const CATALOG = [
  ['Hair styling', 'Hair', 45, 120], ['Cut & finish', 'Hair', 60, 160], ['Blow dry', 'Hair', 40, 90],
  ['Full color', 'Hair', 120, 380], ['Balayage', 'Hair', 180, 650], ['Keratin treatment', 'Hair', 150, 700],
  ['Bridal hair', 'Hair', 90, 450], ['Deep conditioning', 'Hair', 40, 110],
  ['Classic manicure', 'Nails', 40, 70], ['Gel manicure', 'Nails', 55, 110], ['Classic pedicure', 'Nails', 50, 90],
  ['Gel pedicure', 'Nails', 65, 130], ['Nail art', 'Nails', 45, 140],
  ['Signature facial', 'Skin', 60, 260], ['Hydrating facial', 'Skin', 50, 210], ['Deep cleanse', 'Skin', 55, 230],
  ['Hydrafacial', 'Skin', 60, 340], ['Brow shaping', 'Skin', 25, 60], ['Lash lift', 'Skin', 60, 240],
  ['Full makeup', 'Makeup', 60, 280], ['Bridal makeup', 'Makeup', 120, 750], ['Evening glam', 'Makeup', 75, 340],
  ['Makeup lesson', 'Makeup', 90, 300],
  ['Swedish massage', 'Wellness', 60, 300], ['Hot stone massage', 'Wellness', 75, 380], ['Moroccan bath', 'Wellness', 70, 330],
  ['Body scrub', 'Wellness', 45, 220], ['Aromatherapy ritual', 'Wellness', 90, 420],
];
const CATEGORY_PHOTO = { Hair: 'hair', Nails: 'nails', Skin: 'facial', Makeup: 'makeup', Wellness: 'spa' };
const CATEGORIES = Object.keys(CATEGORY_PHOTO);

const STAFF_FIRST = ['Layla', 'Noura', 'Reem', 'Sara', 'Dana', 'Hessa', 'Maha', 'Lina', 'Amal', 'Rana', 'Jood', 'Ghada', 'Salma', 'Yasmin', 'Abeer', 'Lama', 'Najla', 'Hind', 'Bushra', 'Dalal', 'Ruba', 'Tala', 'Sondos', 'Nada', 'Mona', 'Hala', 'Afnan', 'Rahaf', 'Shahd', 'Wejdan', 'Maram', 'Joury', 'Lujain', 'Razan', 'Sahar', 'Manal', 'Eman', 'Areej', 'Basma', 'Fatimah'];
const STAFF_LAST = ['Hassan', 'Ali', 'Khalid', 'Nasser', 'Saleh', 'Omar', 'Ahmed', 'Mansour', 'Yousef', 'Ibrahim', 'Farouk', 'Zahrani', 'Qahtani', 'Harbi', 'Ghamdi'];
const CUST_FIRST = ['Mariam', 'Nadia', 'Aisha', 'Fatima', 'Huda', 'Layan', 'Sarah', 'Reem', 'Noor', 'Dina', 'Lamees', 'Hanan', 'Wafa', 'Ola', 'Shaima', 'Zainab', 'Jana', 'Mashael', 'Alanoud', 'Futoon', 'Sumaya', 'Nouf', 'Haifa', 'Ghadeer', 'Rawan', 'Ebtisam', 'Khawla', 'Latifa', 'Munira', 'Tahani'];
const INITIALS = 'ABDFGHJKMNQRSTWYZ'.split('');
const PAY_METHODS = ['mada', 'Visa', 'Mastercard', 'Apple Pay', 'STC Pay'];

const REVIEW_TEXT = {
  5: ['Absolutely loved it. Friendly team and spotless space.', 'Best appointment I have had in months. Booked my next one already.', 'Exceptional service, on time, and the result is exactly what I wanted.', 'Beautiful salon and incredibly skilled staff. Highly recommend.', 'Worth every riyal. Felt completely looked after.'],
  4: ['Really good experience overall. Slight wait but worth it.', 'Great result and lovely staff. Would book again.', 'Very happy with the service, the space is lovely.', 'Skilled hands and a calm atmosphere. Parking was tricky.'],
  3: ['Decent service but it ran late and I was not told.', 'Result was fine, though not quite what I asked for.', 'Good staff, average experience for the price.'],
  2: ['Waited well past my appointment time and felt rushed.', 'Not what I expected from the photos.'],
  1: ['Disappointing visit. The booking was mixed up when I arrived.'],
};
const ISSUES = [
  ['Refund clarification', 'Customer asked about refund timing.', 'Open'], ['Salon did not honour the booking', 'Arrived on time but no staff available.', 'Open'],
  ['Wrong price charged', 'Charged 20 SAR more than the listed price.', 'Resolved'], ['Cannot change appointment time', 'The reschedule button does nothing.', 'Open'],
  ['Deposit charged twice', 'Two captures for one booking on my card.', 'Resolved'], ['Review removed by mistake', 'My review disappeared after the visit.', 'Open'],
  ['Salon photos are outdated', 'The interior no longer matches the listing.', 'Resolved'], ['Coupon not applied', 'GLOW10 did not reduce the total.', 'Open'],
];

// ---------- build entities ----------
const sid = (i) => `s${pad(i + 1)}`;
const salons = SALONS.map(([name, city, area, photo, tier, description], i) => ({ id: sid(i), name, city, area, photo, tier, description, approved: i !== PENDING_SALON }));

// services: ~80 across salons; every salon offers at least one service in each of the categories it staffs
const services = [];
salons.forEach((s, i) => {
  const count = i < 8 ? 7 : 6;
  const byCat = Object.fromEntries(CATEGORIES.map((c) => [c, CATALOG.filter((x) => x[1] === c)]));
  const chosen = [];
  const cats = shuffle(CATEGORIES);
  for (let k = 0; k < count; k++) {
    const pool = byCat[cats[k % cats.length]].filter((x) => !chosen.includes(x));
    chosen.push(pick(pool.length ? pool : CATALOG.filter((x) => !chosen.includes(x))));
  }
  chosen.forEach(([name, category, duration, price], k) => {
    const dur = Math.max(15, Math.round((duration + pick([-5, 0, 0, 5, 10])) / 5) * 5);
    const p = Math.round((price * s.tier * (0.95 + rnd() * 0.15)) / 5) * 5;
    services.push({ id: `${s.id}-v${pad(k + 1)}`, salon_id: s.id, name, category, duration: dur, price: p, photo: CATEGORY_PHOTO[category], resource: category, active: !(i !== PENDING_SALON && k === count - 1 && chance(0.12)) });
  });
});

// staff: 40 across salons; skills cover every category the salon sells
const staff = [];
const usedNames = new Set();
salons.forEach((s, i) => {
  const n = i < 4 ? 4 : 3;
  const cats = [...new Set(services.filter((v) => v.salon_id === s.id).map((v) => v.category))];
  const skillSets = Array.from({ length: n }, () => []);
  cats.forEach((c, k) => skillSets[k % n].push(c));
  skillSets.forEach((set) => { if (chance(0.4)) { const extra = pick(CATEGORIES); if (!set.includes(extra)) set.push(extra); } if (!set.length) set.push(pick(cats)); });
  for (let k = 0; k < n; k++) {
    let name;
    do { name = `${pick(STAFF_FIRST)} ${pick(STAFF_LAST)}`; } while (usedNames.has(name));
    usedNames.add(name);
    const late = chance(0.35);
    const start = late ? 600 : 540, end = late ? 1200 : 1080;
    const brk = pick([780, 810, 840]);
    staff.push({ id: `${s.id}-t${k + 1}`, salon_id: s.id, name, photo: `portrait${(staff.length % 6) + 1}`, skills: skillSets[k], shift_start: start, shift_end: end, break_start: brk, break_end: brk + 30, active: !(i === 1 && k === 2) });
  }
});

// users: 1 admin, one seller per salon, 60 customers
const pw = process.env.BB_DEMO_PASSWORD || randomBytes(9).toString('base64url');
const salt = randomBytes(16);
const pwHash = `scrypt$${salt.toString('hex')}$${scryptSync(pw, salt, 64).toString('hex')}`;
const users = [{ id: 'u-admin', email: 'admin@demo.beautybeauty.test', name: 'Platform Admin', phone: '', pw: pwHash, role: 'admin', salon_id: null }];
salons.forEach((s) => users.push({ id: `u-${s.id}`, email: `${s.id}@demo.beautybeauty.test`, name: s.name, phone: `+9665${int(10000000, 99999999)}`, pw: pwHash, role: 'seller', salon_id: s.id }));
const customers = [];
const custNames = new Set();
for (let i = 1; i <= 60; i++) {
  let name;
  do { name = `${pick(CUST_FIRST)} ${pick(INITIALS)}.`; } while (custNames.has(name));
  custNames.add(name);
  const u = { id: `u-c${pad(i)}`, email: `customer${pad(i)}@demo.beautybeauty.test`, name, phone: `+9665${int(10000000, 99999999)}`, pw: pwHash, role: 'customer', salon_id: null };
  customers.push(u); users.push(u);
}

// bookings: 400 over [-90, +30] days, never overlapping a staff member
const SLOT = 15;
const busy = new Map(); // `${staff}|${date}` -> [[start,end]]
const isFree = (st, date, a, b) => !(busy.get(`${st}|${date}`) || []).some(([x, y]) => a < y && b > x);
const take = (st, date, a, b) => { const k = `${st}|${date}`; busy.set(k, [...(busy.get(k) || []), [a, b]]); };
const liveSalons = salons.filter((s) => s.approved);
const salonWeight = liveSalons.map((s, i) => 1 + ((i * 7) % 5) * 0.5);
const bookings = [], items = [], ledger = [];
let txn = 1000;
const now = Date.now();
let attempts = 0, seq = 1000;
while (bookings.length < 400 && attempts++ < 20000) {
  const salon = weighted(liveSalons, salonWeight);
  const sv = services.filter((v) => v.salon_id === salon.id && v.active);
  const sf = staff.filter((t) => t.salon_id === salon.id && t.active);
  const offset = int(-90, 30);
  const date = dateOf(offset);
  const first = pick(sv);
  const chosen = [first];
  if (chance(0.25)) { const second = pick(sv.filter((v) => v !== first)); if (second) chosen.push(second); }
  const plan = [];
  let cursor = null;
  let ok = true;
  for (const [idx, svc] of chosen.entries()) {
    const able = sf.filter((t) => t.skills.includes(svc.resource));
    if (!able.length) { ok = false; break; }
    const t = pick(able);
    let start;
    if (idx === 0) {
      const lo = Math.ceil(t.shift_start / SLOT), hi = Math.floor((t.shift_end - svc.duration) / SLOT);
      start = int(lo, hi) * SLOT;
    } else start = cursor;
    const end = start + svc.duration;
    const clashBreak = t.break_start != null && start < t.break_end && end > t.break_start;
    if (clashBreak || end > t.shift_end || start < t.shift_start || !isFree(t.id, date, start, end)) { ok = false; break; }
    plan.push({ svc, t, start, end });
    cursor = end;
  }
  if (!ok) continue;
  // Cross-item staff overlap inside one booking cannot happen: items are sequential.
  plan.forEach((p) => take(p.t.id, date, p.start, p.end));
  const isToday = offset === 0;
  let status;
  if (offset < 0) status = weighted(['Completed', 'Cancelled', 'No-show'], [86, 9, 5]);
  else if (isToday) status = weighted(['In service', 'Confirmed', 'Completed', 'Payment pending', 'Cancelled'], [3, 4, 3, 1, 1]);
  else status = weighted(['Confirmed', 'Payment pending', 'Cancelled'], [84, 8, 8]);
  if (isToday && status === 'Completed' && plan[0].start > 12 * 60) status = 'Confirmed';
  const cust = pick(customers);
  const sub = plan.reduce((s, p) => s + p.svc.price, 0);
  const discount = chance(0.1) ? Math.round(sub * 0.1) : 0;
  const total = sub - discount;
  const deposit = Math.round(total * 0.2);
  const id = `BB-${++seq}`;
  const created = new Date(Math.min(now, day0 + (offset - int(1, 12)) * 864e5 + int(8, 22) * 36e5)).toISOString();
  const confirmed = status !== 'Payment pending';
  const live = !['Cancelled', 'No-show', 'Completed'].includes(status);
  bookings.push({
    id, salon_id: salon.id, customer_id: cust.id, customer: cust.name, date, start_min: plan[0].start, end_min: plan.at(-1).end, total, deposit,
    status, payment: confirmed ? pick(PAY_METHODS) : '', checkin_code: live ? String(int(100000, 999999)) : null, delay_min: status === 'Completed' && chance(0.12) ? pick([5, 10, 15, 20]) : 0,
    held_until: status === 'Payment pending' ? raw(`now() + interval '${int(4, 14)} minutes'`) : null,
    extra: discount ? { coupon: 'GLOW10', discount } : {}, created_at: created,
  });
  plan.forEach((p) => items.push({ booking_id: id, service_id: p.svc.id, staff_id: p.t.id, name: p.svc.name, resource: p.svc.resource, price: p.svc.price, date, start_min: p.start, end_min: p.end, live }));
  const at = (type, amount) => ledger.push({ id: `TX-${++txn}`, booking_id: id, salon_id: salon.id, type, amount, date, created_at: created });
  if (status === 'Completed') { at('Capture', deposit); at('Capture', total - deposit); }
  else if (status === 'Confirmed' || status === 'In service') at('Capture', deposit);
  else if (status === 'Cancelled') { at('Capture', deposit); at('Refund', -deposit); }
  else if (status === 'No-show') at('Capture', deposit);
}
if (bookings.length < 400) { console.error(`Only placed ${bookings.length} bookings`); process.exit(1); }
bookings.sort((a, b) => (a.date + pad(a.start_min, 4)).localeCompare(b.date + pad(b.start_min, 4)));

// reviews: 250 across completed bookings
const completed = shuffle(bookings.filter((b) => b.status === 'Completed')).slice(0, 250);
const reviews = completed.map((b, i) => {
  const rating = weighted([5, 4, 3, 2, 1], [52, 30, 10, 5, 3]);
  return { booking_id: b.id, salon_id: b.salon_id, user_id: b.customer_id, rating, text: pick(REVIEW_TEXT[rating]), hidden: i % 83 === 0, created_at: new Date(Date.parse(`${b.date}T00:00:00Z`) + int(18, 90) * 36e5).toISOString() };
});

// coupons, favorites, notifications, issues, waitlist, settings, eval runs
const coupons = [];
salons.filter((s) => s.approved).forEach((s, i) => { coupons.push({ salon_id: s.id, code: 'GLOW10', percent: 10, active: true }); if (i % 3 === 0) coupons.push({ salon_id: s.id, code: 'WELCOME15', percent: 15, active: i % 2 === 0 }); });
const favorites = [];
customers.forEach((c) => shuffle(liveSalons).slice(0, int(0, 3)).forEach((s) => favorites.push({ user_id: c.id, salon_id: s.id })));
const notifications = [];
bookings.filter((b) => b.date >= todayStr && b.status === 'Confirmed').slice(0, 25).forEach((b) => {
  notifications.push({ role: 'customer', user_id: b.customer_id, salon_id: null, text: `Your appointment on ${b.date} is confirmed.`, read: chance(0.4), created_at: b.created_at });
  notifications.push({ role: 'seller', user_id: `u-${b.salon_id}`, salon_id: b.salon_id, text: `New booking ${b.id} for ${b.date}.`, read: chance(0.5), created_at: b.created_at });
});
notifications.push({ role: 'admin', user_id: 'u-admin', salon_id: null, text: `${salons[PENDING_SALON].name} is waiting for approval.`, read: false, created_at: new Date(now).toISOString() });
const issues = ISSUES.map(([subject, detail, status], i) => ({ id: `T-${201 + i}`, user_id: customers[i * 7 % customers.length].id, subject, detail, status, created_at: new Date(now - (i + 1) * 3 * 864e5).toISOString() }));
const waitlist = Array.from({ length: 10 }, (_, i) => {
  const s = liveSalons[i % liveSalons.length];
  return { id: `W${i + 1}`, salon_id: s.id, service_id: pick(services.filter((v) => v.salon_id === s.id)).id, customer: customers[(i * 5) % customers.length].name, date: dateOf(int(1, 14)), status: weighted(['Waiting', 'Booked', 'Cancelled'], [7, 2, 1]) };
});
const evalRuns = Array.from({ length: 6 }, (_, i) => ({ variant: i % 2 ? 'baseline' : 'candidate', passed: i !== 3, summary: { cases: 24, passed: i !== 3 ? 24 : 21, regressions: i !== 3 ? 0 : 3 }, created_at: new Date(now - (6 - i) * 864e5).toISOString() }));

// ---------- write ----------
const businessRows = salons.map((s) => ({ id: `biz-${s.id}`, name: s.name }));
const memberships = salons.map((s) => ({ business_id: `biz-${s.id}`, user_id: `u-${s.id}`, role: 'owner' }));
const salonRows = salons.map((s) => ({ business_id: `biz-${s.id}`, id: s.id, name: s.name, city: s.city, area: s.area, description: s.description, photo: s.photo, rating: 0, approved: s.approved }));
let sql = `TRUNCATE users, sessions, salons, services, staff, bookings, booking_items, ledger, reviews, coupons, favorites, notifications, issues, waitlist, settings, eval_runs, businesses, memberships RESTART IDENTITY CASCADE;\n`;
sql += insert('businesses', ['id', 'name'], businessRows);
sql += insert('salons', ['id', 'business_id', 'name', 'city', 'area', 'description', 'photo', 'rating', 'approved'], salonRows);
sql += insert('users', ['id', 'email', 'name', 'phone', 'pw', 'role', 'salon_id'], users);
sql += insert('memberships', ['business_id', 'user_id', 'role'], memberships);
sql += insert('services', ['id', 'salon_id', 'name', 'category', 'duration', 'price', 'photo', 'resource', 'active'], services);
sql += insert('staff', ['id', 'salon_id', 'name', 'photo', 'skills', 'shift_start', 'shift_end', 'break_start', 'break_end', 'active'], staff);
sql += insert('bookings', ['id', 'salon_id', 'customer_id', 'customer', 'date', 'start_min', 'end_min', 'total', 'deposit', 'status', 'payment', 'checkin_code', 'delay_min', 'held_until', 'extra', 'created_at'], bookings);
sql += insert('booking_items', ['booking_id', 'service_id', 'staff_id', 'name', 'resource', 'price', 'date', 'start_min', 'end_min', 'live'], items);
sql += insert('ledger', ['id', 'booking_id', 'salon_id', 'type', 'amount', 'date', 'created_at'], ledger);
sql += insert('reviews', ['booking_id', 'salon_id', 'user_id', 'rating', 'text', 'hidden', 'created_at'], reviews);
sql += insert('coupons', ['salon_id', 'code', 'percent', 'active'], coupons);
sql += insert('favorites', ['user_id', 'salon_id'], favorites);
sql += insert('notifications', ['role', 'user_id', 'salon_id', 'text', 'read', 'created_at'], notifications);
sql += insert('issues', ['id', 'user_id', 'subject', 'detail', 'status', 'created_at'], issues);
sql += insert('waitlist', ['id', 'salon_id', 'service_id', 'customer', 'date', 'status'], waitlist);
sql += insert('settings', ['key', 'value'], [{ key: 'commission', value: raw("'12'::jsonb") }, { key: 'cancelHours', value: raw("'24'::jsonb") }, { key: 'deposit', value: raw("'20'::jsonb") }]);
sql += insert('eval_runs', ['variant', 'passed', 'summary', 'created_at'], evalRuns);
// Salon rating = average of visible reviews, one decimal.
sql += `UPDATE salons s SET rating = COALESCE((SELECT round(avg(r.rating)::numeric, 1) FROM reviews r WHERE r.salon_id = s.id AND NOT r.hidden), 0);\n`;

const existing = Number(psql(['-c', "SELECT CASE WHEN to_regclass('public.users') IS NULL THEN -1 ELSE (SELECT count(*) FROM users) END"]));
if (existing < 0) { console.error('Tables are missing. Run `node db/migrate.mjs` first.'); process.exit(1); }
if (existing > 0 && !reset) { console.error(`Database already has ${existing} users. Re-run with --reset to wipe it and reseed.`); process.exit(1); }
psql(['--single-transaction'], sql);

const counts = psql(['-F', ' ', '-c', "SELECT 'salons', count(*) FROM salons UNION ALL SELECT 'services', count(*) FROM services UNION ALL SELECT 'staff', count(*) FROM staff UNION ALL SELECT 'customers', count(*) FROM users WHERE role='customer' UNION ALL SELECT 'bookings', count(*) FROM bookings UNION ALL SELECT 'reviews', count(*) FROM reviews"]);
console.log(`Seeded (today = ${todayStr}):\n${counts}`);
console.log(`\nDemo logins (password shown once, not stored anywhere):\n  admin   admin@demo.beautybeauty.test\n  seller  s01@demo.beautybeauty.test (… s12)\n  customer customer01@demo.beautybeauty.test (… customer60)\n  password ${pw}`);
