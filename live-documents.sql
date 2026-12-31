CREATE TABLE IF NOT EXISTS live_documents (
 number INTEGER PRIMARY KEY CHECK(number>=7),
 source TEXT NOT NULL CHECK(source IN ('website','manual','correction')),
 source_id TEXT NOT NULL,
 amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
 original_number INTEGER REFERENCES live_documents(number),
 issued_at TEXT NOT NULL,
 snapshot_json TEXT NOT NULL,
 pdf_base64 TEXT NOT NULL,
 pdf_sha256 TEXT NOT NULL,
 UNIQUE(source,source_id),
 CHECK((source='correction' AND original_number IS NOT NULL) OR
       (source!='correction' AND original_number IS NULL))
);
