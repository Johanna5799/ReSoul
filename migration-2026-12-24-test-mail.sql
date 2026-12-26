CREATE TABLE IF NOT EXISTS test_receipt_mail (
 receipt_number INTEGER PRIMARY KEY REFERENCES test_receipts(number),
 state TEXT NOT NULL CHECK(state IN ('sending','sent','failed','unknown')),
 message_id TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 stage TEXT
);
