-- The cloud's version of a record when this PC last read it. It goes with every change, so the cloud can tell
-- whether another device was faster. 0 means that the cloud has not told anything about it yet.
ALTER TABLE orders ADD COLUMN cloud_version INTEGER NOT NULL DEFAULT 0 CHECK (cloud_version >= 0);
ALTER TABLE menu_items ADD COLUMN cloud_version INTEGER NOT NULL DEFAULT 0 CHECK (cloud_version >= 0);
ALTER TABLE stock_items ADD COLUMN cloud_version INTEGER NOT NULL DEFAULT 0 CHECK (cloud_version >= 0);
-- Why a person must look at this order, or empty.
ALTER TABLE orders ADD COLUMN review_reason TEXT CHECK (length(review_reason) BETWEEN 1 AND 60);
CREATE INDEX orders_in_review ON orders (created_at) WHERE review_reason IS NOT NULL;
-- When a person looked at an entry that the cloud did not use.
ALTER TABLE sync_outbox ADD COLUMN looked_at TEXT;
CREATE INDEX sync_outbox_in_review ON sync_outbox (record_id) WHERE cloud_outcome = 'needsReview';

-- Refunds given on another counter have no order change here, and an order can be marked as looked at.
DROP VIEW order_money;
CREATE TABLE refunds_kept AS SELECT * FROM refunds;
DROP TABLE refunds;

CREATE TABLE order_changes_new (
  change_id TEXT PRIMARY KEY CHECK (length(change_id) = 36),
  request_checksum TEXT NOT NULL CHECK (length(request_checksum) = 64),
  order_id TEXT NOT NULL REFERENCES orders (order_id),
  -- The order's version after this change. No two changes can make the same version.
  version INTEGER NOT NULL CHECK (version > 1),
  kind TEXT NOT NULL CHECK (kind IN ('stageMoved', 'edited', 'paid', 'deleted', 'reviewed')),
  staff_id TEXT NOT NULL REFERENCES staff (staff_id),
  approval_id TEXT REFERENCES approvals (approval_id),
  reason TEXT CHECK (length(reason) BETWEEN 1 AND 100),
  before_change TEXT NOT NULL CHECK (json_valid(before_change)),
  after_change TEXT NOT NULL CHECK (json_valid(after_change)),
  changed_at TEXT NOT NULL,
  UNIQUE (order_id, version)
) STRICT;
INSERT INTO order_changes_new SELECT change_id, request_checksum, order_id, version, kind, staff_id, approval_id,
  reason, before_change, after_change, changed_at FROM order_changes;
DROP TABLE order_changes;
ALTER TABLE order_changes_new RENAME TO order_changes;

CREATE TABLE refunds (
  refund_id TEXT PRIMARY KEY CHECK (length(refund_id) = 36),
  order_id TEXT NOT NULL REFERENCES orders (order_id),
  -- Empty for a refund given on another device.
  change_id TEXT REFERENCES order_changes (change_id),
  method TEXT NOT NULL CHECK (method = 'cash'),
  amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
  shift_id TEXT CHECK (length(shift_id) = 36),
  given_by TEXT NOT NULL REFERENCES staff (staff_id),
  given_at TEXT NOT NULL
) STRICT;
INSERT INTO refunds SELECT refund_id, order_id, change_id, method, amount_paisa, shift_id, given_by, given_at
  FROM refunds_kept;
DROP TABLE refunds_kept;
CREATE INDEX refunds_by_order ON refunds (order_id);
CREATE INDEX refunds_by_time ON refunds (given_at);
CREATE INDEX refunds_by_shift ON refunds (shift_id) WHERE shift_id IS NOT NULL;

CREATE VIEW order_money AS
SELECT order_id,
  (SELECT coalesce(sum(amount_paisa), 0) FROM payments WHERE payments.order_id = orders.order_id) AS paid_paisa,
  (SELECT coalesce(sum(amount_paisa), 0) FROM refunds WHERE refunds.order_id = orders.order_id) AS refunded_paisa
FROM orders;

CREATE TRIGGER order_changes_no_update BEFORE UPDATE ON order_changes
BEGIN SELECT RAISE(ABORT, 'order changes cannot be changed'); END;
CREATE TRIGGER order_changes_no_delete BEFORE DELETE ON order_changes
BEGIN SELECT RAISE(ABORT, 'order changes cannot be deleted'); END;
CREATE TRIGGER refunds_no_update BEFORE UPDATE ON refunds
BEGIN SELECT RAISE(ABORT, 'refunds cannot be changed'); END;
CREATE TRIGGER refunds_no_delete BEFORE DELETE ON refunds
BEGIN SELECT RAISE(ABORT, 'refunds cannot be deleted'); END;
