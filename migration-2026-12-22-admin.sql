
CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS admin_attempts (attempt_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, window_start INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS booking_work_status (booking_id TEXT PRIMARY KEY REFERENCES bookings(id), work_status TEXT NOT NULL CHECK(work_status IN ('offen','bearbeitung','abgeschlossen')), updated_at TEXT NOT NULL);
