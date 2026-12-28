# 10. Testing and release rules

## Tests

| Kind | Tool | Proves |
|---|---|---|
| Business rules | Vitest | Totals, tax, rounding, stages, permissions |
| PC database | Vitest with a real SQLite file | Transactions, constraints, migrations |
| Cloud | Vitest with real PostgreSQL | Locks, repeated sends, row security |
| Contracts | Shared schemas | PC, phone and API agree, including the previous two versions |
| Screens | Playwright | Main journeys on PC and phone sizes |
| Packaged app | Playwright with Electron | The real installer works |
| Devices | Written checklist | Real PC, phone, printer and power cut |

- **TST-01 MUST** Test databases for real. A fake database cannot prove locking or saving. [O]
- **TST-02 MUST** Each bug fix starts with a test that fails. [P]
- **TST-03 MUST** Test random orders: the sum of lines, discounts, charges and tax always equals the total, and refunds never exceed payments. [P]
- **TST-04 MUST** Test failure as much as success: no internet, no paper, full disk, wrong clock, double tap, crash. [O]
- **TST-05 NEVER** Skip, weaken or delete a failing test to pass. A test that fails sometimes is a bug. [P]
- **TST-06 MUST** Load test with two years of orders and the busiest hour multiplied by three. [P]

## Automatic checks on every change

Frozen install → format → lint with zero warnings → types → file length and boundaries → unit → SQLite → PostgreSQL → contracts → builds → Playwright → dependency and secret scan. Any failure blocks merging. [O]

- **REL-01 MUST** Work on a branch and merge by pull request. Nobody pushes to `main`. [P]
- **REL-02 MUST** A second reviewer, not the author, reviews money, sync, login and migration changes. [O]
- **REL-03 MUST** Release the same file that was tested. Do not rebuild it. [O]
- **REL-04 MUST** Sign the Windows installer and record version, commit and checksum. [P]
- **REL-05 MUST** Release in this order: database additions, API, phone, PC. Remove old parts only when no active device needs them. [P]
- **REL-06 MUST** Try each release on a spare PC and phone for one full shift first. [P]
- **REL-07 MUST** Write the way back before releasing. After new data is saved, fix forward instead of undoing a migration. [O]
- **REL-08 NEVER** Release on a Friday, Saturday, public holiday, in Ramadan iftar hours, or during an open shift, except to fix lost sales. [P]

## Before the restaurant uses it alone

- [ ] All tests in `07-sync.md` passed, with saved results
- [ ] Phone gates G1–G6 passed on the real phone
- [ ] Printer test sheet passed from PC and phone
- [ ] 20 power cuts on the shop PC, no confirmed sale lost
- [ ] Full day with no internet, then a complete sync
- [ ] Backup restored on another PC
- [ ] Tax decision in `13-tax.md` closed in writing
- [ ] Every sample PIN and sample order removed
- [ ] Staff trained, with a one-page "what to do when" sheet
- [ ] 14 days beside the current method, with cash and order counts matching every day
- [ ] Owner's written approval
