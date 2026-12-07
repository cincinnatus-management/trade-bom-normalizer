# Trade BOM Normalizer

Free, 100% client-side tool that turns messy contractor material takeoffs (CSV/TSV) into clean,
ERP-ready quote lines for electrical, low-voltage and HVAC supply houses and estimators.

**Live:** https://cincinnatus-management.github.io/trade-bom-normalizer/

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

## Tests

    node tests/run.mjs

129 assertions covering the CSV parser, header mapping, unit conversion, pack rounding, waste,
duplicate merging, part-number hygiene, CSV/ERP export, and the three trade fixtures in
`tests/fixtures/` (electrical, HVAC, low-voltage).

## Privacy

No network requests, no analytics, no uploads. Everything runs in the browser.

## License and trademarks

MIT. Epicor Eclipse, Prophet 21, Accubid and ConEst are trademarks of their owners and are
referenced only to describe import formats.

Operated by Cincinnatus Management LLC, Austin, TX. White-label builds: info@cincinnatusmanagement.com


## Sponsor

This tool is maintained on company time by Cincinnatus Management LLC. Quarterly sponsorship terms are at <https://cincinnatus-management.github.io/trade-bom-normalizer/sponsor/>.
