# 09. Login, staff and secret rules

## Two separate logins

| Login | Proves | Life |
|---|---|---|
| Device login | This PC or phone belongs to Ruby Licious | Until blocked |
| Staff PIN | Who is using it now | Until lock, logout or shift end |

- **SEC-01 MUST** The cloud trusts the device login, then checks the staff member's permission itself. A PIN alone never gives cloud access. [O]
- **SEC-02 MUST** A manager adds a device while online using a one-time code that works once and lasts 10 minutes. [P]
- **SEC-03 MUST** The device login is 256 random bits. The cloud stores only its SHA-256 hash. It can be replaced and blocked. [P]
- **SEC-04 MUST** If the device login expires offline, selling continues and only sync stops. [P]
- **SEC-05 MUST** The owner's cloud account uses a maintained login service with two-step verification. We do not write our own password system. [O]

## PINs

- **SEC-06 MUST** Never store or log a PIN. Store a separate random salt and a slow hash. [D]
- **SEC-07 MUST** On the PC and cloud use scrypt with N=2^17, r=8, p=1, or Argon2id with at least 19 MiB, 2 passes and 1 thread. On the phone, where the browser has neither built in, use PBKDF2-HMAC-SHA-256 with 600,000 rounds. These are OWASP's published minimums. [D] *Check:* one check takes less than 1 second on each device.
- **SEC-08 MUST** Accept the limit of a short PIN. Four digits give only 10,000 choices, so someone with a stolen copy of the database can guess them all. Therefore: Windows account password, disk encryption, phone lock and device blocking are also required. [P]
- **SEC-09 SHOULD** Managers use 6 digits (owner decision Q7). [P]
- **SEC-10 MUST** Refuse `0000`, `1234`, repeated digits and a PIN already in use. When a PIN is refused as "in use", do not say whose it is. [P]
- **SEC-11 MUST** Five wrong PINs lock that staff member for 30 seconds, then 1, 5 and 15 minutes. The lock survives a restart and is logged. [P]
- **SEC-12 MUST** Lock the screen after 5 idle minutes and keep the cart. [P]
- **SEC-13 MUST** The first start creates the owner's PIN. No default PIN exists. [P]

## Who can do what

| Action | Cashier | Manager |
|---|---|---|
| New order, hold, take payment, reprint | Yes | Yes |
| Edit an unpaid order | Yes | Yes |
| Cancel an order | Manager PIN | Yes |
| Change or refund a paid order | Manager PIN | Yes |
| Discount above the set limit | Manager PIN | Yes |
| Open drawer without a sale | Manager PIN | Yes |
| Add or edit stock | Manager PIN | Yes |
| Menu, prices, reports, staff, settings | No | Yes |

- **SEC-14 MUST** Keep this table once in `shared/business-rules`. The screen, the PC main process and the cloud all use it. [O]
- **SEC-15 MUST** One approval covers one action on one order. It records cashier, manager, reason and time, and cannot be reused. [P]
- **SEC-16 MUST** The last active manager cannot be removed or downgraded. [P]
- **SEC-17 NEVER** Share logins or offer a master PIN. [P]

## Activity log

- **SEC-18 MUST** Log login, failure, lock, sale, edit, cancel, refund, discount, approval, drawer, price change, staff change, shift and export. Save each entry in the same transaction as the action. [P]
- **SEC-19 NEVER** Allow anyone, including a manager, to edit or delete the log. [P]

## Secrets and customer data

- **SEC-20 NEVER** Put a password, key or token in code, git, logs, screenshots, URLs or browser code. CI scans for them. [O]
- **SEC-21 MUST** Development, test and production use separate databases and secrets. Real customer data never enters testing. [O]
- **SEC-22 MUST** Collect only name, phone and address, and only for delivery. Keep them as long as the owner decides. [P]
- **SEC-23 NEVER** Store card numbers. Record only method, amount and the bank slip reference. [O]
- **SEC-24 MUST** Lost phone or stolen PC: block the device, change all PINs, review its last 7 days of activity. [P]
