# Database

Postgres schema for Beauty Beauty, as numbered SQL files in `migrations/`.

- Apply: `DATABASE_URL=postgres://... node db/migrate.mjs` (needs `psql`; no npm packages). Re-running is safe.
- Never edit a migration that has been merged. Add the next number instead; the runner refuses edited files.
- Times are minutes from midnight, dates are real `date`s, money is SAR `numeric(10,2)`.
- `booking_items` has an exclusion constraint so one staff member can never hold two live appointments at once, even when two checkouts race.
- Coupons are unique per salon + code.

The running app still uses SQLite until the store is ported to this schema (next pull request).
