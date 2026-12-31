-- ReSoul production foundation. Run ONLY in the NEW empty resoul-bookings-live D1 database.
-- Not a migration of test data; no real checkout or email is enabled by this script.
CREATE TABLE resoul_environment (
 id INTEGER PRIMARY KEY CHECK(id=1),
 mode TEXT NOT NULL CHECK(mode='live'),
 created_at TEXT NOT NULL
);
INSERT INTO resoul_environment VALUES(1,'live',datetime('now'));

CREATE TABLE IF NOT EXISTS bookings (
 id TEXT PRIMARY KEY, offer TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
 birth_date TEXT, birth_time TEXT, birth_place TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','paid','failed')),
 legal_version TEXT NOT NULL, early_start INTEGER NOT NULL DEFAULT 0,
 stripe_session_id TEXT UNIQUE, created_at TEXT NOT NULL, paid_at TEXT
);
CREATE INDEX IF NOT EXISTS bookings_status_created ON bookings(status,created_at);

CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS admin_attempts (attempt_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, window_start INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS booking_work_status (booking_id TEXT PRIMARY KEY REFERENCES bookings(id), work_status TEXT NOT NULL CHECK(work_status IN ('offen','bearbeitung','abgeschlossen')), updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS booking_billing (
 booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
 first_name TEXT NOT NULL,
 last_name TEXT NOT NULL,
 street TEXT NOT NULL,
 postal_code TEXT NOT NULL,
 city TEXT NOT NULL,
 country TEXT NOT NULL
);

