# Trade BOM Normalizer

Free, 100% client-side tool that turns messy contractor material takeoffs (CSV/TSV) into clean,
ERP-ready quote lines for electrical, low-voltage and HVAC supply houses and estimators.

**Live:** https://cincinnatus-management.github.io/trade-bom-normalizer/
Related (same publisher): [UPS/FedEx Surcharge Effective-Date Checker](https://github.com/cincinnatus-management/ups-surcharge-audit) with an opt-in prepaid batch verification API (live beta).

## What it fixes

- Mixed trade units in one file: `3 C` (= 300 each), `2-1/2 M` (= 2,500), `125FT`, `80LF`, `10BX`, `144IN`
- The same item listed once per room/sheet: merged into one line with every source row tracked
- Pack sizes: EMT conduit sold as 10 ft sticks, THHN wire as 250 ft coils, Cat6 as 1,000 ft boxes
- Waste factors per trade and item kind (length vs. count), with a "double" rough-in option
- Part-number hygiene: whitespace and curly quotes cleaned, leading zeros preserved
- Vendor SKU alias tables (contractor part # -> your stock #) saved in `localStorage`, import/export as CSV and JSON

## Export templates

Generic RFQ CSV, Epicor Eclipse, Epicor Prophet 21, Accubid, ConEst. Import layouts vary by
installation; the full normalized CSV is always available for a one-time column map in your ERP.

## Run locally

Static files only. Open `index.html`, or serve the folder:

    python -m http.server 8080

## Send to a quote desk (optional)

Step 5 prepares a request-for-quote from the normalized lines: a ready-to-send email draft
plus an RFC 4180 CSV attachment. You pick a wholesale desk (Cintra Supply, Westmark Supply
Co., ATEK Distribution), fill in name, reply email and company, and the tool builds the
draft for your own mail client. Nothing is sent, uploaded or called by the tool itself;
the desks are third parties with no affiliation to Cincinnatus, and the desk pages were
last checked on 2026-12-07. Lines with an unknown unit or zero quantity are left out and
listed, so a desk never receives a line that could be mispriced.

## Price File Cleaner

`price/` is a sibling tool for the files that come the other way: vendor price updates.
Load a vendor CSV or TSV, tick the rules your ERP import expects per column (plain number,
whole number, must not be blank, upper-case), add exact value swaps such as `FT.` -> `FT`,
and it returns a cleaned CSV plus a change log. Every cell changed is listed with its old
and new value; every cell it will not guess (a blank required field, `N/A` in a price
column, an over-length value) is listed as an open item and left exactly as sent. No row
or column is dropped. The rules save as one small JSON file per vendor, which reloads on
the vendor's next update. Live at <https://cincinnatus-management.github.io/trade-bom-normalizer/price/>.

## Tests

    node tests/run.mjs
    node tests/quote.mjs
    node tests/price.mjs

129 assertions covering the CSV parser, header mapping, unit conversion, pack rounding, waste,
duplicate merging, part-number hygiene, CSV/ERP export, and the three trade fixtures in
`tests/fixtures/` (electrical, HVAC, low-voltage). `tests/quote.mjs` adds 65 assertions for
the quote-desk handoff: line selection, CSV quoting, the email draft and desk routing.
`tests/price.mjs` adds 58 for the price cleaner: strict number parsing, decimal-mark
detection, header matching, the never-guess rules, change logging and rule-file validation.

## Privacy

No network requests, no analytics, no uploads. Everything runs in the browser.

## License and trademarks

MIT. Epicor Eclipse, Prophet 21, Accubid and ConEst are trademarks of their owners and are
referenced only to describe import formats.

Operated by Cincinnatus Management LLC, Austin, TX. White-label builds: info@cincinnatusmanagement.com


## Sponsor

This tool is maintained on company time by Cincinnatus Management LLC. Quarterly sponsorship terms are at <https://cincinnatus-management.github.io/trade-bom-normalizer/sponsor/>.
