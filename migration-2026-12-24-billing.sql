CREATE TABLE IF NOT EXISTS booking_billing (
 booking_id TEXT PRIMARY KEY REFERENCES bookings(id),
 first_name TEXT NOT NULL,
 last_name TEXT NOT NULL,
 street TEXT NOT NULL,
 postal_code TEXT NOT NULL,
 city TEXT NOT NULL,
 country TEXT NOT NULL
);
