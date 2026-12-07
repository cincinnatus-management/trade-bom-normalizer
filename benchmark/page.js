/* Benchmark page - the static table in index.html is generated from benchmark/results.json by benchmark/build-page.mjs. Do not hand-edit the table.
   This script re-renders the same table from the live results.json (cache: no-store) so a reader sees the current data without a redeploy. */
document.addEventListener('DOMContentLoaded', () => {
  const out = document.getElementById('bench-root');
  if (!out) return;
  fetch('../benchmark/results.json', { cache: 'no-store' })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(d => render(d, out))
    .catch(e => { out.textContent = 'Could not load benchmark results: ' + e.message + '. Run node benchmark/run.mjs and re-deploy.'; });
  function render(d, root) {
    const t = d.totals;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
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
    root.innerHTML = h;
  }
});
