-- A phone cannot run scrypt, so each PIN also has a PBKDF2 hash with its own random salt (SEC-07). It is
-- empty for a PIN that was set before phones were supported: that person needs a new PIN to use a phone.
ALTER TABLE staff ADD COLUMN phone_pin_salt bytea CHECK (length(phone_pin_salt) = 16);
ALTER TABLE staff ADD COLUMN phone_pin_hash bytea CHECK (length(phone_pin_hash) = 32);
ALTER TABLE staff ADD CHECK ((phone_pin_salt IS NULL) = (phone_pin_hash IS NULL));

GRANT UPDATE (phone_pin_salt, phone_pin_hash) ON staff TO ruby_api;
