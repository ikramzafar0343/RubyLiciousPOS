-- The menu. A removed item stays, because old orders and reports name it.
CREATE TABLE menu_items (
  menu_item_id TEXT PRIMARY KEY CHECK (length(menu_item_id) = 36),
  category TEXT NOT NULL CHECK (length(category) BETWEEN 1 AND 40),
  heading TEXT NOT NULL CHECK (length(heading) BETWEEN 1 AND 40),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  -- A picture that comes with the app, such as zinger, or the ID of a saved photo.
  picture TEXT NOT NULL CHECK (length(picture) BETWEEN 1 AND 36),
  size_set TEXT NOT NULL CHECK (size_set IN ('one', 'mediumLarge', 'singleMeal', 'people')),
  -- The sauces a customer chooses from, as a JSON list. Empty when there is no choice.
  sauces TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(sauces)),
  is_on_sale INTEGER NOT NULL CHECK (is_on_sale IN (0, 1)),
  is_removed INTEGER NOT NULL DEFAULT 0 CHECK (is_removed IN (0, 1)),
  position INTEGER NOT NULL
) STRICT;

CREATE UNIQUE INDEX menu_items_name ON menu_items (name COLLATE NOCASE) WHERE is_removed = 0;
CREATE INDEX menu_items_order ON menu_items (position, menu_item_id) WHERE is_removed = 0;

-- A size without a row has no price yet and cannot be sold.
CREATE TABLE menu_prices (
  menu_item_id TEXT NOT NULL REFERENCES menu_items (menu_item_id),
  size_index INTEGER NOT NULL CHECK (size_index BETWEEN 0 AND 4),
  price_paisa INTEGER NOT NULL CHECK (price_paisa > 0),
  PRIMARY KEY (menu_item_id, size_index)
) STRICT, WITHOUT ROWID;

CREATE TABLE menu_pictures (
  picture_id TEXT PRIMARY KEY CHECK (length(picture_id) = 36),
  image BLOB NOT NULL CHECK (length(image) BETWEEN 100 AND 40960),
  added_at TEXT NOT NULL
) STRICT;
