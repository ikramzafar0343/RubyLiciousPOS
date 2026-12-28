# 00. Project rules

**Status:** in force. Folder structure approved by the owner on 28 December 2026.
**Applies to:** all code, SQL, tests, scripts and configuration.

## How to read a rule

- **MUST / NEVER**: a release is blocked if this is broken.
- **SHOULD**: follow it, or write the reason in the pull request.
- **Check**: how the rule is proven.
- Letters in brackets show where a rule comes from: **[D]** official documentation (links in `15-sources.md`), **[O]** the owner's existing Frontend, Backend, Design or Font rules, **[P]** a decision for this project.

## Which rule wins

1. The owner's latest written decision.
2. These project files.
3. The owner's Backend and Frontend Production Rules (reviewed 6 November 2026), the Anti-AI Design Rulebook and the font list. They stay in force wherever these files are silent.
4. Official documentation for the exact installed version.

If a rule here contradicts official documentation, stop and raise it. Do not choose quietly.

## What we are building

| Part | Job | Works without internet |
|---|---|---|
| Counter PC (Windows) | Full POS | Yes, fully |
| Phone app (PWA on Android Chrome) | Orders, cash and receipts, including when the PC is dead | Yes, after its first online setup |
| Cloud API and database | Combines both devices, checks permissions, reports | No |

- **ARC-01 MUST** Each device completes a sale alone. The PC and phone never depend on each other. [P] *Check:* PC switched off, phone completes a sale, and the reverse.
- **ARC-02 MUST** The PC and phone exchange data only through the cloud API. Version 1 has no direct link over Wi-Fi, so with no internet they do not see each other's orders until it returns. The screen says so. [P]
- **ARC-03 MUST** One cloud service, not microservices. No Kafka, Redis or message broker in version 1. [O]
- **ARC-04 MUST** Business rules (totals, tax, order stages, permissions) live once in `shared/business-rules`. It imports no React, Electron, SQL, browser or network code. [O] *Check:* import-boundary check in CI.
- **ARC-05 MUST** The Android app (`mobile-app/android`) only wraps the same phone app. It adds an install file and Bluetooth printing, and nothing else. NEVER write screens, business rules or storage a second time in Android code. The owner asked for an install file on 28 December 2026. [P]

## Baseline versions

Exact versions are pinned on the first day of coding and recorded in `docs/versions.md`.

| Tool | Line | Why |
|---|---|---|
| Electron | 45.x | Newest stable line. Support is planned to end 27 April 2027 [D] |
| Node.js (cloud, tooling) | 24 LTS | Same line that Electron 45 contains [D] |
| Fastify | 5.x | Current line. Its support page lists Node 20 and 22, not 24, so our own test suite must pass on Node 24 first. If it does not, use Node 22 [D] |
| PostgreSQL | 18, newest minor | 19.0 is only weeks old [D] |
| SQLite inside better-sqlite3 | 3.51.3 or later | Earlier versions have a rare corruption bug [D] |
| Next.js / React | 16.x / 19.x | Same lines as FloCafe |
| Chrome on the phone | 148 or later | Fuller Web Serial support. Real-phone test still decides [D] |
| TypeScript, pnpm, ESLint, Vitest, Playwright | One pinned version each | Confirm typed ESLint supports the chosen TypeScript before pinning |

- **VER-01 MUST** One lockfile, exact versions, `pnpm install --frozen-lockfile` in CI. [O]
- **VER-02 MUST** Move to the next supported Electron line before the current one loses support. [D] *Check:* monthly dependency review.
- **VER-03 NEVER** Skip a major version of Electron, PostgreSQL or better-sqlite3 without reading its breaking changes. [D]

## Repository

```
desktop-app/    Windows counter POS
  frontend/     Next.js static export shown inside Electron
  backend/      Electron main process: features, printing, sync, security
  database/     SQLite migrations, queries, backup
mobile-app/     Phone app, installed from Chrome
  frontend/     Next.js static export
  backend/      Runs on the phone: features, offline, printing, sync, security
  database/     IndexedDB migrations and queries
cloud/          Online server
  backend/      Fastify service and background jobs
  database/     PostgreSQL migrations, access rules, backup
shared/
  business-rules/  Pure business rules and types
  contracts/       API and sync formats, one source for all apps
  receipt/         Receipt and ticket bytes, no device access
  design/          Shared components and design tokens
  test-helpers/    Used only by tests
tests/          Tests that use more than one app
```

A folder is created when its first real file is written.

- **REP-01 MUST** Organise each app by feature (`orders`, `payments`, `shifts`, `menu`, `stock`, `staff`, `reports`). [O]
- **REP-02 MUST** Every hand-written code, SQL, test and config file is 300 lines or fewer, counting blanks and comments. [O] *Check:* ESLint `max-lines` plus a line-count script.
- **REP-03 MUST** TypeScript `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. No `any`, ignored promises or silencing assertions. [O]
- **REP-04 MUST** camelCase functions and files, PascalCase components and types, snake_case SQL, kebab-case URLs. [O]
- **REP-05 NEVER** Ship demo data, sample PINs, fake success, TODO behaviour, dead buttons or commented-out code. The PINs in the design are for the design only. [O]
- **REP-06 NEVER** Hide a failure with an empty catch, a silent default or an automatic switch to another service. [O]

## Money, IDs and time

- **MON-01 MUST** Store and calculate money as whole paisa in fields ending `_paisa`. Rs 550 is `55000`. [O] *Check:* no `REAL`, `FLOAT` or `parseFloat` near money.
- **MON-02 MUST** Percentages use basis points (16% = `1600`). Rounding happens once, in one function, with tests. [P]
- **MON-03 MUST** Each order line keeps the name, size, unit price, discount and tax used at the moment of sale. Later price changes never alter old orders. [P]
- **MON-04 MUST** Order total = lines − discounts + charges + tax. Each part is stored and the sum is checked before saving. [P]
- **IDS-01 MUST** The device creating a record gives it a UUIDv7. Nothing syncs using a database counter. [P]
- **IDS-02 MUST** Order numbers people see use the device series and business day, for example `D1-045` and `M1-012`. They are labels, never keys. [P]
- **TIM-01 MUST** Store instants in UTC, and store `business_date` separately using Asia/Karachi and the owner's day-end time. A sale at 1 am can belong to the previous day. [P]
- **TIM-02 NEVER** Use a device clock to decide which change wins, to order sync or to create unique values. [O]
- **TIM-03 MUST** Warn when a device clock differs from the cloud by more than 2 minutes. Selling continues. [P]

## Order states

Kitchen stage and payment are two separate facts, as in the approved design.

| Fact | Allowed values | Moves |
|---|---|---|
| Stage | `held`, `kitchen`, `ready`, `completed`, `cancelled` | held → kitchen → ready → completed. Any open stage → cancelled |
| Payment | `unpaid`, `partly_paid`, `paid`, `partly_refunded`, `refunded` | Calculated from payment and refund records, never typed in |

- **ORD-01 MUST** Stage changes go through one function that rejects moves not listed above. [O]
- **ORD-02 NEVER** Mark an order paid without a payment record saved in the same transaction. [P]
- **ORD-03 MUST** "Delete" means cancelled and hidden, with staff, approver, reason and time. A paid order is refunded, never simply removed. [P]
- **ORD-04 MUST** Editing an order after it reaches the kitchen prints or shows only the change. [P]

## Where this project differs from your general rules

| Your general rule | This project | Reason |
|---|---|---|
| Next.js with `cacheComponents` and `partialPrefetching` on | Both off | Next.js does not support them with static export [D] |
| Server Actions, BFF, `next/image` optimiser | Not used | Static export has no Next.js server [D] |
| No service worker or offline sync without a real need | Used | Offline sale is the main requirement |
| Do not queue writes silently | Queued openly | Every queued item has a stable ID and a visible count |
| Rate limits in a shared store | PostgreSQL table | One service does not justify Redis |
| Kafka and outbox relay | Not used | Sync uses HTTP and database tables |
| LCP and initial-load budgets for public pages | Replaced by the POS budgets in `03` and `04` | Screens load from the device |

## Definition of done

A change is done only when formatting, lint with zero warnings, types, boundaries, file length, unit tests, relevant database tests and a build all pass; the change was used on the screen it affects; and the report lists what changed, what ran, the results and what was **not** checked. [O]

## Decided

- **28 December 2026:** start a clean project and reuse only selected FloCafe parts (`12-flocafe.md`).

## Decisions waiting for the owner

| No. | Question | Blocks |
|---|---|---|
| Q2 | Province, tax registration and yearly turnover. See `13-tax.md` | Going live |
| Q3 | Printer model and connection | Printing test |
| Q4 | Phone model and Chrome version | Phone test |
| Q5 | Business day-end time | Reports |
| Q6 | Prices for White Anar, Red Anar, Beetroot + Anar | Menu |
| Q7 | 4-digit PINs for all, or 6 digits for managers (recommended) | Login |
| Q8 | How much data loss and downtime is acceptable. See `11-operations.md` | Going live |
| Q9 | Hosting budget and who pays | Cloud |
