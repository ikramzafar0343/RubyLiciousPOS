# Ruby Licious POS

An offline-first restaurant POS: a Windows counter app, a phone app and a cloud server.

**This is an early build and not ready for the shop.** The counter app opens, sells and prints, and has a Windows installer, but on a real Windows PC only the first setup screen has been opened, and no real printer was used. The installer is not signed. The phone app has run only in Chrome on a test computer, not on a real phone. See `docs/progress.md`.

| Folder | What it holds |
|---|---|
| `desktop-app/` | Windows counter POS: `frontend`, `backend`, `database` |
| `mobile-app/` | Phone app that works offline: `frontend`, `backend`, `database` |
| `cloud/` | Online server (`backend`) and main database (`database`) |
| `tests/` | Tests that use the counter, the server and the database together |
| `shared/` | Rules and data formats used by all apps |
| `scripts/` | Automatic checks |
| `docs/` | Project rules, versions and progress |

A folder appears when its first real file is written.

## Run the checks

You need Node.js 22.18 or later (below 25) and pnpm 10. The tests start their own PostgreSQL.

```
pnpm install
pnpm check
pnpm test:electron
```

`pnpm test:device`, `pnpm test:phone` and `pnpm test:cloud` run one part of the tests. Read `CLAUDE.md` before changing anything.

`pnpm build:app` and `pnpm build:phone`, then `pnpm test:screens` opens both real apps and uses their screens. The phone tests need Chromium: give its path in `CHROME_PATH`. On Linux without a display, put `xvfb-run` in front.

## Open the counter app

```
pnpm install
pnpm build:app
pnpm start:app
```

"Start on this PC" needs no server. A manager can connect a cloud later in Settings, Printer and sync. The staff and all orders are then sent there. To join a cloud at once, start the cloud server first and use its address and a setup code.

## Put the phone app on a phone

The cloud server gives out the phone app, so the app and the server have one address. That address must start with `https://`.

1. Run `pnpm build:phone`. It writes the app to `mobile-app/frontend/out`.
2. Set `PHONE_APP_FOLDER` on the server to that folder and start the server. `none` turns the phone app off.
3. Were the PINs saved with a counter app before 0.3.0? Then open Settings in the new counter app and type every PIN again. Old PINs do not work on phones.
4. Run `pnpm cloud:setup phone <restaurant ID> "Phone 1"` on the server. The code works once and for 10 minutes.
5. Open the address in Chrome on the Android phone, choose "Install app" in the Chrome menu, open the app and type the code.

Printing needs a Bluetooth printer and Chrome 138 or later. Block a lost phone in the same way as a lost counter.

## Make the Android install file

The APK holds the whole phone app and works without a server. It then has its own manager, staff and orders, and no other device sees them.

1. Install Java 21, Gradle 8.14.9 and the Android SDK (platform 36, build tools 36.0.0), and set `ANDROID_HOME`.
2. Set `RUBY_ANDROID_KEY_FILE` to the signing key and `RUBY_ANDROID_KEY_PASSWORD` to its password. The key is not in this repository. Every update needs the same key.
3. Raise the version in `mobile-app/frontend/package.json`. Android refuses an older version.
4. Run `pnpm build:android`. The file is `mobile-app/android/app/build/outputs/apk/release/app-release.apk`.

`pnpm build:android:test` makes a version for tests without the key. It cannot be installed over the real app.

## Make the Windows installer

```
pnpm build:installer
```

It writes the setup file and its checksum to `desktop-app/backend/release/win32`. On Linux this needs `wine` and `wine32`. Without a certificate in `CSC_LINK` and `CSC_KEY_PASSWORD` the file is not signed, and Windows warns before it installs. `pnpm build:packed`, then `pnpm test:packed` tests the packed app on Linux.

## Start the cloud server

Not for real sales yet: see "Not built yet" in `docs/progress.md`.

1. Create a PostgreSQL 18 database and run `cloud/database/setup/createRoles.sql` as its administrator.
2. Set the values listed in `cloud/backend/.env.example` on the server. Never put them in a file in git.
3. Run `pnpm cloud:migrate`, then `pnpm cloud:start`.
4. Add the restaurant and the time its business day ends: `pnpm cloud:setup restaurant "Name" 04:00`. It shows a code for the first counter. The code works once and for 10 minutes.
5. For another code, run `pnpm cloud:setup counter <restaurant ID> "Counter 1"`.
6. To block a lost or stolen device from the server, run `pnpm cloud:setup block <restaurant ID> D2`. This cannot be undone.

## Put the test server online

`render.yaml` describes a free test server on Render: Singapore, with a free PostgreSQL 18. **Use it only for test orders.** It sleeps after 15 minutes without use and needs about a minute to wake up. Its database is not backed up and ends after 30 days.

1. On Render choose New, Blueprint, and connect the repository.
2. Render asks for `FIRST_SETUP_CODE`. Make up 10 letters and numbers without the letter U. Do not share it.
3. Wait until the service says Live. The server has then prepared its own database.
4. Within 10 minutes of that start, type the address of the service (`https://...onrender.com`) and the code in the counter app.

If the 10 minutes are over, or for another counter, change `FIRST_SETUP_CODE` under Environment and save. The server starts again and accepts the new code for 10 minutes.
