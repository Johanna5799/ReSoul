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
