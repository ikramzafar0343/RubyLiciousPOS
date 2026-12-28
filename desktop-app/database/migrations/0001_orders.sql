-- Money is whole paisa. IDs are UUIDs made on the device. Times are UTC.

CREATE TABLE device (
  only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
  device_id TEXT NOT NULL CHECK (length(device_id) = 36),
  number_series TEXT NOT NULL CHECK (number_series GLOB '[A-Z][1-9]*'),
  day_end_minutes INTEGER NOT NULL CHECK (day_end_minutes BETWEEN 0 AND 719),
  last_sync_sequence INTEGER NOT NULL DEFAULT 0 CHECK (last_sync_sequence >= 0)
) STRICT;

CREATE TABLE staff (
  staff_id TEXT PRIMARY KEY CHECK (length(staff_id) = 36),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  role TEXT NOT NULL CHECK (role IN ('cashier', 'manager')),
  is_active INTEGER NOT NULL CHECK (is_active IN (0, 1))
) STRICT;

CREATE TABLE order_counters (
  number_series TEXT NOT NULL,
  business_date TEXT NOT NULL,
  last_number INTEGER NOT NULL CHECK (last_number > 0),
  PRIMARY KEY (number_series, business_date)
) STRICT;

CREATE TABLE orders (
  order_id TEXT PRIMARY KEY CHECK (length(order_id) = 36),
  -- Proves that a repeated save is the same order and not a different one.
  request_checksum TEXT NOT NULL CHECK (length(request_checksum) = 64),
  order_number TEXT NOT NULL,
  business_date TEXT NOT NULL CHECK (business_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  order_type TEXT NOT NULL CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
  stage TEXT NOT NULL CHECK (stage IN ('held', 'kitchen', 'ready', 'completed', 'cancelled')),
  table_name TEXT CHECK (length(table_name) BETWEEN 1 AND 20),
  customer_name TEXT CHECK (length(customer_name) BETWEEN 1 AND 80),
  customer_phone TEXT CHECK (length(customer_phone) BETWEEN 1 AND 20),
  delivery_address TEXT CHECK (length(delivery_address) BETWEEN 1 AND 300),
  lines_paisa INTEGER NOT NULL CHECK (lines_paisa >= 0),
  discount_paisa INTEGER NOT NULL CHECK (discount_paisa BETWEEN 0 AND lines_paisa),
  charges_paisa INTEGER NOT NULL CHECK (charges_paisa >= 0),
  tax_paisa INTEGER NOT NULL CHECK (tax_paisa >= 0),
  total_paisa INTEGER NOT NULL CHECK (total_paisa > 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by TEXT NOT NULL REFERENCES staff (staff_id),
  created_at TEXT NOT NULL,
  CHECK (total_paisa = lines_paisa - discount_paisa + charges_paisa + tax_paisa),
  CHECK (order_type <> 'delivery' OR delivery_address IS NOT NULL),
  UNIQUE (business_date, order_number)
) STRICT;

CREATE INDEX orders_by_date ON orders (business_date, created_at, order_id);

CREATE TABLE order_lines (
  line_id TEXT PRIMARY KEY CHECK (length(line_id) = 36),
  order_id TEXT NOT NULL REFERENCES orders (order_id),
  position INTEGER NOT NULL CHECK (position > 0),
  menu_item_id TEXT NOT NULL CHECK (length(menu_item_id) = 36),
  -- Name, size and price are copied, so later menu changes never alter this order.
  item_name TEXT NOT NULL CHECK (length(item_name) BETWEEN 1 AND 120),
  size_name TEXT CHECK (length(size_name) BETWEEN 1 AND 40),
  unit_price_paisa INTEGER NOT NULL CHECK (unit_price_paisa >= 0),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 999),
  discount_paisa INTEGER NOT NULL CHECK (discount_paisa BETWEEN 0 AND unit_price_paisa * quantity),
  note TEXT CHECK (length(note) BETWEEN 1 AND 200),
  UNIQUE (order_id, position)
) STRICT;

CREATE TABLE payments (
  payment_id TEXT PRIMARY KEY CHECK (length(payment_id) = 36),
  order_id TEXT NOT NULL REFERENCES orders (order_id),
  method TEXT NOT NULL CHECK (method IN ('cash', 'card', 'wallet', 'bank_transfer')),
  amount_paisa INTEGER NOT NULL CHECK (amount_paisa > 0),
  tendered_paisa INTEGER CHECK (tendered_paisa >= amount_paisa),
  reference TEXT CHECK (length(reference) BETWEEN 1 AND 60),
  taken_by TEXT NOT NULL REFERENCES staff (staff_id),
  taken_at TEXT NOT NULL,
  CHECK ((method = 'cash') = (tendered_paisa IS NOT NULL))
) STRICT;

CREATE INDEX payments_by_order ON payments (order_id);

CREATE TABLE activity_log (
  activity_id TEXT PRIMARY KEY CHECK (length(activity_id) = 36),
  action TEXT NOT NULL CHECK (length(action) BETWEEN 1 AND 40),
  record_id TEXT NOT NULL,
  staff_id TEXT NOT NULL REFERENCES staff (staff_id),
  happened_at TEXT NOT NULL
) STRICT;

CREATE INDEX activity_by_record ON activity_log (record_id);

CREATE TABLE print_jobs (
  print_job_id TEXT PRIMARY KEY CHECK (length(print_job_id) = 36),
  order_id TEXT NOT NULL REFERENCES orders (order_id),
  document TEXT NOT NULL CHECK (document IN ('receipt', 'kitchen_ticket')),
  copy_number INTEGER NOT NULL CHECK (copy_number > 0),
  state TEXT NOT NULL CHECK (state IN ('queued', 'sending', 'sent', 'confirmed', 'failed', 'unknown')),
  created_at TEXT NOT NULL,
  UNIQUE (order_id, document, copy_number)
) STRICT;

CREATE INDEX print_jobs_waiting ON print_jobs (created_at) WHERE state = 'queued';

CREATE TABLE sync_outbox (
  mutation_id TEXT PRIMARY KEY CHECK (length(mutation_id) = 36),
  device_id TEXT NOT NULL CHECK (length(device_id) = 36),
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  schema_version INTEGER NOT NULL CHECK (schema_version > 0),
  kind TEXT NOT NULL,
  record_id TEXT NOT NULL,
  staff_id TEXT NOT NULL REFERENCES staff (staff_id),
  occurred_at TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  confirmed_at TEXT,
  UNIQUE (device_id, sequence)
) STRICT;

CREATE INDEX sync_outbox_waiting ON sync_outbox (device_id, sequence) WHERE confirmed_at IS NULL;

CREATE TRIGGER payments_no_update BEFORE UPDATE ON payments
BEGIN SELECT RAISE(ABORT, 'payments cannot be changed'); END;
CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments
BEGIN SELECT RAISE(ABORT, 'payments cannot be deleted'); END;
CREATE TRIGGER activity_no_update BEFORE UPDATE ON activity_log
BEGIN SELECT RAISE(ABORT, 'activity cannot be changed'); END;
CREATE TRIGGER activity_no_delete BEFORE DELETE ON activity_log
BEGIN SELECT RAISE(ABORT, 'activity cannot be deleted'); END;
CREATE TRIGGER orders_no_delete BEFORE DELETE ON orders
BEGIN SELECT RAISE(ABORT, 'orders cannot be deleted'); END;
CREATE TRIGGER sync_entry_no_change
BEFORE UPDATE OF mutation_id, device_id, sequence, schema_version, kind, record_id, staff_id, occurred_at, payload ON sync_outbox
BEGIN SELECT RAISE(ABORT, 'a sync entry cannot be changed'); END;
CREATE TRIGGER sync_unsent_no_delete BEFORE DELETE ON sync_outbox WHEN OLD.confirmed_at IS NULL
BEGIN SELECT RAISE(ABORT, 'an unsent sync entry cannot be deleted'); END;
