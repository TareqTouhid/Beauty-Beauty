# Beauty Beauty — connected app (Customer + Salon + Admin)

One real web app with a backend. Three roles share one database and one booking engine:
a customer booking shows up on the salon calendar and in the admin ledger.

## Run (Windows)
1. Install Node.js 22.13 or newer.
2. Double-click `start.cmd` (or run `node server.js` in this folder).
3. First run prints three demo accounts and a random password **once**. Copy it.
   Set your own with `set BB_DEMO_PASSWORD=...` before the first start.
4. Open http://localhost:3000 — customers, salons and admin all sign in on the same page and land in their own app.

No `npm install` needed (zero dependencies: `node:http`, `node:sqlite`, `node:crypto`).
Tests: `npm test`.

**Three-view simulator:** open http://localhost:3000/simulator, enter the demo password once, and you get the Customer, Salon and Admin apps side by side, all live-synced. The scenario buttons cover the happy path, declined payment (booking is kept and held 15 min, then retry/cancel), two customers racing for one slot, salon delay, cancel and no-show.

## Environment
`PORT` (3000) · `BB_DB` (default `data/beauty.db`) · `BB_DEMO_PASSWORD` · `NODE_ENV=production` (Secure cookies).

## How it works
- `server.js` — HTTP server, login/register/logout, `GET/PUT /api/state`.
- `lib/store.js` — SQLite storage, sessions, and the per-role rules: the server decides what each role may change, generates booking codes and notifications, and returns only the data that role may see (customers see other bookings only as anonymous busy slots).
- `lib/booking.js` — booking validation: staff skills, shifts, breaks, resources, 10-min transitions, price check, double-booking check (one transaction, so two simultaneous checkouts cannot both win).
- `public/app.html` — the V7 prototype UI, wired to the API. Fonts: Manrope (customer/salon), General Sans (admin), served from `public/fonts`.

## Payments
Simulated only. Checkout has a "simulated payment result" switch. Success → confirmed + ledger authorization. Declined → booking kept as *Payment pending*, slot held 15 min, ledger shows a 0 SAR failed attempt; the customer can retry or cancel; the salon is told only once payment succeeds.

## Accounts, check-in and language
- **Salon accounts**: admin → "Create salon account". It makes a pending salon plus an owner login and shows a one-time password once; approve the salon to publish it.
- **Check-in code**: each customer booking has a 4-digit code only the customer sees. The server rejects check-in unless the salon types the right code (the salon app never receives codes).
- **Arabic / RTL**: language switch in each app (saved in the browser). Names of salons, staff and customers stay as entered.

## AI Evaluation Lab
318 cases in 11 categories, including multi-turn conversations, deterministic graders, release gates (grounded accuracy ≥95%, verified availability 100%, intent ≥95%, tool-call ≥98%, task completion ≥90%, 0 unauthorized financial actions, 0 cross-account leakage, 0 critical safety failures), regression list vs previous run, run history saved on the server. Compare the "grounded" and "weak" variants to see a blocked release.

## Not done yet (honest list)
Real payment gateway, SMS/email/WhatsApp, live LLM judge for the concierge and Evaluation Lab (needs an API key), server-side coupon lookup, production hardening/deploy.

## Images

Source photos live in `app/assets/originals/`. `cd app && npm install && npm run images` rebuilds `app/public/img/` (AVIF, WebP and JPEG at 400/800/1200 px, never upscaled, plus `manifest.json`); the outputs are committed so deploys need no build step. The server serves `/img/<name>-<width>?v=<hash>` as AVIF or WebP when the browser accepts it, with a one-year immutable cache. To add a photo, drop it in `originals/`, run the command and commit the result.

## Design system V2 tooling

- `public/css/tokens.css` is the single source of design tokens (primitives, semantic, component). New CSS must use these (`--bb-*`), never raw hex, off-scale radii or font weights outside 400/500/600.
- `npm run lint:tokens` counts off-system values and fails if any count goes up versus `scripts/token-baseline.json` (it runs in CI). When a PR lowers the counts, run `node scripts/check-tokens.mjs --update` and commit the new baseline.
- `npm run shots -- capture <dir>` screenshots every screen of the three apps on a fixed demo database (needs Playwright). `npm run shots -- compare <before> <after> <sheetDir>` prints the changed-pixel percentage per screen and writes before / after / diff sheets. To baseline against main: `git worktree add /tmp/wt-main origin/main`, then `SHOT_APP_DIR=/tmp/wt-main/app SHOT_RESET=1 npm run shots -- capture /tmp/before`.

See `docs/design-system.md` for the rules and `docs/design-tokens.json` for a generated token export.
