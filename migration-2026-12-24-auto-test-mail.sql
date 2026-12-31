CREATE TABLE IF NOT EXISTS test_auto_mail_intents (
 booking_id TEXT PRIMARY KEY REFERENCES bookings(id)
);
