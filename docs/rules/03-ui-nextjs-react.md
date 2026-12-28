# 03. Screens: Next.js and React rules

**Applies to:** `desktop-app/frontend`, `mobile-app/frontend` and `shared/design`.
**Also in force:** your Frontend Production Rules, Anti-AI Design Rulebook and font list.

## Framework

- **UI-01 MUST** Use the App Router with `output: 'export'`. All files are produced at build time and stored on the device. [D]
- **UI-02 NEVER** Use features that static export does not support: Server Actions, cookies, rewrites, redirects, `headers()` config, Proxy, ISR, the default image optimiser, or dynamic routes without `generateStaticParams`. [D]
- **UI-03 MUST** Set `cacheComponents` and `partialPrefetching` to off. Next.js does not support them with static export. [D]
- **UI-04 MUST** Open an order with a query value such as `/orders?id=…`, because order pages cannot be generated at build time. Validate the value before use. [D]
- **UI-05 MUST** Set security headers on the web host (phone) and in the protocol handler (PC), since Next.js cannot set them here. [D]
- **UI-06 MUST** Keep `'use client'` at the smallest useful level. Use effects only to connect to something outside React. [O]
- **UI-07 MUST** Never read `window`, the clock or random values while rendering. Pages are pre-built without a browser. [D]

## Data on screen

- **UI-08 MUST** Screens read from the local database through a feature function. No screen calls the cloud directly for selling. [P]
- **UI-09 MUST** Totals come from `shared/business-rules`. No component adds up money itself. [P]
- **UI-10 MUST** Keep server or database data out of global stores. Shared state is only for the current cart, staff session and device status. [O]
- **UI-11 MUST** Format money in one place: `Rs 1,250`. Show paisa only when they are not zero. [P]

## Honest states

- **UI-12 MUST** Every list and form has loading, empty, error and success states. "No orders today" and "Orders could not load" are different messages. [O]
- **UI-13 MUST** Always show connection, number of items waiting to sync, last successful sync and printer state. [P]
- **UI-14 MUST** Use these words exactly: **Saved** (on this device), **Synced** (cloud confirmed), **Sent to printer** (printer has not confirmed), **Printed** (printer confirmed), **Check printer** (unknown). [P]
- **UI-15 NEVER** Clear a cart, form or typed note because of an error. [O]
- **UI-16 MUST** Confirm only actions that are hard to undo: refund, cancel paid order, close shift, remove staff. Others give an Undo. [P]

## Design

- **UI-17 MUST** Build from the approved "Ruby Licious POS" design canvas. A visible change to an approved screen goes to the owner first. [P]
- **UI-18 MUST** Fonts are **Urbanist** for headings and **Plus Jakarta Sans** for text, loaded with `next/font/local` from files in the app. [O]
- **UI-19 MUST** Colours, spacing, corners, shadows and motion are named tokens in `shared/design`. No raw colour codes in components. [O]
- **UI-20 MUST** Use CSS Modules with CSS variables. No Tailwind and no runtime styling library, so FloCafe's Tailwind styles are not copied. [O]
- **UI-21 MUST** Show order stage with a word and an icon as well as colour. Payment has its own separate tag. [O]
- **UI-22 MUST** Use one icon set. No emoji as icons. [O]
- **UI-23 MUST** Animate only `transform` and `opacity`, up to 200 ms, and respect reduced motion. No animation delays a tap. The sign that something is still opening or loading may repeat until it is ready. [O]

## Counter use

- **UI-24 MUST** Touch targets are at least 44 × 44 px with 8 px between them. Pay and Delete are never side by side. [P]
- **UI-25 MUST** Everything on hover also works by touch and keyboard. [O]
- **UI-26 MUST** A normal cash sale can be completed by keyboard alone. [P]
- **UI-27 MUST** Meet WCAG 2.2 AA: visible focus, labels, contrast, announced errors. [O]
- **UI-28 MUST** PC layouts work at 1366 × 768 and above. Phone layouts work at 360 px wide. No sideways scrolling. [P]

## Speed and images

- **UI-29 MUST** Tap to visible result within 100 ms on the shop PC and 200 ms on the chosen phone. [P]
- **UI-30 MUST** Product pictures are prepared WebP files of 40 KB or less, with fixed size and a text fallback. [O]
- **UI-31 MUST** First-load JavaScript is 150 KB or less compressed per screen. [O]

## Before a screen is finished

Run the 8-step Mandatory Design Review. Then test long product names, 30-line orders, empty lists, no internet, printer off, and the smallest supported screen. [O]
