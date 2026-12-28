# 12. FloCafe rules

FloCafe is the open-source POS chosen as the starting point. This is based on its code, version 3.22.12, commit `987a5a5` of 28 December 2026.

## What the code shows

| Finding | Why it matters here |
|---|---|
| About 370,000 lines in the program folders. 306 of 1,199 source files are over 300 lines, and the largest has 12,852 | Breaks your 300-line rule and is very hard to review fully |
| Order and bill totals are stored as decimal numbers (`REAL`) | Breaks our whole-paisa rule |
| Orders and bills use counters (1, 2, 3 …) as IDs | Two devices would create the same ID, so it does not fit our sync |
| Database uses `synchronous = NORMAL` | A power cut may undo the newest sale |
| Three servers listen on all network addresses | More open to the shop Wi-Fi than we need |
| Its cloud service is for its own reports, support and online orders | It is not the PC-to-phone sync we need |
| Usage analytics is switched on in a new database | Must be off for us |
| Updates come from FloCafe's own releases | An unchanged copy could replace our app with theirs |
| No Electron fuse settings in its build | We must add them |
| Also includes AI, WhatsApp, Google Drive, Dropbox, tax packs for other countries and online payments | Not needed, and each needs maintenance |

It also has real strengths: window security settings are correct, printing is mature, the permission model is thoughtful, and it has a large test suite. The licence is MIT.

## Decision

**28 December 2026:** take selected parts into a clean project. Money, IDs, saving and sync are FloCafe's foundation, and we need all four to be different. The approved design also replaces its screens.

## Always

- **FLO-01 MUST** Keep FloCafe's MIT copyright and licence text with any copied part, and list it in `THIRD_PARTY_NOTICES.md`. The licence requires it. [D]
- **FLO-02 MUST** Record for each part: source file, commit, what changed and why. [P]
- **FLO-03 MUST** Copied code meets every rule here before merging: paisa, UUIDs, 300 lines, types and tests. [P]
- **FLO-04 NEVER** Copy its name, logo, pictures, web addresses, analytics or cloud keys. [P]
- **FLO-05 MUST** Check copied packages separately. Their licences may differ from FloCafe's. [P]
- **FLO-06 MUST** Study its tests for problems we have not thought of, and write our own versions. [P]

| Part | Decision |
|---|---|
| Receipt layout, text width, printer profiles, status reading | **Adapt.** Best value |
| LAN printer address checks and one-job lock | **Adapt** |
| Printer and receipt test ideas | **Adapt** |
| Window security set-up | **Use as reference** |
| Shift cash and reconciliation logic | **Use as reference**, rewrite in paisa |
| Backup and recovery steps | **Use as reference** |
| Screens and styles | **Do not use.** Our design is approved |
| Database, migrations, order and bill routes | **Do not use** |
| AI, WhatsApp, Drive, Dropbox, online payment, analytics, its cloud | **Do not use** |

- **FLO-07 MUST** Follow its security notices for parts we copied, and check for relevant fixes each month. [P]
