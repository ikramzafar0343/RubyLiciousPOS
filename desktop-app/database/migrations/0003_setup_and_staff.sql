ALTER TABLE device ADD COLUMN restaurant_name TEXT CHECK (length(restaurant_name) BETWEEN 1 AND 80);
-- The device login, encrypted by Windows for this user. Never in readable form.
ALTER TABLE device ADD COLUMN encrypted_login BLOB;

-- A setup that was sent but not answered yet. The same login is sent again with the same code, so a lost
-- answer cannot create two devices.
CREATE TABLE pending_setup (
  only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
  code_hash TEXT NOT NULL CHECK (length(code_hash) = 64),
  encrypted_login BLOB NOT NULL
) STRICT;

-- A PIN is kept only as a slow scrypt hash with its own random salt, both as hex.
ALTER TABLE staff ADD COLUMN pin_salt TEXT CHECK (length(pin_salt) = 32);
ALTER TABLE staff ADD COLUMN pin_hash TEXT CHECK (length(pin_hash) = 64);
ALTER TABLE staff ADD COLUMN wrong_pins INTEGER NOT NULL DEFAULT 0 CHECK (wrong_pins >= 0);
ALTER TABLE staff ADD COLUMN locked_until TEXT;

-- The version of the staff list last downloaded from the cloud.
ALTER TABLE sync_state ADD COLUMN staff_version TEXT NOT NULL DEFAULT '';
