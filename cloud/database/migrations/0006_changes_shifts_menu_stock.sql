-- Everything that happens after an order is created, and shifts, menu and stock. The full original messages stay in
-- sync_entries. The API can still not change or erase money, movements, approvals or old order lines.

ALTER TABLE orders ADD COLUMN is_deleted boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN edited_at timestamptz;
-- The version that last changed the items or details, and the device that did it. An edit made on another device
-- without seeing that version is a conflict (SYN-14: never settled by a clock).
ALTER TABLE orders ADD COLUMN details_version integer NOT NULL DEFAULT 1 CHECK (details_version BETWEEN 1 AND version);
ALTER TABLE orders ADD COLUMN details_device_id uuid;
-- Why a person must look at this order, and the version that made it so.
ALTER TABLE orders ADD COLUMN review_reason text CHECK (length(review_reason) BETWEEN 1 AND 60);
ALTER TABLE orders ADD COLUMN review_version integer;
ALTER TABLE orders ADD CHECK ((review_reason IS NULL) = (review_version IS NULL));
CREATE INDEX orders_in_review ON orders (restaurant_id, business_date) WHERE review_reason IS NOT NULL;
GRANT UPDATE (stage, order_type, table_name, customer_phone, delivery_address, lines_paisa, discount_paisa,
              charges_paisa, tax_paisa, total_paisa, version, is_deleted, edited_at, details_version,
              details_device_id, review_reason, review_version) ON orders TO ruby_api;

-- An edit adds a new set of lines and keeps the old one.
ALTER TABLE order_lines ADD COLUMN details_version integer NOT NULL DEFAULT 1 CHECK (details_version > 0);
ALTER TABLE order_lines DROP CONSTRAINT order_lines_pkey;
ALTER TABLE order_lines ADD CONSTRAINT order_lines_pkey PRIMARY KEY (restaurant_id, line_id, details_version);
ALTER TABLE order_lines DROP CONSTRAINT order_lines_restaurant_id_order_id_position_key;
ALTER TABLE order_lines ADD CONSTRAINT order_lines_position_once
  UNIQUE (restaurant_id, order_id, details_version, position);
CREATE VIEW current_order_lines WITH (security_invoker = true) AS
  SELECT l.* FROM order_lines l
  JOIN orders o ON o.restaurant_id = l.restaurant_id AND o.order_id = l.order_id
               AND o.details_version = l.details_version;
GRANT SELECT ON current_order_lines TO ruby_api;

-- The shift that took the money. Not a foreign key: a sale is never refused because its shift is in review.
ALTER TABLE payments ADD COLUMN shift_id uuid;

CREATE TABLE approvals (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  approval_id uuid NOT NULL,
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 40),
  record_id uuid NOT NULL,
  asked_by uuid NOT NULL,
  approved_by uuid NOT NULL,
  device_id uuid NOT NULL,
  approved_at timestamptz NOT NULL,
  PRIMARY KEY (restaurant_id, approval_id),
  FOREIGN KEY (restaurant_id, asked_by) REFERENCES staff,
  FOREIGN KEY (restaurant_id, approved_by) REFERENCES staff,
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id)
);

CREATE TABLE refunds (
  restaurant_id uuid NOT NULL,
  refund_id uuid NOT NULL,
  order_id uuid NOT NULL,
  device_id uuid NOT NULL,
  method text NOT NULL CHECK (method = 'cash'),
  amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
  reason text CHECK (length(reason) BETWEEN 1 AND 100),
  shift_id uuid,
  given_by uuid NOT NULL,
  given_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, refund_id),
  FOREIGN KEY (restaurant_id, order_id) REFERENCES orders,
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id),
  FOREIGN KEY (restaurant_id, given_by) REFERENCES staff
);
CREATE INDEX refunds_by_order ON refunds (restaurant_id, order_id);

CREATE TABLE shifts (
  restaurant_id uuid NOT NULL,
  shift_id uuid NOT NULL,
  device_id uuid NOT NULL,
  opened_by uuid NOT NULL,
  opened_at timestamptz NOT NULL,
  opening_paisa bigint NOT NULL CHECK (opening_paisa >= 0),
  closed_by uuid,
  closed_at timestamptz,
  counted_paisa bigint CHECK (counted_paisa >= 0),
  expected_paisa bigint,
  PRIMARY KEY (restaurant_id, shift_id),
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id),
  FOREIGN KEY (restaurant_id, opened_by) REFERENCES staff,
  FOREIGN KEY (restaurant_id, closed_by) REFERENCES staff,
  CHECK (num_nulls(closed_by, closed_at, counted_paisa, expected_paisa) IN (0, 4))
);
CREATE FUNCTION refuse_shift_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'a closed shift cannot be changed' USING ERRCODE = 'check_violation';
END
$$;
CREATE TRIGGER shifts_closed_stay BEFORE UPDATE ON shifts
FOR EACH ROW WHEN (OLD.closed_at IS NOT NULL) EXECUTE FUNCTION refuse_shift_change();

CREATE TABLE cash_movements (
  restaurant_id uuid NOT NULL,
  movement_id uuid NOT NULL,
  shift_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 60),
  approval_id uuid,
  staff_id uuid NOT NULL,
  moved_at timestamptz NOT NULL,
  PRIMARY KEY (restaurant_id, movement_id),
  FOREIGN KEY (restaurant_id, shift_id) REFERENCES shifts,
  FOREIGN KEY (restaurant_id, approval_id) REFERENCES approvals,
  FOREIGN KEY (restaurant_id, staff_id) REFERENCES staff
);
CREATE INDEX cash_movements_by_shift ON cash_movements (restaurant_id, shift_id);

-- The menu comes with the app, with the same IDs on every PC. An item is stored here from its first change on.
CREATE TABLE menu_items (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  menu_item_id uuid NOT NULL,
  category text NOT NULL CHECK (length(category) BETWEEN 1 AND 40),
  heading text NOT NULL CHECK (length(heading) BETWEEN 1 AND 40),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  picture text NOT NULL CHECK (length(picture) BETWEEN 1 AND 36),
  size_set text NOT NULL CHECK (size_set IN ('one', 'mediumLarge', 'singleMeal', 'people')),
  sauces text[] NOT NULL,
  is_on_sale boolean NOT NULL,
  is_removed boolean NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  changed_on uuid NOT NULL,
  PRIMARY KEY (restaurant_id, menu_item_id),
  FOREIGN KEY (restaurant_id, changed_on) REFERENCES devices (restaurant_id, device_id)
);
CREATE UNIQUE INDEX menu_items_name ON menu_items (restaurant_id, lower(name)) WHERE NOT is_removed;

-- The price of a size from one version of the item on. The newest version counts. Null: no price yet.
CREATE TABLE menu_prices (
  restaurant_id uuid NOT NULL,
  menu_item_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  size_index integer NOT NULL CHECK (size_index BETWEEN 0 AND 4),
  price_paisa bigint CHECK (price_paisa > 0),
  PRIMARY KEY (restaurant_id, menu_item_id, version, size_index),
  FOREIGN KEY (restaurant_id, menu_item_id) REFERENCES menu_items
);

CREATE TABLE menu_pictures (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  picture_id uuid NOT NULL,
  image bytea NOT NULL CHECK (length(image) BETWEEN 100 AND 40960),
  added_by uuid NOT NULL,
  added_at timestamptz NOT NULL,
  PRIMARY KEY (restaurant_id, picture_id),
  FOREIGN KEY (restaurant_id, added_by) REFERENCES staff
);

CREATE TABLE stock_items (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  stock_item_id uuid NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  unit text NOT NULL CHECK (length(unit) BETWEEN 1 AND 12),
  -- Whole thousandths of the unit, as all amounts of stock.
  reorder_below bigint NOT NULL CHECK (reorder_below >= 0),
  is_removed boolean NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  changed_on uuid NOT NULL,
  PRIMARY KEY (restaurant_id, stock_item_id),
  FOREIGN KEY (restaurant_id, changed_on) REFERENCES devices (restaurant_id, device_id)
);
CREATE UNIQUE INDEX stock_items_name ON stock_items (restaurant_id, lower(name)) WHERE NOT is_removed;

-- The amount in stock is the sum of these. It may go below zero, which is shown and never refused.
CREATE TABLE stock_movements (
  restaurant_id uuid NOT NULL,
  movement_id uuid NOT NULL,
  -- The sync entry that brought it, so the feed can give it to the other devices.
  mutation_id uuid NOT NULL,
  stock_item_id uuid NOT NULL,
  change_amount bigint NOT NULL CHECK (change_amount <> 0),
  approval_id uuid,
  staff_id uuid NOT NULL,
  moved_at timestamptz NOT NULL,
  PRIMARY KEY (restaurant_id, movement_id),
  UNIQUE (restaurant_id, mutation_id),
  FOREIGN KEY (restaurant_id, stock_item_id) REFERENCES stock_items,
  FOREIGN KEY (restaurant_id, approval_id) REFERENCES approvals,
  FOREIGN KEY (restaurant_id, staff_id) REFERENCES staff
);
CREATE INDEX stock_movements_by_item ON stock_movements (restaurant_id, stock_item_id);

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['approvals', 'refunds', 'shifts', 'cash_movements', 'menu_items', 'menu_prices',
                              'menu_pictures', 'stock_items', 'stock_movements'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('CREATE POLICY one_restaurant ON %I USING (restaurant_id = current_restaurant_id())', name);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO ruby_api', name);
  END LOOP;
END
$$;
GRANT UPDATE (closed_by, closed_at, counted_paisa, expected_paisa) ON shifts TO ruby_api;
GRANT UPDATE (category, heading, name, picture, size_set, sauces, is_on_sale, is_removed, version, changed_on)
  ON menu_items TO ruby_api;
GRANT UPDATE (name, unit, reorder_below, is_removed, version, changed_on) ON stock_items TO ruby_api;
