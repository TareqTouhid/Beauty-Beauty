# Database

Postgres schema for Beauty Beauty, as numbered SQL files in `migrations/`.

- Apply: `DATABASE_URL=postgres://... node db/migrate.mjs` (needs `psql`; no npm packages). Re-running is safe.
- Never edit a migration that has been merged. Add the next number instead; the runner refuses edited files.
- Times are minutes from midnight, dates are real `date`s, money is SAR `numeric(10,2)`.
- `booking_items` has an exclusion constraint so one staff member can never hold two live appointments at once, even when two checkouts race.
- Coupons are unique per salon + code.

## Demo data

`DATABASE_URL=postgres://... node db/seed.mjs` (or `cd app && npm run seed`) fills an empty, migrated database with deterministic demo data:
12 salons (Riyadh, Jeddah, Khobar; one still awaiting approval), 80 services in SAR, 40 staff with shifts, 60 customers,
400 bookings from 90 days ago to 30 days ahead in all six statuses, and 250 reviews. The same inputs always give the same rows
(`SEED_TODAY=YYYY-MM-DD` pins the reference date). It refuses a database that already has users; pass `--reset` to wipe and reseed.

No passwords live in the repo. Each run generates one random password (or uses `BB_DEMO_PASSWORD`), stores only its scrypt hash and
prints the password once, with the demo logins (`admin@`, `s01@`..`s12@`, `customer01@`..`customer60@` at `demo.beautybeauty.test`).
Never run `--reset` against a real database.

The running app still uses SQLite until the store is ported to this schema (next pull request).
