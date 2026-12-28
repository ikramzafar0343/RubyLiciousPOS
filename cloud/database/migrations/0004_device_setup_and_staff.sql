-- Minutes after midnight when the business day ends. Given when a restaurant is added, never guessed.
ALTER TABLE restaurants ADD COLUMN day_end_minutes integer NOT NULL CHECK (day_end_minutes BETWEEN 0 AND 719);
-- A hash over every staff change so far, so a device knows when to download the list again. A plain number
-- could stand for a different list after the cloud is restored from a backup.
ALTER TABLE restaurants ADD COLUMN staff_version text NOT NULL DEFAULT '' CHECK (staff_version ~ '^([0-9a-f]{64})?$');

-- A PIN is stored only as a slow scrypt hash with its own random salt.
ALTER TABLE staff ADD COLUMN pin_salt bytea CHECK (length(pin_salt) = 16);
ALTER TABLE staff ADD COLUMN pin_hash bytea CHECK (length(pin_hash) = 32);
ALTER TABLE staff ADD CHECK ((pin_salt IS NULL) = (pin_hash IS NULL));
CREATE INDEX staff_active_managers ON staff (restaurant_id) WHERE role = 'manager' AND is_active;

-- One-time codes for adding a device. The code itself is never stored.
CREATE TABLE device_setup_codes (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  code_hash bytea NOT NULL UNIQUE CHECK (length(code_hash) = 32),
  kind text NOT NULL CHECK (kind IN ('counter', 'phone')),
  device_name text NOT NULL CHECK (length(device_name) BETWEEN 1 AND 60),
  -- Both empty when the code was made on the server, for the first device or after losing all of them.
  created_by uuid,
  created_on uuid,
  expires_at timestamptz NOT NULL,
  -- The device made with this code. A code works for one device only.
  device_id uuid,
  PRIMARY KEY (restaurant_id, code_hash),
  FOREIGN KEY (restaurant_id, created_by) REFERENCES staff,
  FOREIGN KEY (restaurant_id, created_on) REFERENCES devices (restaurant_id, device_id),
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id)
);

-- The receipt of each staff change, so a repeated request changes nothing.
CREATE TABLE staff_changes (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  mutation_id uuid NOT NULL,
  -- SHA-256 of the request without the manager's PIN.
  fingerprint bytea NOT NULL CHECK (length(fingerprint) = 32),
  staff_version text NOT NULL CHECK (length(staff_version) = 64),
  PRIMARY KEY (restaurant_id, mutation_id),
  UNIQUE (restaurant_id, staff_version)
);

-- Wrong PINs are counted for each person on each device. A stolen device then cannot lock a manager out of
-- the other devices (SEC-24).
CREATE TABLE pin_attempts (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  staff_id uuid NOT NULL,
  device_id uuid NOT NULL,
  wrong_pins integer NOT NULL DEFAULT 0 CHECK (wrong_pins >= 0),
  locked_until timestamptz,
  PRIMARY KEY (restaurant_id, staff_id, device_id),
  FOREIGN KEY (restaurant_id, staff_id) REFERENCES staff,
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id)
);

-- Who did what to logins, staff and devices, and wrong PINs given to the cloud.
CREATE TABLE access_log (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  event_id uuid NOT NULL DEFAULT uuidv7(),
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 40),
  staff_id uuid,
  device_id uuid,
  record_id uuid,
  happened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, event_id),
  FOREIGN KEY (restaurant_id, staff_id) REFERENCES staff,
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id)
);

ALTER TABLE device_setup_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE pin_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY one_restaurant ON device_setup_codes USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON staff_changes USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON pin_attempts USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON access_log USING (restaurant_id = current_restaurant_id());

GRANT UPDATE (staff_version) ON restaurants TO ruby_api;
GRANT INSERT, UPDATE (name, role, is_active, pin_salt, pin_hash) ON staff TO ruby_api;
GRANT SELECT, INSERT, UPDATE (wrong_pins, locked_until) ON pin_attempts TO ruby_api;
GRANT INSERT, UPDATE (status) ON devices TO ruby_api;
GRANT SELECT, INSERT, UPDATE (device_id) ON device_setup_codes TO ruby_api;
GRANT SELECT, INSERT ON staff_changes, access_log TO ruby_api;

-- The second lookup made before the restaurant is known. It answers only for an exact code hash.
CREATE FUNCTION find_restaurant_by_setup_code(wanted_hash bytea) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT c.restaurant_id FROM public.device_setup_codes c WHERE c.code_hash = wanted_hash
$$;
REVOKE ALL ON FUNCTION find_restaurant_by_setup_code(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION find_restaurant_by_setup_code(bytea) TO ruby_api;

-- A lost or stolen device stays blocked for ever. It can come back only as a new device (SEC-24).
CREATE FUNCTION refuse_unblock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'a blocked device cannot be used again';
END
$$;
CREATE TRIGGER devices_stay_blocked BEFORE UPDATE OF status ON devices
FOR EACH ROW WHEN (OLD.status = 'blocked' AND NEW.status <> 'blocked') EXECUTE FUNCTION refuse_unblock();
