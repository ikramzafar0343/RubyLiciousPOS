CREATE TABLE shifts (
  shift_id TEXT PRIMARY KEY CHECK (length(shift_id) = 36),
  opened_by TEXT NOT NULL REFERENCES staff (staff_id),
  opened_at TEXT NOT NULL,
  opening_paisa INTEGER NOT NULL CHECK (opening_paisa >= 0),
  closed_by TEXT REFERENCES staff (staff_id),
  closed_at TEXT,
  counted_paisa INTEGER CHECK (counted_paisa >= 0),
  expected_paisa INTEGER,
  CHECK ((closed_at IS NULL) = (closed_by IS NULL)),
  CHECK ((closed_at IS NULL) = (counted_paisa IS NULL)),
  CHECK ((closed_at IS NULL) = (expected_paisa IS NULL))
) STRICT;

-- One drawer, so one open shift.
CREATE UNIQUE INDEX shifts_one_open ON shifts ((closed_at IS NULL)) WHERE closed_at IS NULL;

CREATE TABLE cash_movements (
  movement_id TEXT PRIMARY KEY CHECK (length(movement_id) = 36),
  shift_id TEXT NOT NULL REFERENCES shifts (shift_id),
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 60),
  staff_id TEXT NOT NULL REFERENCES staff (staff_id),
  moved_at TEXT NOT NULL
) STRICT;

CREATE INDEX cash_movements_by_shift ON cash_movements (shift_id, moved_at);

-- Amounts are whole thousandths, so 1.5 kg is 1500 and nothing is ever rounded.
CREATE TABLE stock_items (
  stock_item_id TEXT PRIMARY KEY CHECK (length(stock_item_id) = 36),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  unit TEXT NOT NULL CHECK (length(unit) BETWEEN 1 AND 12),
  reorder_below INTEGER NOT NULL CHECK (reorder_below >= 0),
  is_removed INTEGER NOT NULL DEFAULT 0 CHECK (is_removed IN (0, 1))
) STRICT;

CREATE UNIQUE INDEX stock_items_name ON stock_items (name COLLATE NOCASE) WHERE is_removed = 0;

-- The amount in stock is the sum of these. It is never typed over.
CREATE TABLE stock_movements (
  movement_id TEXT PRIMARY KEY CHECK (length(movement_id) = 36),
  stock_item_id TEXT NOT NULL REFERENCES stock_items (stock_item_id),
  change_amount INTEGER NOT NULL CHECK (change_amount <> 0),
  staff_id TEXT NOT NULL REFERENCES staff (staff_id),
  approval_id TEXT REFERENCES approvals (approval_id),
  moved_at TEXT NOT NULL
) STRICT;

CREATE INDEX stock_movements_by_item ON stock_movements (stock_item_id, change_amount);

CREATE TABLE counter_settings (
  only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
  receipt_name TEXT NOT NULL CHECK (length(receipt_name) BETWEEN 1 AND 60),
  receipt_tagline TEXT NOT NULL CHECK (length(receipt_tagline) <= 60),
  receipt_phone TEXT NOT NULL CHECK (length(receipt_phone) <= 60),
  receipt_instagram TEXT NOT NULL CHECK (length(receipt_instagram) <= 60),
  receipt_message TEXT NOT NULL CHECK (length(receipt_message) <= 60),
  printer_connection TEXT NOT NULL CHECK (printer_connection IN ('usb', 'network', 'bluetooth')),
  prints_receipt INTEGER NOT NULL CHECK (prints_receipt IN (0, 1)),
  prints_kitchen_ticket INTEGER NOT NULL CHECK (prints_kitchen_ticket IN (0, 1)),
  cloud_address TEXT CHECK (length(cloud_address) BETWEEN 8 AND 200)
) STRICT;
INSERT INTO counter_settings VALUES
  (1, 'Ruby Licious', 'We serve better', '0300-4000557', '@ruby_licious', 'Free delivery', 'usb', 1, 1, NULL);

-- The order on the Sale screen that is not saved yet. It comes back after a power cut (ELE-19).
CREATE TABLE unfinished_cart (
  only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
  cart TEXT NOT NULL CHECK (json_valid(cart))
) STRICT;

CREATE TRIGGER shifts_closed_no_update BEFORE UPDATE ON shifts WHEN OLD.closed_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a closed shift cannot be changed'); END;
CREATE TRIGGER shifts_no_delete BEFORE DELETE ON shifts
BEGIN SELECT RAISE(ABORT, 'shifts cannot be deleted'); END;
CREATE TRIGGER cash_movements_no_update BEFORE UPDATE ON cash_movements
BEGIN SELECT RAISE(ABORT, 'cash movements cannot be changed'); END;
CREATE TRIGGER cash_movements_no_delete BEFORE DELETE ON cash_movements
BEGIN SELECT RAISE(ABORT, 'cash movements cannot be deleted'); END;
CREATE TRIGGER stock_movements_no_update BEFORE UPDATE ON stock_movements
BEGIN SELECT RAISE(ABORT, 'stock movements cannot be changed'); END;
CREATE TRIGGER stock_movements_no_delete BEFORE DELETE ON stock_movements
BEGIN SELECT RAISE(ABORT, 'stock movements cannot be deleted'); END;
