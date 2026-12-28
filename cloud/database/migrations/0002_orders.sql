CREATE TABLE orders (
  restaurant_id uuid NOT NULL REFERENCES restaurants,
  order_id uuid NOT NULL,
  device_id uuid NOT NULL,
  order_number text NOT NULL CHECK (length(order_number) BETWEEN 1 AND 20),
  business_date date NOT NULL,
  order_type text NOT NULL CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
  stage text NOT NULL CHECK (stage IN ('held', 'kitchen', 'ready', 'completed', 'cancelled')),
  table_name text CHECK (length(table_name) BETWEEN 1 AND 20),
  customer_name text CHECK (length(customer_name) BETWEEN 1 AND 80),
  customer_phone text CHECK (length(customer_phone) BETWEEN 1 AND 20),
  delivery_address text CHECK (length(delivery_address) BETWEEN 1 AND 300),
  lines_paisa bigint NOT NULL CHECK (lines_paisa >= 0),
  discount_paisa bigint NOT NULL CHECK (discount_paisa BETWEEN 0 AND lines_paisa),
  charges_paisa bigint NOT NULL CHECK (charges_paisa >= 0),
  tax_paisa bigint NOT NULL CHECK (tax_paisa >= 0),
  total_paisa bigint NOT NULL CHECK (total_paisa > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by uuid NOT NULL,
  -- When the device says it happened, and when the cloud received it.
  created_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, order_id),
  CONSTRAINT orders_number_once UNIQUE (restaurant_id, business_date, order_number),
  CONSTRAINT orders_device FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id),
  CONSTRAINT orders_staff FOREIGN KEY (restaurant_id, created_by) REFERENCES staff,
  CHECK (total_paisa = lines_paisa - discount_paisa + charges_paisa + tax_paisa),
  CHECK (order_type <> 'delivery' OR delivery_address IS NOT NULL)
);

CREATE TABLE order_lines (
  restaurant_id uuid NOT NULL,
  line_id uuid NOT NULL,
  order_id uuid NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  menu_item_id uuid NOT NULL,
  item_name text NOT NULL CHECK (length(item_name) BETWEEN 1 AND 120),
  size_name text CHECK (length(size_name) BETWEEN 1 AND 40),
  unit_price_paisa bigint NOT NULL CHECK (unit_price_paisa >= 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 999),
  discount_paisa bigint NOT NULL CHECK (discount_paisa BETWEEN 0 AND unit_price_paisa * quantity),
  note text CHECK (length(note) BETWEEN 1 AND 200),
  PRIMARY KEY (restaurant_id, line_id),
  UNIQUE (restaurant_id, order_id, position),
  FOREIGN KEY (restaurant_id, order_id) REFERENCES orders
);

CREATE TABLE payments (
  restaurant_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  order_id uuid NOT NULL,
  device_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('cash', 'card', 'wallet', 'bank_transfer')),
  amount_paisa bigint NOT NULL CHECK (amount_paisa > 0),
  tendered_paisa bigint CHECK (tendered_paisa >= amount_paisa),
  reference text CHECK (length(reference) BETWEEN 1 AND 60),
  taken_by uuid NOT NULL,
  taken_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, payment_id),
  FOREIGN KEY (restaurant_id, order_id) REFERENCES orders,
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id),
  FOREIGN KEY (restaurant_id, taken_by) REFERENCES staff,
  CHECK ((method = 'cash') = (tendered_paisa IS NOT NULL))
);
CREATE INDEX payments_by_order ON payments (restaurant_id, order_id);

CREATE TABLE activity_log (
  restaurant_id uuid NOT NULL,
  mutation_id uuid NOT NULL,
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 40),
  record_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  device_id uuid NOT NULL,
  happened_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, mutation_id),
  FOREIGN KEY (restaurant_id, staff_id) REFERENCES staff,
  FOREIGN KEY (restaurant_id, device_id) REFERENCES devices (restaurant_id, device_id)
);

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY one_restaurant ON orders USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON order_lines USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON payments USING (restaurant_id = current_restaurant_id());
CREATE POLICY one_restaurant ON activity_log USING (restaurant_id = current_restaurant_id());

-- No UPDATE or DELETE: the API can add these records but never change or erase them.
GRANT SELECT, INSERT ON orders, order_lines, payments, activity_log TO ruby_api;
