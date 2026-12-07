// Builds benchmark/index.html from benchmark/results.json.
// Usage (from repo root):  node benchmark/run.mjs && node benchmark/build-page.mjs
// The table in the page is never hand-edited; this script bakes the score and the full
// table into the static HTML so they are readable without scripts and by crawlers.
// The prose sections (why this exists, known gap, dataset and method) are kept as-is:
// this script only rewrites the contents of <div id="bench-root"> and the engine hash
// in the footer line. Run it after any change to engine.js, the dataset, or run.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const resultsPath = join(here, 'results.json');
const pagePath = join(here, 'index.html');
const d = JSON.parse(readFileSync(resultsPath, 'utf8'));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const t = d.totals;

let h = `<p class="bench-score">Score: <strong>${t.pass} of ${t.rows}</strong> rows match &middot; ${t.fail} contradict the spec &middot; ${t.known_gap} published known gaps &middot; ${t.missing} dropped.</p>`;
h += `<p class="bench-meta">Engine sha256 <code>${esc(d.engine_sha256.slice(0, 16))}</code> &middot; results generated ${esc(d.generated_at)} &middot; datasets CC-BY-4.0</p>`;
for (const r of d.results) {
  h += `<h2>${esc(r.dataset)}</h2>`;
  h += `<table class="bench-table"><thead><tr><th>Part</th><th>Description</th><th>Expected</th><th>Engine</th><th>Rule / verdict</th><th>Score</th></tr></thead><tbody>`;
  for (const row of r.rows) {
    const exp = row.expected === null ? 'flag for a human' : `${row.expected} ${esc(row.unit || '')}`;
    const eng = row.engine_order_qty === null ? '-' : `${row.engine_order_qty} ${esc(row.engine_order_unit || '')}`;
    const cls = row.score === 'pass' ? 'ok' : row.score === 'known_gap' ? 'gap' : 'bad';
    h += `<tr><td><code>${esc(row.part)}</code></td><td>${esc(row.desc)}</td><td>${exp}</td><td>${eng}</td><td>${esc(row.expected_rule)}</td><td class="${cls}">${esc(row.score.replace('_', ' '))}</td></tr>`;
  }
  h += `</tbody></table>`;
}
h += `<p class="bench-meta">Full data: <a href="results.json">results.json</a> &middot; <a href="README.md">method</a>. This table is generated from results.json by <code>benchmark/build-page.mjs</code>.</p>`;

let html = readFileSync(pagePath, 'utf8');
const open = '<div id="bench-root">';
const start = html.indexOf(open);
const end = html.indexOf('</div>', start);
if (start < 0 || end < 0) throw new Error('index.html: <div id="bench-root"> not found');
html = html.slice(0, start) + open + h + html.slice(end);
writeFileSync(pagePath, html);
console.log(`benchmark/index.html rebuilt from results.json: ${t.pass}/${t.rows} pass, ${t.known_gap} known gaps`);
