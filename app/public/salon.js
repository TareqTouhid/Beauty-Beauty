// Salon registration, verification documents, the salon page and team profiles.
// Loaded into app.html by the server and the Pages build; uses the app's helpers (S, esc, button, field ...) at call time.
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const REG_KEY = 'bb-salon-registration';
let reg = null, salonTab = 'location', slide = 0, staffId = null, staffTab = 'services';
const uploads = {};

const toClock = (m) => (m === undefined ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
const toMinutes = (v) => { const [h, m] = String(v || '').split(':').map(Number); return v ? h * 60 + m : undefined; };
const textarea = (id, v, ph = '') => `<textarea id="${id}" placeholder="${esc(ph)}">${esc(v || '')}</textarea>`;
/** "24.69, 46.68" or a full Google Maps link. Short share links hide the numbers, so they are not accepted. */
function readPin(text) {
  const m = String(text || '').match(/(?:@|[?&](?:q|query|destination)=|^\s*)(-?\d{1,2}\.\d+)\s*(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i);
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : {};
}
const directions = (s) => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(s.lat ? `${s.lat},${s.lng}` : s.address || `${s.name} ${s.area}`);

// ---------- one branch form, used for the main branch and every branch after it ----------
function branchFields(b = {}) {
  return field('Location name (what customers see first)', input('br-area', b.area || '', 'text', 'Al Olaya, Al Malqa, Al Nakheel'))
    + field('Full address', textarea('br-address', b.address, 'Building, street, district, city'))
    + field('Map location', input('br-pin', b.lat ? `${b.lat}, ${b.lng}` : b.pin || '', 'text', 'Paste a Google Maps link, or 24.6950, 46.6810'))
    + button('Use my current location', 'locateBranch()', 'textbtn')
    + field('Branch phone', input('br-phone', b.phone || '', 'tel', '+966 5X XXX XXXX'))
    + field('Branch email (optional)', input('br-email', b.email || '', 'email'))
    + `<div class="grid cols2">${field('Opens', input('br-open', toClock(b.openTime ?? 600), 'time'))}${field('Closes', input('br-close', toClock(b.closeTime ?? 1260), 'time'))}</div>`
    + `<div class="row wrap">Closed on ${WEEK.map((d, i) => `<label class="pill"><input type="checkbox" name="br-closed" value="${i}" ${b.closedDays?.includes(i) ? 'checked' : ''}> ${d.slice(0, 3)}</label>`).join('')}</div>`;
}
function readBranch() {
  const v = (id) => $('#' + id).value.trim();
  return { area: v('br-area'), address: v('br-address'), pin: v('br-pin'), ...readPin(v('br-pin')), phone: v('br-phone'), email: v('br-email'),
    openTime: toMinutes(v('br-open')), closeTime: toMinutes(v('br-close')), closedDays: [...document.querySelectorAll('[name=br-closed]:checked')].map((x) => Number(x.value)) };
}
function locateBranch() {
  if (!navigator.geolocation) return toast('This browser cannot share a location. Paste a map link instead.');
  navigator.geolocation.getCurrentPosition((p) => { $('#br-pin').value = `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`; },
    () => toast('Location was not shared. Paste a map link instead.'), { timeout: 10000 });
}
function branchProblem(b) {
  if (!b.area) return 'Enter the location name, such as Al Olaya.';
  if (!b.address) return 'Enter the full address.';
  if (b.lat === undefined) return 'Paste a full Google Maps link or the two map numbers.';
  if (!/^\+?\d{9,15}$/.test(b.phone.replace(/[\s()-]/g, ''))) return 'Enter a valid branch phone number.';
  if (!(b.openTime < b.closeTime)) return 'Closing time must be after opening time.';
  return '';
}

// ---------- registration: account, business, main branch. Documents follow in the salon app. ----------
function startRegistration() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(REG_KEY)); } catch {}
  reg = { step: ME.guest ? 0 : 1, account: {}, business: {}, branch: {}, error: '', code: '', ...saved };
  if (!ME.guest && reg.step === 0) reg.step = 1;
  if (ME.guest && !reg.password) reg.step = 0; // the password and code are never saved, so ask again
  go('register');
}
/** Keeps what was typed, except the password and the one-time code. */
function keepRegistration() {
  try { localStorage.setItem(REG_KEY, JSON.stringify({ step: reg.step, account: reg.account, business: reg.business, branch: reg.branch })); } catch {}
}
const STEPS = ['Your account', 'Your business', 'Main branch', 'Documents'];
function registerPage() {
  if (!reg) reg = { step: ME.guest ? 0 : 1, account: {}, business: {}, branch: {}, error: '', code: '' };
  const o = S.onboarding, a = reg.account, b = reg.business;
  const body = reg.step === 0
    ? field('Your full name', input('rg-name', a.name || '')) + field('Email', input('rg-email', a.email || '', 'email'))
      + field('Mobile number', input('rg-phone', a.phone || '', 'tel', '+966 5X XXX XXXX'))
      + field('Password (8 characters or more)', input('rg-password', reg.password || '', 'password'))
      + otpFields() + button('Continue', 'registerNext()', 'btn wide')
    : reg.step === 1
    ? field('Business name', input('rg-business', b.name || '')) + field('Business type', select('rg-category', o.types, b.category || o.types[0]))
      + field('Short description', textarea('rg-description', b.description, 'What you do and who you serve'))
      + field('How is the business registered?', select('rg-legal', o.legal, b.legal || o.legal[0]))
      + `<div class="row wrap">${ME.guest ? button('Back', 'registerBack()', 'btn alt') : ''}${button('Continue', 'registerNext()', 'btn')}</div>`
    : `<p class="muted">This is your main branch. Add more branches later in the same way.</p>` + branchFields(reg.branch)
      + (ME.guest ? '' : field('Your mobile number', input('rg-phone', a.phone || S.profile.phone || '', 'tel', '+966 5X XXX XXXX')) + otpFields())
      + `<div class="row wrap">${button('Back', 'registerBack()', 'btn alt')}${button('Create my salon', 'registerNext()', 'btn')}</div>`;
  return `<div class="hero-mini"><h1>List your salon.</h1><small>Step ${reg.step + 1} of 4 · ${STEPS[reg.step]}</small></div>`
    + `<ol class="steps">${STEPS.map((t, i) => `<li ${i === reg.step ? 'aria-current="step"' : ''} class="${i < reg.step ? 'done' : ''}">${t}</li>`).join('')}</ol>`
    + `<section class="section card stack form-narrow">${reg.error ? `<p class="form-error" role="alert">${esc(reg.error)}</p>` : ''}${body}<small class="muted">Your progress is saved on this device.</small></section>`;
}
function otpFields() {
  return button(reg.code ? 'Send a new code' : 'Send verification code', 'sendCode()', 'btn alt')
    + (reg.code ? `<p class="muted">Demo: no SMS is sent. Your code is <b>${esc(reg.code)}</b>.</p>` : '')
    + field('6-digit code', `<input id="rg-otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" value="${esc(reg.otp || '')}">`);
}
/** Reads whatever is on screen into `reg`, so a re-render never loses it. */
function readRegistration() {
  const v = (id) => $('#' + id)?.value;
  if (reg.step === 0) Object.assign(reg.account, { name: v('rg-name').trim(), email: v('rg-email').trim(), phone: v('rg-phone').trim() });
  if (reg.step === 1) Object.assign(reg.business, { name: v('rg-business').trim(), category: v('rg-category'), description: v('rg-description').trim(), legal: v('rg-legal') });
  if (reg.step === 2) { reg.branch = readBranch(); if (!ME.guest) reg.account.phone = v('rg-phone').trim(); }
  if (reg.step === 0) reg.password = v('rg-password');
  if ($('#rg-otp')) reg.otp = v('rg-otp').trim();
  reg.error = '';
}
async function sendCode() {
  readRegistration();
  const r = await postJson('otp', { phone: reg.account.phone });
  if (r.ok) reg.code = r.demoCode; else reg.error = r.error;
  render();
}
function registerBack() { readRegistration(); reg.step -= 1; keepRegistration(); render(); }
async function registerNext() {
  readRegistration();
  const a = reg.account, b = reg.business;
  if (reg.step === 0) reg.error = !a.name ? 'Enter your full name.' : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email) ? 'Enter a valid email address.'
    : (reg.password || '').length < 8 ? 'Password must be at least 8 characters.' : !reg.code ? 'Send the verification code to your mobile first.' : !/^\d{6}$/.test(reg.otp || '') ? 'Enter the 6-digit code.' : '';
  if (reg.step === 1) reg.error = !b.name ? 'Enter the business name.' : b.description.length < 10 ? 'Describe the business in a sentence or two.' : '';
  if (reg.step === 2) reg.error = branchProblem(reg.branch) || (!ME.guest && !reg.otp ? 'Verify your mobile number.' : '');
  if (reg.error) return render();
  if (reg.step < 2) { reg.step += 1; keepRegistration(); return render(); }
  const r = await postJson('register-salon', { name: a.name, email: a.email, phone: a.phone, password: reg.password, otp: reg.otp, business: b, branch: reg.branch });
  if (!r.ok) {
    reg.error = r.error;
    if (/email|password|code/i.test(r.error) && ME.guest) reg.step = 0;
    return render();
  }
  try { localStorage.removeItem(REG_KEY); } catch {}
  reg = null;
  // Reload into the salon app. replaceState first, because a change of only the #part would not reload.
  history.replaceState(null, '', window.__BB_APP ? 'app.html?as=seller#documents' : location.pathname + '#documents');
  location.reload();
}
async function postJson(path, body) {
  try {
    const res = await fetch('/api/' + path + Q, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    return { ...json, ok: res.ok, error: res.ok ? '' : json.error || 'That did not work. Try again.' };
  } catch { return { ok: false, error: 'No connection. Check your internet and try again.' }; }
}

// ---------- verification documents ----------
const currentDocs = (s) => (S.documents || []).filter((d) => d.salonId === s.id || (d.scope === 'business' && d.businessId === s.businessId));
const neededDocs = () => S.onboarding.docs.filter((t) => !t.legal || t.legal === S.workspace.business?.legal);
const docOf = (s, type) => currentDocs(s).find((d) => d.type === type && ['Uploaded', 'Rejected'].includes(d.status));
const missingDocs = (s) => (S.workspace.business?.requiresDocs ? neededDocs().filter((t) => t.required && docOf(s, t.id)?.status !== 'Uploaded') : []);
const editableState = (s) => ['Draft', 'More info required', 'Rejected'].includes(s.verification);
const sizeText = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

function documentsPage() {
  const s = salon(S.seller);
  if (!allowed('team')) return '<div class="empty">Only the business owner can see verification documents.</div>';
  const rows = neededDocs().map((t) => {
    const d = docOf(s, t.id), u = uploads[t.id], old = currentDocs(s).filter((x) => x.type === t.id && x.status === 'Replaced').length;
    return `<div class="card stack doc"><div class="row between"><h3>${esc(t.label)}</h3>${pill(d ? (d.status === 'Rejected' ? 'Upload again' : 'Uploaded') : t.required ? 'Required' : 'Optional', d?.status === 'Uploaded' ? 'good' : '')}</div>`
      + `<small class="muted">${esc(t.hint)}</small>`
      + (d ? `<small>${esc(d.name)} · ${sizeText(d.size)}${old ? ` · ${old} earlier version${old > 1 ? 's' : ''} kept` : ''}</small>` : '')
      + (d?.status === 'Rejected' ? `<p class="form-error">${esc(d.reason)}</p>` : '')
      + (u ? `<p class="${u.error ? 'form-error' : 'muted'}" role="status">${esc(u.error || 'Uploading ' + u.file.name + '…')}</p>${u.error ? button('Try again', `sendDocument('${t.id}')`, 'btn small') : ''}` : '')
      + `<label class="btn alt small filebtn">${d ? 'Replace file' : 'Choose file or take a photo'}<input type="file" accept="application/pdf,image/jpeg,image/png" onchange="pickDocument('${t.id}',this)"></label>`
      + (d?.status === 'Uploaded' && editableState(s) ? button('Remove', `dropDocument('${d.id}')`, 'textbtn') : '') + '</div>';
  }).join('');
  const missing = missingDocs(s);
  return `${topBar(button(icon('back') + ' Settings', "go('profile')", 'backbtn'))}<div class="hero-mini"><h1>Verify your business.</h1><small>${esc(s.area)} branch · ${esc(s.verification)}</small></div>`
    + `<p class="section muted">PDF, JPG or PNG, up to 10 MB each. Only you and the Beauty Beauty reviewer can see these files.${window.__BB_APP ? ' This online demo keeps only the file name and size, so use a sample file.' : ''}</p>`
    + (s.verification === 'More info required' && s.reason ? `<p class="form-error">${esc(s.reason)}</p>` : '')
    + `<section class="section stack form-narrow">${rows}</section>`
    + (editableState(s) ? `<section class="section card stack"><b>${missing.length ? 'Still needed: ' + missing.map((t) => esc(t.label)).join(', ') : 'Everything required is uploaded.'}</b>${missing.length ? '' : button('Send for review', 'submitVerification()', 'btn wide')}</section>`
      : `<section class="section card"><small>${s.verification === 'Approved' ? 'This branch is verified.' : 'Your documents are with the reviewer. You can keep setting up services and your team.'}</small></section>`);
}
function pickDocument(type, el) {
  const file = el.files?.[0];
  if (!file) return;
  uploads[type] = { file, error: '' };
  if (file.size > S.onboarding.maxBytes) uploads[type].error = 'That file is over 10 MB. Compress it or take a smaller photo.';
  else if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) uploads[type].error = 'Use a PDF, JPG or PNG file.';
  if (uploads[type].error) return render();
  sendDocument(type);
}
async function sendDocument(type) {
  const u = uploads[type];
  if (!u || u.busy) return;
  u.busy = true; u.error = ''; render();
  let data;
  try {
    data = await new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1] || ''); r.onerror = fail; r.readAsDataURL(u.file); });
  } catch { u.busy = false; u.error = 'That file could not be read. Choose it again.'; return render(); }
  const r = await postJson('documents', { type, name: u.file.name, data });
  u.busy = false;
  if (!r.ok) { u.error = r.error; return render(); }
  delete uploads[type];
  await refresh(); toast('Document uploaded');
}
async function dropDocument(id) { const r = await postJson('documents/remove', { id }); if (!r.ok) return toast(r.error); await refresh(); }

/** What the admin sees inside an application. */
function reviewDocuments(s) {
  const list = (S.documents || []).filter((d) => (d.salonId === s.id || (d.scope === 'business' && d.businessId === s.businessId)) && ['Uploaded', 'Rejected'].includes(d.status));
  if (!list.length) return '<small class="muted">No documents uploaded.</small>';
  return `<div><b>Documents</b>${list.map((d) => `<div class="service"><div class="grow"><b>${esc(S.onboarding.docs.find((t) => t.id === d.type)?.label || d.type)}</b><small style="display:block">${esc(d.name)} · ${sizeText(d.size)} · ${esc(d.status)}${d.reason ? ': ' + esc(d.reason) : ''}</small></div>`
    + (d.stored ? `<a class="btn alt small" href="/api/documents/${esc(d.id)}${Q}" download>Download</a>` : '')
    + (d.status === 'Uploaded' ? button('Ask again', `askAgain('${d.id}','${s.id}')`, 'btn alt small') : '') + '</div>').join('')}</div>`;
}
async function askAgain(id, salonId) {
  const reason = $('#vreason').value.trim();
  if (!reason) return toast('Write the reason in the box below first');
  const r = await postJson('admin/documents/reject', { id, reason });
  if (!r.ok) return toast(r.error);
  await refresh(); verifyModal(salonId); toast('The owner was asked to upload it again');
}

// ---------- the salon page: customers see the public profile, the owner also sees ownership and management ----------
const siblings = (s) => S.salons.filter((x) => x.businessId && x.businessId === s.businessId).sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));
function salonPhotos(s) {
  const own = S.services.filter((x) => x.salon === s.id && x.active).map((x) => x.photo);
  return [...new Set([s.photo, ...own, 'salon', 'studio', 'products'])].slice(0, 5);
}
function gallery(s, extra = '') {
  const photos = salonPhotos(s);
  slide = Math.min(slide, photos.length - 1);
  return `<div class="gallery"><div class="slides" onscroll="onSlide(this)">${photos.map((p, i) => `<div class="slide">${img(p, '', `${s.name}, photo ${i + 1} of ${photos.length}`)}</div>`).join('')}</div>`
    + `<span class="count">${slide + 1} / ${photos.length}</span><div class="dots">${photos.map((_, i) => `<button type="button" aria-label="Photo ${i + 1}" class="${i === slide ? 'on' : ''}" onclick="showSlide(${i})"></button>`).join('')}</div>${extra}</div>`;
}
function onSlide(el) {
  const i = Math.round(Math.abs(el.scrollLeft) / (el.clientWidth || 1)), box = el.parentElement;
  if (i === slide) return;
  slide = i;
  box.querySelector('.count').textContent = `${i + 1} / ${el.children.length}`;
  box.querySelectorAll('.dots button').forEach((d, n) => d.classList.toggle('on', n === i));
}
function showSlide(i) { const el = document.querySelector('.slides'); el.scrollTo({ left: i * el.clientWidth * (document.documentElement.dir === 'rtl' ? -1 : 1), behavior: 'smooth' }); }
function setSalonTab(t) { salonTab = t; render(); }
// ---------- branch-first booking: a customer books one branch, never the business as a whole ----------
const NEAR_KM = 5;
let branchPending = false, branchNote = '', reviewScope = 'branch';
const approvedBranches = (s) => { const list = siblings(s).filter((x) => x.approved); return list.length ? list : [s]; };
const byDistance = (list) => [...list].sort((a, b) => { const x = locDistance(a.id), y = locDistance(b.id); return x < y ? -1 : x > y ? 1 : 0; });
const nearbyBranches = (list) => list.filter((x) => locDistance(x.id) <= NEAR_KM);
/** One card per business, shown as its closest branch among those that matched. */
function onePerBusiness(list) {
  const groups = new Map();
  list.forEach((s) => { const k = s.businessId || s.id; groups.set(k, [...(groups.get(k) || []), s]); });
  return [...groups.values()].map((g) => byDistance(g)[0]);
}
/** One branch in the customer's area is selected for them; two or more are a choice they make. */
function openBusiness(id) {
  const list = byDistance(approvedBranches(salon(id))), near = nearbyBranches(list);
  resetBooking((near[0] || list[0]).id);
  if (near.length > 1) { branchPending = true; render(); }
}
/** Moving to another branch keeps only what that branch offers, at its own price, and says so. */
function openBranch(id) {
  slide = 0;
  if (role !== 'customer') return switchContext(id);
  branchPending = false; reviewScope = 'branch';
  if (id === salonId) return render();
  const offered = S.services.filter((x) => x.salon === id && x.active), kept = [], missing = [], changed = [];
  const was = chosen.map(svc).filter(Boolean).sort((a, b) => !!a.addonFor - !!b.addonFor);
  was.forEach((x) => {
    const m = offered.find((o) => o.name.toLowerCase() === x.name.toLowerCase() && o.category === x.category && !!o.addonFor === !!x.addonFor);
    if (!m || (m.addonFor && !kept.some((k) => k.id === m.addonFor || k.variantOf === m.addonFor))) return missing.push(x.name);
    kept.push(m);
    if (m.price !== x.price) changed.push(`${m.name} is ${money(m.price)} here (was ${money(x.price)}).`);
  });
  salonId = id; chosen = kept.map((x) => x.id); slot = null; staffPref = 'any'; coupon = '';
  branchNote = was.length ? [`Now booking at ${salon(id).area}.`, missing.length ? `Not offered here: ${missing.join(', ')}.` : '', ...changed, 'Pick your time and professional again.'].filter(Boolean).join(' ') : '';
  render();
}
function chooseArea(id) { setDemoLocation(id); areaChanged(); }
/** Nothing chosen yet means the branch can follow the new area. A started booking stays where it is. */
function areaChanged() { closeModal(); if (page === 'salon' && !chosen.length) openBusiness(salonId); else render(); }
function locationModal() {
  openModal('Your area', `<div class="stack"><p class="muted">We show the closest branches first. Sharing your location is optional.</p>${Object.entries(locationPresets).map(([id, l]) => button(l.name, `chooseArea('${id}')`, selectedLocation?.name === l.name ? 'btn wide' : 'btn alt wide')).join('')}${button(icon('pin') + ' Use my current location', 'closeModal();useCurrentLocation()', 'textbtn')}</div>`);
}
const areaLine = () => `<div class="row between area-bar"><span>${icon('pin')} Browsing near <b>${esc(selectedLocation?.name || 'no area yet')}</b></span>${button('Change', 'locationModal()', 'textbtn')}</div>`;
function branchHours(s) {
  if (s.closedDays?.includes(new Date(DAY + 'T00:00:00Z').getUTCDay())) return 'Closed today';
  return s.openTime !== undefined ? `Open today until ${fmt(s.closeTime)}` : 'Hours not set';
}
function branchPicker(s) {
  const list = byDistance(approvedBranches(s));
  if (list.length < 2) return '';
  const near = nearbyBranches(list), far = list.filter((x) => !near.includes(x)), area = esc(selectedLocation?.name || 'you');
  const cardFor = (b) => { const on = !branchPending && b.id === s.id; return `<button type="button" class="branch-card${on ? ' on' : ''}" aria-pressed="${on}" onclick="openBranch('${b.id}')"><span class="row between"><b>${esc(b.area)}</b>${on ? pill('Selected') : ''}</span><small>${esc(b.address || '')}</small><b class="rating-line">${ratingLabel(salonReviews(b.id))}</b><small>${branchHours(b)}${Number.isFinite(locDistance(b.id)) ? ' · ' + kmTo(b.id) : ''}</small></button>`; };
  return `<section class="branch-pick" aria-label="Choose a location"><h2>Choose a location</h2><p class="muted">${near.length > 1 ? `${near.length} branches are near ${area}. Pick the one you will visit.` : near.length ? `1 branch is near ${area}.` : `No branch is within ${NEAR_KM} km of ${area}. The closest is listed first.`}</p>`
    + `${branchNote ? `<p class="branch-note" role="status">${esc(branchNote)}</p>` : ''}<div class="branch-list">${near.map(cardFor).join('')}</div>${far.length ? `<h3>${near.length ? 'Other locations' : 'All locations'}</h3><div class="branch-list">${far.map(cardFor).join('')}</div>` : ''}</section>`;
}

// Salon and professional reviews are separate records and are never added together.
const rkey = (r) => r.id || r.booking;
const ratingsFor = (staffKey) => S.reviews.filter((r) => !r.hidden && r.kind === 'staff' && r.staff?.includes(staffKey));
const average = (list) => (list.length ? (list.reduce((n, r) => n + r.rating, 0) / list.length).toFixed(1) : '');
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const staffServices = (a) => S.services.filter((x) => x.salon === a.salon && x.active && (a.services?.length ? a.services.includes(x.id) : a.skills.includes(x.category)));

/** "★ 4.8 · 5 reviews", so a rating is never shown without how many people gave it. */
const written = (list) => list.filter((r) => r.text?.trim()).length;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function ratingLabel(list) { return list.length ? `★ ${average(list)} · ${plural(list.length, 'rating')} · ${plural(written(list), 'review')}` : 'No reviews yet'; }
/** For the narrow cards in a two-column grid, where the full line would wrap. */
const shortRating = (list) => list.length ? `★ ${average(list)} · ${plural(list.length, 'rating')}` : 'No reviews yet';
const salonReviews = (id) => S.reviews.filter((r) => r.salon === id && !r.hidden && r.kind !== 'staff');
const businessReviews = (s) => approvedBranches(s).flatMap((b) => salonReviews(b.id));
/** A link that opens this salon or team member directly, for anyone, signed in or not. */
async function shareProfile(kind, id, title) {
  const url = new URL(location.href);
  url.search = ''; url.hash = '';
  url.searchParams.set(kind, id);
  try {
    if (navigator.share) return await navigator.share({ title, url: url.href });
    await navigator.clipboard.writeText(url.href);
    toast('Link copied');
  } catch (e) {
    if (e.name !== 'AbortError') openModal('Share this profile', field('Copy this link', input('share-link', url.href)));
  }
}
/** The row under the header: back on the left and, for a profile that can be shared, the share icon on the right. */
function topBar(back, share) {
  const [kind, id, title] = share || [];
  return `<div class="pagebar">${back}${share ? `<button type="button" class="backbtn" aria-label="Share ${esc(title)}" data-title="${esc(title)}" onclick="shareProfile('${kind}','${id}',this.dataset.title)">${icon('share')}</button>` : ''}</div>`;
}
function salonHead(s) {
  const branches = siblings(s).filter((x) => role !== 'customer' || x.approved);
  return `<div class="salon-head"><h1>${esc(s.name)}</h1><p class="muted">${esc(s.category || 'Beauty salon')}</p><p>${esc(s.description)}</p>`
    + `<b class="rating-line">${ratingLabel(role === 'customer' ? businessReviews(s) : salonReviews(s.id))}</b></div>`
    + (role === 'customer' ? areaLine() + branchPicker(s) : branches.length > 1 ? `<div class="branches" role="group" aria-label="Branches">${branches.map((b) => `<button type="button" class="${b.id === s.id ? 'on' : ''}" aria-pressed="${b.id === s.id}" onclick="openBranch('${b.id}')"><b>${esc(b.area)}</b><small>${b.main ? 'Main branch' : 'Branch'}</small></button>`).join('')}</div>` : '');
}
function salonTabs(s, owner) {
  const tabs = [['location', 'Location'], ['services', 'Services'], ['team', 'Team'], ['reviews', 'Reviews']];
  const body = { location: locationTab, services: servicesTab, team: teamTab, reviews: reviewsTab }[salonTab](s, owner);
  return `<div class="tabs" role="tablist">${tabs.map(([id, t]) => `<button type="button" role="tab" aria-selected="${salonTab === id}" onclick="setSalonTab('${id}')">${t}</button>`).join('')}</div><div role="tabpanel">${body}</div>`;
}
function locationTab(s) {
  const today = new Date(DAY + 'T00:00:00Z').getUTCDay(), hours = s.openTime !== undefined ? `${fmt(s.openTime)} – ${fmt(s.closeTime)}` : 'Hours not set';
  return `<div class="card stack"><div><h2 class="area-name">${esc(s.area)}</h2>${s.main ? '<small class="muted">Main branch</small>' : ''}</div><p>${esc(s.address || 'Address not added yet')}</p>`
    + `<b>${s.closedDays?.includes(today) ? 'Closed today' : s.openTime !== undefined ? `Open today, ${hours}` : hours}</b>`
    + `<dl class="hours">${WEEK.map((d, i) => `<div class="${i === today ? 'today' : ''}"><dt>${d}</dt><dd>${s.closedDays?.includes(i) ? 'Closed' : hours}</dd></div>`).join('')}</dl>`
    + (s.phone ? `<a href="tel:${esc(s.phone)}">${esc(s.phone)}</a>` : '') + (s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : '')
    + `<a class="btn wide" href="${esc(directions(s))}" target="_blank" rel="noopener">${icon('pin')} Get directions</a>`
    + `<small class="muted">Free cancellation until ${S.settings.cancelHours} hours before.${s.confirmMode === 'request' ? ' The salon confirms each request.' : ''} ${esc(s.policyText || '')}</small></div>`;
}
function servicesTab(s, owner) {
  const list = S.services.filter((x) => x.salon === s.id && x.active);
  if (!list.length) return `<div class="empty">No services yet.${owner && allowed('catalogue') ? '<br>' + button('Add a service', 'serviceModal()', 'btn small') : ''}</div>`;
  if (!owner) return `<div class="card">${list.filter((x) => !x.variantOf && !x.addonFor).map((x) => serviceRow(x) + list.filter((v) => v.variantOf === x.id).map((v) => serviceRow(v, 'Option')).join('') + list.filter((a) => a.addonFor === x.id).map((a) => serviceRow(a, 'Add-on')).join('')).join('')}</div>`;
  return `<div class="card">${list.map((x) => `<div class="service"><div class="grow"><b>${esc(x.name)}</b><small style="display:block">${x.duration} min · ${providers(x)}</small></div><b>${money(x.price)}</b></div>`).join('')}</div>`;
}
function providers(service) {
  const names = S.staff.filter((a) => a.salon === service.salon && a.active && staffServices(a).some((x) => x.id === service.id)).map((a) => a.name);
  return names.length ? esc(names.join(', ')) : 'Nobody assigned yet';
}
function teamTab(s, owner) {
  const list = S.staff.filter((a) => a.salon === s.id && a.active);
  if (!list.length) return `<div class="empty">No team members yet.${owner && allowed('catalogue') ? '<br>' + button('Add a team member', 'staffModal()', 'btn small') : ''}</div>`;
  return `<div class="grid cols2">${list.map((a) => { const r = ratingsFor(a.id); return `<button type="button" class="card stack person-card" onclick="openStaff('${a.id}')">${img(a.photo, 'avatar big', '')}<b>${esc(a.name)}</b><small>${esc(a.role || a.skills.join(' · '))}</small><b class="rating-line">${shortRating(r)}</b></button>`; }).join('')}</div>`;
}
const visitDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function reviewList(list, empty) {
  return list.map((r) => {
    const visit = r.visit || S.bookings.find((b) => b.id === r.booking)?.date, name = r.author || 'Verified customer';
    const pros = (r.staff || []).map((id) => staff(id)?.name).filter(Boolean).join(', ');
    const about = [salon(r.salon)?.area && `${salon(r.salon).area} branch`, (r.services || []).join(', '), pros && `with ${pros}`].filter(Boolean).join(' · ');
    return `<div class="review"><div class="review-by">${r.photo ? img(r.photo, 'avatar', '') : `<span class="avatar initial" aria-hidden="true">${esc(name[0])}</span>`}<div><b>${esc(name)}</b>${visit ? `<small class="muted">Visited on ${visitDate(visit)}</small>` : ''}</div></div>`
      + `<b aria-label="${r.rating} out of 5">${stars(r.rating)}</b>${r.text ? `<p>${esc(r.text)}</p>` : ''}<small class="muted">${esc(about)}</small>${role === 'customer' && !ME.guest && !r.report && rkey(r) ? button('Report', `reportReview('${rkey(r)}')`, 'textbtn') : ''}</div>`;
  }).join('') || `<small class="muted">${empty}</small>`;
}

// ---------- after the visit: the salon and each professional are rated on their own ----------
const visitPros = (b) => [...new Set(b.items.map((i) => i.staff).filter(Boolean))];
const reviewed = (key) => S.reviews.some((r) => rkey(r) === key);
const canReview = (id) => { const b = S.bookings.find((x) => x.id === id); return !!b && b.status === 'Completed' && (!reviewed(id) || visitPros(b).some((p) => !reviewed(`${id}:${p}`))); };
function reviewFields(i, title, sub) {
  return `<fieldset class="review-part stack"><legend>${title}</legend><small class="muted">${esc(sub)}</small><label class="field">Rating<select id="rr${i}"><option value="">Choose a rating</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${n} ★</option>`).join('')}</select></label><label class="field">Review (optional)<textarea id="rt${i}" placeholder="Share your experience"></textarea></label></fieldset>`;
}
const reviewTargets = (b) => [null, ...visitPros(b)].filter((p) => !reviewed(p ? `${b.id}:${p}` : b.id));
function reviewModal(id) {
  const b = S.bookings.find((x) => x.id === id), where = salon(b.salon);
  const parts = reviewTargets(b).map((p, i) => p
    ? reviewFields(i, 'Rate your professional', `${staff(p)?.name || 'Your professional'} · ${b.items.filter((x) => x.staff === p).map((x) => x.name).join(', ')}`)
    : reviewFields(i, 'Rate the salon', `${where.name} · ${where.area}`));
  openModal('How was your visit?', `<div class="stack"><small class="muted">Visited on ${visitDate(b.date)}. Rate either one or both.</small>${parts.join('')}<label class="row"><input type="checkbox" id="rname" checked> Show my name and photo with this review</label>${button('Submit', `submitReview('${id}')`, 'btn wide')}</div>`);
}
function submitReview(id) {
  const b = S.bookings.find((x) => x.id === id && x.owner === 'demo' && x.status === 'Completed');
  if (!b) return;
  const anonymous = !$('#rname').checked, added = [];
  for (const [i, p] of reviewTargets(b).entries()) {
    const rating = Number($(`#rr${i}`).value), text = $(`#rt${i}`).value.trim();
    if (!rating) { if (text) return toast('Choose a rating to go with your words'); continue; }
    const services = [...new Set(b.items.filter((x) => !p || x.staff === p).map((x) => x.name))];
    added.push({ booking: id, salon: b.salon, rating, text, visit: b.date, services, anonymous, ...(anonymous ? {} : { author: S.profile.name }), ...(p ? { id: `${id}:${p}`, kind: 'staff', staff: [p] } : { id, staff: visitPros(b) }) });
  }
  if (!added.length) return toast('Rate the salon or your professional');
  S.reviews.push(...added); save(); closeModal(); render(); toast('Review published');
}

function reviewsPanel(list) {
  const bars = [5, 4, 3, 2, 1].map((n) => { const c = list.filter((r) => r.rating === n).length; return `<div class="rbar"><span>${n}★</span><i><b style="width:${list.length ? (c / list.length) * 100 : 0}%"></b></i><span>${c}</span></div>`; }).join('');
  return `<div class="card stack">${list.length ? `<div class="row"><strong class="total">${average(list)}</strong><small>${plural(list.length, 'rating')} · ${plural(written(list), 'written review')} from completed visits</small></div><div>${bars}</div>` : ''}${reviewList(list.slice(0, 12), 'No reviews yet.')}</div>`;
}
function setReviewScope(v) { reviewScope = v; render(); }
function reviewsTab(s) {
  if (role !== 'customer' || approvedBranches(s).length < 2) return reviewsPanel(salonReviews(s.id));
  const all = reviewScope === 'all';
  return `<div class="row wrap scope">${button(esc(s.area), "setReviewScope('branch')", all ? 'btn alt small' : 'btn small')}${button('All locations', "setReviewScope('all')", all ? 'btn small' : 'btn alt small')}</div>${reviewsPanel(all ? businessReviews(s) : salonReviews(s.id))}`;
}
function ownershipCard() {
  const b = S.workspace.business;
  if (!b) return '';
  const owner = S.workspace.team.find((m) => m.role === 'owner');
  return `<section class="section card stack">${heading('Ownership details', 'Only you can see this. Customers never do.', button('Edit', 'businessModal()', 'btn alt small'), true)}`
    + `<dl class="facts"><div><dt>Owner</dt><dd>${esc(owner?.name || '')}</dd></div><div><dt>Email</dt><dd>${esc(owner?.email || '')}</dd></div><div><dt>Phone</dt><dd>${esc(owner?.me ? S.profile.phone || 'Not added' : 'Not shown')}</dd></div><div><dt>Registered as</dt><dd>${esc(b.legal || 'Not recorded')}</dd></div></dl></section>`;
}
function businessModal() {
  const b = S.workspace.business, s = salon(S.seller), o = S.onboarding;
  openModal('Business details', `<div class="stack">${field('Business name', input('bz-name', b.name))}${field('Business type', select('bz-category', o.types, b.category || s.category))}${field('Short description', textarea('bz-description', b.description || s.description))}${field('Registered as', select('bz-legal', o.legal, b.legal || o.legal[0]))}<small class="muted">These apply to every branch.</small>${button('Save', 'saveBusinessDetails()', 'btn wide')}</div>`);
}
async function saveBusinessDetails() {
  const v = (id) => $('#' + id).value;
  if (!(await postAccount('business/profile', { name: v('bz-name'), category: v('bz-category'), description: v('bz-description'), legal: v('bz-legal') }))) return;
  closeModal(); await refresh(); toast('Business details saved');
}
async function makeMain(id) { if (await postAccount('business/branches/main', { salon: id })) { await refresh(); toast('Main branch changed'); } }

function mySalonPage() {
  const s = salon(S.seller), owner = allowed('team');
  return `${topBar(button(icon('back') + ' Settings', "go('profile')", 'backbtn'), s.approved && ['salon', s.id, `${s.name}, ${s.area}`])}${gallery(s)}${salonHead(s)}${owner ? ownershipCard() : ''}<section class="section">${salonTabs(s, true)}</section>`;
}

/** What is left before a new salon can take bookings. */
function setupChecklist() {
  const s = salon(S.seller);
  if (!s || !allowed('team')) return '';
  const steps = [
    ['Verify your business', s.verification === 'Approved' || (!editableState(s) && !missingDocs(s).length), "go('documents')"],
    ['Add your services', S.services.some((x) => x.salon === s.id && x.active), "go('services')"],
    ['Add your team and assign services', S.staff.some((a) => a.salon === s.id && a.active), "go('team')"],
    ['Check booking rules and policies', !!s.policyText, "go('profile')"],
  ];
  const done = steps.filter((x) => x[1]).length;
  if (done === steps.length && s.approved) return '';
  if (s.approved) return '';
  return `<div class="card stack setup"><div class="row between"><h2>Set up your salon</h2><small>${done} of ${steps.length} done</small></div>${steps.map(([t, ok, act]) => `<button type="button" class="setup-step ${ok ? 'done' : ''}" onclick="${act}"><span aria-hidden="true">${ok ? '✓' : '○'}</span><span class="grow">${t}</span><span class="muted">${ok ? 'Done' : 'Open'}</span></button>`).join('')}<small class="muted">${done === steps.length ? 'Waiting for the Beauty Beauty review.' : 'Customers can book once the review approves your salon.'}</small></div>`;
}

// ---------- one page per team member ----------
function openStaff(id) { staffId = id; staffTab = 'services'; go('staffmember'); }
function setStaffTab(t) { staffTab = t; render(); }
const staffServiceList = (a) => `<div class="card">${staffServices(a).map((x) => `<div class="staff-row"><b>${esc(x.name)}</b><small>${x.duration} min · ${money(x.price)}</small></div>`).join('') || '<small class="muted">No services assigned.</small>'}</div>`;
/** One row per weekday: when the shift starts and ends, or that it is a day off. */
function staffHours(a) {
  const rows = WEEK.map((d, i) => `<tr><th scope="row">${d}</th>${a.daysOff?.includes(i) ? '<td colspan="2" class="muted">Day off</td>' : `<td>${fmt(a.start)}</td><td>${fmt(a.end)}</td>`}</tr>`).join('');
  const away = (a.leave || []).filter((l) => l.to >= DAY).map((l) => `<small>Away ${pretty(l.from)} – ${pretty(l.to)}</small>`).join('');
  return `<div class="card stack"><table class="shift-table"><thead><tr><th scope="col">Day</th><th scope="col">Starts</th><th scope="col">Ends</th></tr></thead><tbody>${rows}</tbody></table><small class="muted">Break ${fmt(a.breakStart)} – ${fmt(a.breakEnd)} on working days</small>${away}</div>`;
}
function staffPage() {
  const a = staff(staffId);
  if (!a) { return '<div class="empty">That team member is no longer listed.</div>'; }
  const own = role === 'seller' && a.salon === S.seller, reviews = ratingsFor(a.id);
  const tabs = [['services', 'Services'], ['hours', 'Working hours'], ['reviews', 'Reviews']];
  if (!tabs.some(([id]) => id === staffTab)) staffTab = 'services';
  const panel = {
    services: () => staffServiceList(a),
    hours: () => staffHours(a),
    reviews: () => reviewsPanel(reviews),
  }[staffTab]();
  return `${topBar(button(icon('back') + (own ? ' Team' : ' Salon'), own ? "go('team')" : "go('salon')", 'backbtn'), salon(a.salon)?.approved && a.active && ['staff', a.id, `${a.name}, ${salon(a.salon).name}`])}`
    + `<section class="card stack person-head">${img(a.photo, 'avatar huge', a.name)}<h1>${esc(a.name)}</h1><p class="muted">${esc(a.role || a.skills.join(' · '))} · ${esc(salon(a.salon)?.area || '')}</p><b class="rating-line">${ratingLabel(reviews)}</b>${own && a.phone ? `<a href="tel:${esc(a.phone)}">${esc(a.phone)}</a>` : ''}${own && allowed('catalogue') ? button('Edit details, services and schedule', `staffModal('${a.id}')`, 'btn alt') : ''}</section>`
    + `<section class="section"><div class="tabs" role="tablist">${tabs.map(([id, t]) => `<button type="button" role="tab" aria-selected="${staffTab === id}" onclick="setStaffTab('${id}')">${t}</button>`).join('')}</div><div role="tabpanel">${panel}</div></section>`;
}

// A link such as /?register opens the form, and a new salon lands on its documents.
addEventListener('DOMContentLoaded', () => {
  if (role === 'customer' && /[?&]register\b/.test(location.search)) startRegistration();
  // A shared link: ?salon=<id> or ?staff=<id>.
  const q = new URLSearchParams(location.search), person = staff(q.get('staff')), shared = salon(person ? person.salon : q.get('salon'));
  if (shared && (role === 'customer' || (role === 'seller' && shared.id === S.seller))) {
    if (role === 'customer') { resetBooking(shared.id); }
    if (person) openStaff(person.id); else if (role === 'seller') go('mysalon');
  } else if (q.get('staff') || q.get('salon')) toast('That profile is not available here.');
  if (role === 'seller' && location.hash === '#documents') { history.replaceState(null, '', location.pathname + location.search); go('documents'); }
});
