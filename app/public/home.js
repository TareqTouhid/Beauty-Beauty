// Customer Home: hero, search, service tiles, branch results as a list or a map, and the filter screen.
// Loaded before app.html's own script, so everything here reads the app's globals only when it runs.
const GUEST_LIMIT = 20, HOME_PAGE_SIZE = 10;
const HOME_SERVICES = [
  ['Hair', 'Hair', (x) => x.category === 'Hair', '<path d="M7 3c-3 2-3 6 0 9l2 2M17 3c3 2 3 6 0 9l-2 2M9 13c-1 2-1 5 0 7M15 13c1 2 1 5 0 7M9 8c1 1 5 1 6 0"/>'],
  ['Nails', 'Nails', (x) => x.category === 'Nails', '<path d="M8 3c-2 0-3 2-3 4v10a4 4 0 0 0 8 0V7c0-2-2-4-5-4ZM16 8v9a3 3 0 0 0 6 0v-5c0-2-2-4-6-4Z"/>'],
  ['Facial', 'Facial', (x) => /facial/i.test(x.name), '<path d="M12 3c-4 0-7 3-7 8 0 6 3 10 7 10s7-4 7-10c0-5-3-8-7-8Z"/><path d="M9 10h.01M15 10h.01M9 15c2 2 4 2 6 0"/>'],
  ['Makeup', 'Makeup', (x) => x.category === 'Makeup', '<path d="M5 19 16 8l3 3L8 22H5zM14 6l2-2 4 4-2 2M4 4l1 2M3 9l3 1"/>'],
  ['Eyebrows', 'Brows', (x) => /brow/i.test(x.name), '<path d="M3 10c3-4 6-4 9-1 3-3 6-3 9 1M4 15c2-2 4-2 6 0M14 15c2-2 4-2 6 0"/>'],
  ['Lashes', 'Lashes', (x) => /lash/i.test(x.name), '<path d="M3 12c3-5 15-5 18 0-3 5-15 5-18 0Z"/><circle cx="12" cy="12" r="2.5"/><path d="m5 6-2-2m7 1V2m7 3 2-2"/>'],
  ['Waxing', 'Waxing', (x) => /wax/i.test(x.name), '<path d="M5 19c2-6 4-11 7-14 3 3 5 8 7 14M8 15h8M10 19h4"/>'],
  ['Massage', 'Massage', (x) => /massage/i.test(x.name), '<path d="M4 18c2-5 5-8 8-8s6 3 8 8M7 8c1-2 2-3 5-3s4 1 5 3M9 19h6"/>'],
  ['Bridal', 'Bridal', (x) => /bridal|bride/i.test(x.name), '<path d="M12 3 14 8l5 1-4 4 1 6-4-3-4 3 1-6-4-4 5-1z"/>'],
  ['Spa', 'Spa', (x) => x.category === 'Wellness' || /\bspa\b/i.test(x.name), '<path d="M4 17c0-3 3-5 8-5s8 2 8 5M6 20h12M8 8c-2-2 0-4 1-5M13 8c-2-2 0-4 1-5M18 9c-2-2 0-4 1-5"/>'],
];
const HOME_SORTS = [['recommended', 'Recommended'], ['rating', 'Top rated'], ['price', 'Lowest price'], ['distance', 'Nearest']];
const homeDefaults = () => ({ sort: 'recommended', rating: 0, min: '', max: '', distance: 0 });
const HOME = { q: '', typed: '', service: '', view: 'list', expanded: false, limit: HOME_PAGE_SIZE, ...homeDefaults() };
let homeFilterDraft = null;

/** The branches this viewer can browse. A visitor sees the first 20 only, in list and map alike. */
function directory() {
  const all = S.salons.filter((s) => s.approved);
  return ME.guest ? all.slice(0, GUEST_LIMIT) : all;
}
const homeService = () => HOME_SERVICES.find((x) => x[0] === HOME.service);
/** The branch's services that the chosen tile covers, or all of them. */
function homeMenu(id) {
  const tile = homeService();
  return S.services.filter((x) => x.salon === id && x.active && !x.addonFor && (!tile || tile[2](x)));
}
const homePrice = (id) => Math.min(Infinity, ...homeMenu(id).map((x) => x.price));
const homeRating = (id) => Number(average(salonReviews(id))) || 0;
function homeText(s) {
  return [s.name, s.area, s.address, ...S.services.filter((x) => x.salon === s.id && x.active).flatMap((x) => [x.name, x.category]),
    ...S.staff.filter((a) => a.salon === s.id && a.active).map((a) => a.name)].filter(Boolean).join(' ');
}
function homeMatches(list, f = HOME) {
  const min = Number(f.min) || 0, max = Number(f.max) || Infinity;
  const out = list.filter((s) => (!HOME.q || textMatch(HOME.q, homeText(s)))
    && (!HOME.service || homeMenu(s.id).length)
    && homeRating(s.id) >= f.rating
    && (!f.distance || locDistance(s.id) <= f.distance)
    && (min === 0 && max === Infinity || homeMenu(s.id).some((x) => x.price >= min && x.price <= max)));
  // Two unknowns must compare as equal, not as NaN.
  const by = (key) => (a, b) => { const x = key(a), y = key(b); return x === y ? 0 : x < y ? -1 : 1; };
  const near = by((s) => locDistance(s.id));
  if (f.sort === 'rating') return out.sort((a, b) => homeRating(b.id) - homeRating(a.id) || salonReviews(b.id).length - salonReviews(a.id).length);
  if (f.sort === 'price') return out.sort(by((s) => homePrice(s.id)));
  if (f.sort === 'distance') return out.sort(near);
  return out.sort((a, b) => !!b.featured - !!a.featured || near(a, b));
}
const homeResults = () => homeMatches(directory());
/** True when a visitor has matches past the 20 they can see. */
const homeGated = () => ME.guest && homeMatches(S.salons.filter((s) => s.approved)).length > homeResults().length;

function homeSearch(q) { HOME.q = q.trim(); HOME.typed = q; HOME.limit = HOME_PAGE_SIZE; render(); }
function homeClearSearch() { HOME.q = HOME.typed = ''; HOME.limit = HOME_PAGE_SIZE; render(); }
function homeTile(key) { HOME.service = HOME.service === key ? '' : key; HOME.limit = HOME_PAGE_SIZE; render(); }
function homeReset() { Object.assign(HOME, homeDefaults(), { q: '', typed: '', service: '', limit: HOME_PAGE_SIZE }); render(); }
function homeView(v) { HOME.view = v; HOME.expanded = false; render(); }
function homeExpand(on) { HOME.expanded = on; render(); if (on) window.scrollTo(0, 0); }
/** A card and a map pin open the same thing: that branch, on its services if one was being looked for. */
function openHomeBranch(id) {
  HOME.expanded = false;
  resetBooking(id);
  if (HOME.service) setSalonTab('services');
}
/** A visitor who takes the directory gate lands on "Create account". */
function homeRegister() { try { sessionStorage.setItem('bb-register', '1'); } catch (_) {} signIn(); }

function homeHeader(unread) {
  return `<button class="logo" onclick="go('home')">beauty<span>·</span>beauty</button><div class="cx-tools">`
    + `<button type="button" class="cx-location" aria-label="Change location, now ${esc(selectedLocation?.name || 'not set')}" onclick="locationModal()">${icon('pin')}<span>${esc(selectedLocation?.name || 'Choose area')}</span></button>`
    + (ME.guest ? '' : `<button class="iconbtn" aria-label="${unread ? 'Unread notifications' : 'Notifications'}" onclick="go('notifications')">${icon('bell')}${unread ? '<span class="notif-dot" aria-hidden="true"></span>' : ''}</button>`
      + `<button aria-label="Profile" onclick="go('profile')">${img('portrait4', 'avatar', 'Your profile')}</button>`)
    + '</div>';
}
function homeCard(s) {
  const price = homePrice(s.id), reviews = salonReviews(s.id);
  return `<button type="button" class="card cx-card" onclick="openHomeBranch('${s.id}')">${img(s.photo, 'cx-photo', '')}<span class="cx-body">`
    + `<span class="cx-who"><b class="cx-name">${esc(s.name)}</b><span class="cx-area">${esc(s.area)}${Number.isFinite(locDistance(s.id)) ? ' · ' + kmTo(s.id) : ''}</span></span>`
    + `<span class="cx-worth"><span class="cx-rating">${reviews.length ? `<b>★ ${average(reviews)}</b> (${reviews.length})` : 'New'}</span>`
    + `<span class="cx-price">${Number.isFinite(price) ? `${HOME.service ? esc(HOME.service) : 'From'} <b>${money(price)}</b>` : 'Price unavailable'}</span></span></span></button>`;
}
/** The next visit, as the previous Home showed it: service and specialist beside the date and times. */
function homeAppointment() {
  const b = ME.guest ? null : S.bookings.filter((x) => x.owner === 'demo' && isUpcoming(x)).sort(soonest)[0];
  if (!b) return '';
  const s = salon(b.salon), a = staff(b.items[0].staff);
  return `<article class="bench-upcoming cx-appt"><div class="summary"><span class="label">Upcoming appointment</span><h3>${esc(b.items.map((i) => i.name).join(' + '))}</h3><small>${esc(s.name)} · ${esc(s.area)}</small>`
    + `<div class="person">${img(a?.photo || 'portrait1', 'avatar', 'Specialist')}<div><b>${esc(a?.name || 'Your specialist')}</b><small>${esc(b.status)}</small></div></div></div>`
    + `<button type="button" class="detail" aria-label="Open your appointment" onclick="bookingDetail('${b.id}')"><b>${pretty(b.date)}</b><div class="times"><b>${fmt(b.start)}</b><small>${b.end - b.start} min</small><b>${fmt(b.end)}</b></div>`
    + `<div class="price"><i>${icon('money')}</i><b>${money(b.total)}</b></div></button></article>`;
}
function homeMap(list) {
  const points = homePoints(list);
  if (typeof queueMicrotask === 'function') queueMicrotask(mountHomeMap);
  const all = [selectedLocation, ...points], lats = all.map((p) => p.lat), lngs = all.map((p) => p.lng);
  const pos = (p) => `left:${12 + 76 * (p.lng - Math.min(...lngs)) / Math.max(0.01, Math.max(...lngs) - Math.min(...lngs))}%;top:${84 - 66 * (p.lat - Math.min(...lats)) / Math.max(0.01, Math.max(...lats) - Math.min(...lats))}%`;
  const control = HOME.expanded
    ? `<button type="button" class="cx-mapbtn" aria-label="Close expanded map" onclick="homeExpand(false)">${icon('close')}</button>`
    : `<button type="button" class="cx-mapbtn" aria-label="Expand map" onclick="homeExpand(true)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3"/></svg></button>`;
  return `<div class="cx-map${HOME.expanded ? ' expanded' : ''}"><div class="map-panel" aria-label="Illustrative salon location map"><div class="map-grid"></div><div class="map-road r1"></div><div class="map-road r2"></div><div class="map-road r3"></div>`
    + `<div class="map-user" style="${pos(selectedLocation)}" title="Your selected location"></div>`
    + points.map((p) => `<button class="map-marker" style="${pos(p)}" aria-label="Open ${esc(p.name)}, ${esc(p.area)}" onclick="openHomeBranch('${p.id}')"><i></i><span>${esc(p.area)}</span></button>`).join('')
    + (points.length ? '' : '<span class="cx-mapnote">No salons to show near this area.</span>')
    + `<div class="cx-streets"></div></div>${control}</div>`;
}
const homePoints = (list) => list.map((s) => ({ ...(salonCoords[s.id] || { lat: s.lat, lng: s.lng }), id: s.id, name: s.name, area: s.area }))
  .filter((p) => p.lat !== undefined && locDistance(p.id) < 50);

// ---------- the street map ----------
const HOME_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
let homeStreets = null, homeLeafletAsked = false;
/** Leaflet is fetched the first time somebody looks at the map. Without it, the drawn map stays. */
function loadLeaflet() {
  if (homeLeafletAsked || !document.head) return;
  homeLeafletAsked = true;
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/leaflet.css' });
  const js = Object.assign(document.createElement('script'), { src: 'vendor/leaflet.js', onload: mountHomeMap, onerror: () => { homeLeafletAsked = false; } });
  document.head.append(css, js);
}
/** One map, kept between renders and moved into the new screen, so panning and zoom survive. */
function mountHomeMap() {
  const slot = document.querySelector?.('.cx-streets');
  if (!slot) return;
  const L = window.L;
  if (!L) return loadLeaflet();
  if (!homeStreets) {
    const node = Object.assign(document.createElement('div'), { className: 'cx-leaflet', dir: 'ltr' });
    slot.append(node);
    const map = L.map(node, { zoomControl: false });
    let loaded = false;
    L.tileLayer(HOME_TILES, { maxZoom: 19, referrerPolicy: 'origin', attribution: '© OpenStreetMap contributors' })
      .on('tileload', () => { loaded = true; node.classList.remove('notiles'); })
      .on('tileerror', () => { if (!loaded) node.classList.add('notiles'); }).addTo(map);
    L.control.zoom({ position: 'topleft' }).addTo(map);
    homeStreets = { node, map, pins: L.layerGroup().addTo(map), shown: '' };
  } else slot.append(homeStreets.node);
  const { map, pins } = homeStreets;
  slot.closest('.cx-map').classList.add('live');
  map.invalidateSize();
  const points = homePoints(homeResults()), here = [selectedLocation.lat, selectedLocation.lng];
  const wanted = [here, HOME.service, HOME.expanded, ...points.map((p) => p.id)].join();
  if (wanted === homeStreets.shown) return;
  homeStreets.shown = wanted;
  pins.clearLayers();
  // The view comes first: a marker has no element until the map has one.
  map.fitBounds([here, ...points.map((p) => [p.lat, p.lng])], { padding: [48, 48], maxZoom: 14 });
  L.marker(here, { icon: L.divIcon({ className: 'cx-here', iconSize: [16, 16] }), interactive: false, keyboard: false }).addTo(pins);
  for (const p of points) {
    const price = homePrice(p.id), label = `${p.name}, ${p.area}`;
    L.marker([p.lat, p.lng], { title: label, icon: L.divIcon({ className: 'cx-pinwrap', iconSize: null, html: `<span class="cx-pin">${Number.isFinite(price) ? money(price) : esc(p.area)}</span>` }) })
      .on('click', () => openHomeBranch(p.id)).on('keypress', (e) => { if (e.originalEvent.key === 'Enter') openHomeBranch(p.id); }).addTo(pins).getElement()?.setAttribute('aria-label', 'Open ' + label);
  }
}
function homePage() {
  const list = homeResults(), gated = homeGated(), map = HOME.view === 'map', count = list.length;
  const tile = homeService();
  const filtersOn = HOME.sort !== 'recommended' || HOME.rating || HOME.min || HOME.max || HOME.distance;
  const tab = (id, label) => `<button type="button" role="tab" aria-selected="${HOME.view === id}" onclick="homeView('${id}')">${label}</button>`;
  return `<div class="cx-page"><section class="cx-hero"><h1>Beauty, on your terms.</h1>`
    + `<form class="cx-search" role="search" onsubmit="event.preventDefault();homeSearch(this.q.value)">${icon('search')}<input name="q" type="search" autocomplete="off" aria-label="Search salons, services, professionals or locations" placeholder="Salon, service, person or area" value="${esc(HOME.typed)}" oninput="HOME.typed=this.value;if(!this.value&&HOME.q)homeClearSearch()"><button type="submit" class="btn small">Search</button></form></section>`
    + `<section class="cx-tiles" aria-label="Services">${HOME_SERVICES.map(([key, label, , path]) => `<button type="button" class="cx-tile" aria-pressed="${HOME.service === key}" onclick="homeTile('${key}')"><span><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg></span>${label}</button>`).join('')}</section>`
    + draftCard() + homeAppointment()
    + `<section class="cx-results"><div class="cx-results-head"><div><h2>Salons around you</h2><small role="status">Showing ${count} salon${count === 1 ? '' : 's'}${tile ? ' for ' + tile[0] : ''}</small></div>`
    + `<button type="button" class="cx-filterbtn${filtersOn ? ' on' : ''}" aria-label="Filter" title="Filter" onclick="openHomeFilters()"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h10m4 0h4M3 17h4m4 0h10"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></button></div>`
    + `<div class="tabs" role="tablist" aria-label="Salon results view">${tab('list', 'List view')}${tab('map', 'Map view')}</div>`
    + (map ? homeMap(list)
      : (count ? `<div class="cx-list${gated ? ' gated' : ''}">${(ME.guest ? list : list.slice(0, HOME.limit)).map(homeCard).join('')}</div>` : `<div class="empty">No salons match.<br>${button('Clear search and filters', 'homeReset()', 'btn small')}</div>`)
        + (gated ? `<div class="cx-gate${count ? ' faded' : ''}"><button type="button" class="btn wide" onclick="homeRegister()">Register to discover all salons</button></div>` : '')
        + (ME.guest ? `<div class="card cx-owner"><b>Are you a salon owner?</b><p>Bring your salon to Beauty Beauty and meet your next customers.</p>${button('List your salon', 'startRegistration()', 'btn alt wide')}</div>` : ''))
    + '</section>'
    + (HOME.expanded ? '' : `<button type="button" class="cx-ai" aria-label="AI Concierge" onclick="go('concierge')"><span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1 5 4 8 9 9-5 1-8 4-9 9-1-5-4-8-9-9 5-1 8-4 9-9Z"/></svg></span></button>`)
    + '</div>';
}
/** A signed-in customer gets the next branches as they reach the end of the list. */
function homeMore() {
  if (ME.guest || role !== 'customer' || page !== 'home' || HOME.view !== 'list') return;
  const box = document.querySelector('.cx-list');
  if (!box || box.getBoundingClientRect().bottom > window.innerHeight + 240) return;
  const list = homeResults();
  if (HOME.limit >= list.length) return;
  const next = list.slice(HOME.limit, HOME.limit + HOME_PAGE_SIZE);
  HOME.limit += next.length;
  box.insertAdjacentHTML('beforeend', next.map(homeCard).join(''));
  if (lang === 'ar') window.trAll?.(box);
}
addEventListener('scroll', homeMore, { passive: true });

// ---------- the filter screen ----------
function openHomeFilters() { homeFilterDraft = { sort: HOME.sort, rating: HOME.rating, min: HOME.min, max: HOME.max, distance: HOME.distance }; HOME.expanded = false; go('filters'); }
function setHomeFilter(key, value) { homeFilterDraft[key] = value; render(); }
function resetHomeFilters() { homeFilterDraft = homeDefaults(); render(); }
function applyHomeFilters() {
  const { min, max } = homeFilterDraft;
  if (min && max && Number(min) > Number(max)) return toast('The lowest price is above the highest');
  Object.assign(HOME, homeFilterDraft, { limit: HOME_PAGE_SIZE });
  homeFilterDraft = null;
  go('home');
}
/** The slider's ends: the cheapest and dearest service this viewer can browse, in tens. */
function homePriceBounds() {
  const ids = new Set(directory().map((s) => s.id));
  const prices = S.services.filter((x) => ids.has(x.salon) && x.active && !x.addonFor).map((x) => x.price);
  const low = prices.length ? Math.floor(Math.min(...prices) / 10) * 10 : 0;
  return [low, Math.max(low + 10, prices.length ? Math.ceil(Math.max(...prices) / 10) * 10 : 10)];
}
/** Moves one end of the price range. The ends cannot cross, and an end left at its limit means no limit. */
function homePriceSlide(el, key) {
  const box = el.parentElement, [a, b] = box.querySelectorAll('input'), low = Number(el.min), high = Number(el.max);
  if (Number(a.value) > Number(b.value)) el.value = key === 'min' ? b.value : a.value;
  homeFilterDraft.min = Number(a.value) > low ? a.value : '';
  homeFilterDraft.max = Number(b.value) < high ? b.value : '';
  const at = (v) => 100 * (v - low) / (high - low);
  box.style.setProperty('--from', at(a.value) + '%');
  box.style.setProperty('--to', at(b.value) + '%');
  box.classList.toggle('high', at(a.value) > 50);
  box.parentElement.querySelector('.cx-from').textContent = money(Number(a.value));
  box.parentElement.querySelector('.cx-to').textContent = money(Number(b.value));
}
function filtersPage() {
  const f = homeFilterDraft || (homeFilterDraft = homeDefaults());
  const group = (title, key, options) => `<fieldset class="cx-group"><legend>${title}</legend><div class="cx-choices">${options.map(([v, label]) => `<button type="button" class="chip${f[key] === v ? ' active' : ''}" aria-pressed="${f[key] === v}" onclick="setHomeFilter('${key}',${typeof v === 'number' ? v : `'${v}'`})">${label}</button>`).join('')}</div></fieldset>`;
  const [low, high] = homePriceBounds(), from = Number(f.min) || low, to = Number(f.max) || high;
  const at = (v) => 100 * (Math.min(high, Math.max(low, v)) - low) / (high - low);
  const thumb = (key, label, v) => `<input type="range" class="cx-${key}" aria-label="${label}" min="${low}" max="${high}" step="10" value="${v}" oninput="homePriceSlide(this,'${key}')">`;
  return `<div class="cx-page cx-filters"><div class="cx-filters-head"><button type="button" class="iconbtn" aria-label="Back" onclick="go('home')">${icon('back')}</button><h1>Filter salons</h1></div>`
    + `<div class="cx-groups">${group('Sort by', 'sort', HOME_SORTS)}${group('Minimum rating', 'rating', [[0, 'Any rating'], [4.5, '4.5 and up'], [4.8, '4.8 and up']])}`
    + `<fieldset class="cx-group"><legend>Price range</legend><div class="cx-range-values"><span class="cx-from">${money(from)}</span><span class="cx-to">${money(to)}</span></div>`
    + `<div class="cx-range${at(from) > 50 ? ' high' : ''}" style="--from:${at(from)}%;--to:${at(to)}%">${thumb('min', 'Lowest price', from)}${thumb('max', 'Highest price', to)}</div></fieldset>`
    + `${group('Distance', 'distance', [[0, 'Any distance'], [5, 'Within 5 km'], [10, 'Within 10 km']])}</div>`
    + `<div class="cx-apply">${button('Reset', 'resetHomeFilters()', 'btn alt')}${button('Show results', 'applyHomeFilters()', 'btn')}</div></div>`;
}
