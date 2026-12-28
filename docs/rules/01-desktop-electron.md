# 01. Counter PC: Electron rules

**Owns:** window, SQLite access, printers, updates, sync worker, secrets on the PC.

## Structure

- **ELE-01 MUST** The screen (renderer) only draws and asks. The main process owns the database, printers, files, network and secrets. [P]
- **ELE-02 MUST** Screen and main process talk through a small preload bridge with named actions such as `orders.save`. No generic "run SQL" or "send to channel" action. [D]
- **ELE-03 NEVER** Open a network port. FloCafe runs web servers reachable from the shop Wi-Fi; our app does not need them. [P] *Check:* `netstat` shows no listening port owned by the app.
- **ELE-04 MUST** Only one copy of the app runs. A second launch focuses the first. [P]
- **ELE-05 MUST** Keep slow work off the main thread. Reports, backups, checks and sync run in a worker or utility process. [O]

## Security settings

- **ELE-06 MUST** Every window has `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false` and `webSecurity: true`, written out even where they are defaults. [D] *Check:* a test reads the options of every window.
- **ELE-07 MUST** Load screens from our own `app://` protocol, limited to the packaged UI folder. Never `file://`, which lets a page read any file on the PC. [D] *Check:* a request for `app://pos/../../` is refused.
- **ELE-08 MUST** Every IPC handler checks the sender frame's origin against an allowlist, treats a missing frame as untrusted, and validates its input by schema. [D]
- **ELE-09 NEVER** Expose raw `ipcRenderer`, or pass the event object to the screen. [D]
- **ELE-10 MUST** Send a strict Content Security Policy: scripts from our app only, no inline script, no `unsafe-eval`. [D]
- **ELE-11 MUST** Block navigation and new windows by default. Compare parsed URLs, never `startsWith`. [D]
- **ELE-12 MUST** Set a permission handler that refuses camera, microphone, location and everything else not listed. Without one, Electron approves requests automatically. [D]
- **ELE-13 NEVER** Pass text from an order, customer or server to `shell.openExternal`. Only fixed web addresses. [D]
- **ELE-14 MUST** Turn off unused fuses, including `runAsNode` and Node command-line inspection. [D] *Check:* read the fuses from the finished `.exe`.
- **ELE-15 NEVER** Load remote pages, remote scripts or web fonts from the internet. [P]

## Secrets

- **ELE-16 MUST** Store the device credential with Electron `safeStorage`, using only the async functions. The old ones are deprecated and planned for removal in Electron 46. [D]
- **ELE-17 MUST** Treat `safeStorage` as partial protection. On Windows it protects from other Windows users, not from another program running as the same user. The POS uses its own standard Windows account, and disk encryption is recommended. [D]

## Behaviour at the counter

- **ELE-18 MUST** Start to usable Sale screen in 5 seconds or less on the real shop PC. Tapping an item responds within 100 ms. [P]
- **ELE-19 MUST** After a crash or power cut, reopen with every saved order and the unfinished cart. [P]
- **ELE-20 MUST** On close, stop new work, finish the current database write and close the database. Never wait for the internet. [P]
- **ELE-21 MUST** A crashed screen reloads itself. A main-process crash writes a local report and restarts. No half-working state. [O]
- **ELE-22 NEVER** Collect analytics or usage data. Error reports contain no customer names, phones or addresses. [P]

## Updates

- **ELE-23 MUST** Updates come only from our own release feed, are code-signed and are verified before installing. [P]
- **ELE-24 MUST** Never install during an open shift. Offer the update after the shift closes. [P]
- **ELE-25 MUST** Make and verify a database backup before an update changes the database. If migration fails, restore it and run the previous version. [P] *Check:* forced-failure test on the packaged app.
