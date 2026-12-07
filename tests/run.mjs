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
// Regression (benchmark bench01, row 9): a recognised unit inside the qty cell must survive a
// UOM cell that is not a unit (shifted column). Before the fix this ordered 2.625 instead of 262.5.
{
  const csv = 'Item #,Item Description,Mfr. Part No.,Order Qty,UOM\n1,1" EMT COUPLING,00123,2-1/2 C,E-1\n';
  const r = E.normalizeRows(E.parseDelimited(csv), { trade: 'electrical' });
  check('qty-cell unit survives non-unit UOM cell', r.items[0].qty_base === 250 && r.items[0].order_qty === 262.5, JSON.stringify([r.items[0].qty_base, r.items[0].order_qty]));
  const csv2 = 'Item #,Item Description,Mfr. Part No.,Order Qty,UOM\n1,1" EMT CONDUIT,EMT-100,100,LF\n';
  const r2 = E.normalizeRows(E.parseDelimited(csv2), { trade: 'electrical' });
  check('known UOM cell still wins over qty-cell unit', r2.items[0].unit_base === 'FT', r2.items[0].unit_base);
}
check('BX -> pack unit factor 1', E.canonicalUnit('BX').unit === 'BX' && E.canonicalUnit('BX').factor === 1 && E.canonicalUnit('BX').kind === 'pack');
check('RL -> pack unit, ROLL/REEL aliases', E.canonicalUnit('RL').unit === 'RL' && E.canonicalUnit('ROLL').unit === 'RL' && E.canonicalUnit('REEL').unit === 'RL' && E.canonicalUnit('RL').kind === 'pack');
check('STK -> pack unit (conduit sticks)', E.canonicalUnit('STK').unit === 'STK' && E.canonicalUnit('STICK').unit === 'STK');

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

console.log('messy HVAC fixture (deterministic)');
const hvacFx = readFileSync(join(here, 'fixtures', 'messy_hvac_takeoff.csv'), 'utf8');
const hvacRes = E.normalizeRows(E.parseDelimited(hvacFx), { trade: 'hvac' });
check('hvac fixture: 7 items after merge (8 rows, H1+H2 merged)', hvacRes.items.length === 7, hvacRes.items.length);
const hFlex = hvacRes.items.find(i => i.pack_rule === 'flex25');
check('hvac fixture: flex duct rows merged (H1+H2, 175ft*1.10=192.5 -> 200 FT)', !!hFlex && hFlex.rows.join(',') === '2,3' && hFlex.qty_base === 175 && hFlex.order_qty === 200, hFlex && { rows: hFlex.rows, qty_base: hFlex.qty_base, order_qty: hFlex.order_qty });
check('hvac fixture: flex bag count', !!hFlex && hFlex.pack_unit === 'bag' && hFlex.pack_count === 8, hFlex && { pack_unit: hFlex.pack_unit, pack_count: hFlex.pack_count });
const hLine = hvacRes.items.find(i => i.pack_rule === 'lineset50');
check('hvac fixture: line set 80*1.10=88 -> 100 FT', !!hLine && hLine.order_qty === 100 && hLine.pack_unit === 'coil' && hLine.pack_count === 2, hLine && hLine.order_qty);
const hSpiral = hvacRes.items.find(i => i.pack_rule === 'duct10');
check('hvac fixture: spiral duct 45*1.10=49.5 -> 50 FT (5 joints)', !!hSpiral && hSpiral.order_qty === 50 && hSpiral.pack_count === 5 && hSpiral.pack_unit === 'joint', hSpiral && hSpiral.order_qty);
const hBoard = hvacRes.items.find(i => i.pack_rule === 'sheet_per');
check('hvac fixture: duct board 25*1.05=26.25 -> 27 sheets', !!hBoard && hBoard.order_qty === 27 && hBoard.order_unit === 'EA' && hBoard.pack_unit === 'sheet' && hBoard.pack_count === 27, hBoard && hBoard.order_qty);
const hDiff = hvacRes.items.find(i => i.description.indexOf('DIFFUSER') >= 0);
check('hvac fixture: diffuser no pack rule, 5% count waste', !!hDiff && hDiff.pack_rule === '' && hDiff.waste_pct === 5 && near(hDiff.order_qty, 12.6), hDiff && hDiff.order_qty);
const hConv = hvacRes.items.find(i => i.description.indexOf('CONVECTOR') >= 0);
check('hvac fixture: convector RL stays 3 RL (pack waste 0%)', !!hConv && hConv.order_qty === 3 && hConv.order_unit === 'RL' && hConv.pack_rule === '' && hConv.waste_pct === 0, hConv && { order_qty: hConv.order_qty, order_unit: hConv.order_unit, waste_pct: hConv.waste_pct });
const hGrille = hvacRes.items.find(i => i.description.indexOf('GRILLE') >= 0);
check('hvac fixture: unknown unit PR kept as EA with warn issue', !!hGrille && hGrille.order_unit === 'EA' && near(hGrille.order_qty, 4.2) && hGrille.waste_pct === 5 && hvacRes.issues.some(i => i.row === 9 && i.level === 'warn' && /unknown unit "PR"/i.test(i.msg)), hGrille && { order_unit: hGrille.order_unit, order_qty: hGrille.order_qty, issues: hvacRes.issues.filter(i => i.row === 9) });
check('hvac fixture: provenance keeps sheet/room (ZONE 1 / ZONE 2)', !!hFlex && hFlex.locations.join(',') === 'ZONE 1,ZONE 2' && hFlex.sheets.join(',') === 'M-101,M-102' && /M-101\/ZONE 1 \(H1\/r2: 120 LF\); M-102\/ZONE 2/.test(hFlex.provenance_summary), hFlex && hFlex.provenance_summary);

console.log('messy low-voltage fixture (deterministic)');
const lvFx = readFileSync(join(here, 'fixtures', 'messy_low_voltage_takeoff.csv'), 'utf8');
const lvRes = E.normalizeRows(E.parseDelimited(lvFx), { trade: 'low_voltage' });
check('lv fixture: 6 items after merge (7 rows, V1+V2 cat6 merged)', lvRes.items.length === 6, lvRes.items.length);
const lvCat = lvRes.items.find(i => i.pack_rule === 'cat6_1000');
check('lv fixture: cat6 rows merged 1750ft*1.10=1925 -> 2000 FT', !!lvCat && lvCat.rows.join(',') === '2,3' && lvCat.qty_base === 1750 && lvCat.order_qty === 2000, lvCat && { rows: lvCat.rows, qty_base: lvCat.qty_base, order_qty: lvCat.order_qty });
check('lv fixture: cat6 pack box count', !!lvCat && lvCat.pack_unit === 'box' && lvCat.pack_count === 2, lvCat && { pack_unit: lvCat.pack_unit, pack_count: lvCat.pack_count });
const lvFiber = lvRes.items.find(i => i.pack_rule === 'fiber_1000');
check('lv fixture: OS2 fiber 1400*1.10=1540 -> 2000 FT (2 reels)', !!lvFiber && lvFiber.order_qty === 2000 && lvFiber.pack_unit === 'reel' && lvFiber.pack_count === 2, lvFiber && lvFiber.order_qty);
const lvFa = lvRes.items.find(i => i.pack_rule === 'lv_500');
check('lv fixture: FPLP fire alarm 650*1.10=715 -> 1000 FT', !!lvFa && lvFa.order_qty === 1000 && lvFa.pack_unit === 'reel' && lvFa.pack_count === 2, lvFa && lvFa.order_qty);
const lvFa2 = lvRes.items.find(i => i.description.indexOf('THERMOSTAT') >= 0);
check('lv fixture: thermostat cable 300*1.10=330 -> 500 FT (lv_500 rule catches shielded thermostat)', !!lvFa2 && lvFa2.pack_rule === 'lv_500' && lvFa2.order_qty === 500 && lvFa2.pack_count === 1, lvFa2 && { pack_rule: lvFa2.pack_rule, order_qty: lvFa2.order_qty });
const lvPatch = lvRes.items.find(i => i.description.indexOf('PATCH CABLE') >= 0);
check('lv fixture: patch cable excluded from bulk rules, 25*1.05=26.25 EA', !!lvPatch && lvPatch.pack_rule === '' && near(lvPatch.order_qty, 26.25) && lvPatch.order_unit === 'EA', lvPatch && { pack_rule: lvPatch.pack_rule, order_qty: lvPatch.order_qty });
const lvJack = lvRes.items.find(i => i.description.indexOf('KEYSTONE') >= 0);
check('lv fixture: keystone jack 3 C -> 300 base, 5% waste -> 315 EA', !!lvJack && lvJack.qty_base === 300 && lvJack.order_unit === 'EA' && near(lvJack.order_qty, 315) && lvJack.pack_rule === '', lvJack && { qty_base: lvJack.qty_base, order_qty: lvJack.order_qty });
check('lv fixture: merge info issues emitted', lvRes.issues.filter(i => i.msg.indexOf('Merged') >= 0).length === 1);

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
const fixtureTrade = f => /hvac/i.test(f) ? 'hvac' : /low_?voltage/i.test(f) ? 'low_voltage' : 'electrical';
check('three trade fixtures present (electrical, hvac, low_voltage)', fixtures.length === 3, fixtures);
for (const f of fixtures) {
  const text = readFileSync(join(here, 'fixtures', f), 'utf8');
  const res = E.normalizeRows(E.parseDelimited(text), { trade: fixtureTrade(f) });
  check('fixture ' + f + ' normalizes with items', res.items.length > 0);
  check('fixture ' + f + ' has no NaN order qty', res.items.every(i => !isNaN(i.order_qty)));
  check('fixture ' + f + ' normalized under its own trade profile', res.trade === fixtureTrade(f), res.trade);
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
