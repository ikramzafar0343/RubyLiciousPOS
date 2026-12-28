# 02. PC database: SQLite rules

**Owns:** the only copy of a sale until it reaches the cloud.

## Opening the database

Run these every time, then read each value back and refuse to start selling if one is wrong. [P]

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous  = FULL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
```

- **SQL-01 MUST** Use `synchronous = FULL`. With `NORMAL`, SQLite says a finished sale may be rolled back after a power cut. With `FULL`, it is flushed to disk at every commit. Load-shedding makes this essential. [D] *Check:* cut the power 20 times right after "Saved" and count orders.
- **SQL-02 MUST** Turn on `foreign_keys` for every connection. It is off by default and does nothing inside a transaction. [D]
- **SQL-03 MUST** Check at start-up that `sqlite_version()` is 3.51.3 or later. [D]
- **SQL-04 MUST** Keep the database on the PC's own disk. Never on a network share or inside OneDrive, Google Drive or Dropbox. [D]
- **SQL-05 MUST** Only one main-process connection writes. Workers open read-only connections. [P]
- **SQL-06 NEVER** Delete, move or copy the `.db` file without its `-wal` file while it may be in use. The `-wal` file holds real sales. [D]

## Tables

- **SQL-07 MUST** Use `STRICT` tables, `NOT NULL`, `CHECK`, `UNIQUE` and foreign keys for real rules. Examples: quantity above zero, amounts not negative, stage in the allowed list. [O]
- **SQL-08 MUST** Money is `INTEGER` paisa. IDs are `TEXT` UUIDs. Instants are UTC text in one fixed format. [P]
- **SQL-09 MUST** Payments, refunds, cash movements, stock movements and activity are insert-only. Triggers reject `UPDATE` and `DELETE`. [P] *Check:* a test tries both.
- **SQL-10 MUST** Current stock is the sum of movements. If a total is stored for speed, it can be rebuilt and a test compares them. [P]
- **SQL-11 NEVER** Store PINs, credentials or card numbers in readable form. [O]

## Transactions

- **SQL-12 MUST** One sale is one transaction: order, lines, payment, stock movements, activity entry, print job and sync entry. All are saved or none. [P] *Check:* force an error at each step; no partial rows remain.
- **SQL-13 MUST** Show "Saved" only after the commit returns. [P]
- **SQL-14 MUST** Start writes with `BEGIN IMMEDIATE`. [P]
- **SQL-15 NEVER** Wait for a printer, the network or a person inside a transaction. better-sqlite3 is synchronous, so its transactions cannot contain `await`. [P]
- **SQL-16 MUST** A second tap on Pay uses the same command ID, and a `UNIQUE` constraint blocks a duplicate. Disabling the button is not enough. [O]

## Queries

- **SQL-17 MUST** Use prepared statements with parameters. Sort and column names come from a fixed list. [O]
- **SQL-18 NEVER** Use `SELECT *` or load an unlimited list. Default 20 rows, maximum 100, with keyset paging. [O]
- **SQL-19 MUST** Everyday queries take 50 ms or less with two years of realistic data. Check with `EXPLAIN QUERY PLAN`. [P]
- **SQL-20 MUST** Keep reads short so the WAL file can be cleaned. A reader that never finishes lets it grow without limit. Alert above 64 MB. [D]
- **SQL-21 SHOULD** Run `PRAGMA optimize=0x10002` on opening, and `PRAGMA optimize` daily and after schema changes. [D]

## Migrations

- **SQL-22 MUST** Migrations are numbered, forward-only and never edited after release. Each runs in a transaction and records its checksum. [O]
- **SQL-23 MUST** Before any migration: backup, open the copy, run `integrity_check` and `foreign_key_check`. The first does not detect foreign-key errors. [D]
- **SQL-24 MUST** Test each migration on an empty database and on copies from every released version. [P]
- **SQL-25 NEVER** Reset or recreate a database to fix a problem. An unreadable database is kept, reported and recovered. [P]

## Backups on the PC

- **SQL-26 MUST** Use the SQLite backup function, not a file copy. Run at shift close and before updates. Keep 14 daily and 8 weekly copies, with at least one on another disk. [P]
- **SQL-27 MUST** Verify each backup by opening it. An unopened backup does not count. [O]
- **SQL-28 MUST** After restoring a backup, give the device a new sync identity before the first sale (`SYN-21`). Otherwise old order and sync numbers repeat. [P]
