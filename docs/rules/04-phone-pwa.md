# 04. Phone app: PWA rules

**Target:** Chrome on one approved Android phone. Other phones and browsers are not supported until they pass the same tests.

## Go or no-go tests (step 1 of the build)

If the real phone fails G2, G3 or G5 and we cannot fix it, stop and discuss an Android app with the owner.

| Gate | Passes when |
|---|---|
| G1 Install | Installs from Chrome and opens full screen in airplane mode |
| G2 Offline sale | 50 orders in airplane mode survive closing the app, battery removal or forced restart, and a phone reboot |
| G3 Sync | All 50 reach the cloud once each, including with the connection cut mid-send |
| G4 Update | A new version installs without losing an open cart or unsynced order |
| G5 Print | 50 receipts print correctly on the real printer, including after the printer is switched off and on |
| G6 Long day | Stays open and usable for a 10-hour shift |

## Offline app files

- **PWA-01 MUST** Serve over HTTPS with a valid manifest: name, icons at 192 and 512 px, `display: standalone`. [D]
- **PWA-02 MUST** The service worker stores the complete app shell, fonts and menu pictures by version. Use Serwist, which the Next.js guide names as an option, only after G1 passes with our exact Next.js version. [D]
- **PWA-03 NEVER** Cache `/api` answers, login data or orders in the service worker. [P]
- **PWA-04 MUST** Serve the service worker file with `no-cache, no-store, must-revalidate`, and register it with `updateViaCache: 'none'`. [D]
- **PWA-05 MUST** A new version waits. It activates only with no open cart, payment or print, after the user taps Update. Never call `skipWaiting` automatically. [P]
- **PWA-06 MUST** The previous version can still open the database if an update is interrupted. [P]

## Saving orders (IndexedDB)

- **PWA-07 MUST** Save the order, payment, stock movements, activity and sync entry in one `readwrite` transaction with `durability: 'strict'`. Strict waits until data is verified as written to storage. [D]
- **PWA-08 MUST** Show "Saved" only after the transaction's `complete` event, not after an individual `put` succeeds. [P]
- **PWA-09 NEVER** Wait for a network call, timer or printer inside an IndexedDB transaction. [P]
- **PWA-10 MUST** Call `navigator.storage.persist()` during setup. If Chrome refuses, show a warning and do not approve the phone as a backup till. [D]
- **PWA-11 MUST** Check free storage at login. Warn below 200 MB. A failed save is shown as **Not saved**, and the cart stays. [P]
- **PWA-12 NEVER** Use `localStorage` for orders, money, staff or credentials. [O]
- **PWA-13 MUST** Tell staff plainly that uninstalling the app or clearing Chrome data deletes unsynced orders. Logging out never deletes them. [P]
- **PWA-14 MUST** Database upgrades handle an old open tab (`versionchange`, `blocked`) and are tested from every released version. [P]
- **PWA-15 MUST** Only one open tab sells and syncs, controlled with the Web Locks API. A second tab shows "POS is already open". [P]

## Syncing from a phone

- **PWA-16 MUST** Sync when the app is open: at start, when it returns to the screen, when the connection returns, after each sale and every 30 seconds. [P]
- **PWA-17 NEVER** Promise sync while the app is closed. Background Sync is not relied on. [P]
- **PWA-18 MUST** `navigator.onLine` is only a hint. Only a successful API answer counts as online. [P]
- **PWA-19 MUST** Warn at shift close and logout when orders are still waiting. [P]

## Printing from the phone

- **PWA-20 MUST** Use Web Serial over Bluetooth for a Classic (SPP) printer, and Web Bluetooth only for a printer tested as BLE. Classic support arrived in Chrome 138 for Android. [D]
- **PWA-21 MUST** Ask for the printer from a button tap. Chrome requires it the first time. Later, reuse the saved permission with `getPorts()`. [D]
- **PWA-22 MUST** Check support before offering the button. If it is missing, say which Chrome version is needed. [P]
- **PWA-23 MUST** Expect disconnects. Bluetooth works only while the page is open. Close the port properly and show Reconnect. [D]
- **PWA-24 NEVER** Claim the phone can print to a LAN-only printer. A web page cannot open that connection. [P]
- **PWA-25 MUST** A sale completes and stays saved when no printer is available. The receipt waits for reprint. [P]

## Security on the phone

- **PWA-26 MUST** Serve the app and API from one site, with the device login in a `Secure`, `HttpOnly`, `SameSite=Strict` cookie. [O]
- **PWA-27 MUST** Use a strict Content Security Policy with no third-party scripts, analytics or fonts. [O]
- **PWA-28 MUST** Keep only what selling needs: menu, open orders and the last 7 days. Older synced customer details are removed. [P]
- **PWA-29 MUST** The phone has a screen lock. A manager can block a lost phone from the PC or cloud. [P]

## Android app (install file)

The APK shows the built phone app from inside the file. It needs no server to open.

- **APK-01 NEVER** Change the name `pk.rubylicious.pos`, the page address `https://appassets.androidplatform.net` or the signing key. Android then sees another app or an empty storage, and the orders on the phone are lost to the staff. [D]
- **APK-02 NEVER** Put the signing key or its password in the repository. Keep a second copy of them. [O]
- **APK-03 MUST** Every new APK is installed over the older one in a test, and the older orders must still be there. [P]
- **APK-04 MUST** A phone without a server says that it works alone and that there is no copy of its orders. [P]
- **APK-05 MUST** The app opens only its own pages, and the page can ask Android only for the printer. [O]
- **APK-06 MUST** Internet permission is added only together with the connection to a cloud. [P]
