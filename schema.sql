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

CREATE TABLE IF NOT EXISTS test_receipt_intents (
 booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
 offer_name TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 25000)
);
CREATE TABLE IF NOT EXISTS test_receipts (
 number INTEGER PRIMARY KEY CHECK(number>=7),
 booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
 customer_name TEXT NOT NULL,
 offer_name TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 25000),
 paid_at TEXT NOT NULL,
 issued_at TEXT NOT NULL,
 pdf_base64 TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS booking_billing (
 booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
 first_name TEXT NOT NULL,
 last_name TEXT NOT NULL,
 street TEXT NOT NULL,
 postal_code TEXT NOT NULL,
 city TEXT NOT NULL,
 country TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS test_receipt_mail (
 receipt_number INTEGER PRIMARY KEY REFERENCES test_receipts(number),
 state TEXT NOT NULL CHECK(state IN ('sending','sent','failed','unknown')),
 message_id TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 stage TEXT
);

CREATE TABLE IF NOT EXISTS test_auto_mail_intents (
 booking_id TEXT PRIMARY KEY REFERENCES bookings(id)
);

CREATE TABLE IF NOT EXISTS test_finance_transactions (
 booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
 charge_id TEXT NOT NULL UNIQUE,
 transaction_id TEXT NOT NULL UNIQUE,
 amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 fee_cents INTEGER NOT NULL CHECK(fee_cents>=0),
 net_cents INTEGER NOT NULL CHECK(net_cents=amount_cents-fee_cents),
 refunded_cents INTEGER NOT NULL CHECK(refunded_cents>=0 AND refunded_cents<=amount_cents),
 disputed INTEGER NOT NULL CHECK(disputed IN (0,1)),
 synced_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS test_ledger_entries (
 id TEXT PRIMARY KEY,
 entry_date TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('income','expense')),
 category TEXT NOT NULL,
 description TEXT NOT NULL,
 counterparty TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 100000000),
 payment_method TEXT NOT NULL,
 receipt_ref TEXT NOT NULL,
 attachment_name TEXT,
 attachment_type TEXT,
 attachment_base64 TEXT,
 attachment_sha256 TEXT,
 reversal_of TEXT UNIQUE REFERENCES test_ledger_entries(id),
 created_at TEXT NOT NULL,
 CHECK(reversal_of IS NULL OR attachment_base64 IS NULL)
);

CREATE TABLE IF NOT EXISTS test_ledger_attachments (
 id TEXT PRIMARY KEY,
 entry_id TEXT NOT NULL REFERENCES test_ledger_entries(id),
 attachment_name TEXT NOT NULL,
 attachment_type TEXT NOT NULL CHECK(attachment_type IN ('application/pdf','image/jpeg','image/png')),
 attachment_base64 TEXT NOT NULL,
 attachment_sha256 TEXT NOT NULL,
 created_at TEXT NOT NULL,
 UNIQUE(entry_id,attachment_sha256)
);

CREATE TABLE IF NOT EXISTS test_manual_invoices (
 number INTEGER PRIMARY KEY CHECK(number>=1),
 entry_id TEXT NOT NULL UNIQUE REFERENCES test_ledger_entries(id),
 customer_name TEXT NOT NULL,
 customer_email TEXT NOT NULL,
 first_name TEXT NOT NULL,
 street TEXT NOT NULL,
 postal_code TEXT NOT NULL,
 city TEXT NOT NULL,
 country TEXT NOT NULL,
 service_name TEXT NOT NULL,
 amount_cents INTEGER NOT NULL,
 payment_method TEXT NOT NULL,
 paid_at TEXT NOT NULL,
 issued_at TEXT NOT NULL,
 pdf_base64 TEXT NOT NULL,
 mail_state TEXT CHECK(mail_state IN ('sending','sent','failed','unknown')),
 mail_id TEXT,
 mail_updated_at TEXT,
 mail_stage TEXT
);


CREATE TABLE IF NOT EXISTS test_launch_invoice_previews (
 number INTEGER PRIMARY KEY CHECK(number>=7),
 request_id TEXT NOT NULL UNIQUE,
 source TEXT NOT NULL CHECK(source IN ('website','manual')),
 created_at TEXT NOT NULL,
 pdf_base64 TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS test_stripe_refunds (
 number INTEGER PRIMARY KEY,
 refund_id TEXT NOT NULL UNIQUE,
 booking_id TEXT NOT NULL REFERENCES bookings(id),
 charge_id TEXT NOT NULL,
 transaction_id TEXT NOT NULL UNIQUE,
 amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 fee_cents INTEGER NOT NULL,
 posted_at TEXT NOT NULL,
 refund_created_at TEXT NOT NULL,
 synced_at TEXT NOT NULL,
 original_number INTEGER REFERENCES test_receipts(number),
 issued_at TEXT,
 pdf_base64 TEXT
);

CREATE TABLE IF NOT EXISTS test_manual_refunds (
 number INTEGER PRIMARY KEY,
 request_id TEXT NOT NULL UNIQUE,
 entry_id TEXT NOT NULL REFERENCES test_ledger_entries(id),
 refund_date TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 payment_method TEXT NOT NULL,
 reference TEXT NOT NULL,
 reason TEXT NOT NULL,
 created_at TEXT NOT NULL,
 original_number INTEGER REFERENCES test_manual_invoices(number),
 pdf_base64 TEXT,
 UNIQUE(entry_id,reference)
);
