# ShopLedger

## Stack
- Node.js with CommonJS modules; Express `^4.17.1` and body-parser `^1.19.0`.
- Browser UI: HTML, CSS, and vanilla JavaScript in `public/`.
- Persistence: synchronous JSON file reads/writes through `lib/store.js`.

## Module map
- `routes/customers.js`: customer listing and Khata settlement endpoints.
- `routes/orders.js`: order listing, lookup, creation, and cancellation endpoints.
- `routes/products.js`: product filtering and active coupon listing endpoints.
- `routes/reports.js`: dashboard, GST reconciliation, pricing preview, and admin export endpoints.
- `lib/coupons.js`: coupon normalization, validation, discount calculation, and active listing.
- `lib/dates.js`: today's date, date-key normalization, and fiscal-year helpers.
- `lib/inventory.js`: product lookup, sellable stock checks, deduction, release, and summaries.
- `lib/invoice.js`: separate invoice calculations and printable HTML rendering.
- `lib/ledger.js`: customer lookup, balances, Khata charges/reversals, and settlements.
- `lib/orders.js`: in-memory order creation, lookup, cancellation, filtering, and sorting.
- `lib/pricing.js`: checkout subtotal, coupon discount, and per-line GST calculations.
- `lib/reports.js`: dashboard summaries and invoice-versus-ledger GST reconciliation.
- `lib/store.js`: reads/writes `data/db.json`, ensures collection defaults, and appends audit entries.
- `lib/tax.js`: GST rate resolution, slab percentages, rounding, and CGST/SGST splitting.

## Commands
- From the repository root, start the app: `npm start` (runs `node server.js`).
- Run tests: `node --test` (uses Node's built-in test runner).
- `npm test` currently exits with the placeholder "Error: no test specified".

## Rules
1. Write characterization tests before changing behaviour.
2. Change only the module(s) the ticket is about.
3. Tests never read or write `data/db.json`; use in-memory data only.
4. Add no dependencies.
5. Make the smallest fix that works.

## Current ticket
Invoice total and GST breakdown do not match what the customer was billed.
Allowed files: `lib/invoice.js` (`lib/tax.js` only if truly needed).
