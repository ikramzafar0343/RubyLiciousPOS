-- The IDs this PC had before a backup was put back. Their unsent sales are still sent under these IDs.
CREATE TABLE previous_devices (
  device_id TEXT PRIMARY KEY CHECK (length(device_id) = 36),
  number_series TEXT NOT NULL CHECK (number_series GLOB '[A-Z][1-9]*'),
  -- The old login, still encrypted. It can register the new ID only on the same PC and Windows user.
  encrypted_login BLOB,
  replaced_at TEXT NOT NULL
) STRICT;

-- 0 after a backup was put back, until the cloud knows the new ID. Selling does not wait for it (SYN-21).
ALTER TABLE device ADD COLUMN is_registered INTEGER NOT NULL DEFAULT 1 CHECK (is_registered IN (0, 1));

-- A folder on another disk that gets a second copy of every backup.
ALTER TABLE counter_settings ADD COLUMN backup_folder TEXT CHECK (length(backup_folder) BETWEEN 1 AND 400);
