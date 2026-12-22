-- Run once on existing booking databases before deploying the updated worker.
ALTER TABLE bookings ADD COLUMN phone TEXT;
