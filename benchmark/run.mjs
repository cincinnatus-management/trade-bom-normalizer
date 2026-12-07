// Takeoff-to-quote benchmark harness for the Trade BOM Normalizer engine.
// Usage (from repo root or this folder):  node benchmark/run.mjs
// Exit code 0 = harness ran; the score is printed and written to benchmark/results.json.
// Everything is deterministic and offline: the engine is pure, the dataset is a file.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const E = require(join(here, '..', 'engine.js'));

const results = [];
for (const f of readdirSync(join(here, 'expected')).filter(x => /\.json$/i.test(x)).sort()) {
  const exp = JSON.parse(readFileSync(join(here, 'expected', f), 'utf8'));
  const csv = readFileSync(join(here, 'datasets', exp.dataset), 'utf8');
  const res = E.normalizeRows(E.parseDelimited(csv), { trade: exp.trade });
  const byPart = new Map();
  for (const it of res.items) byPart.set(it.part_number, it);
  const rows = exp.rows.map(r => {
    const it = byPart.get(r.part);
    let engineQty = null, engineUnit = null, engineWaste = null, enginePacks = null;
    if (it) { engineQty = it.order_qty; engineUnit = it.order_unit; engineWaste = it.waste_pct; enginePacks = it.pack_count; }
    const flagged = res.issues.some(i => /Unknown unit/i.test(i.msg) && String(i.msg).match(/"([^"]+)"/)?.[1] && it && it.provenance?.some(p => p.unit_raw && String(i.msg).includes(String(p.unit_raw))));
    let score = 'missing';
    if (r.verdict === 'engine_flags') score = flagged ? 'pass' : 'fail';
    else if (r.verdict === 'engine_overstates') score = (engineQty !== null && engineQty !== r.expected) ? 'known_gap' : (engineQty === r.expected ? 'pass' : 'fail');
    else score = (engineQty === r.expected && engineUnit === r.unit) ? 'pass' : (engineQty === null ? 'missing' : 'fail');
    return { ...r, engine_order_qty: engineQty, engine_order_unit: engineUnit, engine_waste_pct: engineWaste, engine_pack_count: enginePacks, flagged_unknown_unit: flagged, score };
  });
  const c = s => rows.filter(r => r.score === s).length;
  const summary = { dataset: exp.dataset, trade: exp.trade, rows: rows.length, pass: c('pass'), fail: c('fail'), known_gap: c('known_gap'), missing: c('missing'), issues: res.issues.length, items: res.items.length };
  results.push({ ...exp, summary, rows, engine_issues: res.issues });
}

const totals = results.reduce((a, r) => ({ rows: a.rows + r.summary.rows, pass: a.pass + r.summary.pass, fail: a.fail + r.summary.fail, known_gap: a.known_gap + r.summary.known_gap, missing: a.missing + r.summary.missing }), { rows: 0, pass: 0, fail: 0, known_gap: 0, missing: 0 });
const out = { generated_at: new Date().toISOString(), engine_sha256: sha256(readFileSync(join(here, '..', 'engine.js'))), totals, results };
mkdirSync(here, { recursive: true });
writeFileSync(join(here, 'results.json'), JSON.stringify(out, null, 1));

for (const r of results) {
  console.log(`${r.dataset}  pass=${r.summary.pass} fail=${r.summary.fail} known_gap=${r.summary.known_gap} missing=${r.summary.missing}  (rows=${r.summary.rows})`);
  for (const row of r.rows) console.log(`  ${row.score.padEnd(10)} ${String(row.part).padEnd(11)} expected=${row.expected} ${row.unit ?? ''}  engine=${row.engine_order_qty} ${row.engine_order_unit ?? ''}`);
}
console.log(`TOTAL rows=${totals.rows} pass=${totals.pass} fail=${totals.fail} known_gap=${totals.known_gap} missing=${totals.missing}`);

function sha256(buf) {
  // Hash LF-normalised bytes so the value matches the committed file GitHub Pages serves,
  // not a CRLF working copy produced by core.autocrlf=true on Windows.
  const lf = Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
  return require('node:crypto').createHash('sha256').update(lf).digest('hex');
}
