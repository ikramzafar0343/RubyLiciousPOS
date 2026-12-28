# Ruby Licious POS

An offline-first restaurant POS: a Windows counter app, a phone app and a cloud server.

**This is an early build and not ready for the shop.** The counter app opens, sells and prints, and has a Windows installer, but on a real Windows PC only the first setup screen has been opened, and no real printer was used. The installer is not signed. See `docs/progress.md`.

| Folder | What it holds |
|---|---|
| `desktop-app/` | Windows counter POS: `frontend`, `backend`, `database` |
| `mobile-app/` | Phone app. Not started |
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

`pnpm test:device` and `pnpm test:cloud` run one half of the tests. Read `CLAUDE.md` before changing anything.

`pnpm build:app`, then `pnpm test:screens` opens the real app and uses every screen. On Linux without a display, put `xvfb-run` in front.

## Open the counter app

```
pnpm install
pnpm build:app
pnpm start:app
```

"Start on this PC" needs no server. A manager can connect a cloud later in Settings, Printer and sync. The staff and all orders are then sent there. To join a cloud at once, start the cloud server first and use its address and a setup code.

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
