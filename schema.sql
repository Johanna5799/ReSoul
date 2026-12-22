CREATE TABLE IF NOT EXISTS bookings (
 id TEXT PRIMARY KEY, offer TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
 birth_date TEXT, birth_time TEXT, birth_place TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','paid','failed')),
 legal_version TEXT NOT NULL, early_start INTEGER NOT NULL DEFAULT 0,
 stripe_session_id TEXT UNIQUE, created_at TEXT NOT NULL, paid_at TEXT
);
CREATE INDEX IF NOT EXISTS bookings_status_created ON bookings(status,created_at);
