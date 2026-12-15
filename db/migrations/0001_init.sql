-- Beauty Beauty: initial Postgres schema.
-- Times are minutes from midnight (as in the app); dates are real dates; money is SAR in halalas-free numeric(10,2).
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id          text PRIMARY KEY,
  email       text NOT NULL UNIQUE CHECK (email = lower(email)),
  name        text NOT NULL,
  phone       text NOT NULL DEFAULT '',
  pw          text NOT NULL,
  role        text NOT NULL CHECK (role IN ('customer','seller','admin')),
  salon_id    text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash  text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE salons (
  id           text PRIMARY KEY,
  name         text NOT NULL,
  city         text NOT NULL DEFAULT 'Riyadh',
  area         text NOT NULL DEFAULT '',
  description  text NOT NULL DEFAULT '',
  photo        text NOT NULL DEFAULT 'salon',
  rating       numeric(2,1) NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
  approved     boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD CONSTRAINT users_salon_fk FOREIGN KEY (salon_id) REFERENCES salons(id) ON DELETE SET NULL;
CREATE INDEX salons_listing ON salons(approved, city);

CREATE TABLE services (
  id        text PRIMARY KEY,
  salon_id  text NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  name      text NOT NULL,
  category  text NOT NULL,
  duration  integer NOT NULL CHECK (duration BETWEEN 5 AND 600),
  price     numeric(10,2) NOT NULL CHECK (price >= 0),
  photo     text NOT NULL DEFAULT 'service',
  resource  text NOT NULL,
  active    boolean NOT NULL DEFAULT true
);
CREATE INDEX services_salon ON services(salon_id, active);

CREATE TABLE staff (
  id           text PRIMARY KEY,
  salon_id     text NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  name         text NOT NULL,
  photo        text NOT NULL DEFAULT 'portrait1',
  skills       text[] NOT NULL DEFAULT '{}',
  shift_start  integer NOT NULL CHECK (shift_start BETWEEN 0 AND 1440),
  shift_end    integer NOT NULL CHECK (shift_end BETWEEN 0 AND 1440),
  break_start  integer,
  break_end    integer,
  active       boolean NOT NULL DEFAULT true,
  CHECK (shift_end > shift_start)
);
CREATE INDEX staff_salon ON staff(salon_id, active);

CREATE TABLE bookings (
  id           text PRIMARY KEY,
  salon_id     text NOT NULL REFERENCES salons(id),
  customer_id  text REFERENCES users(id) ON DELETE SET NULL,
  customer     text NOT NULL,
  date         date NOT NULL,
  start_min    integer NOT NULL,
  end_min      integer NOT NULL,
  total        numeric(10,2) NOT NULL CHECK (total >= 0),
  deposit      numeric(10,2),
  status       text NOT NULL CHECK (status IN ('Payment pending','Confirmed','In service','Completed','Cancelled','No-show')),
  payment      text NOT NULL DEFAULT '',
  checkin_code text,
  delay_min    integer NOT NULL DEFAULT 0,
  held_until   timestamptz,
  extra        jsonb NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (end_min > start_min)
);
CREATE INDEX bookings_salon_date ON bookings(salon_id, date);
CREATE INDEX bookings_customer ON bookings(customer_id, date DESC);
CREATE INDEX bookings_held ON bookings(held_until) WHERE status = 'Payment pending';

CREATE TABLE booking_items (
  id          bigserial PRIMARY KEY,
  booking_id  text NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  service_id  text NOT NULL REFERENCES services(id),
  staff_id    text NOT NULL REFERENCES staff(id),
  name        text NOT NULL,
  resource    text NOT NULL,
  price       numeric(10,2) NOT NULL CHECK (price >= 0),
  date        date NOT NULL,
  start_min   integer NOT NULL,
  end_min     integer NOT NULL,
  live        boolean NOT NULL DEFAULT true,
  CHECK (end_min > start_min),
  -- A staff member cannot be in two live appointments at once, even under concurrent checkouts.
  CONSTRAINT no_staff_overlap EXCLUDE USING gist (
    staff_id WITH =, date WITH =, int4range(start_min, end_min) WITH &&
  ) WHERE (live)
);
CREATE INDEX booking_items_booking ON booking_items(booking_id);

-- Keep booking_items.live in step with the booking status (Cancelled, No-show and Completed free the slot).
CREATE FUNCTION sync_items_live() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE booking_items SET live = (NEW.status NOT IN ('Cancelled','No-show','Completed')) WHERE booking_id = NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER bookings_sync_live AFTER UPDATE OF status ON bookings
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION sync_items_live();

CREATE TABLE ledger (
  id          text PRIMARY KEY,
  booking_id  text REFERENCES bookings(id) ON DELETE SET NULL,
  salon_id    text REFERENCES salons(id) ON DELETE SET NULL,
  type        text NOT NULL,
  amount      numeric(10,2) NOT NULL,
  date        date NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_booking ON ledger(booking_id);
CREATE INDEX ledger_salon_date ON ledger(salon_id, date);

CREATE TABLE reviews (
  booking_id  text PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  salon_id    text NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  user_id     text REFERENCES users(id) ON DELETE SET NULL,
  rating      smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text        text NOT NULL DEFAULT '' CHECK (length(text) <= 1000),
  hidden      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_salon ON reviews(salon_id) WHERE NOT hidden;

-- Coupons are keyed by salon + code (fixes the global-code gap).
CREATE TABLE coupons (
  salon_id  text NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  code      text NOT NULL CHECK (code = upper(code)),
  percent   integer NOT NULL CHECK (percent BETWEEN 1 AND 100),
  active    boolean NOT NULL DEFAULT true,
  PRIMARY KEY (salon_id, code)
);

CREATE TABLE favorites (
  user_id   text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  salon_id  text NOT NULL REFERENCES salons(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, salon_id)
);

CREATE TABLE notifications (
  id          bigserial PRIMARY KEY,
  role        text NOT NULL CHECK (role IN ('customer','seller','admin')),
  user_id     text REFERENCES users(id) ON DELETE CASCADE,
  salon_id    text REFERENCES salons(id) ON DELETE CASCADE,
  text        text NOT NULL,
  read        boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications(user_id, read);
CREATE INDEX notifications_salon ON notifications(salon_id, read);

CREATE TABLE issues (
  id        text PRIMARY KEY,
  user_id   text REFERENCES users(id) ON DELETE SET NULL,
  subject   text NOT NULL,
  detail    text NOT NULL DEFAULT '',
  status    text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE waitlist (
  id          text PRIMARY KEY,
  salon_id    text REFERENCES salons(id) ON DELETE CASCADE,
  service_id  text REFERENCES services(id) ON DELETE CASCADE,
  customer    text NOT NULL,
  date        date NOT NULL,
  status      text NOT NULL DEFAULT 'Waiting' CHECK (status IN ('Waiting','Booked','Cancelled'))
);

CREATE TABLE settings (
  key    text PRIMARY KEY,
  value  jsonb NOT NULL
);

CREATE TABLE eval_runs (
  id          bigserial PRIMARY KEY,
  variant     text NOT NULL,
  passed      boolean NOT NULL,
  summary     jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
