-- The second hash of a PIN, for phones. A PC without a cloud keeps it until a cloud is connected.
ALTER TABLE staff ADD COLUMN phone_pin_salt TEXT;
ALTER TABLE staff ADD COLUMN phone_pin_hash TEXT;
