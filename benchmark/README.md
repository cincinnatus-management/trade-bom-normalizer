# Takeoff-to-quote benchmark

A small, deterministic, offline benchmark for the Trade BOM Normalizer engine: given a messy estimator takeoff (mixed units, merged duplicates, pack sizes, one unknown unit), does the engine produce what a careful estimator would order?

**Score at the commit this page was generated from: 6 of 9 rows match, 0 contradict the spec, 3 are published known gaps.** The gaps are listed below, not hidden.

## Why this exists

Anyone can show a tool that runs. The question a distributor or an estimating team asks is: on *my* kind of messy takeoff, does it order the right quantity? This benchmark answers that with a file you can read in two minutes and a harness you can run in one.

## Dataset

- `datasets/bench01_electrical_mixed_units.csv` - 12 takeoff lines, electrical trade, authored by Cincinnatus Management LLC. **License: CC-BY-4.0.** It deliberately contains:
  - the same part in `FT` and `LF` on two lines (must merge: 100 + 55)
  - the same description in a different size (must **not** merge: 1" vs 3/4" EMT)
  - wire specified as `2 C` (two hundred) plus `150 FT` (must convert and merge, then round to 250-ft coils)
  - a quantity with its unit written inside the cell: `2-1/2 C`
  - a deliberate unknown unit `ZZZ` (correct behaviour: flag it, do not silently order)
  - discrete fixtures with the trade's default 5% waste applied to piece counts (a known gap; see below)
- `expected/*.json` - hand-computed expected order quantities with the rule used for each, and a verdict field (`match` / `engine_overstates` / `engine_flags`).

## Method

- `node benchmark/run.mjs` (Node 20+, no dependencies, no network). Writes `benchmark/results.json` and prints a per-row table.
- Scoring: `pass` = engine quantity and unit equal the expected value (or, for `engine_flags` rows, the engine raised an unknown-unit warning). `known_gap` = the row is marked `engine_overstates` and the engine produced the overstated value the dataset documents. `fail` = anything else. `missing` = the part was dropped entirely.
- Every expected value is derivable from the engine's documented rules: unit factors, the trade waste profile (`default 5 / length 10 / pack 0`), and vendor pack sizes (EMT 10-ft sticks, MC 250-ft rolls, THHN 250-ft coils).

## Results (bench01)

| Part | Description | Expected | Engine | Verdict |
|---|---|---|---|---|
| EMT-100 | 1" EMT CONDUIT (3 lines merged) | 290 FT | 290 FT | pass |
| EMT-075 | 3/4" EMT CONDUIT | 50 FT | 50 FT | pass |
| THHN12BLK | THHN #12 BLACK (2 C + 150 FT) | 500 FT | 500 FT | pass |
| MC122 | 12/2 MC CABLE | 500 FT | 500 FT | pass |
| 00123 | 1" EMT COUPLING (`2-1/2 C`) | 262.5 EA | 262.5 EA | pass |
| FS1234 | FIRESTANT CABLE (UOM `ZZZ`) | flagged | flagged | pass |
| C4S | 4" SQ COVER | 4 EA | 4.2 EA | **known gap** |
| PB225 | PANELBOARD 225A MLO | 1 EA | 1.05 EA | **known gap** |
| B44C | 4x4 JUNCTION BOX W/ COVER | 10 EA | 10.5 EA | **known gap** |

### Known gap: waste on discrete piece counts

The trade waste profile applies 5% to every non-length, non-area item. For commodity fittings that is defensible; for a panelboard or a junction box it yields `1.05 each` and `10.5 each`, which are not orderable quantities. The engine does not currently round piece counts. The benchmark records this as a gap rather than adjusting the expected value to fit the output.

### What building this benchmark found (and fixed)

Row `00123` initially produced **2.625 each** instead of **262.5**. Root cause: the dataset's header row maps `UOM` to a column that contains a sheet name, and the engine preferred *any* explicit UOM cell over the unit written inside the quantity cell (`explicitUnit || qtok.unit`). A quantity cell that carries a recognised unit must survive a UOM cell that is not a unit. The engine now only lets a **known** UOM override the quantity cell, with a regression test in `tests/run.mjs`. This is exactly the kind of defect a benchmark is for: the existing 127 tests all passed while this was wrong.

## Reproduce

```
node tests/run.mjs        # unit + fixture suite (129 checks)
node benchmark/run.mjs    # this benchmark; writes benchmark/results.json
node benchmark/build-page.mjs  # rebuilds index.html from results.json (static, readable without scripts)
```

## Contributing a dataset

Add `datasets/<name>.csv` and `expected/<name>.json` in the same shape. Keep expected values hand-computed and write the rule next to each one. If the engine disagrees, mark the verdict honestly (`engine_overstates`, `engine_flags`) rather than tuning the expectation to the output.
