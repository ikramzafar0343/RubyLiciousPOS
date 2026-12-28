# 11. Backup, monitoring and incident rules

## Recovery targets (proposed, owner decides in Q8)

| Situation | Most data lost | Back to selling |
|---|---|---|
| PC breaks, internet was working | Sales from the last few minutes | 5 minutes, on the phone |
| PC disk destroyed while offline | Everything since the last sync or outside backup | 5 minutes, on the phone |
| Phone lost while offline | Its unsynced orders | At once, on the PC |
| Cloud down | Nothing | No interruption |
| Cloud database destroyed | 5 minutes | 4 hours for reports. Selling continues |

Unsynced sales exist on one device only. No design removes this risk. It is reduced by syncing often, showing the waiting count and printing receipts.

## Backups

- **OPS-01 MUST** Cloud: encrypted, point-in-time recovery for at least 14 days, plus a monthly copy in a different account. [O]
- **OPS-02 MUST** PC: as in `SQL-26`. [P]
- **OPS-03 MUST** Practise a restore before going live and every 3 months. Record the date, time taken and result. [O]
- **OPS-04 MUST** Restoring needs the owner or a named person, and never happens into the live database first. [O]

## Watching the system

| Alert | When | Goes to |
|---|---|---|
| Device not synced | 2 hours during opening times | Manager |
| Entry needs review | At once | Manager |
| PC and cloud totals differ | Nightly | Manager and developer |
| Backup failed or not verified | Next morning | Developer |
| API errors above 2% or down | 5 minutes | Developer |
| Disk below 5 GB, database check failed | At once | Manager and developer |

- **OPS-05 MUST** Test each alert by causing it. [O]
- **OPS-06 MUST** Keep an availability target for the cloud (proposed 99.5% a month) and measure it. Selling does not depend on it. [P]
- **OPS-07 MUST** Name a main and a second contact, with the hours they really answer. [O]

## When something goes wrong

1. Keep selling, on the phone or on paper numbers if needed.
2. Do not reinstall, clear data or delete files. Unsynced sales may be inside.
3. Copy the database and logs before any repair.
4. Fix, then compare orders and cash with receipts.
5. Within 5 days write what happened, why it was not noticed, and the change that prevents it. [O]

- **OPS-08 NEVER** Edit live data by hand. Repairs are reviewed scripts that add correcting records and an audit entry. [O]

## Cost

- **OPS-09 MUST** Set a monthly spending limit and an alert at 80%. Check current prices before choosing or upgrading. [O]
