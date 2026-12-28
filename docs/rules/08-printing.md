# 08. Printing rules

**Covers:** customer receipt, kitchen ticket, shift report and cash drawer on 80 mm ESC/POS printers.

## Safety

- **PRN-01 MUST** Save the sale first, then print. A printer fault never blocks, cancels or repeats a sale. [P]
- **PRN-02 MUST** Every print is a saved job with an ID, document type, order, copy number and state. [P]
- **PRN-03 MUST** Use these states: `queued`, `sending`, `sent`, `confirmed`, `failed`, `unknown`. Bytes accepted by Windows or Bluetooth mean only `sent`. [P]
- **PRN-04 NEVER** Automatically reprint an `unknown` job. The kitchen could cook twice. Ask: "Did the ticket print?" [P]
- **PRN-05 MUST** A reprint says **DUPLICATE** with a copy number and is written to the activity log. [P]
- **PRN-06 MUST** Send one job at a time per printer. [P]

## Connections

| Printer connection | From the PC | From the phone |
|---|---|---|
| USB | Yes, through the Windows printer | Only if the phone test passes with a USB adapter |
| Bluetooth Classic | Yes, after pairing | Yes, Chrome 138 or later |
| Bluetooth LE | Not planned | Yes, if the model passes the test |
| LAN | Yes | No |

- **PRN-07 MUST** Support only printer models that passed the test sheet below. Record model, firmware, connection and date. [P]
- **PRN-08 MUST** Connect to a LAN printer only at the private address saved in Settings. A document can never choose the address. [P]
- **PRN-09 MUST** Set time limits: 5 seconds to connect, 15 to send. Then mark `failed` or `unknown` truthfully. [P]
- **PRN-10 SHOULD** Prefer an 80 mm printer with USB **and** Bluetooth, so both devices can use it. [P]

## ESC/POS

- **PRN-11 MUST** Build bytes in `shared/receipt`, with no device access, so they can be tested without a printer. [P]
- **PRN-12 MUST** Start each job with initialise (`ESC @`) and set code page, alignment and style again. Never depend on the last job. [P]
- **PRN-13 MUST** Ask real-time status (`DLE EOT`) for printer, offline cause, error and paper before a job, if the model supports it. Send nothing more until the answer arrives. [D]
- **PRN-14 MUST** Treat silence as "status not available", never as "ready". [P]
- **PRN-15 MUST** Beware of status bytes inside pictures. Epson says printers may act on real-time commands found inside other data. Test every logo and QR code on the real printer. [D]
- **PRN-16 MUST** Follow the printer's own manual where it differs from Epson's. Many low-cost models support only part of the command set. [P]
- **PRN-17 MUST** Remove control characters from names, notes and addresses before printing. [P]
- **PRN-18 MUST** Print Urdu as a picture. Never print question marks in place of text. [P]
- **PRN-19 MUST** Measure width in printed columns. Long names wrap. Amounts are never cut or moved to a different item. [P] *Check:* saved byte samples of 20 real orders.
- **PRN-20 NEVER** Print an incomplete total. If money text cannot be printed correctly, refuse the whole job. [P]

## Documents

- **PRN-21 MUST** Receipts are created from the saved order, never from the screen. [P]
- **PRN-22 MUST** Customer receipt: name, address, phone, order number, date, staff, lines, discount, charges, tax, total, payment and change. Tax details follow `13-tax.md`. [P]
- **PRN-23 MUST** Kitchen ticket: large order number, type, table, items, sizes, notes and time. No prices. Headed **KITCHEN: NOT A RECEIPT**. [P]
- **PRN-24 MUST** An unpaid bill says **UNPAID: NOT A RECEIPT**. [P]
- **PRN-25 MUST** Changes to a sent order print **ADD** or **CANCEL** lines only. [P]

## Cash drawer

- **PRN-26 MUST** Open the drawer only after a cash payment or cash movement is saved. [P]
- **PRN-27 MUST** Opening without a sale needs a manager and a reason, and is logged. [P]

## Printer test sheet

Test on the real model, from each device: 50 receipts in a row, 30-line order, longest product name, logo, QR code, Urdu note, paper out during a job, cover open, power off during a job, cable or Bluetooth lost, two jobs together, drawer, cutter, and use after 8 idle hours.
