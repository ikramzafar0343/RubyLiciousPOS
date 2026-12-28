-- How this PC reaches its printer, and what it prints by itself.
ALTER TABLE counter_settings ADD COLUMN receipt_address TEXT NOT NULL DEFAULT '' CHECK (length(receipt_address) <= 120);
-- The printer's name in Windows, for USB and Bluetooth.
ALTER TABLE counter_settings ADD COLUMN printer_name TEXT CHECK (length(printer_name) BETWEEN 1 AND 220);
-- The printer's private address, for a network printer.
ALTER TABLE counter_settings ADD COLUMN printer_address TEXT CHECK (length(printer_address) BETWEEN 7 AND 21);
ALTER TABLE counter_settings ADD COLUMN printer_columns INTEGER NOT NULL DEFAULT 48 CHECK (printer_columns IN (42, 48));
ALTER TABLE counter_settings ADD COLUMN opens_drawer INTEGER NOT NULL DEFAULT 0 CHECK (opens_drawer IN (0, 1));
ALTER TABLE counter_settings ADD COLUMN prints_shift_report INTEGER NOT NULL DEFAULT 0
  CHECK (prints_shift_report IN (0, 1));

-- A paper can now also be a shift report or a test, a kitchen ticket keeps its own words, and a problem has a reason.
CREATE TABLE print_jobs_new (
  print_job_id TEXT PRIMARY KEY CHECK (length(print_job_id) = 36),
  document TEXT NOT NULL CHECK (document IN ('receipt', 'kitchen_ticket', 'shift_report', 'test_page', 'drawer')),
  order_id TEXT REFERENCES orders (order_id),
  -- The first print of the same paper. A later one has a higher copy number and says DUPLICATE.
  paper_id TEXT NOT NULL CHECK (length(paper_id) = 36),
  copy_number INTEGER NOT NULL CHECK (copy_number > 0),
  -- What the paper says, when it is not read from the saved order.
  content TEXT CHECK (json_valid(content)),
  state TEXT NOT NULL CHECK (state IN ('queued', 'sending', 'sent', 'confirmed', 'failed', 'unknown')),
  problem TEXT CHECK (length(problem) BETWEEN 1 AND 60),
  created_at TEXT NOT NULL,
  -- When a person said what to do about a problem. Before that, the app keeps asking.
  settled_at TEXT,
  CHECK ((document IN ('receipt', 'kitchen_ticket')) = (order_id IS NOT NULL)),
  UNIQUE (paper_id, copy_number)
) STRICT;
-- No version before this one could print, so nothing old comes out of the printer and nobody is asked about it.
INSERT INTO print_jobs_new
  SELECT print_job_id, document, order_id, print_job_id, 1, NULL,
         CASE state WHEN 'queued' THEN 'failed' ELSE state END, NULL, created_at, created_at
  FROM print_jobs;
DROP TABLE print_jobs;
ALTER TABLE print_jobs_new RENAME TO print_jobs;
CREATE INDEX print_jobs_waiting ON print_jobs (created_at) WHERE state IN ('queued', 'sending');
CREATE INDEX print_jobs_to_check ON print_jobs (created_at) WHERE state IN ('failed', 'unknown') AND settled_at IS NULL;
CREATE INDEX print_jobs_by_order ON print_jobs (order_id) WHERE order_id IS NOT NULL;
