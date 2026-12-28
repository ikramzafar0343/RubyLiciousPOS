# 13. Tax and receipt rules

> This is not tax advice. A registered tax consultant or the tax authority must confirm the restaurant's position in writing.

## Why this blocks going live

News reports from August and November 2026 say the Punjab Revenue Authority (PRA) requires restaurants, hotels and coffee shops in Punjab to issue receipts through its Electronic Invoice Monitoring System (EIMS). Reported details:

- The receipt shows the business name, address, a unique invoice number and an official PRA QR code.
- Reported fines are Rs 400,000 to Rs 1 million, and repeated violations can lead to sealing.
- Kitchen slips and unpaid bills may not be used as customer receipts.
- One restaurant guide says the rule applies from Rs 6 million yearly turnover, while others say it applies to all restaurants. **We found no official PRA text to settle this.**

Other provinces have their own authorities. Federal FBR rules may also apply, for example to air-conditioned restaurants.

## Owner must confirm (Q2)

1. City and province.
2. Registered or not, with which authority, and under what number.
3. Yearly turnover and whether the dining area is air-conditioned.
4. Whether menu prices already include tax.
5. Rate for cash and for card or wallet payments. Reports give 16% and 8% for Punjab.
6. The authority's official integration document and test access.

## Rules

- **TAX-01 NEVER** Go live until points 1–5 are answered in writing, and the integration is tested if it is required. [P]
- **TAX-02 NEVER** Print a made-up fiscal number, a QR code that looks official, or "tax paid" without a real confirmation from the authority. [P]
- **TAX-03 MUST** Rates are dated settings, never fixed in code. Each order keeps the rate it used. [P]
- **TAX-04 MUST** If the rate depends on payment method, calculate tax when payment is chosen. Handle split payments by the confirmed rule. [P]
- **TAX-05 MUST** Build the connection only from the authority's official document, in its own feature folder. [P]
- **TAX-06 MUST** Save the sale first. Then send the invoice with one permanent reference, so a repeat cannot create a second invoice. [P]
- **TAX-07 MUST** Follow the authority's official offline procedure. Until it is known, offline fiscal receipts are an open blocker, not something we guess. [P]
- **TAX-08 MUST** Show the manager any sale without fiscal confirmation. [P]
- **TAX-09 MUST** Refunds and cancellations of reported sales use the authority's own correction process. [P]
- **TAX-10 NEVER** Add a feature that hides, lowers or removes sales from reports. [P]
