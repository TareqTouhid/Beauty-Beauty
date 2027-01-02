// Server-side scheduling rules. Pure functions: no I/O, easy to test.
// Mirrors the prototype's plan() logic but validates a proposed booking
// instead of searching for one, so the client can never be trusted on
// availability or price.

/** Minutes a customer may be late before the salon may shorten or move the appointment. */
/** Wrong check-in codes allowed before entry is blocked for CODE_LOCK_MIN minutes. */
export const CODE_TRIES = 5;
export const CODE_LOCK_MIN = 15;
export const LATE_GRACE_MIN = 15;
export const BUFFER_MIN = 10;
export const LIVE_STATUSES_EXCLUDED = ['Cancelled', 'Declined', 'No-show', 'Completed'];
export const isLive = (b) => !LIVE_STATUSES_EXCLUDED.includes(b.status);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const num = (x) => typeof x === 'number' && Number.isFinite(x);

const weekday = (date) => new Date(date + 'T00:00:00Z').getUTCDay();

/** Why this professional cannot take this service at this time, or null. */
export function staffIssue(st, svc, date, item) {
  if (!st || !st.active) return 'The selected professional is unavailable.';
  // Services assigned one by one win over the broader category skills.
  if (!(st.services?.length ? st.services.includes(item.service) : (svc.needs || [svc.category]).every((c) => st.skills.includes(c)))) return 'The professional does not offer this service.';
  if (st.daysOff?.includes(weekday(date))) return 'The professional does not work on this day.';
  if (st.leave?.some((l) => date >= l.from && date <= l.to)) return 'The professional is away on this day.';
  if (item.start < st.start || item.end > st.end) return 'Outside the professional\'s working hours.';
  if (item.start < st.breakEnd && item.end > st.breakStart) return 'The professional is on a break at this time.';
  if (st.blocks?.some((x) => x.date === date && item.start < x.end && item.end > x.start)) return 'The professional has blocked this time.';
  return null;
}

/** Why a booking already made no longer fits the salon's hours or its team's schedules, or null. */
export function scheduleIssue(b, { services, staff, salons }) {
  const salon = salons.get(b.salon);
  if (salon?.closedDays?.includes(weekday(b.date))) return 'The salon is closed on this day.';
  if (salon?.openTime !== undefined && (b.start < salon.openTime || b.end > salon.closeTime)) return 'This time is outside opening hours.';
  for (const item of b.items) {
    const svc = services.get(item.service);
    const issue = svc && staffIssue(staff.get(item.staff), svc, b.date, item);
    if (issue) return issue;
  }
  return null;
}

/** A no-show can only be recorded once the grace period after the start time has passed. */
export const noShowOpen = (b, today, nowMin) => b.date < today || (b.date === today && nowMin >= b.start + LATE_GRACE_MIN);

/**
 * @param b       proposed booking (server shape)
 * @param ctx     { today, services: Map, staff: Map, salons: Map, bookings: [] (all bookings of this salon),
 *                  coupons: [], existing?: booking being rescheduled }
 * @returns error string, or null when the booking is valid.
 */
export function validateBooking(b, ctx) {
  const { today, services, staff, salons, bookings, coupons, existing } = ctx;
  const salon = salons.get(b.salon);
  if (!salon || !salon.approved) return 'This salon is not accepting bookings.';
  if (typeof b.date !== 'string' || !DATE_RE.test(b.date)) return 'Invalid date.';
  if (b.date < today) return 'This date is in the past.';
  if ((Date.parse(b.date) - Date.parse(today)) / 864e5 > (ctx.maxDays ?? 180)) return `Bookings open ${ctx.maxDays ?? 180} days ahead.`;
  if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 8) return 'Choose between 1 and 8 services.';
  if (salon.slotStep && b.start % salon.slotStep !== 0) return `Appointments here start every ${salon.slotStep} minutes.`;
  if (salon.closedDays?.includes(weekday(b.date))) return 'The salon is closed on this day.';
  if (salon.openTime !== undefined && (b.start < salon.openTime || b.end > salon.closeTime)) return 'This time is outside opening hours.';

  let prev = null;
  let sum = 0;
  for (let idx = 0; idx < b.items.length; idx++) {
    const it = b.items[idx];
    const svc = services.get(it.service);
    if (!svc || !svc.active || svc.salon !== b.salon) return 'A selected service is unavailable.';
    const st = staff.get(it.staff);
    if (!st || !st.active || st.salon !== b.salon) return 'The selected professional is unavailable.';
    if (!num(it.start) || !num(it.end)) return 'Invalid appointment time.';
    if (it.end - it.start !== svc.duration) return 'Service duration mismatch.';
    const unfit = staffIssue(st, svc, b.date, it);
    if (unfit) return unfit;
    if (it.resource !== svc.resource) return 'Resource mismatch.';
    if (prev && it.start < prev.end + (ctx.buffer ?? BUFFER_MIN)) return `Services need a ${ctx.buffer ?? BUFFER_MIN} minute gap between them.`;
    // Price integrity: new bookings pay list price; reschedules keep the price originally agreed.
    const expected = existing ? (existing.items[idx]?.price ?? svc.price) : svc.price;
    if (it.price !== expected) return 'Price mismatch.';
    sum += it.price;
    prev = it;
  }
  if (b.start !== b.items[0].start || b.end !== b.items[b.items.length - 1].end) return 'Booking times do not match its services.';
  // An add-on is only sold together with its service, or with one of that service's variants.
  for (const it of b.items) {
    const needs = services.get(it.service).addonFor;
    if (needs && !b.items.some((o) => o.service === needs || services.get(o.service).variantOf === needs)) return 'An add-on needs its main service in the same booking.';
  }

  if (existing) {
    if (b.total !== existing.total) return 'Total cannot change when rescheduling.';
  } else {
    let percent = 0;
    if (b.coupon) {
      const c = coupons.find((x) => x.active && x.salon === b.salon && x.code === b.coupon);
      if (!c) return 'That coupon is not valid for this salon.';
      percent = c.percent;
    }
    const due = Math.round((sum - Math.round(sum * percent) / 100) * 100) / 100;
    if (!num(b.total) || Math.abs(b.total - due) > 0.01) return 'Total does not match the selected services.';
  }

  // Conflicts with other live bookings in the same salon on that date.
  // The turnaround buffer also applies between different bookings that share a professional or resource.
  const gap = ctx.buffer ?? BUFFER_MIN;
  for (const o of bookings) {
    if (o.id === b.id || o.salon !== b.salon || o.date !== b.date || !isLive(o)) continue;
    for (const oi of o.items) {
      const oEnd = oi.end + (o.delay || 0);
      for (const it of b.items) {
        if (it.start < oEnd + gap && it.end + gap > oi.start && (it.staff === oi.staff || it.resource === oi.resource)) {
          return 'This time is no longer available.';
        }
      }
    }
  }
  return null;
}

/** Whether the person attending already has a live appointment, at any salon or branch, that overlaps this one.
 *  The buffer is a professional's turnaround, so back-to-back is fine here. A walk-in has no account to check. */
export function customerBusy(b, owner, bookings) {
  if (!owner) return false;
  const guest = (x) => { const g = String(x.guest || '').trim().toLowerCase(); return g === String(x.customer || '').trim().toLowerCase() ? '' : g; };
  return bookings.some((o) => o.id !== b.id && o.__owner === owner && o.date === b.date && isLive(o) && guest(o) === guest(b) && b.start < o.end && o.start < b.end);
}

/** Allowed salon-side status transitions and the payment state each one produces. */
export const SELLER_TRANSITIONS = {
  Requested: { Confirmed: null, Declined: 'Released' },
  // Check-in records attendance only. Taking the money is a separate event (the capture and collect actions).
  Confirmed: { 'Checked in': null, 'No-show': 'Released' },
  'Checked in': { 'In service': null },
  'In service': { Completed: null },
};

/** True once the free cancellation period agreed at booking time has passed: fewer than cancelHours from now to the start. */
export function insideCancelWindow(booking, policy, today, nowMin = 0) {
  return (Date.parse(booking.date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 36e5 + (booking.start - nowMin) / 60 < policy.cancelHours;
}

/** Fee kept when a booking is cancelled inside the window agreed at booking time. */
export function cancellationFee(booking, policy, today, nowMin = 0) {
  return insideCancelWindow(booking, policy, today, nowMin) ? Math.min(booking.deposit ?? booking.total, policy.fee) : 0;
}

/** Builds the booking that would result from starting at `start`, or null if validateBooking would refuse it.
 *  Search and enforcement share that one function, so a listed time can never be one the server rejects for its schedule. */
export function planSlot(ctx, { salon, services: ids, date, start, staff: pref = 'any', ignore = null }) {
  const { services, staff, buffer = BUFFER_MIN, today, nowMin } = ctx;
  if (!Array.isArray(ids) || !ids.length || (date === today && nowMin !== undefined && start < nowMin)) return null;
  const moving = ignore ? ctx.bookings.find((b) => b.id === ignore) : null;
  const items = [];
  let time = start;
  for (const id of ids) {
    const svc = services.get(id);
    if (!svc) return null;
    const price = moving?.items[items.length]?.price ?? svc.price;
    let placed = null;
    for (const a of staff.values()) {
      if (a.salon !== salon || (pref !== 'any' && pref !== a.id)) continue;
      const item = { service: id, name: svc.name, staff: a.id, start: time, end: time + svc.duration, price, resource: svc.resource };
      const trial = [...items, item];
      const total = trial.reduce((n, i) => n + i.price, 0);
      // While searching, the price is whatever the items add up to; a moved booking keeps its own total.
      const candidate = { id: ignore || '__slot', salon, date, start, end: item.end, items: trial, total };
      const rules = moving ? { ...ctx, existing: { items: trial, total } } : { ...ctx, existing: undefined };
      if (!validateBooking(candidate, rules)) { placed = item; break; }
    }
    if (!placed) return null;
    items.push(placed);
    time = placed.end + buffer;
  }
  const total = moving ? moving.total : items.reduce((n, i) => n + i.price, 0);
  return { start, end: items.at(-1).end, items, total };
}

/** The appointment as it would be after the salon changes its services or professional. Same start time.
 *  Services already on the booking keep the price agreed; new ones are charged at today's price. */
export function planChange(ctx, booking, ids, pref = 'any') {
  const { services, staff, buffer = BUFFER_MIN } = ctx;
  if (!Array.isArray(ids) || !ids.length || ids.length > 8) return { error: 'Choose between 1 and 8 services.' };
  // Add-ons are checked against the whole list at the end; services already booked may since have been archived.
  const lenient = new Map([...services].map(([k, v]) => [k, { ...v, addonFor: undefined, active: v.active || booking.items.some((i) => i.service === k) }]));
  const unused = [...booking.items];
  const items = [];
  let time = booking.start, error = 'This time is no longer available.';
  for (const id of ids) {
    const svc = services.get(id);
    if (!svc || svc.salon !== booking.salon) return { error: 'A selected service is unavailable.' };
    const at = unused.findIndex((i) => i.service === id);
    const was = at < 0 ? null : unused.splice(at, 1)[0];
    // Keep the same professional where possible.
    const team = [...staff.values()].filter((a) => a.salon === booking.salon && (pref === 'any' || a.id === pref))
      .sort((a, b) => (b.id === was?.staff) - (a.id === was?.staff));
    let placed = null;
    for (const a of team) {
      const item = { service: id, name: svc.name, staff: a.id, start: time, end: time + svc.duration, price: was?.price ?? svc.price, resource: svc.resource };
      const trial = [...items, item];
      const total = trial.reduce((n, i) => n + i.price, 0);
      const bad = validateBooking({ ...booking, items: trial, end: item.end, total }, { ...ctx, services: lenient, existing: { items: trial, total } });
      if (!bad) { placed = item; break; }
      error = bad;
    }
    if (!placed) return { error };
    items.push(placed);
    time = placed.end + buffer;
  }
  for (const i of items) {
    const needs = services.get(i.service).addonFor;
    if (needs && !items.some((o) => o.service === needs || services.get(o.service).variantOf === needs)) return { error: 'An add-on needs its main service in the same booking.' };
  }
  return { items, end: items.at(-1).end, sum: items.reduce((n, i) => n + i.price, 0) };
}

/** Every start time that can be booked on that day. Listing a time does not reserve it. */
export function listSlots(ctx, query) {
  const team = [...ctx.staff.values()].filter((a) => a.salon === query.salon && a.active);
  if (!team.length) return [];
  const only = { ...ctx, bookings: ctx.bookings.filter((b) => b.salon === query.salon && (b.date === query.date || b.id === query.ignore)) };
  const out = [];
  for (let m = Math.ceil(Math.min(...team.map((a) => a.start)) / 15) * 15; m < Math.max(...team.map((a) => a.end)); m += 15) {
    const slot = planSlot(only, { ...query, start: m });
    if (slot) out.push(slot);
  }
  return out;
}
