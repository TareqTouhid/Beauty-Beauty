// Browser stand-ins for the few Node APIs that lib/store.js uses. Demo only: nothing here protects anything.
const process = { env: { BB_DEMO_PASSWORD: 'demo' } };
const bytesToHex = (a) => Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
function randomBytes(n) {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return {
    toString: (enc) => (enc === 'base64url' ? btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : bytesToHex(a)),
    readUInt16BE: () => (a[0] << 8) | a[1],
  };
}
// SHA-256, synchronous (Web Crypto is async, and the store is not).
function sha256(text) {
  const primes = [], frac = (x) => ((x - Math.floor(x)) * 2 ** 32) >>> 0;
  for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
  const K = primes.map((p) => frac(Math.cbrt(p))), H = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)));
  const data = new TextEncoder().encode(text), len = ((data.length + 72) >> 6) << 6;
  const buf = new Uint8Array(len), view = new DataView(buf.buffer);
  buf.set(data); buf[data.length] = 0x80; view.setUint32(len - 4, data.length * 8);
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < len; off += 64) {
    const w = new Uint32Array(64);
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = view.getUint32(off + i * 4);
      else w[i] = w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10));
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) >>> 0; });
  }
  return H.map((v) => v.toString(16).padStart(8, '0')).join('');
}
const createHash = () => { let s = ''; const h = { update: (t) => { s += t; return h; }, digest: () => sha256(s) }; return h; };
// There is no sign-in in the static demo, so password hashes are placeholders.
const scryptSync = () => randomBytes(8);
const timingSafeEqual = () => false;
const mkdirSync = () => {};
const dirname = (p) => p;

// The store's SQL, answered from plain objects. Each statement is matched exactly, so a new query fails the build.
const emptyTables = () => ({ users: {}, sessions: {}, records: {}, favorites: {}, kv: {} });
const userRows = (t) => Object.values(t.users);
const SQL = {
  'SELECT COUNT(*) c FROM users': (t) => [{ c: userRows(t).length }],
  'INSERT INTO users(id,email,name,role,salon,pw,created) VALUES(?,?,?,?,?,?,?)': (t, id, email, name, role, salon, pw, created) => { t.users[id] = { id, email, name, phone: '', role, salon, pw: '', created }; },
  'INSERT INTO users(id,email,name,role,pw,salon,created) VALUES(?,?,?,?,?,?,?)': (t, id, email, name, role, pw, salon, created) => { t.users[id] = { id, email, name, phone: '', role, salon, pw: '', created }; },
  'INSERT INTO users(id,email,name,role,pw,created) VALUES(?,?,?,?,?,?)': (t, id, email, name, role, pw, created) => { t.users[id] = { id, email, name, phone: '', role, salon: null, pw: '', created }; },
  'INSERT INTO records(coll,id,salon,owner,at,data) VALUES(?,?,?,?,?,?) ON CONFLICT(coll,id) DO UPDATE SET salon=excluded.salon,owner=excluded.owner,data=excluded.data': (t, coll, id, salon, owner, at, data) => {
    const rows = (t.records[coll] ||= {});
    rows[id] = { salon, owner, at: rows[id]?.at ?? at, data };
  },
  'SELECT id,salon,owner,at,data FROM records WHERE coll=? ORDER BY at DESC, id': (t, coll) => Object.entries(t.records[coll] || {})
    .map(([id, r]) => ({ id, ...r })).sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  'SELECT v FROM kv WHERE k=?': (t, k) => (Object.hasOwn(t.kv, k) ? [{ v: t.kv[k] }] : []),
  'INSERT INTO kv VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v': (t, k, v) => { t.kv[k] = v; },
  "SELECT id,name,email,created FROM users WHERE role='customer'": (t) => userRows(t).filter((u) => u.role === 'customer'),
  "SELECT id,salon FROM users WHERE role='seller'": (t) => userRows(t).filter((u) => u.role === 'seller'),
  "SELECT id FROM users WHERE role='customer'": (t) => userRows(t).filter((u) => u.role === 'customer'),
  "SELECT id,name,email,phone FROM users WHERE role='customer'": (t) => userRows(t).filter((u) => u.role === 'customer'),
  'SELECT email, phone FROM users WHERE id=?': (t, id) => (t.users[id] ? [t.users[id]] : []),
  'SELECT * FROM users WHERE email=?': (t, email) => userRows(t).filter((u) => u.email === email),
  'SELECT * FROM users WHERE id=?': (t, id) => (Object.hasOwn(t.users, id) ? [t.users[id]] : []),
  'UPDATE users SET name=?,email=?,phone=? WHERE id=?': (t, name, email, phone, id) => { Object.assign(t.users[id], { name, email, phone }); },
  'INSERT INTO sessions VALUES(?,?,?)': (t, token, user_id, expires) => { t.sessions[token] = { token, user_id, expires }; },
  'SELECT * FROM sessions WHERE token=?': (t, token) => (Object.hasOwn(t.sessions, token) ? [t.sessions[token]] : []),
  'DELETE FROM sessions WHERE token=?': (t, token) => { delete t.sessions[token]; },
  'DELETE FROM sessions WHERE user_id=?': (t, id) => { for (const s of Object.values(t.sessions)) if (s.user_id === id) delete t.sessions[s.token]; },
  'SELECT salon_id FROM favorites WHERE user_id=?': (t, id) => (t.favorites[id] || []).map((salon_id) => ({ salon_id })),
  'SELECT user_id FROM favorites WHERE salon_id=?': (t, salon) => Object.keys(t.favorites).filter((u) => t.favorites[u].includes(salon)).map((user_id) => ({ user_id })),
  'DELETE FROM favorites WHERE user_id=?': (t, id) => { delete t.favorites[id]; },
  'INSERT OR IGNORE INTO favorites VALUES(?,?)': (t, user, salon) => { const f = (t.favorites[user] ||= []); if (!f.includes(salon)) f.push(salon); },
};
let TABLES = emptyTables();
class DatabaseSync {
  constructor() { this.t = TABLES; this.dirty = false; this.saved = null; }
  exec(sql) {
    if (sql.startsWith('BEGIN')) this.saved = JSON.stringify(this.t);
    else if (sql === 'COMMIT') this.saved = null;
    else if (sql === 'ROLLBACK' && this.saved) { Object.assign(this.t, JSON.parse(this.saved)); this.saved = null; }
  }
  prepare(sql) {
    const run = SQL[sql];
    if (!run) throw new Error('The demo database does not know this query: ' + sql);
    const call = (args) => {
      if (/^(INSERT|UPDATE|DELETE)/.test(sql)) this.dirty = true;
      return run(this.t, ...args.map((a) => a ?? null)) || [];
    };
    return { run: (...a) => { call(a); }, get: (...a) => call(a)[0], all: (...a) => call(a) };
  }
}
