# Ruby Licious POS: read this first

Every developer, reviewer and coding agent follows the files in `docs/rules/`. Before changing code, read `docs/rules/00-project.md` plus the file for each area you touch.

| You are changing | Read |
|---|---|
| Anything | `docs/rules/00-project.md` |
| Windows app, main process, preload, installer | `docs/rules/01-desktop-electron.md` |
| PC database | `docs/rules/02-pc-database-sqlite.md` |
| Any screen, PC or phone | `docs/rules/03-ui-nextjs-react.md` |
| Phone app, offline storage, service worker | `docs/rules/04-phone-pwa.md` |
| Cloud API | `docs/rules/05-cloud-api-fastify.md` |
| Cloud database, migrations, SQL | `docs/rules/06-cloud-database-postgresql.md` |
| Anything saved offline or sent between devices | `docs/rules/07-sync.md` |
| Receipts, kitchen tickets, cash drawer | `docs/rules/08-printing.md` |
| Login, PINs, roles, approvals, secrets | `docs/rules/09-security-staff.md` |
| Tests, releases, updates | `docs/rules/10-testing-release.md` |
| Backups, monitoring, incidents | `docs/rules/11-operations.md` |
| Copying anything from FloCafe | `docs/rules/12-flocafe.md` |
| Prices, tax, receipt wording | `docs/rules/13-tax.md` |

`docs/rules/14-controls.md` records how your T001–T111 controls apply here. `docs/rules/15-sources.md` lists the documentation behind the rules.

## Seven rules that are never broken

1. A sale is saved on the device before anything else happens. No internet, cloud, printer or tax-service failure may lose it.
2. One order or payment has one permanent ID. Sending it again never creates a second one.
3. Money is a whole number of paisa. Never a decimal number.
4. Orders, payments, refunds and stock movements are never erased. Corrections are new records.
5. The screen tells the truth: saved, waiting to sync, synced, printed, failed or unknown.
6. The cloud checks every permission itself. A hidden button is not security.
7. "Done" needs evidence from a real run. If a check did not run, say so.
