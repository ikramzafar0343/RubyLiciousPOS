# 15. Sources

Checked on 28 December 2026. Some pages were read from copies saved on 26–28 December, and FloCafe's web page from October. Check again whenever a version changes.

## Official documentation

| Topic | Source | Used for |
|---|---|---|
| Electron security | https://www.electronjs.org/docs/latest/tutorial/security | 01 |
| Electron safeStorage | https://www.electronjs.org/docs/latest/api/safe-storage | ELE-16, ELE-17 |
| Electron versions | https://releases.electronjs.org/schedule | Versions |
| SQLite WAL | https://sqlite.org/wal.html | SQL-01 to SQL-06, SQL-20 |
| SQLite PRAGMA | https://sqlite.org/pragma.html | SQL-01, SQL-02, SQL-21, SQL-23 |
| better-sqlite3 | https://github.com/WiseLibs/better-sqlite3 | 02 |
| Next.js static export | https://nextjs.org/docs/app/guides/static-exports | UI-01 to UI-05 |
| Next.js PWA | https://nextjs.org/docs/app/guides/progressive-web-apps | PWA-01, PWA-02, PWA-04 |
| IndexedDB durability | https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/transaction | PWA-07 |
| Persistent storage | https://web.dev/persistent-storage/ | PWA-10 |
| Web Serial | https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API | PWA-20 to PWA-23 |
| Chrome 138 notes | https://developer.chrome.com/release-notes/138 | PWA-20 |
| Bluetooth serial in Chrome | https://developer.chrome.com/blog/serial-over-bluetooth | PWA-20 |
| Epson status command | https://download4.epson.biz/sec_pubs/pos/reference_en/escpos/dle_eot.html | PRN-13 |
| Epson real-time notes | https://download4.epson.biz/sec_pubs/pos/reference_en/escpos/realtime_commands.html | PRN-15 |
| Node.js releases | https://nodejs.org/en/about/previous-releases | Versions |
| Fastify support | https://fastify.dev/docs/latest/Reference/LTS/ | Versions |
| PostgreSQL support | https://www.postgresql.org/support/versioning/ | Versions, PG-25 |
| OWASP password storage | https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html | SEC-06, SEC-07 |
| FloCafe code and licence | https://github.com/FreeOpenSourcePOS/FloCafe | 12 |

## Not official

| Topic | Source | Note |
|---|---|---|
| Browser support details | https://progressivewebapps.com/capabilities/device-apis/ | Chrome 148 detail and Bluetooth limits. Confirm on the real phone |
| PRA receipts | https://en.dailypakistan.com.pk/10-Aug-2026/punjab-makes-digital-receipts-mandatory-at-restaurants-marriages-halls and https://en.dailypakistan.com.pk/11-Nov-2026/hotels-marriage-halls-in-punjab-face-fines-of-up-to-rs10lac-over-electronic-billing-violations | News, not the notification itself |
| PRA turnover and rates | https://menubeacon.com/blog/tax-on-restaurant-bills-in-pakistan | Business website |

## Your own rules

- Backend Production Rules, sections 1–30, reviewed 6 November 2026. Its reference list also covers PostgreSQL, `pg`, Fastify validation, OWASP and RFC pages.
- Frontend Production Rules, sections 1–22, reviewed 6 November 2026.
- Anti-AI Design & Frontend Quality Rulebook.
- Approved font list.

## Rules without a documentation source

Rules marked **[P]** are engineering decisions for this restaurant. Numbers such as 100 ms, 14 days or 50 entries are starting targets, to be confirmed by measurement.
