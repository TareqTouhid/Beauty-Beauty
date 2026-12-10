/* Beauty Beauty — browser-only "backend" for the GitHub Pages demo.
   A port of the Node server's store + booking rules (lib/store.js, lib/booking.js) that runs in the page.
   - Data lives in localStorage (shared by the three app frames and the simulator, which are same-origin).
   - fetch('/api/...') is intercepted and answered here; EventSource('/api/events') becomes a BroadcastChannel.
   - No server, no accounts, no real payments. Everything is simulated demo data. */
(function () {
  'use strict';
  var SEED = {"salons":[{"id":"s1","name":"The Violet Room","area":"Al Olaya","distance":"1.2 km","photo":"salon","rating":4.9,"approved":true,"description":"A considered space for hair, skin and nails. Slow beauty, exceptional craft."},{"id":"s2","name":"Maison Bloom","area":"Al Malqa","distance":"3.8 km","photo":"studio","rating":4.8,"approved":true,"description":"Independent stylists and a thoughtful ritual for every guest."},{"id":"s3","name":"Studio Nude","area":"Al Nakheel","distance":"5.1 km","photo":"beauty","rating":4.7,"approved":true,"description":"Quiet luxury, soft textures and skilled hands."},{"id":"s4","name":"Lumière Beauty","area":"Al Yasmin","distance":"6.2 km","photo":"salon","rating":0,"approved":false,"description":"New salon awaiting verification."}],"services":[{"id":"h1-s1","salon":"s1","name":"Hair styling","category":"Hair","duration":45,"price":120,"photo":"hair","active":true,"resource":"Hair"},{"id":"h1-s2","salon":"s2","name":"Hair styling","category":"Hair","duration":45,"price":130,"photo":"hair","active":true,"resource":"Hair"},{"id":"h1-s3","salon":"s3","name":"Hair styling","category":"Hair","duration":45,"price":140,"photo":"hair","active":true,"resource":"Hair"},{"id":"h2-s1","salon":"s1","name":"Cut & finish","category":"Hair","duration":60,"price":160,"photo":"hair","active":true,"resource":"Hair"},{"id":"h2-s2","salon":"s2","name":"Cut & finish","category":"Hair","duration":60,"price":170,"photo":"hair","active":true,"resource":"Hair"},{"id":"h2-s3","salon":"s3","name":"Cut & finish","category":"Hair","duration":60,"price":180,"photo":"hair","active":true,"resource":"Hair"},{"id":"n1-s1","salon":"s1","name":"Signature manicure","category":"Nails","duration":30,"price":80,"photo":"nails","active":true,"resource":"Nails"},{"id":"n1-s2","salon":"s2","name":"Signature manicure","category":"Nails","duration":30,"price":90,"photo":"nails","active":true,"resource":"Nails"},{"id":"n1-s3","salon":"s3","name":"Signature manicure","category":"Nails","duration":30,"price":100,"photo":"nails","active":true,"resource":"Nails"},{"id":"n2-s1","salon":"s1","name":"Gel manicure","category":"Nails","duration":45,"price":110,"photo":"nails","active":true,"resource":"Nails"},{"id":"n2-s2","salon":"s2","name":"Gel manicure","category":"Nails","duration":45,"price":120,"photo":"nails","active":true,"resource":"Nails"},{"id":"n2-s3","salon":"s3","name":"Gel manicure","category":"Nails","duration":45,"price":130,"photo":"nails","active":true,"resource":"Nails"},{"id":"f1-s1","salon":"s1","name":"Hydrating facial","category":"Skin","duration":60,"price":180,"photo":"facial","active":true,"resource":"Skin"},{"id":"f1-s2","salon":"s2","name":"Hydrating facial","category":"Skin","duration":60,"price":190,"photo":"facial","active":true,"resource":"Skin"},{"id":"f1-s3","salon":"s3","name":"Hydrating facial","category":"Skin","duration":60,"price":200,"photo":"facial","active":true,"resource":"Skin"},{"id":"m1-s1","salon":"s1","name":"Soft glam makeup","category":"Makeup","duration":60,"price":220,"photo":"makeup","active":true,"resource":"Makeup"},{"id":"m1-s2","salon":"s2","name":"Soft glam makeup","category":"Makeup","duration":60,"price":230,"photo":"makeup","active":true,"resource":"Makeup"},{"id":"m1-s3","salon":"s3","name":"Soft glam makeup","category":"Makeup","duration":60,"price":240,"photo":"makeup","active":true,"resource":"Makeup"},{"id":"s1a-s1","salon":"s1","name":"Relaxing massage","category":"Wellness","duration":60,"price":190,"photo":"spa","active":true,"resource":"Wellness"},{"id":"s1a-s2","salon":"s2","name":"Relaxing massage","category":"Wellness","duration":60,"price":200,"photo":"spa","active":true,"resource":"Wellness"},{"id":"s1a-s3","salon":"s3","name":"Relaxing massage","category":"Wellness","duration":60,"price":210,"photo":"spa","active":true,"resource":"Wellness"}],"staff":[{"id":"s1a","salon":"s1","name":"Layla Hassan","photo":"portrait1","skills":["Hair","Makeup"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true},{"id":"s1b","salon":"s1","name":"Noura Ali","photo":"portrait2","skills":["Nails","Skin"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true},{"id":"s1c","salon":"s1","name":"Reem Khalid","photo":"portrait3","skills":["Hair","Skin","Wellness","Nails"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true},{"id":"s2a","salon":"s2","name":"Maya Noor","photo":"portrait1","skills":["Hair","Makeup"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true},{"id":"s2b","salon":"s2","name":"Amina Rose","photo":"portrait2","skills":["Nails","Skin"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true},{"id":"s2c","salon":"s2","name":"Jana Adel","photo":"portrait3","skills":["Hair","Skin","Wellness","Nails"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true},{"id":"s3a","salon":"s3","name":"Sara Amal","photo":"portrait1","skills":["Hair","Makeup"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true},{"id":"s3b","salon":"s3","name":"Hana Noor","photo":"portrait2","skills":["Nails","Skin"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true},{"id":"s3c","salon":"s3","name":"Leen Omar","photo":"portrait3","skills":["Hair","Skin","Wellness","Nails"],"start":540,"end":1080,"breakStart":780,"breakEnd":810,"active":true}],"bookings":[{"id":"BB-1001","salon":"s1","customer":"Mariam A.","owner":"demo","date":"2027-01-24","start":540,"end":585,"items":[{"service":"h1-s1","name":"Hair styling","staff":"s1a","start":540,"end":585,"price":120,"resource":"Hair"}],"total":120,"status":"Confirmed","payment":"Authorized","code":"4821","delay":0},{"id":"BB-1002","salon":"s1","customer":"Dina M.","owner":"other","date":"2027-01-24","start":585,"end":615,"items":[{"service":"n1-s1","name":"Signature manicure","staff":"s1b","start":585,"end":615,"price":80,"resource":"Nails"}],"total":80,"status":"In service","payment":"Captured","code":"6138","delay":15},{"id":"BB-1003","salon":"s1","customer":"Hana S.","owner":"other","date":"2027-01-24","start":630,"end":690,"items":[{"service":"f1-s1","name":"Hydrating facial","staff":"s1c","start":630,"end":690,"price":180,"resource":"Skin"}],"total":180,"status":"Confirmed","payment":"Authorized","code":"2519","delay":0},{"id":"BB-0992","salon":"s1","customer":"Mariam A.","owner":"demo","date":"2027-01-22","start":660,"end":690,"items":[{"service":"n1-s1","name":"Signature manicure","staff":"s1b","start":660,"end":690,"price":80,"resource":"Nails"}],"total":80,"status":"Completed","payment":"Captured","code":"3419","delay":0}],"favorites":["s2"],"coupons":[{"code":"GLOW10","percent":10,"active":true,"salon":"s1"}],"issues":[{"id":"T-201","owner":"other","subject":"Refund clarification","detail":"Customer asked about refund timing.","status":"Open"}],"reviews":[],"notifs":[{"role":"customer","text":"Your appointment is confirmed. See you at The Violet Room!","read":false}],"ledger":[{"id":"TX-1002","booking":"BB-1002","type":"Capture","amount":80,"date":"2027-01-24"},{"id":"TX-0992","booking":"BB-0992","type":"Capture","amount":80,"date":"2027-01-22"}],"seller":"s1","evalRun":null,"settings":{"commission":12,"cancelHours":24,"deposit":20},"waitlist":[{"id":"W1","customer":"Nadia R.","service":"n1-s1","date":"2027-01-24","status":"Waiting"}]};
  var TODAY = '2027-01-24', HOLD_MS = 15 * 60 * 1000, KEY = 'bb.demo.db.v1';
  var USERS = { customer: 'u-customer', customer2: 'u-customer2', seller: 'u-seller', admin: 'u-admin' };

  // ---------- helpers ----------
  var rnd = function (n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return x.toString(16).padStart(2, '0'); }).join(''); };
  var rid = function (p, n) { return p + rnd(8).slice(0, n || 6).toUpperCase(); };
  var clip = function (s, n) { return String(s == null ? '' : s).slice(0, n); };
  var isNum = function (x) { return typeof x === 'number' && isFinite(x); };

  // ---------- booking rules (port of lib/booking.js) ----------
  var isLive = function (b) { return ['Cancelled', 'No-show', 'Completed'].indexOf(b.status) < 0; };
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var SELLER_TRANSITIONS = { 'Confirmed': { 'Checked in': 'Captured', 'No-show': 'Released' }, 'Checked in': { 'In service': null }, 'In service': { 'Completed': null } };
  function validateBooking(b, ctx) {
    var today = ctx.today, services = ctx.services, staff = ctx.staff, salons = ctx.salons, bookings = ctx.bookings, coupons = ctx.coupons, existing = ctx.existing;
    var salon = salons.get(b.salon);
    if (!salon || !salon.approved) return 'This salon is not accepting bookings.';
    if (typeof b.date !== 'string' || !DATE_RE.test(b.date)) return 'Invalid date.';
    if (b.date < today) return 'This date is in the past.';
    if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 8) return 'Choose between 1 and 8 services.';
    var prev = null, sum = 0;
    for (var idx = 0; idx < b.items.length; idx++) {
      var it = b.items[idx], svc = services.get(it.service);
      if (!svc || !svc.active || svc.salon !== b.salon) return 'A selected service is unavailable.';
      var st = staff.get(it.staff);
      if (!st || !st.active || st.salon !== b.salon) return 'The selected professional is unavailable.';
      if (st.skills.indexOf(svc.category) < 0) return 'The professional does not offer this service.';
      if (!isNum(it.start) || !isNum(it.end)) return 'Invalid appointment time.';
      if (it.end - it.start !== svc.duration) return 'Service duration mismatch.';
      if (it.start < st.start || it.end > st.end) return "Outside the professional's working hours.";
      if (it.start < st.breakEnd && it.end > st.breakStart) return 'The professional is on a break at this time.';
      if (it.resource !== svc.resource) return 'Resource mismatch.';
      if (prev && it.start < prev.end) return 'Services overlap.';
      var expected = existing ? (existing.items[idx] && existing.items[idx].price != null ? existing.items[idx].price : svc.price) : svc.price;
      if (it.price !== expected) return 'Price mismatch.';
      sum += it.price; prev = it;
    }
    if (b.start !== b.items[0].start || b.end !== b.items[b.items.length - 1].end) return 'Booking times do not match its services.';
    if (existing) { if (b.total !== existing.total) return 'Total cannot change when rescheduling.'; }
    else {
      var best = Math.max.apply(null, [0].concat(coupons.filter(function (c) { return c.active && c.salon === b.salon; }).map(function (c) { return c.percent; })));
      var min = Math.round(sum * (1 - best / 100) * 100) / 100 - 0.01;
      if (!isNum(b.total) || b.total < min || b.total > sum + 0.01) return 'Total does not match the selected services.';
    }
    for (var o of bookings) {
      if (o.id === b.id || o.salon !== b.salon || o.date !== b.date || !isLive(o)) continue;
      for (var oi of o.items) {
        var oEnd = oi.end + (o.delay || 0);
        for (var it2 of b.items) if (it2.start < oEnd && it2.end > oi.start && (it2.staff === oi.staff || it2.resource === oi.resource)) return 'This time is no longer available.';
      }
    }
    return null;
  }

  // ---------- the store (port of lib/store.js, over a plain object instead of SQLite) ----------
  function Store(db) { this.db = db; this.dirty = false; }
  var P = Store.prototype;
  P.tick = function () { var t = Math.max(Date.now(), (this.db.lastAt || 0) + 1); this.db.lastAt = t; return t; };
  P.put = function (coll, id, data, salon, owner, at) {
    salon = salon == null ? null : salon; owner = owner == null ? null : owner; this.dirty = true;
    var c = this.db.records[coll] || (this.db.records[coll] = {}); id = String(id);
    if (c[id]) { c[id].salon = salon; c[id].owner = owner; c[id].data = data; }
    else c[id] = { salon: salon, owner: owner, at: at || this.tick(), data: data };
  };
  P.all = function (coll) {
    var c = this.db.records[coll] || {};
    return Object.keys(c).map(function (id) { var r = c[id]; return { id: id, r: r }; })
      .sort(function (a, b) { return b.r.at - a.r.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); })
      .map(function (x) { return Object.assign({}, x.r.data, { __owner: x.r.owner, __salon: x.r.salon, __at: x.r.at }); });
  };
  P.getKv = function (k, d) { return k in this.db.kv ? this.db.kv[k] : (d === undefined ? null : d); };
  P.setKv = function (k, v) { this.db.kv[k] = v; this.dirty = true; };
  P.strip = function (o) { var r = Object.assign({}, o); delete r.__owner; delete r.__salon; delete r.__at; return r; };
  P.userByEmail = function (e) { e = String(e).trim().toLowerCase(); return Object.values(this.db.users).find(function (u) { return u.email === e; }) || null; };
  P.userForRole = function (as) { return this.db.users[USERS[as] || USERS.customer]; };

  P.seed = function () {
    var self = this, now = new Date().toISOString();
    var mk = function (id, email, name, role, salon) { self.db.users[id] = { id: id, email: email, name: name, phone: '', role: role, salon: salon || null, created: now }; };
    mk('u-customer', 'customer@beautybeauty.test', 'Mariam A.', 'customer', null);
    mk('u-seller', 'salon@beautybeauty.test', 'The Violet Room', 'seller', 's1');
    mk('u-admin', 'admin@beautybeauty.test', 'Platform Admin', 'admin', null);
    mk('u-customer2', 'customer2@beautybeauty.test', 'Second Customer', 'customer', null);
    var put = function (coll, o, salon, owner) { self.put(coll, o.id != null ? o.id : o.code, o, salon, owner); };
    SEED.salons.forEach(function (o) { put('salons', o); });
    SEED.services.forEach(function (o) { put('services', o, o.salon); });
    SEED.staff.forEach(function (o) { put('staff', o, o.salon); });
    SEED.bookings.forEach(function (o) { o = Object.assign({}, o); var owner = o.owner === 'demo' ? 'u-customer' : null; delete o.owner; put('bookings', o, o.salon, owner); });
    SEED.coupons.forEach(function (o) { self.put('coupons', o.code, o, o.salon); });
    SEED.issues.forEach(function (o) { var d = Object.assign({}, o); delete d.owner; put('issues', d, null, o.owner === 'demo' ? 'u-customer' : o.owner); });
    SEED.ledger.forEach(function (o) { put('ledger', o, null, null); });
    SEED.waitlist.forEach(function (o) { put('waitlist', o, o.service.split('-')[1] != null ? o.service.split('-')[1] : null); });
    SEED.notifs.forEach(function (n) { self.put('notifs', rid('N'), { role: n.role, text: n.text, read: false, user: 'u-customer' }, null, null); });
    this.db.favorites['u-customer'] = SEED.favorites.slice();
    this.setKv('settings', SEED.settings);
  };

  P.expireHolds = function () {
    var self = this;
    this.all('bookings').forEach(function (b) {
      if (b.status === 'Payment pending' && b.heldUntil && b.heldUntil < Date.now()) {
        var cur = self.strip(b), n = Object.assign({}, cur, { status: 'Cancelled', payment: 'Hold expired' }); delete n.heldUntil;
        self.put('bookings', b.id, n, b.salon, b.__owner);
        if (b.__owner) self.put('notifs', rid('N'), { role: 'customer', text: 'Your held time for ' + b.id + ' expired because payment was not completed.', read: false, user: b.__owner }, null, null);
      }
    });
  };

  P.stateFor = function (user) {
    var self = this; this.expireHolds();
    var role = user.role, me = user.id, D = function (c) { return self.all(c); }, st = function (o) { return self.strip(o); };
    var salons = D('salons').map(st).reverse(), services = D('services').map(st).reverse(), staff = D('staff').map(st).reverse();
    var mine = function (b) { return role === 'admin' || (role === 'seller' && b.salon === user.salon) || (role === 'customer' && b.__owner === me); };
    var bookings = D('bookings').filter(function (b) { return role !== 'seller' || b.salon === user.salon; }).map(function (b) {
      if (mine(b)) return Object.assign({}, st(b), role === 'seller' ? { code: '' } : {}, { owner: b.__owner === me ? 'demo' : b.__owner ? 'other' : 'walkin' });
      return { id: b.id, salon: b.salon, owner: 'other', customer: '', date: b.date, start: b.start, end: b.end, status: b.status, delay: b.delay || 0, total: 0, payment: '', code: '',
        items: b.items.map(function (i) { return { service: i.service, name: '', staff: i.staff, start: i.start, end: i.end, price: 0, resource: i.resource }; }) };
    });
    var vis = new Set(bookings.filter(function (b) { return b.owner !== 'other' || role === 'admin'; }).map(function (b) { return b.id; }));
    var issues = D('issues').filter(function (i) { return role === 'admin' || i.__owner === me || (role === 'seller' && i.__owner === user.salon); })
      .map(function (i) { return Object.assign({}, st(i), { owner: i.__owner === me ? 'demo' : i.__owner }); });
    var reviews = D('reviews').filter(function (r) { return role === 'admin' || !r.hidden; }).map(st);
    var ledger = D('ledger').filter(function (l) { return role === 'admin' || vis.has(l.booking); }).map(st);
    var waitlist = D('waitlist').filter(function (w) { return role === 'admin' || (role === 'seller' && w.__salon === user.salon); }).map(st);
    var notifs = D('notifs').filter(function (n) { return n.role === role && (role === 'admin' || (role === 'seller' ? n.salon === user.salon : n.user === me)); })
      .map(function (n) { return { id: n.id, role: n.role, text: n.text, read: !!n.read }; });
    var coupons = role === 'customer' ? D('coupons').filter(function (c) { return c.active; }).map(st) : D('coupons').filter(function (c) { return role === 'admin' || c.salon === user.salon; }).map(st);
    return {
      salons: role === 'customer' ? salons.filter(function (s) { return s.approved; }) : salons,
      services: services, staff: staff, bookings: bookings, coupons: coupons, issues: issues, reviews: reviews, ledger: ledger, waitlist: waitlist, notifs: notifs,
      favorites: (this.db.favorites[me] || []).slice(),
      profile: { name: user.name, email: user.email, phone: user.phone || '' },
      seller: user.salon || '', evalRun: role === 'admin' ? this.getKv('evalRun') : null, evalHistory: role === 'admin' ? this.getKv('evalHistory', []) : [],
      settings: this.getKv('settings', SEED.settings)
    };
  };

  P.createSalonAccount = function (a) {
    var email = String(a.email || '').trim().toLowerCase(), ownerName = clip(a.ownerName, 80).trim(), salonName = clip(a.salonName, 80).trim(), area = clip(a.area, 60).trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) throw new Error('Enter a valid email address.');
    if (!ownerName || !salonName) throw new Error('Enter the owner and salon names.');
    if (this.userByEmail(email)) throw new Error('An account with this email already exists.');
    var salonId = 's-' + rid('', 6).toLowerCase(), uid = rid('u-', 10);
    this.put('salons', salonId, { id: salonId, name: salonName, area: area || 'Riyadh', distance: '—', photo: 'salon', rating: 0, approved: false, description: 'New salon — awaiting verification.' }, null);
    this.db.users[uid] = { id: uid, email: email, name: ownerName, phone: '', role: 'seller', salon: salonId, created: new Date().toISOString() };
    return { email: email, password: 'demo-only-no-login', salon: salonId };
  };

  P.applyState = function (user, inc) {
    var self = this, errors = [], role = user.role;
    var err = function (m) { if (errors.length < 5) errors.push(m); };
    if (!inc || typeof inc !== 'object') return { errors: ['Invalid request.'] };
    this.expireHolds();
    var services = new Map(this.all('services').map(function (s) { return [s.id, s]; }));
    var staff = new Map(this.all('staff').map(function (s) { return [s.id, s]; }));
    var salons = new Map(this.all('salons').map(function (s) { return [s.id, s]; }));
    var coupons = this.all('coupons');
    var list = function (k) { return Array.isArray(inc[k]) ? inc[k].slice(0, 2000) : []; };
    var notifySalon = function (salon, text) { self.put('notifs', rid('N'), { role: 'seller', text: text, read: false, salon: salon }, null, null); };
    var notifyUser = function (uid, text) { if (uid) self.put('notifs', rid('N'), { role: 'customer', text: text, read: false, user: uid }, null, null); };
    var ownSalon = user.salon;
    var hhmm = function (m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    var mapItems = function (arr) { return arr.map(function (i) { return { service: i.service, name: services.get(i.service) ? services.get(i.service).name : '', staff: i.staff, start: i.start, end: i.end, price: i.price, resource: i.resource }; }); };

    // --- bookings (the critical path) ---
    var current = new Map(this.all('bookings').map(function (b) { return [b.id, b]; }));
    list('bookings').forEach(function (raw) {
      if (!raw || typeof raw.id !== 'string') return;
      var ex = current.get(raw.id);
      var allForSalon = function () { var s = ex ? ex.salon : raw.salon; return Array.from(current.values()).filter(function (b) { return b.salon === s; }); };
      if (!ex) {
        if (!/^BB-[A-Z0-9]{4,10}$/.test(raw.id)) return;
        var isCust = role === 'customer' && raw.owner === 'demo';
        var isWalk = role === 'seller' && raw.salon === ownSalon && raw.owner === 'walkin';
        if (!isCust && !isWalk) { if (raw.owner !== 'other') err('Not allowed.'); return; }
        var nb = {
          id: raw.id, salon: raw.salon, customer: isCust ? user.name : clip(raw.customer || 'Walk-in', 60), date: raw.date, start: raw.start, end: raw.end,
          items: Array.isArray(raw.items) ? mapItems(raw.items) : [],
          total: raw.total, status: isCust ? (raw.sim === 'fail' ? 'Payment pending' : 'Confirmed') : (['Confirmed', 'Checked in'].indexOf(raw.status) >= 0 ? raw.status : 'Confirmed'),
          payment: isCust ? (raw.sim === 'fail' ? 'Payment failed' : raw.payment === 'Deposit authorized' ? 'Deposit authorized' : 'Authorized') : clip(raw.payment || 'Pay at salon', 30),
          code: isCust ? String(1000 + (parseInt(rnd(2), 16) % 9000)) : '0000', delay: 0, note: clip(raw.note, 300)
        };
        if (isCust && raw.deposit !== undefined) nb.deposit = isNum(raw.deposit) && raw.deposit >= 0 && raw.deposit <= nb.total ? raw.deposit : nb.total;
        var bad = validateBooking(nb, { today: TODAY, services: services, staff: staff, salons: salons, bookings: allForSalon(), coupons: coupons });
        if (bad) { err(bad); return; }
        var failed = isCust && nb.status === 'Payment pending';
        if (failed) { nb.heldUntil = Date.now() + HOLD_MS; nb.payAttempts = 1; }
        self.put('bookings', nb.id, nb, nb.salon, isCust ? user.id : null);
        current.set(nb.id, Object.assign({}, nb, { __owner: isCust ? user.id : null }));
        if (isCust) { var txid = 'TX-' + rid('', 7); self.put('ledger', txid, { id: txid, booking: nb.id, type: failed ? 'Payment failed (demo)' : 'Authorization (demo)', amount: failed ? 0 : (nb.deposit != null ? nb.deposit : nb.total), date: TODAY }, nb.salon); }
        if (failed) { notifyUser(user.id, 'Payment for ' + nb.id + ' was declined (simulated). Your time is held for 15 minutes — retry from Appointments.'); return; }
        notifySalon(nb.salon, 'New booking ' + nb.id + ' — ' + nb.date + ' ' + hhmm(nb.start));
        if (isCust) notifyUser(user.id, "You're booked at " + salons.get(nb.salon).name + '!');
        return;
      }
      var owner = ex.__owner, cur = self.strip(ex), next = Object.assign({}, cur), changed = false;
      if (role === 'customer' && owner === user.id && cur.status === 'Payment pending') {
        var tx = function (type, amount) { var id = 'TX-' + rid('', 7); self.put('ledger', id, { id: id, booking: cur.id, type: type, amount: amount, date: TODAY }, cur.salon); };
        if (raw.status === 'Cancelled') { next.status = 'Cancelled'; next.payment = 'Released'; delete next.heldUntil; changed = true; }
        else if (raw.retry === 'success') {
          next.status = 'Confirmed'; next.payment = (cur.deposit != null ? cur.deposit : cur.total) < cur.total ? 'Deposit authorized' : 'Authorized'; delete next.heldUntil; changed = true;
          tx('Authorization (demo)', cur.deposit != null ? cur.deposit : cur.total);
          notifyUser(user.id, 'Payment for ' + cur.id + " succeeded — you're booked!"); notifySalon(cur.salon, 'New booking ' + cur.id + ' — ' + cur.date + ' ' + hhmm(cur.start));
        } else if (raw.retry === 'fail') {
          next.payAttempts = (cur.payAttempts || 1) + 1; changed = true; tx('Payment failed (demo)', 0);
          notifyUser(user.id, 'Payment for ' + cur.id + ' was declined again (simulated). Your time is still held.');
        }
      } else if (role === 'customer' && owner === user.id) {
        if (raw.status === 'Cancelled' && cur.status === 'Confirmed') {
          next.status = 'Cancelled'; next.payment = 'Released'; changed = true; notifySalon(cur.salon, 'Booking ' + cur.id + ' cancelled; slot released.');
        } else if (cur.status === 'Confirmed' && raw.status === 'Confirmed' && (raw.date !== cur.date || raw.start !== cur.start)) {
          var cand = Object.assign({}, cur, { date: raw.date, start: raw.start, end: raw.end, delay: 0, items: Array.isArray(raw.items) ? mapItems(raw.items) : [], total: raw.total });
          var bad2 = validateBooking(cand, { today: TODAY, services: services, staff: staff, salons: salons, bookings: allForSalon(), coupons: coupons, existing: cur });
          if (bad2) err(bad2); else { next = cand; changed = true; notifyUser(user.id, cur.id + ' rescheduled to ' + cand.date + '.'); notifySalon(cur.salon, 'Booking ' + cur.id + ' rescheduled to ' + cand.date + '.'); }
        }
      } else if (role === 'seller' && cur.salon === ownSalon) {
        if (raw.status && raw.status !== cur.status) {
          var pay = SELLER_TRANSITIONS[cur.status] ? SELLER_TRANSITIONS[cur.status][raw.status] : undefined;
          if (pay === undefined) err('That status change is not allowed.');
          else if (cur.status === 'Confirmed' && raw.status === 'Checked in' && String(raw.checkCode == null ? '' : raw.checkCode) !== String(cur.code)) err('Incorrect verification code.');
          else { next.status = raw.status; if (pay) next.payment = pay; changed = true; notifyUser(owner, cur.id + ': ' + raw.status); }
        }
        if (isNum(raw.delay) && raw.delay !== cur.delay && raw.delay >= 0 && raw.delay <= 120 && isLive(next)) {
          next.delay = Math.round(raw.delay); changed = true;
          notifyUser(owner, cur.id + ': ' + (next.delay ? 'expected delay of ' + next.delay + ' min' : 'back on schedule') + '.');
        }
      }
      if (changed) self.put('bookings', cur.id, next, cur.salon, owner);
    });
    var ownsBooking = function (id) { var b = current.get(id); return !!b && (role === 'admin' || (role === 'customer' && b.__owner === user.id) || (role === 'seller' && b.salon === ownSalon)); };

    // --- ledger rows ---
    var knownLedger = new Set(this.all('ledger').map(function (l) { return l.id; }));
    list('ledger').forEach(function (l) {
      if (!l || !/^TX-[A-Z0-9]{3,12}$/.test(l.id) || knownLedger.has(l.id) || !ownsBooking(l.booking) || !isNum(l.amount) || l.amount < 0 || l.amount > 1e6) return;
      self.put('ledger', l.id, { id: l.id, booking: l.booking, type: clip(l.type, 40), amount: l.amount, date: TODAY }, current.get(l.booking).salon);
    });

    // --- catalogue ---
    var myCatalog = function (o) { return role === 'admin' || (role === 'seller' && o.salon === ownSalon); };
    list('services').forEach(function (s) {
      if (!s || typeof s.id !== 'string' || !myCatalog(s) || !salons.has(s.salon)) return;
      var ok = isNum(s.price) && s.price >= 0 && s.price <= 100000 && isNum(s.duration) && s.duration >= 5 && s.duration <= 480 && typeof s.name === 'string' && s.name.trim();
      var old = services.get(s.id);
      if (old && old.salon !== s.salon) return;
      if (!ok) { err('Invalid service details.'); return; }
      var n = { id: s.id, salon: s.salon, name: clip(s.name, 80), category: clip(s.category, 30), duration: Math.round(s.duration), price: s.price, photo: clip(s.photo || (old && old.photo) || 'beauty', 20), active: !!s.active, resource: clip(s.resource || s.category, 30) };
      if (!old || JSON.stringify(self.strip(old)) !== JSON.stringify(n)) self.put('services', n.id, n, n.salon);
    });
    var minOK = function (x) { return isNum(x) && x >= 0 && x <= 1440; };
    list('staff').forEach(function (s) {
      if (!s || typeof s.id !== 'string' || !myCatalog(s) || !salons.has(s.salon)) return;
      var old = staff.get(s.id);
      if (old && old.salon !== s.salon) return;
      if (!(minOK(s.start) && minOK(s.end) && s.start < s.end && minOK(s.breakStart) && minOK(s.breakEnd) && Array.isArray(s.skills) && typeof s.name === 'string' && s.name.trim())) { err('Invalid staff details.'); return; }
      var n = { id: s.id, salon: s.salon, name: clip(s.name, 80), photo: clip(s.photo || (old && old.photo) || 'portrait1', 20), skills: s.skills.slice(0, 12).map(function (x) { return clip(x, 30); }), start: s.start, end: s.end, breakStart: s.breakStart, breakEnd: s.breakEnd, active: !!s.active };
      if (!old || JSON.stringify(self.strip(old)) !== JSON.stringify(n)) self.put('staff', n.id, n, n.salon);
    });
    list('coupons').forEach(function (c) {
      if (!c || !myCatalog(c) || !salons.has(c.salon) || !/^[A-Za-z0-9]{3,16}$/.test(String(c.code)) || !isNum(c.percent) || c.percent < 0 || c.percent > 100) return;
      self.put('coupons', String(c.code).toUpperCase(), { code: String(c.code).toUpperCase(), percent: c.percent, active: !!c.active, salon: c.salon }, c.salon);
    });
    list('salons').forEach(function (s) {
      var old = s && salons.get(s.id);
      if (!old) return;
      if (role === 'admin') self.put('salons', old.id, Object.assign({}, self.strip(old), { approved: !!s.approved, name: clip(s.name, 80) || old.name }), null);
      else if (role === 'seller' && old.id === ownSalon) self.put('salons', old.id, Object.assign({}, self.strip(old), { name: clip(s.name, 80).trim() || old.name, description: clip(s.description, 500) }), null);
    });

    // --- reviews / issues / waitlist / notifications / favourites / profile / settings ---
    var reviews = this.all('reviews');
    list('reviews').forEach(function (r) {
      var ex = reviews.find(function (x) { return x.booking === (r && r.booking); });
      if (ex) { if (role === 'admin' && !!r.hidden !== !!ex.hidden) self.put('reviews', ex.booking, Object.assign({}, self.strip(ex), { hidden: !!r.hidden }), ex.salon); return; }
      var b = current.get(r && r.booking);
      if (role !== 'customer' || !b || b.__owner !== user.id || b.status !== 'Completed' || !isNum(r.rating) || r.rating < 1 || r.rating > 5) return;
      self.put('reviews', b.id, { booking: b.id, salon: b.salon, rating: Math.round(r.rating), text: clip(r.text, 1000) }, b.salon, user.id);
    });
    var rs = this.all('reviews').filter(function (r) { return !r.hidden; });
    salons.forEach(function (sal, id) {
      var m = rs.filter(function (r) { return r.salon === id; });
      if (m.length) { var avg = Math.round(m.reduce(function (a, r) { return a + r.rating; }, 0) / m.length * 10) / 10; if (avg !== sal.rating) self.put('salons', id, Object.assign({}, self.strip(sal), { rating: avg }), null); }
    });
    var issues = new Map(this.all('issues').map(function (i) { return [i.id, i]; }));
    list('issues').forEach(function (i) {
      var ex = issues.get(i && i.id);
      if (ex) { if (role === 'admin' && ['Open', 'Resolved'].indexOf(i.status) >= 0) self.put('issues', ex.id, Object.assign({}, self.strip(ex), { status: i.status }), null, ex.__owner); return; }
      if (role === 'admin' || !/^T-[A-Z0-9]{3,12}$/.test(String(i && i.id))) return;
      var o = role === 'customer' ? user.id : ownSalon;
      self.put('issues', i.id, { id: i.id, subject: clip(i.subject, 120), detail: clip(i.detail, 1000), status: 'Open' }, null, o);
    });
    var wl = this.all('waitlist');
    list('waitlist').forEach(function (w) {
      var ex = wl.find(function (x) { return x.id === (w && w.id); });
      if (ex && (role === 'admin' || (role === 'seller' && ex.__salon === ownSalon)) && ['Waiting', 'Booked', 'Cancelled'].indexOf(w.status) >= 0) self.put('waitlist', ex.id, Object.assign({}, self.strip(ex), { status: w.status }), ex.__salon);
    });
    var myNotifs = new Map(this.all('notifs').map(function (n) { return [n.id, n]; }));
    list('notifs').forEach(function (n) {
      var ex = myNotifs.get(n && n.id);
      if (ex && n.read === true && !ex.read && ex.role === role && (role === 'admin' || (role === 'seller' ? ex.salon === ownSalon : ex.user === user.id))) self.put('notifs', ex.id, Object.assign({}, self.strip(ex), { read: true }), null, null);
    });
    if (role === 'customer' && Array.isArray(inc.favorites)) {
      this.db.favorites[user.id] = inc.favorites.slice(0, 200).filter(function (f, i, a) { return salons.has(f) && a.indexOf(f) === i; }); this.dirty = true;
    }
    if (role === 'customer' && inc.profile && typeof inc.profile === 'object') {
      var email = String(inc.profile.email || '').trim().toLowerCase();
      var other = email && email !== user.email && this.userByEmail(email);
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !other && clip(inc.profile.name, 80).trim()) {
        var u = this.db.users[user.id]; u.name = clip(inc.profile.name, 80).trim(); u.email = email; u.phone = clip(inc.profile.phone, 30); this.dirty = true;
      } else if (other) err('That email is already in use.');
    }
    if (role === 'admin') {
      var s = inc.settings;
      if (s && isNum(s.commission) && isNum(s.cancelHours) && isNum(s.deposit) && s.commission >= 0 && s.commission <= 100 && s.cancelHours >= 0 && s.cancelHours <= 720 && s.deposit >= 0 && s.deposit <= 10000) this.setKv('settings', { commission: s.commission, cancelHours: s.cancelHours, deposit: s.deposit });
      if (inc.evalRun && typeof inc.evalRun === 'object' && Array.isArray(inc.evalRun.results) && JSON.stringify(inc.evalRun).length < 600000) {
        var prev = this.getKv('evalRun');
        if (!prev || prev.at !== inc.evalRun.at) {
          var g = Array.isArray(inc.evalRun.gates) ? inc.evalRun.gates : [];
          var hist = this.getKv('evalHistory', []);
          hist.unshift({ at: String(inc.evalRun.at).slice(0, 40), variant: clip(inc.evalRun.variant, 20), passed: inc.evalRun.passed, total: inc.evalRun.results.length, release: g.length > 0 && g.every(function (x) { return x.pass; }), failedGates: g.filter(function (x) { return !x.pass; }).map(function (x) { return clip(x.name, 40); }) });
          this.setKv('evalHistory', hist.slice(0, 50));
        }
        this.setKv('evalRun', inc.evalRun);
      }
    }
    return { errors: errors };
  };

  // ---------- persistence (localStorage, shared by every frame of the demo) ----------
  var memFallback = null;
  function freshDb() { return { v: 1, lastAt: 0, users: {}, records: {}, favorites: {}, kv: {} }; }
  function open() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { raw = memFallback; }
    var db = null;
    if (raw) { try { db = JSON.parse(raw); } catch (e) { db = null; } }
    var s;
    if (!db || db.v !== 1) { s = new Store(freshDb()); s.seed(); commit(s); } else s = new Store(db);
    return s;
  }
  function commit(s) {
    if (!s.dirty) return;
    var txt = JSON.stringify(s.db);
    try { localStorage.setItem(KEY, txt); } catch (e) { memFallback = txt; }
    s.dirty = false;
  }

  // ---------- live sync between frames (stands in for server-sent events) ----------
  var listeners = new Set(), bc = null;
  try { bc = new BroadcastChannel('bb-live'); bc.onmessage = function (e) { listeners.forEach(function (f) { f(e.data); }); }; } catch (e) { bc = null; }
  if (!bc) window.addEventListener('storage', function (e) { if (e.key === KEY) listeners.forEach(function (f) { f({ tab: '', at: Date.now() }); }); });
  function broadcast(tab) { var m = { tab: tab, at: Date.now() }; listeners.forEach(function (f) { f(m); }); if (bc) bc.postMessage(m); }
  window.EventSource = function EventSource() {
    var self = this; this.onmessage = null;
    this._f = function (m) { if (self.onmessage) self.onmessage({ data: JSON.stringify(m) }); };
    listeners.add(this._f);
  };
  window.EventSource.prototype.close = function () { listeners.delete(this._f); };

  // ---------- /api/* ----------
  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  var reply = function (status, obj) { return new Response(JSON.stringify(obj), { status: status, headers: { 'content-type': 'application/json' } }); };
  function handle(url, init) {
    var method = String(init.method || 'GET').toUpperCase();
    var path = url.pathname.replace(/^.*\/api\//, '/api/');
    var as = url.searchParams.get('as') || new URLSearchParams(location.search).get('as') || 'customer';
    var hdr = init.headers || {}, tab = String(hdr['x-tab'] || (hdr.get && hdr.get('x-tab')) || '').slice(0, 40);
    var s = open(), user = s.userForRole(as);
    try {
      if (path === '/api/state' && method === 'GET') { var st = s.stateFor(user); commit(s); return reply(200, { state: st }); }
      if (path === '/api/state' && method === 'PUT') {
        var body; try { body = JSON.parse(init.body || '{}'); } catch (e) { return reply(400, { error: 'Invalid JSON' }); }
        var r = s.applyState(user, body); commit(s); broadcast(tab);
        return reply(200, { ok: r.errors.length === 0, errors: r.errors, state: s.stateFor(user) });
      }
      if (path === '/api/admin/salon-accounts' && method === 'POST') {
        if (user.role !== 'admin') return reply(403, { error: 'Admins only.' });
        var out; try { out = s.createSalonAccount(JSON.parse(init.body || '{}')); } catch (e) { return reply(400, { error: e.message }); }
        commit(s); broadcast(''); return reply(200, Object.assign({ ok: true }, out));
      }
      if (path === '/api/logout' && method === 'POST') return reply(200, { ok: true });
      return reply(404, { error: 'Not found.' });
    } catch (e) { console.error(e); return reply(500, { error: 'Something went wrong.' }); }
  }
  window.fetch = function (input, init) {
    var url; try { url = new URL(typeof input === 'string' ? input : input.url, location.href); } catch (e) { return realFetch(input, init); }
    if (url.pathname.indexOf('/api/') < 0) return realFetch(input, init);
    return Promise.resolve().then(function () { return handle(url, init || {}); });
  };

  // ---------- public helpers ----------
  window.BB = {
    reset: function () { try { localStorage.removeItem(KEY); } catch (e) {} memFallback = null; },
    roles: Object.keys(USERS)
  };

  // ---------- boot data for the app page (what the server used to inline into the HTML) ----------
  if (window.__BB_APP) {
    var as0 = new URLSearchParams(location.search).get('as') || 'customer';
    var s0 = open(), u0 = s0.userForRole(as0);
    var isAdminPage = window.__BB_APP === 'admin';
    if ((u0.role === 'admin') !== isAdminPage) {
      location.replace((u0.role === 'admin' ? 'admin.html' : 'app.html') + '?as=' + (USERS[as0] ? as0 : 'customer'));
    } else {
      var st0 = s0.stateFor(u0); commit(s0);
      window.__BOOT = { me: { id: u0.id, role: u0.role, name: u0.name }, state: st0 };
    }
  }
})();
