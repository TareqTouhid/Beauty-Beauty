// Server-side scheduling rules. Pure functions: no I/O, easy to test.
// Mirrors the prototype's plan() logic but validates a proposed booking
// instead of searching for one, so the client can never be trusted on
// availability or price.

export const BUFFER_MIN = 10;
export const LIVE_STATUSES_EXCLUDED = ['Cancelled', 'Declined', 'No-show', 'Completed'];
export const isLive = (b) => !LIVE_STATUSES_EXCLUDED.includes(b.status);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const num = (x) => typeof x === 'number' && Number.isFinite(x);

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
  if (salon.closedDays?.includes(new Date(b.date + 'T00:00:00Z').getUTCDay())) return 'The salon is closed on this day.';
  if (salon.openTime !== undefined && (b.start < salon.openTime || b.end > salon.closeTime)) return 'This time is outside opening hours.';

  let prev = null;
  let sum = 0;
  for (let idx = 0; idx < b.items.length; idx++) {
    const it = b.items[idx];
    const svc = services.get(it.service);
    if (!svc || !svc.active || svc.salon !== b.salon) return 'A selected service is unavailable.';
    const st = staff.get(it.staff);
    if (!st || !st.active || st.salon !== b.salon) return 'The selected professional is unavailable.';
    if (!st.skills.includes(svc.category)) return 'The professional does not offer this service.';
    if (!num(it.start) || !num(it.end)) return 'Invalid appointment time.';
    if (it.end - it.start !== svc.duration) return 'Service duration mismatch.';
    if (it.start < st.start || it.end > st.end) return 'Outside the professional\'s working hours.';
    if (it.start < st.breakEnd && it.end > st.breakStart) return 'The professional is on a break at this time.';
    if (it.resource !== svc.resource) return 'Resource mismatch.';
    if (prev && it.start < prev.end + (ctx.buffer ?? BUFFER_MIN)) return `Services need a ${ctx.buffer ?? BUFFER_MIN} minute gap between them.`;
    // Price integrity: new bookings pay list price; reschedules keep the price originally agreed.
    const expected = existing ? (existing.items[idx]?.price ?? svc.price) : svc.price;
    if (it.price !== expected) return 'Price mismatch.';
    sum += it.price;
    prev = it;
  }
  if (b.start !== b.items[0].start || b.end !== b.items[b.items.length - 1].end) return 'Booking times do not match its services.';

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

/** Allowed salon-side status transitions and the payment state each one produces. */
export const SELLER_TRANSITIONS = {
  Requested: { Confirmed: null, Declined: 'Released' },
  // Check-in records attendance only. Taking the money is a separate event (the capture and collect actions).
  Confirmed: { 'Checked in': null, 'No-show': 'Released' },
  'Checked in': { 'In service': null },
  'In service': { Completed: null },
};

/** Fee kept when a booking is cancelled inside the window agreed at booking time. */
export function cancellationFee(booking, policy, today) {
  const hoursUntil = (Date.parse(booking.date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 36e5 + booking.start / 60;
  return hoursUntil < policy.cancelHours ? Math.min(booking.deposit ?? booking.total, policy.fee) : 0;
}
