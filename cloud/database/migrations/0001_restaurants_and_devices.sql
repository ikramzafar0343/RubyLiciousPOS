-- Money is whole paisa in bigint. IDs are UUIDs made by the device that created the record.
-- Every business table has restaurant_id, and row security shows only the restaurant that is
-- set inside the current transaction. With none set, nothing is visible.

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ruby_api;
GRANT SELECT ON schema_migrations TO ruby_api;

CREATE FUNCTION current_restaurant_id() RETURNS uuid
LANGUAGE sql STABLE
RETURN nullif(current_setting('app.restaurant_id', true), '')::uuid;

CREATE TABLE restaurants (
  restaurant_id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  -- The last place given out in the sync feed. The row is locked until the change is committed,
  -- so places always become visible in order and a reader can never skip one.
  last_feed_position bigint NOT NULL DEFAULT 0 CHECK (last_feed_position >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  staff_id uuid NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  role text NOT NULL CHECK (role IN ('cashier', 'manager')),
  is_active boolean NOT NULL,
  PRIMARY KEY (restaurant_id, staff_id)
);

CREATE TABLE devices (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  device_id uuid NOT NULL UNIQUE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  number_series text NOT NULL CHECK (number_series ~ '^[A-Z][1-9][0-9]{0,2}$'),
  -- SHA-256 of the device login. The login itself is never stored.
  credential_hash bytea NOT NULL UNIQUE CHECK (length(credential_hash) = 32),
  status text NOT NULL CHECK (status IN ('active', 'blocked')),
  last_sequence bigint NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
  last_seen_at timestamptz,
  clock_difference_seconds bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, device_id),
  UNIQUE (restaurant_id, number_series)
);

ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY one_restaurant ON restaurants USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON staff USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON devices USING (restaurant_id = current_restaurant_id());

GRANT SELECT ON restaurants, staff, devices TO ruby_api;
GRANT UPDATE (last_feed_position) ON restaurants TO ruby_api;
GRANT UPDATE (last_sequence, last_seen_at, clock_difference_seconds) ON devices TO ruby_api;

-- The one lookup made before the restaurant is known. It answers only for an exact login hash.
CREATE FUNCTION find_device_by_credential(wanted_hash bytea)
RETURNS TABLE (restaurant_id uuid, device_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT d.restaurant_id, d.device_id FROM public.devices d WHERE d.credential_hash = wanted_hash
$$;
REVOKE ALL ON FUNCTION find_device_by_credential(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION find_device_by_credential(bytea) TO ruby_api;

-- Request counters. The API uses a fixed number of buckets, so this table cannot grow without limit.
-- It holds no business data. Losing it in a crash only resets the counters.
CREATE UNLOGGED TABLE request_counters (
  bucket text PRIMARY KEY CHECK (length(bucket) <= 80),
  window_started_at timestamptz NOT NULL,
  used integer NOT NULL CHECK (used > 0)
);
GRANT SELECT, INSERT, UPDATE ON request_counters TO ruby_api;
