# 06. Cloud database: PostgreSQL rules

**Owns:** the combined permanent record.

## Design

- **PG-01 MUST** Every business table has `restaurant_id`, and unique keys and foreign keys include it. One restaurant today, no rebuild for a second branch. [O]
- **PG-02 MUST** Row-level security is on for shared tables. The app uses a role that does not own the tables and has no `BYPASSRLS`. The restaurant is set inside each transaction only. [O] *Check:* another restaurant's valid ID returns nothing.
- **PG-03 MUST** IDs are `uuid`, money is `bigint` paisa, instants are `timestamptz` and business days are `date`. [O]
- **PG-04 MUST** Read `bigint` safely in Node. The `pg` driver returns it as text; convert it in one checked function. [P]
- **PG-05 MUST** Rules live in the database as well: `NOT NULL`, `CHECK`, `UNIQUE`, foreign keys. [O]
- **PG-06 MUST** Payments, refunds, cash movements, stock movements and audit are insert-only. The app role has no `UPDATE` or `DELETE` on them. [P] *Check:* attempt both as the app role.
- **PG-07 NEVER** Cascade a delete into orders, payments or audit. [O]
- **PG-08 NEVER** Put prices, payments or links inside free-form JSON. JSON is only for the raw sync message kept as evidence. [O]

## Transactions

- **PG-09 MUST** Use one checked-out connection for a whole transaction and always release it. [O]
- **PG-10 MUST** Never call the internet or wait for anything outside the database in a transaction. [O]
- **PG-11 MUST** Edits compare a `version` number and raise it in the same statement. Zero rows changed is a conflict. [O]
- **PG-12 MUST** Retry the whole transaction only for codes `40001` and `40P01`, at most twice, with a random delay. [O]
- **PG-13 MUST** If the connection drops during commit, look up the mutation ID before trying again. [O]
- **PG-14 MUST** Give each change its place in the sync feed from a counter row locked in the same transaction, not from a sequence. Sequence numbers can commit out of order, so a device could skip a change. [P] *Check:* two slow overlapping writes, one reader, nothing missed.

## Queries

- **PG-15 MUST** Use parameters for all values. Column and sort names come from a fixed list. [O]
- **PG-16 NEVER** Use `SELECT *`, unlimited lists or one query per row. [O]
- **PG-17 MUST** Everyday queries: slowest 5% within 50 ms. Check with `EXPLAIN (ANALYZE, BUFFERS)` on staging with two years of data. [O]
- **PG-18 MUST** Index foreign keys used in joins and the exact filters used by reports. No index without a query that needs it. [O]
- **PG-19 MUST** Dashboard totals come from payments and refunds, and match the order list for the same dates exactly. [P]
- **PG-20 MUST** Add up every service and job when setting pool size, and keep 5 connections free for maintenance. [O]

## Migrations

- **PG-21 MUST** Numbered SQL files, run once by a separate role as a deployment step. Never at app start. Never edited afterwards. [O]
- **PG-22 MUST** Add first, copy data, switch, then remove in a later release. Devices may be weeks behind, so the API supports the previous two app versions. [P]
- **PG-23 MUST** Build indexes on busy tables with `CREATE INDEX CONCURRENTLY`, outside a transaction, and check for an invalid index afterwards. [O]
- **PG-24 MUST** Practise each migration on a restored copy of production first. [O]

## Care

- **PG-25 MUST** Run the current minor version. PostgreSQL recommends this and says minor upgrades need no dump and restore. Read the notes first. [D]
- **PG-26 MUST** Point-in-time recovery is on, backups are encrypted and restores are tested (`11-operations.md`). [O]
- **PG-27 MUST** Connections require TLS with certificate checking. [O]
