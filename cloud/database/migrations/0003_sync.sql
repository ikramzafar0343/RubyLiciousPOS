-- One row for every entry received from a device. It is the receipt that makes a repeated send
-- harmless, and the full original message kept as evidence.
CREATE TABLE sync_entries (
  restaurant_id uuid NOT NULL,
  mutation_id uuid NOT NULL,
  device_id uuid NOT NULL,
  sequence bigint NOT NULL CHECK (sequence > 0),
  schema_version integer NOT NULL CHECK (schema_version > 0),
  kind text NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  record_id uuid NOT NULL,
  -- SHA-256 of the whole entry. The same ID with different content is refused.
  fingerprint bytea NOT NULL CHECK (length(fingerprint) = 32),
  -- json, not jsonb: jsonb refuses some text a device could send, and evidence must always be kept.
  entry json NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('applied', 'needsReview')),
  review_reason text CHECK (length(review_reason) BETWEEN 1 AND 60),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, mutation_id),
  CONSTRAINT sync_entries_sequence_once UNIQUE (restaurant_id, device_id, sequence),
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id),
  CHECK ((outcome = 'needsReview') = (review_reason IS NOT NULL))
);
CREATE INDEX sync_entries_in_review ON sync_entries (restaurant_id, record_id) WHERE outcome = 'needsReview';

-- What other devices download, in the order it was committed. Never ordered by a device clock.
CREATE TABLE sync_feed (
  restaurant_id uuid NOT NULL,
  position bigint NOT NULL CHECK (position > 0),
  mutation_id uuid NOT NULL,
  -- SHA-256 of the mark before it and this mutation_id, so it stands for everything up to this place.
  -- After a restore from a backup, a reader whose mark no longer matches knows it must start again.
  mark text NOT NULL CHECK (mark ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (restaurant_id, position),
  UNIQUE (restaurant_id, mutation_id),
  FOREIGN KEY (restaurant_id, mutation_id) REFERENCES sync_entries
);

ALTER TABLE sync_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_feed ENABLE ROW LEVEL SECURITY;
CREATE POLICY one_restaurant ON sync_entries USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON sync_feed USING (restaurant_id = current_restaurant_id());
GRANT SELECT, INSERT ON sync_entries, sync_feed TO ruby_api;
