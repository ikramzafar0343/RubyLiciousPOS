# Progress

Updated 28 December 2026.

## Works and is tested

- Money in whole paisa, order totals, order stages, payment status, cashier and manager permissions, business day, order numbers and offline IDs.
- PC database with safe saving settings, versioned migrations and records that cannot be erased.
- Saving a new order with items, payment, activity, waiting print jobs and a waiting sync entry, all together or not at all.
- Cloud database (PostgreSQL 18): versioned migrations, each restaurant sees only its own rows, and the API's login cannot change or erase a sale.
- Cloud API that receives every change once and gives the other devices the result.
- Sync of orders, edits, payments, refunds, cancelled and deleted orders, shifts, cash in and out, menu with photos and stock. It sends, tries again, reads what other counters did, and carries on after a restart.
- Two counters changing the same thing. The cloud settles it by the table in `docs/rules/07`. What it cannot settle goes to a manager under Settings, Needs review. No money record is lost.
- Setting up a counter with a code that works once and for 10 minutes. The counter gets its own number series (D1, D2 and so on).
- Staff list, PINs and roles. Changes are made online with a manager's PIN, and every counter downloads them.
- Starting a PC without any server, and connecting a cloud later. Until then this PC keeps the staff list itself.
- PIN login on the counter, also offline. Blocking a lost device.
- The counter app as a window (Electron) with all screens of the approved design: login, start shift, Sale, Orders, Products, Stock, Dashboard, Shift and Settings. First setup and the first manager have screens too. The design has no picture of those two, so they use the same style.
- Editing, cancelling and deleting orders, refunds, manager approval with a PIN, shifts with cash in and out, menu with photos, stock, dashboard, receipt words and the activity record.

## Screen test results

The tests in `tests/screens` open the real, built app, type and tap like a person, and use the real API and PostgreSQL. They ran on Linux.

| Test | Result |
|---|---|
| Setup code, first manager, login, start shift | Works |
| Sale: sizes, search, cash and change, pay later, hold, delivery address | Works |
| A cash sale with only the keyboard | Works |
| Typing a dish and pressing Enter faster than the screen can draw | Adds the dish that was typed |
| Orders: ready, hand over, edit, undo, take cash, refund of a difference, cancel, delete, search | Works |
| Products: price change, new product with photo, sold out, delete, undo | Works |
| Stock: add, count, undo, running low, out of stock | Works |
| Dashboard shows only real orders, and is empty at first | Works |
| Settings: add a cashier, receipt words, activity | Works |
| Cashier sees only Sale, Orders, Stock and Shift, and needs a manager to take cash out | Works, also when the app is asked directly |
| Close a shift with a difference | Works |
| Selling with the server off, then on again | Every order arrives once |
| App closed with an unfinished order | The order is still there |
| 30 lines on 1366 x 768, every screen without sideways scrolling | Works |
| Opening the app | 0.5 seconds on the test machine |
| Tap on a dish until it shows | 17 ms at most |
| 73,000 orders (100 a day for two years) | Board 16 ms, dashboard 4 ms, saving 1 ms. Slowest: searching for something that is not there or only unpaid orders, 0.17 seconds |
| Automatic check of colours, labels and roles (axe, WCAG 2.2 AA) | No problem found on 13 views |
| JavaScript for the first screen | 159 KB with gzip, 136 KB with Brotli. The limit is 150 KB |

## Phone app test results

The tests in `tests/screens/phone*.screen.ts` open the real, built app in Chromium in the size of a phone, with the real API and PostgreSQL. **It has not run on a real phone or with a real Bluetooth printer.** So the gates G1 to G6 in `docs/rules/04` are still open.

| Test | Result |
|---|---|
| Setup code, PIN, wrong PIN, start shift | Works |
| Sizes, search, cash and change, pay later, hold, delivery address | Works |
| Orders: ready, hand over, edit, undo, take cash, delete with a manager's PIN, receipt | Works |
| Cash out with a manager's PIN, close the shift with a difference | Works. The closed shift reaches the cloud |
| Server off: open the app again, sign in, sell 3 orders, server on | The app opens, every order arrives once |
| 500 orders offline, 50 more while they are sent, cuts at every step, 100 repeats | All in the cloud once, money matches for every day (without the screens) |
| Phone and counter change the same order | Settled by the same rules as two counters |
| App closed with an unfinished order | The order is still there |
| Second window | Says "POS is already open" and cannot sell |
| New version of the app | Waits for a tap, and not while an order is open |
| Printer that loses the connection in the middle (pretend printer) | Asks "Did this paper come out?" and prints nothing twice by itself |
| What the offline store of the app holds | Only the app itself. No orders, no logins |
| Database step 11 on the PC, forced to fail in the packed app | The backup is put back |
| Every screen on 390 and 360 px wide | No sideways scrolling, nothing cut off, buttons at least 44 px high |
| Side menu | A manager sees 9 parts, a cashier 4, also when the address of another part is opened. Back closes it |
| Dashboard | Zero before the first sale, then the same cash, orders and dishes as were sold |
| Products: price in the list, new product with photo, sold out, delete, undo | Works. The sale uses the new price at once |
| Stock: add, count, undo, running low, and a cashier with a manager's PIN | Works |
| Receipt words, staff and activity | Works |
| Version 0.4.0 opened over the data of 0.3.0, with the web files of both install files | Orders, open order, shift and PIN were still there. Not tried by Android's own installer |
| Automatic check of colours, labels and roles (axe, WCAG 2.2 AA) | No problem found on 29 views |
| JavaScript for the first screen | 141 KB with Brotli. The limit is 150 KB |
| Tap on a dish until it shows, processor 4 times slower | 37 ms at most. The app opened in 0.5 seconds |

## Sync test results

Real counter code and SQLite files, the real API and a real PostgreSQL 18.7, all on one Linux test machine.

| Test | Result |
|---|---|
| 500 orders over 7 days offline, then online | 500 in the cloud. Orders, items, payments and money match for every day |
| Selling while the 500 are being sent | Every order saved in under 100 ms, all arrived |
| Two counters offline, then online | Both counters and the cloud hold all orders |
| Connection cut at every step of a request | Nothing lost or repeated |
| 500 orders with at least 50 random cuts | 500 in the cloud |
| API stopped by force and database connections dropped while sending 500 | 500 in the cloud |
| Counter app stopped by force while sending 500 | 500 in the cloud |
| One order sent 100 times at once to 4 copies of the API | One order |
| Same ID sent again with a different amount | Refused. The first order is kept |
| Counter app stopped by force while downloading 500 | All 500 arrive |
| Cloud put back from an older copy | Counters send the missing orders again, notice the change by themselves and read everything again |
| Database connections that go silent without closing | Given up after 1.5 seconds. Work continues on new ones |
| Counter PC put back from an older copy by hand, not with the app | Refused with a clear code |
| A bad order in the middle | Goes to Needs review. The others continue |

A second reviewer checked the first part of the sync (new orders) and the database code, found 9 problems, and checked the fixes again. Sending 50 orders took about 0.05 seconds on the test machine.

## Two counters changing the same thing

Two real counter databases, the real API and PostgreSQL. Three of these also run in the app window. This part has no second review yet.

| Test | Result |
|---|---|
| Two counters move one order | The later stage wins, whichever arrives first |
| Both take the money for one order | Both payments are kept. The order goes to Needs review as paid too much, and the extra can be given back |
| Cancelled on one, completed on the other | Needs review |
| Both edit the items of one order | The first edit is used. The second is kept and shown to a manager |
| Both change one product's price | The first is used. The manager picks "Keep the other" or "Use mine" |
| Both add a product with the same name | Both are kept, the second as "Cola (2)" |
| Stock added or counted on both | All movements add up. Below zero shows a warning |
| Paid order changed, cancelled or refunded offline by the other counter | Refused with clear words until it is online |
| A cashier's device sends a manager's change without approval | Refused by the cloud |

## Device setup and login test results

| Test | Result |
|---|---|
| Empty PC to a synced sale: setup, first manager, cashier, PIN, order | Works. The order reaches the cloud with the right cashier |
| Connection cut at 10 places in the setup, then the PC restarted | One device each time, never two |
| Wrong, old or used code | Refused, always with the same answer |
| One code sent by 10 PCs at once | One device |
| Guessing codes | Stopped after a few tries |
| One staff change sent many times at once | Saved once |
| Two managers change staff at the same time | The second is asked to look again, so one PIN cannot be given twice |
| Five wrong PINs | Locked for 30 seconds, then 1, 5 and 15 minutes. Restarting the app or changing the clock does not end it |
| Many PIN guesses sent together | All counted, on the counter and in the cloud |
| Five quiet minutes | The screen locks |
| A stolen device guesses a manager's PIN | Only that device is locked. The owner can still block it from another device or from the server |
| Setup code made by a device that was then blocked, or by a manager who was then removed | Refused |
| Cloud put back from an older copy | Every counter gets the cloud's staff list again |
| Trying new PINs to find out which are in use | Only a signed-in manager can try, and the screen locks after 5 |
| Removed staff, or a blocked device | Refused. A blocked device can never be used again |
| Looking for PINs, codes and device logins in the databases | Not found in readable form |

The second reviewer checked this part twice. The first check found 8 problems and the second found 3 small ones. All 11 are fixed and tested, but the last 3 fixes have no further review.

## Working without a cloud, test results

The owner asked on 28 December 2026 to start without an online server and to connect one later.

| Test | Result |
|---|---|
| New PC without any server: first manager, shift, cash sale, new cashier | Works, in the real app |
| 35 orders sold alone by two people, then a cloud | All in the cloud, same total, each with the right person, also one who had left |
| Connection cut at 4 places while connecting, app restarted, a cashier added in between | One device, everyone and every order in the cloud |
| PINs typed before the cloud came | Work on phones too |
| Cloud already in use, wrong code, wrong address | Refused. Nothing changes, and the PC goes on alone |
| Backup of a PC that works alone, put back and then connected | Works |
| Wrong manager PIN, easy PIN, PIN in use, last manager, second "first manager" | Refused as with a cloud |

- A PC that started alone chooses its own number series, such as F61. The cloud gives D and M.
- Two PCs that both started alone cannot join the same cloud. The second one must be set up with a code.
- While a PC works alone, its data is only on that PC and in its backups.

## Backup and restore test results

| Test | Result |
|---|---|
| Backup while the app is open, checked before it counts as a backup | Works |
| 14 daily and 8 weekly backups are kept | Works |
| Second copy on another folder, and a clear message when it fails | Works. On a real second disk it has not run |
| Update of the PC database fails | The backup made just before is put back |
| Damaged database file | The app opens, keeps the damaged file, and offers the backups |
| Backup put back on the same PC | New number series, sells at once. Synced orders that are not in the backup come back from the cloud |
| Backup put back on a new PC | Sells at once. Syncs after a manager enters a new setup code |
| Old PC used again after its backup went to a new PC | Refused by the cloud |

## Printing test results

A test printer on the network that reads the real ESC/POS bytes. **No real printer has been used.** The printer test sheet in `docs/rules/08` must be done with the shop's own model.

| Test | Result |
|---|---|
| Receipt, kitchen ticket, shift report, test page and drawer pulse, on 48 and 42 letters | Works. The bytes were drawn and looked at |
| Changed order | The kitchen gets only ADD and CANCEL lines |
| Unpaid or cancelled order | The paper says that it is not a receipt |
| Second print | Says DUPLICATE with a number, and is in the activity record |
| Urdu dish name | Printed as a picture |
| Items that do not add up to the total | Not printed |
| No paper, printer off | The sale is saved. The papers print when the printer works again, for 30 minutes |
| Cable pulled out while printing | Nothing prints twice by itself. The app asks "Did it print?" |
| Printer that never answers status questions | Shown as "Sent to printer", never as "Printed" |
| 30 sales quickly | One paper at a time |
| Address outside the shop | Refused |
| Printing through the Windows print service | 70,000 bytes arrived unchanged in the queue of Wine, a Windows copy on Linux. Not tried on Windows |

Known limits: a printer without paper may not open the drawer, so the drawer's key is needed then. A USB or Bluetooth printer never says "Printed", because Windows only confirms that it took the paper.

## Windows installer test results

`pnpm build:installer` makes the installer, also on Linux (it then needs `wine` and `wine32`). `pnpm build:packed` and `pnpm test:packed` test the same packed app on Linux. The packed tests need `ss`, `dbus-run-session` and `gnome-keyring-daemon`.

On 28 December 2026 the owner installed it on a real Windows 11 PC and the setup screen opened correctly. **Nothing after that screen has run on real Windows**, because 0.1.0 needed an online server. Version 0.2.0 can start without one, but has not run on real Windows yet. The other tests ran in Wine, a Windows copy on Linux.

| Test | Where | Result |
|---|---|---|
| Install without questions | Wine | Works |
| Start the installed app | Wine | It starts and makes its database. The window does not open. An empty test app stops at the same place, so this is a limit of Wine |
| Install while a shift is open | Wine | Refused without questions. With a window it asks first, and No is already chosen |
| Install again over the same version | Wine | Works, the data stays |
| Install 0.2.0 over 0.1.0 | Wine | Works, the data stays and 0.2.0 opens it |
| Remove the app | Wine | The program is gone, the data stays |
| Install and open the setup screen | Real Windows 11 PC | Works. Windows Smart App Control blocks the unsigned file until it is turned off |
| Safety switches in the finished Windows and Linux programs | Read from the file | All as `ELE-14` asks |
| Packed app: setup, sale, backup, close, open again | Linux | Works, with the device login encrypted |
| Network ports opened by the packed app | Linux | None |
| Forced failure of a database update in the packed app | Linux | The backup is put back, and the older step still works with it |

The installer is **not signed**, because signing needs a certificate in the owner's name. Windows shows a warning before it installs. An updated version is installed by hand with a new setup file.

## Test server on Render (not used)

The owner decided on 28 December 2026 not to use Render. The files stay as an example until another host is chosen.

`render.yaml` and `cloud/backend/src/app/startOnRender.ts` start a test server on Render's free plan. Tested on this machine with a real, empty PostgreSQL 18 and a login that is not a superuser. **It has not run on Render yet.**

| Test | Result |
|---|---|
| Empty database, first start, then setting up a counter with the code | Works |
| Second start with a used code | Nothing changes. The code does not come back |
| New code in the settings, then a start | One new code, the old data stays |
| Two copies starting together | Both run, still one restaurant |
| The API's own login | The limited one, `ruby_api` |
| Passwords and codes in the server's output | None |
| Render's install command in a clean copy | Works |

Only Render itself can prove these: the certificate of its database, the visitor addresses its proxies send, and the rights of the database login it gives.

## Not built yet

- Taking stock off when a dish is sold. It needs a recipe for each dish.
- The owner's cloud account (SEC-05). It waits for the hosting choice. Until then the restaurant is added with a command on the server.
- Sending the counter's own login records (signed in, wrong PIN, locked) to the cloud. They are saved on the PC.
- Replacing the login of a device without setting it up again (part of SEC-03). Today a device can be blocked and set up again with a new code.
- A button in the counter app that makes a setup code for a phone or blocks a lost phone. Today both are commands on the server.
- A repair tool for an order that the cloud refused at its first sending. Such an order takes no more changes from the cloud.
- A shift's money shown on another counter. Shifts go to the cloud, but a payment downloaded from another counter belongs to no shift on this PC.
- The nightly check that compares PC and cloud totals (SYN-15), its alerts, and the 30-day clean-up of sent entries.
- A QR code on the receipt. No tax authority has confirmed anything, so there is nothing true to show (TAX-02).
- Signing the installer (needs a certificate) and automatic updates (need signing and hosting).
- Hosting. The API has run only on a test machine.
- Backups of the cloud database. They depend on the hosting choice.
- Encryption of the backup files. Anyone with the second disk can read the orders and names on it.
- Discounts (SEC-15). The limit above which a manager must approve is not decided.
- Tax calculation. It waits for the owner's answers in `docs/rules/13-tax.md`.

## Known limits of the Android app

- It works alone: it does not see the orders of the counter, and the counter does not see its orders.
- There is no copy of its orders. Removing the app, clearing its data or losing the phone loses them.
- Products and prices are changed on the phone itself. They are not sent to the counter or to another phone.
- Choosing a photo from the phone's gallery was not tried on a real phone yet.
- Updates are installed by hand with a new file.

## Known limits of the phone app

- PINs that were saved before counter version 0.3.0 do not work on phones. A manager types them again in the counter app.
- A new phone reads the whole history once when it is set up. It keeps only open orders and the last 7 days.
- The words on a receipt are changed on each phone by a manager. They are not sent between the counter and phones.
- Each phone has its own cash and its own shift.
- The dashboard counts only the orders that are on this phone. A phone of a shop with a cloud keeps only the last 7 days.
- It syncs only while it is open. Chrome cannot promise more.

## Known limits of sync

- After the cloud is put back from an older copy, a change can arrive before its order. It then goes to Needs review.
- The cloud trusts the counter when it says that a manager typed a PIN. It checks that the manager exists and has the right.
- The cloud does not add up the closing money of a shift again (part of SYN-15).

## Not proven yet

- On real Windows only the installation and the first setup screen were seen. Nothing has run on the shop's devices.
- The encryption of the device login (Electron `safeStorage`) works in Wine and with a Linux key store. It has not run on real Windows.
- Killing the app was tested. Cutting the PC's power was not.
- Real shop internet, a hosted database, and a slow counter PC.

## Decisions to confirm

- Managers use 6-digit PINs and cashiers use 4 digits. The rules recommend this.
- With a cloud, staff can be added or changed only when the counter is online.
- The business day ends at 04:00 on a PC that works alone.
- Additions to the design for working alone: "Start on this PC" at the first start, "On this PC" instead of Online, and the Connect a cloud card in Settings.
- An order with a total of zero is refused, because a paid order must have a payment. Free staff meals would need their own rule.
- One order can have at most 100 different lines, so that every order fits in one sync request.
- An order with a detail that the cloud would refuse, such as a name that is too long, is refused on the PC before it is saved. The screen limits what can be typed.
- Additions to the design for printing: choosing the printer, paper width, test page, shift report and drawer in Settings, an address on the receipt, print buttons and paper states on an order, "Check printer" and "Did it print?", and an Open drawer button on Shift.
- Other additions to the design: a sign on every screen that opens the internet, sync and printer facts, a reason when an order is cancelled, deleted or refunded, a question before a shift is closed, a second typing of a new PIN, a Save button for the receipt words, the Backups card and restore screens, the Needs review page and its red line on an order, and a warning when stock is below zero.
- Additions to the design for a phone that works alone: "Start on this phone", the first manager, "Saved on this phone" instead of the sync facts, and the Staff screen.
- Additions that the owner asked for on 28 December 2026: a side menu on the phone, an opening screen with the logo, loading screens, and Dashboard, Products, Stock, Shift, Staff, Activity and Settings on the phone. They follow the counter's approved design. A cashier sees Sale, Orders, Stock and Shift. The shift and the staff moved from "This phone" to their own screens.
- Additions to the design for the phone: the page "This phone" with internet, printer and update, the setup screens, the question before locking when orders wait, and the print buttons.
- A product or a stock item is deleted without a question, and Undo puts it back.
- A cashier can count stock and take cash out only with a manager's PIN.

## Next

1. Start and sell on a real Windows PC without a server.
2. Choose a host for the cloud, then connect the PC.
3. The Android app on a real phone with the shop's Bluetooth printer (gates G1, G2, G4, G5 and G6 in `docs/rules/04`). G3 needs the cloud.
4. The printer test sheet with the shop's own printers.
