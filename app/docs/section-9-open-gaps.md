## 9. Open gaps (not solved yet)

Found while reading the code for the feature/edge-case doc. Paste into the Claude Doc "Beauty Beauty: feature lists and edge cases" (replace pending block msz6phnpvej.414).

| # | Gap | What happens today | Suggested fix |
|---|---|---|---|
| G1 | (Fixed)  Buffer between services in one booking | Server only checks no overlap; the 10-minute buffer is client-planner only | Enforce in validateBooking |
| G2 | One appointment per category at a time | Resource = category, so several specialists can't work in parallel | Model resources per chair/station |
| G3 | (Fixed)  Ledger amounts client-authored | Server checks scope and max (1e6), not exact amount | Compute on server |
| G4 | (Fixed)  Coupon check loose | Server bounds total vs best active coupon, not the applied code | Server-side coupon lookup |
| G5 | (Fixed)  Coupon codes global | Keyed by code alone; two salons can overwrite; customers get all active codes | Key by salon+code, send only applicable |
| G6 | (Fixed)  Payouts and priceHistory not saved | No server handler, lost on reload | Add server storage |
| G7 | (Fixed)  Cancellation window not enforced | cancelHours is documented only; refund/fee computed in client | Enforce on server |
| G8 | Suspend salon / shift changes leave old bookings | Validation only on new or rescheduled bookings | Flag or re-check affected bookings |
| G9 | (Fixed)  No customer waitlist join | Waitlist seeded only | Add join action |
| G10 | Salon sees "Payment pending" booking (confirm) | Only the notification is withheld; README says salon told only on success | Decide hide vs label |
| G11 | Arabic/RTL partial | App itself says translation is partial | Finish strings |
| G12 | Demo date vs real time | BB_TODAY fixed (2027-01-24) while hold expiry uses real time; dates timezone-free | One clock, store time zones |
| G13 | Simulated / not built | No real gateway, SMS/email/WhatsApp, live LLM concierge/judge, deploy | Backlog |
| G14 | Pages simulator not reviewed | pages-build copy not read | Review separately |
| G15 | Test count mismatch | Notes say 10 API tests, file has 14 | Update notes |
