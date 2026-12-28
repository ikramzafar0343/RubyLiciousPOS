-- Everything that happens to an order after it is created. The first version of each order is in the sync entry.
ALTER TABLE orders ADD COLUMN edited_at TEXT;
-- "Deleted" for the staff. The order, its money and the reason stay (ORD-03).
ALTER TABLE orders ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1));
CREATE INDEX orders_open ON orders (stage, created_at) WHERE stage IN ('held', 'kitchen', 'ready') AND is_hidden = 0;

-- A manager's PIN for one action on one record. It is saved with the action, so it cannot be used again (SEC-15).
CREATE TABLE approvals (
  approval_id TEXT PRIMARY KEY CHECK (length(approval_id) = 36),
  action TEXT NOT NULL CHECK (length(action) BETWEEN 1 AND 40),
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  asked_by TEXT NOT NULL REFERENCES staff (staff_id),
  approved_by TEXT NOT NULL REFERENCES staff (staff_id),
  reason TEXT CHECK (length(reason) BETWEEN 1 AND 100),
  approved_at TEXT NOT NULL
) STRICT;

CREATE TABLE order_changes (
  change_id TEXT PRIMARY KEY CHECK (length(change_id) = 36),
  request_checksum TEXT NOT NULL CHECK (length(request_checksum) = 64),
  order_id TEXT NOT NULL REFERENCES orders (order_id),
  -- The order's version after this change. No two changes can make the same version.
  version INTEGER NOT NULL CHECK (version > 1),
  kind TEXT NOT NULL CHECK (kind IN ('stageMoved', 'edited', 'paid', 'deleted')),
  staff_id TEXT NOT NULL REFERENCES staff (staff_id),
  approval_id TEXT REFERENCES approvals (approval_id),
  reason TEXT CHECK (length(reason) BETWEEN 1 AND 100),
  before_change TEXT NOT NULL CHECK (json_valid(before_change)),
  after_change TEXT NOT NULL CHECK (json_valid(after_change)),
  changed_at TEXT NOT NULL,
  UNIQUE (order_id, version)
) STRICT;

CREATE TABLE refunds (
  refund_id TEXT PRIMARY KEY CHECK (length(refund_id) = 36),
  order_id TEXT NOT NULL REFERENCES orders (order_id),
  change_id TEXT NOT NULL REFERENCES order_changes (change_id),
  method TEXT NOT NULL CHECK (method = 'cash'),
  amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
  shift_id TEXT CHECK (length(shift_id) = 36),
  given_by TEXT NOT NULL REFERENCES staff (staff_id),
  given_at TEXT NOT NULL
) STRICT;

CREATE INDEX refunds_by_order ON refunds (order_id);
CREATE INDEX refunds_by_time ON refunds (given_at);
CREATE INDEX payments_by_time ON payments (taken_at);
CREATE INDEX sync_outbox_waiting_records ON sync_outbox (record_id) WHERE confirmed_at IS NULL;

-- The shift that took the money. Empty for money taken on another device.
ALTER TABLE payments ADD COLUMN shift_id TEXT CHECK (length(shift_id) = 36);
CREATE INDEX payments_by_shift ON payments (shift_id) WHERE shift_id IS NOT NULL;
CREATE INDEX refunds_by_shift ON refunds (shift_id) WHERE shift_id IS NOT NULL;

-- A few words for the activity screen, such as an order number and an amount. Never a PIN, phone or address.
ALTER TABLE activity_log ADD COLUMN detail TEXT CHECK (length(detail) BETWEEN 1 AND 200);
CREATE INDEX activity_by_time ON activity_log (happened_at, activity_id);

-- The money of every order, always worked out from the saved records.
CREATE VIEW order_money AS
SELECT order_id,
  (SELECT coalesce(sum(amount_paisa), 0) FROM payments WHERE payments.order_id = orders.order_id) AS paid_paisa,
  (SELECT coalesce(sum(amount_paisa), 0) FROM refunds WHERE refunds.order_id = orders.order_id) AS refunded_paisa
FROM orders;

CREATE TRIGGER approvals_no_update BEFORE UPDATE ON approvals
BEGIN SELECT RAISE(ABORT, 'approvals cannot be changed'); END;
CREATE TRIGGER approvals_no_delete BEFORE DELETE ON approvals
BEGIN SELECT RAISE(ABORT, 'approvals cannot be deleted'); END;
CREATE TRIGGER order_changes_no_update BEFORE UPDATE ON order_changes
BEGIN SELECT RAISE(ABORT, 'order changes cannot be changed'); END;
CREATE TRIGGER order_changes_no_delete BEFORE DELETE ON order_changes
BEGIN SELECT RAISE(ABORT, 'order changes cannot be deleted'); END;
CREATE TRIGGER refunds_no_update BEFORE UPDATE ON refunds
BEGIN SELECT RAISE(ABORT, 'refunds cannot be changed'); END;
CREATE TRIGGER refunds_no_delete BEFORE DELETE ON refunds
BEGIN SELECT RAISE(ABORT, 'refunds cannot be deleted'); END;
