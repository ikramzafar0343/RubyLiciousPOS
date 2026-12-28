-- What the cloud answered for each sent entry. Empty until the cloud has confirmed it.
ALTER TABLE sync_outbox ADD COLUMN cloud_outcome TEXT CHECK (cloud_outcome IN ('applied', 'needsReview'));
ALTER TABLE sync_outbox ADD COLUMN review_reason TEXT CHECK (length(review_reason) BETWEEN 1 AND 60);

-- The device that made the order. Empty means this PC.
ALTER TABLE orders ADD COLUMN source_device_id TEXT CHECK (length(source_device_id) = 36);

CREATE TABLE sync_state (
  only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
  -- The last change read from the cloud's feed.
  feed_position INTEGER NOT NULL DEFAULT 0 CHECK (feed_position >= 0),
  -- The cloud's mark for that change. It no longer matches if the cloud was restored from a backup.
  feed_mark TEXT NOT NULL DEFAULT '' CHECK (length(feed_mark) IN (0, 64)),
  last_success_at TEXT,
  -- This PC's clock minus the cloud's clock.
  clock_difference_seconds INTEGER
) STRICT;
INSERT INTO sync_state (only_row) VALUES (1);
