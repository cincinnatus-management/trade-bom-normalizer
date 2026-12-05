// Unit + BOM fixture tests for the Trade BOM Normalizer engine.
// Run: node tests/run.mjs   (exit code 0 = all pass)
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const E = require(join(here, '..', 'engine.js'));

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail !== undefined ? '  -> ' + JSON.stringify(detail) : '')); }
}
function near(a, b, eps = 1e-6) { return Math.abs(a - b) < eps; }

function run(csv, opts) {
  return E.normalizeRows(E.parseDelimited(csv), opts || { trade: 'electrical' });
}

console.log('parseDelimited');
const pq = E.parseDelimited('A,B\r\n1,"x, y"\n2,"say ""hi"""\n\n');
check('3 rows parsed, blank row dropped', pq.length === 3, pq);
check('quoted comma kept', pq[1][1] === 'x, y');
check('escaped quote kept', pq[2][1] === 'say "hi"');
const tabs = E.parseDelimited('Desc\tQty\nConduit\t10');
check('tab delimiter detected', tabs.length === 2 && tabs[1][1] === '10');

console.log('mapHeaders');
const mh = E.mapHeaders(['Item #', 'Item Description', 'Mfr. Part No.', 'Order Qty', 'UOM', 'Room']);
check('item # -> line_item', mh.line_item === 0, mh);
check('mfr part no -> part_number', mh.part_number === 2, mh);
check('item description -> description', mh.description === 1, mh);
check('order qty -> quantity', mh.quantity === 3, mh);
check('UOM -> unit', mh.unit === 4, mh);
check('room -> location', mh.location === 5, mh);

console.log('parseQtyToken / canonicalUnit');
check('3 C -> 300 each', E.canonicalUnit('C').factor === 100 && E.parseQtyToken('3 C').qty === 3);
check('M -> 1000', E.canonicalUnit('M').factor === 1000 && E.canonicalUnit('ML').factor === 1000);
check('IN -> 1/12 ft', near(E.canonicalUnit('IN').factor, 1 / 12));
check('LF == FT', E.canonicalUnit('LF').factor === 1 && E.canonicalUnit('FT').factor === 1);
check('2-1/2 M parsed as 2.5', E.parseQtyToken('2-1/2 M').qty === 2.5);
check('1,000 comma stripped', E.parseQtyToken('1,000 LF').qty === 1000);
check('qty token unit captured', E.parseQtyToken('125FT').unit === 'FT');
check('unknown unit flagged', E.canonicalUnit('ZORKS').known === false);
check('blank unit defaults EA', E.canonicalUnit('').unit === 'EA');

console.log('pack rounding / waste (electrical)');
const r1 = run('Description,Part Number,Qty,Unit\n3/4" EMT CONDUIT,EMT-075,125,FT\n');
const emt = r1.items[0];
check('EMT gets emt10 pack rule', emt.pack_rule === 'emt10', emt.pack_rule);
check('length waste 10% applied', emt.waste_pct === 10, emt.waste_pct);
check('125ft*1.10=137.5 -> rounded up to 140 ft', emt.order_qty === 140, emt.order_qty);
const r2 = run('Description,Part Number,Qty,Unit\nTHHN #12 BLACK,THHN12BLK,3,C\n');
const thhn = r2.items[0];
check('3 C = 300 base (EA canonical unit)', thhn.qty_base === 300 && thhn.unit_base === 'EA', thhn);
check('count items get 5% waste', thhn.waste_pct === 5, thhn.waste_pct);
const r3 = run('Description,Part Number,Qty,Unit\n12/2 MC CABLE,MC122,600,FT\n');
check('MC 600ft*1.10=660 -> 750 ft', r3.items[0].order_qty === 750, r3.items[0].order_qty);

console.log('duplicate merge');
const r4 = run('Description,Part Number,Qty,Unit\n3/4" EMT CONDUIT,emt-075,125,FT\n3/4" EMT CONDUIT,EMT-075,80,LF\n4" SQ COVER,C4S,2,EA\n4" SQ COVER,C4S,3,EA\n');
check('2 merged items', r4.items.length === 2, r4.items.length);
check('EMT merged 205ft*1.10=225.5 -> 230', r4.items[0].order_qty === 230, r4.items[0].order_qty);
check('cover merged 5 each*1.05=5.25', near(r4.items[1].order_qty, 5.25), r4.items[1].order_qty);
check('rows tracked', r4.items[0].rows.join(',') === '2,3', r4.items[0].rows);
check('merge info issues emitted', r4.issues.filter(i => i.msg.indexOf('Merged') >= 0).length === 2);

console.log('part number hygiene');
const r5 = run('Description,Part Number,Qty\nThing,  00123-a  ,2\n');
check('leading zeros preserved, whitespace trimmed', r5.items[0].part_number === '00123-A', r5.items[0].part_number);

console.log('low voltage profile');
const r6 = run('Description,Part Number,Qty,Unit\nCAT6 PLENUM CABLE,C6P-BL,1800,FT\n', { trade: 'low_voltage' });
check('cat6 1800ft*1.10=1980 -> 2000 ft', r6.items[0].order_qty === 2000, r6.items[0].order_qty);
check('cat6 rule key', r6.items[0].pack_rule === 'cat6_1000');

console.log('CSV + ERP export');
const csv = E.toCSV(r4.items, r4.issues);
check('normalized CSV has header + 2 items', csv.split('\n').length >= 3 && csv.split('\n')[0].indexOf('Order Qty') > 0);
check('CSV escapes quotes', /"3\/4"" EMT CONDUIT"/.test(csv), csv.split('\n')[1]);
const p21 = E.toERP(r4.items, 'p21');
check('P21 header', p21.split('\n')[0] === 'PartNum,OrderQty,IUM,ShortChar01,VendorName', p21.split('\n')[0]);
check('ERP template keys', Object.keys(E.ERP_TEMPLATES).sort().join(',') === 'accubid,conest,eclipse,generic,p21');
const custom = E.toERP(r4.items, 'generic', [{ label: 'X1', field: 'description' }, { label: 'X2', field: 'order_qty' }]);
check('custom column mapper', custom.split('\n')[0] === 'X1,X2' && custom.split('\n')[1].indexOf('230') > 0, custom);

console.log('fixtures');
let fixtures = [];
try { fixtures = readdirSync(join(here, 'fixtures')).filter(f => /\.csv$/i.test(f)); } catch {}
for (const f of fixtures) {
  const text = readFileSync(join(here, 'fixtures', f), 'utf8');
  const res = E.normalizeRows(E.parseDelimited(text), { trade: 'electrical' });
  check('fixture ' + f + ' normalizes with items', res.items.length > 0);
  check('fixture ' + f + ' has no NaN order qty', res.items.every(i => !isNaN(i.order_qty)));
}

console.log('preview configs (?config= loader)');
check('parseConfigQuery basic', E.parseConfigQuery('?config=graybar-style') === 'graybar-style');
check('parseConfigQuery among other params', E.parseConfigQuery('?utm=x&config=ces-style&y=2') === 'ces-style');
check('parseConfigQuery lowercases and validates', E.parseConfigQuery('?config=Metro-Style') === 'metro-style');
check('parseConfigQuery rejects path/unsafe chars', E.parseConfigQuery('?config=../secret') === '' && E.parseConfigQuery('?config=x;y') === '');
check('parseConfigQuery empty/absent', E.parseConfigQuery('') === '' && E.parseConfigQuery('?other=1') === '');

const cfgDir = join(here, '..', 'configs');
const cfgFiles = readdirSync(cfgDir).filter(f => /^preview-.+\.json$/i.test(f)).sort();
check('five preview config files exist', cfgFiles.length === 5, cfgFiles);
const expectedSlugs = ['border-states-style', 'ces-style', 'graybar-style', 'local-coop-style', 'rexel-style'];
check('config filenames match expected slugs', cfgFiles.join(',') === expectedSlugs.map(s => `preview-${s}.json`).join(','), cfgFiles);
const tradesBefore = Object.keys(E.TRADES).length;
for (const f of cfgFiles) {
  const cfg = JSON.parse(readFileSync(join(cfgDir, f), 'utf8'));
  check(f + ': slug matches filename', 'preview-' + cfg.slug + '.json' === f, cfg.slug);
  check(f + ': carries display name, trade, waste profile, 10 aliases, ERP template',
    !!cfg.display_name && !!cfg.trade && !!cfg.waste_profile && cfg.sku_aliases.length === 10 && !!(cfg.erp_template && cfg.erp_template.columns.length) && cfg.pack_rules.length >= 1, cfg);
  check(f + ': no real-firm marks (non-affiliation note present)', /not affiliated/i.test(cfg.notes || ''), cfg.notes);
  const m = E.mergePreviewConfig(cfg);
  check(f + ': merges clean', m.ok === true, m.errors);
  check(f + ': registers derived trade + ERP template', !!(E.TRADES[m.tradeKey] && E.ERP_TEMPLATES[m.templateKey]), m);
  check(f + ': 10 aliases keyed via aliasKey', Object.keys(m.aliases).length === 10);
  check(f + ': profile pack rules precede base rules', E.TRADES[m.tradeKey].packs.slice(0, cfg.pack_rules.length).every(p => cfg.pack_rules.some(c => c.key === p.key)));
  const first = cfg.sku_aliases[0];
  const res = E.normalizeRows(E.parseDelimited('Description,Part Number,Qty,Unit\nTEST WIDGET,' + first.part_number + ',10,EA\n'), { trade: m.tradeKey, aliases: m.aliases });
  check(f + ': derived trade normalizes and alias hits', res.items.length === 1 && res.aliasHits === 1 && res.items[0].vendor_sku === first.sku, res.items[0]);
  check(f + ': derived ERP template renders', E.toERP(res.items, m.templateKey).split('\n')[0] === cfg.erp_template.columns.map(c => c.label).join(','), E.toERP(res.items, m.templateKey).split('\n')[0]);
}
check('mergePreviewConfig rejects invalid config with errors', E.mergePreviewConfig({ slug: 'Bad Slug!', display_name: '', trade: 'nope', pack_rules: [], waste_profile: null, sku_aliases: [], erp_template: { columns: [] } }).ok === false);
check('mergePreviewConfig registers nothing on failure', Object.keys(E.TRADES).length === tradesBefore + cfgFiles.length);
const ov = E.mergePreviewConfig({
  slug: 'test-override-probe', display_name: 'Suite Override Probe', trade: 'electrical',
  waste_profile: { default: 5, length: 10, area: 10, pack: 0 },
  pack_rules: [{ key: 'probe_emt25', desc: 'suite probe rule', kind: 'length', match: '\\bEMT\\b', qty: 25, unit: 'FT', packUnit: 'stick' }],
  sku_aliases: [{ part_number: 'EMT-075', sku: 'PROBE-1' }],
  erp_template: { label: 'Probe export', columns: [{ label: 'P', field: 'erp_part' }] }
});
check('override probe merges', ov.ok === true, ov.errors);
const r7 = E.normalizeRows(E.parseDelimited('Description,Part Number,Qty,Unit\n3/4" EMT CONDUIT,EMT-075,125,FT\n'), { trade: ov.tradeKey, aliases: ov.aliases });
check('profile pack rule wins over base trade rule (125*1.10=137.5 -> 150 FT)', r7.items[0].order_qty === 150 && r7.items[0].pack_rule === 'probe_emt25', r7.items[0]);
check('probe alias applied', r7.items[0].vendor_sku === 'PROBE-1');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
