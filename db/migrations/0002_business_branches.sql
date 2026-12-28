-- Businesses own branches (the existing salons rows), and one account can hold a role in several of them.
CREATE TABLE businesses (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE salons ADD COLUMN business_id text REFERENCES businesses(id) ON DELETE RESTRICT;
CREATE INDEX salons_business ON salons(business_id);

CREATE TABLE memberships (
  business_id  text NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         text NOT NULL CHECK (role IN ('owner','manager','receptionist','professional','finance')),
  -- NULL means every branch of the business, including ones added later.
  branch_ids   text[],
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, user_id)
);
CREATE INDEX memberships_user ON memberships(user_id) WHERE active;

-- Existing data: one business per salon, and its seller accounts become owners.
INSERT INTO businesses (id, name, created_at) SELECT 'biz-' || id, name, created_at FROM salons;
UPDATE salons SET business_id = 'biz-' || id;
INSERT INTO memberships (business_id, user_id, role)
  SELECT s.business_id, u.id, 'owner' FROM users u JOIN salons s ON s.id = u.salon_id WHERE u.role = 'seller';
