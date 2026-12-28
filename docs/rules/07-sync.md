# 07. Sync rules

The most important file. A mistake here loses or repeats money.

## How it works

1. The device saves the change and an outbox entry in one local transaction.
2. The outbox sends entries in order. Each has a mutation ID, device ID, sequence number and version.
3. The cloud commits the change and its receipt together, then confirms.
4. The device marks it synced only after that confirmation.
5. The device then downloads changes made elsewhere, from its last position in the cloud's feed.

## Sending

- **SYN-01 MUST** Save business change and outbox entry in the same transaction. [O]
- **SYN-02 MUST** An outbox entry never changes after saving. A correction is a new entry. [P]
- **SYN-03 MUST** Send facts, not final states: "payment Rs 550 received", "sold 2 buns". Never "stock is now 38". [P]
- **SYN-04 MUST** Send in sequence, 50 entries at most, one request at a time per device. [P]
- **SYN-05 MUST** The cloud confirms the highest unbroken sequence. If it finds a gap, it asks for the missing number and does not skip. [P]
- **SYN-06 MUST** After a timeout or lost answer, resend the same entry with the same ID. [O]
- **SYN-07 MUST** Wait longer after each failure: random delay up to 2, 4, 8 … 60 seconds. Obey `Retry-After`. Never give up and never delete. [O]
- **SYN-08 MUST** An entry the cloud cannot apply is stored there in full, marked **Needs review**, shown to the manager, and confirmed as received. Later entries for that same order also wait for review. Other orders continue. [O]
- **SYN-09 MUST** Keep confirmed outbox entries for 30 days on the device. [P]

## Receiving

- **SYN-10 MUST** Apply a downloaded batch and move the feed position in one transaction. [O]
- **SYN-11 MUST** Applying the same change twice changes nothing. [O]
- **SYN-12 NEVER** Overwrite an unsent local change with a downloaded one. Use the table below. [P]
- **SYN-13 MUST** If the position is too old, download a fresh snapshot while keeping unsent entries. [P]

## When two devices change the same thing

| Case | Result |
|---|---|
| New orders on both devices | Both kept. Different IDs and number series |
| Payment for one order on both devices | Both kept, because cash was really taken twice. Order shows **Overpaid** and the manager refunds |
| Paid on one, cancelled on the other | Payment kept. Order shows **Needs review** |
| Items edited on both devices | First edit accepted stays. The second is kept as a suggestion for a person to decide |
| Stage changed on both | The later stage in the normal order wins. Cancelled against completed goes to review |
| Stock sold on both | Both movements count. Stock may go below zero, which shows a warning and never blocks a sale |
| Same menu item edited on both | The second edit is refused with both versions shown |
| Staff removed while a device is offline | Sales already made are kept. The block applies when that device next connects |

- **SYN-14 NEVER** Settle a conflict using device clocks or "last write wins". [O]
- **SYN-15 MUST** Every case above has an automated test. [P]
- **SYN-16 SHOULD** During an internet cut, only the device that created an order edits it. The screen marks other devices' orders **May be out of date**. [P]

## Versions and identity

- **SYN-17 MUST** Every entry has a schema version. The cloud accepts the previous two app versions. [P]
- **SYN-18 MUST** An app that is too old still sells and keeps its entries. It asks for an update before syncing. [P]
- **SYN-19 MUST** The cloud issues each device's ID and number series during setup. Two devices never share one. [P]
- **SYN-20 MUST** A blocked device can no longer download. Its unsent sales can be uploaded only into review. [P]
- **SYN-21 MUST** A restored or reinstalled device starts a new sync identity and number series (for example `D2`), because its old counters may repeat. This works offline and is registered on the next connection. A PC that was started without a cloud (owner decision, 28 December 2026) also chooses its own ID and series, and the cloud takes them over when it is connected. [P]

## Proof required before real use

| Test | Must show |
|---|---|
| 500 offline orders, then connect | 500 in the cloud, equal totals |
| Cut the connection at every step of a send | No loss, no duplicate |
| Send one entry 100 times at once | One order |
| Same ID with a changed amount | Refused with 409, first kept |
| Close the app between saving and sending | Sent at next start |
| Cloud commits but the answer is lost | Resend returns the first result |
| Device clock wrong by a day | Correct order in the feed, warning shown |
| Restore yesterday's PC backup, then sell | No repeated numbers or IDs |
| 7 days offline | Full sync, till remains usable |
| Every night | Counts and money per device per day match the cloud. A difference alerts the manager |
