CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS clinics (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  city      TEXT NOT NULL,
  address   TEXT NOT NULL,
  mode      TEXT NOT NULL DEFAULT 'slot',
  paused    BOOLEAN NOT NULL DEFAULT FALSE,
  avg_min   INTEGER NOT NULL DEFAULT 10
);

CREATE TABLE IF NOT EXISTS patients (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  phone       TEXT NOT NULL UNIQUE,
  health_hash TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS slots (
  id         TEXT PRIMARY KEY,
  clinic_id  TEXT REFERENCES clinics(id) ON DELETE CASCADE,
  starts_at  TIMESTAMPTZ NOT NULL,
  ends_at    TIMESTAMPTZ NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('open','held','booked')) DEFAULT 'open',
  held_until TIMESTAMPTZ,
  phone      TEXT
);
CREATE INDEX IF NOT EXISTS slots_clinic_start_idx ON slots(clinic_id, starts_at);

CREATE TABLE IF NOT EXISTS bookings (
  id         TEXT PRIMARY KEY,
  clinic_id  TEXT REFERENCES clinics(id) ON DELETE CASCADE,
  slot_id    TEXT REFERENCES slots(id) ON DELETE SET NULL,
  phone      TEXT,
  status     TEXT NOT NULL DEFAULT 'booked',
  starts_at  TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS queue_entries (
  id         TEXT PRIMARY KEY,
  clinic_id  TEXT REFERENCES clinics(id) ON DELETE CASCADE,
  phone      TEXT,
  status     TEXT NOT NULL DEFAULT 'waiting',
  created_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO clinics (id, name, city, address, mode, paused, avg_min) VALUES
  ('c1','Maple Grove Clinic','Saskatoon','123 Main St','slot',false,10),
  ('c2','8th Street Walk-In','Saskatoon','88 8th St','queue',false,10),
  ('c3','Regina Family Care','Regina','45 Broad Ave','slot',false,10)
ON CONFLICT (id) DO NOTHING;