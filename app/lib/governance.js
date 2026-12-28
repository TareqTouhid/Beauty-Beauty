// Admin-governed lifecycles. Pure rules, no I/O.
export const DEFAULT_CATEGORIES = ['Hair', 'Nails', 'Skin', 'Makeup', 'Wellness'];
export const VERIFICATION = ['Draft', 'Submitted', 'Under review', 'More info required', 'Approved', 'Rejected'];
export const LISTING = ['Unlisted', 'Listed', 'Suspended'];

/** Verification (is the business genuine) and listing (is it visible) are separate. `approved` is derived. */
export function salonStatus(salon) {
  const verification = salon.verification || (salon.approved ? 'Approved' : 'Submitted');
  const listing = salon.listing || (salon.approved ? 'Listed' : 'Unlisted');
  return { verification, listing, approved: verification === 'Approved' && listing === 'Listed' };
}

export const CASE_STATUSES = ['New', 'Assigned', 'In progress', 'Waiting', 'Escalated', 'Resolved', 'Closed'];
export const caseStatus = (s) => (s === 'Open' || !s ? 'New' : s);
export function canMoveCase(from, to) {
  from = caseStatus(from);
  if (!CASE_STATUSES.includes(to) || to === from || to === 'New' || from === 'Closed') return false;
  if (to === 'Closed') return from === 'Resolved';
  if (from === 'Resolved') return to === 'In progress';
  return true;
}

export const REFUND_NEXT = { Requested: ['Under review'], 'Under review': ['Approved', 'Rejected'], Approved: ['Processing'], Processing: ['Succeeded', 'Failed'], Failed: ['Processing'] };
export const PAYOUT_NEXT = { Scheduled: ['Processing'], Processing: ['Paid', 'Failed'] };

const money = (n) => Math.round(n * 100) / 100;
/** Money collected for a booking, less refunds already paid back. */
export function collected(bookingId, ledger) {
  return money(ledger.filter((l) => l.booking === bookingId).reduce((n, l) => n + (/^(Capture|Collected)|fee/.test(l.type) ? l.amount : /^Refund/.test(l.type) ? -l.amount : 0), 0));
}
/** What the platform owes a salon, using the commission agreed on each booking. */
export function salonBalance(salon, bookings, ledger, payouts, commission) {
  let captured = 0, net = 0;
  for (const b of bookings.filter((x) => x.salon === salon)) {
    // Money the salon took at its own counter is not owed to it by the platform.
    const atSalon = ledger.filter((l) => l.booking === b.id && /^Collected/.test(l.type)).reduce((n, l) => n + l.amount, 0);
    const c = Math.max(0, collected(b.id, ledger) - atSalon);
    captured += c; net += c * (1 - (b.policy?.commission ?? commission) / 100);
  }
  const paid = payouts.filter((p) => p.salon === salon && p.status !== 'Failed').reduce((n, p) => n + p.amount, 0);
  return { captured: money(captured), net: money(net), paid: money(paid), outstanding: money(Math.max(0, net - paid)) };
}

/** What each admin role may change. The first admin is the owner. */
export const ADMIN_ROLES = {
  owner: ['settings', 'salons', 'catalogue', 'reviews', 'cases', 'money', 'announcements', 'ai', 'accounts'],
  moderator: ['salons', 'catalogue', 'reviews', 'announcements', 'ai'],
  support: ['cases', 'reviews', 'accounts'],
  finance: ['money'],
};

/** What each role inside a business may do. The server enforces this; the app only hides what would be refused. */
export const MEMBER_ROLES = {
  owner: ['bookings', 'money', 'catalogue', 'clients', 'team'],
  manager: ['bookings', 'money', 'catalogue', 'clients'],
  receptionist: ['bookings', 'money', 'clients'],
  professional: ['bookings'],
  finance: ['money'],
};
