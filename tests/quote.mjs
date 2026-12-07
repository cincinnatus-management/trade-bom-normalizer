// Quote-desk adapter tests for the Trade BOM Normalizer.
// Run: node tests/quote.mjs   (exit code 0 = all pass)
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const E = require(join(here, '..', 'engine.js'));
const Q = require(join(here, '..', 'quote', 'quote.js'));

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail !== undefined ? '  -> ' + JSON.stringify(detail) : '')); }
}

// Same sample takeoff as the free tool's "Load sample" button.
const SAMPLE = [
  'Item #,Item Description,Mfr. Part No.,Order Qty,UOM,Room,Notes',
  'L1,3/4" EMT CONDUIT,EMT-075,125,FT,2ND FLOOR,',
  'L2,3/4" EMT CONDUIT,emt-075,80,LF,2ND FLOOR,home run to panel',
  'L3,THHN #12 BLACK,THHN12BLK,3,C,PANEL A,',
  'L4,THHN #12 BLACK,THHN12BLK,2,C,PANEL A,',
  'L5,4" SQ COVER,C4S,2,EA,2ND FLOOR,',
  'L6,1" EMT COUPLING,00123,2-1/2 C,2ND FLOOR,',
  'L7,12/2 MC CABLE,MC122,600,FT,3RD FLOOR,',
  'L8,4x4 JUNCTION BOX W/ COVER,B44C,10,EA,3RD FLOOR,',
  'L9,PANELBOARD 225A MLO,PB225,1,EA,ELECTRICAL ROOM,',
  'L10,FIRESTANT CABLE,FS1234,1,ZZZ,3RD FLOOR,unit unknown on purpose'
].join('\n');

function run(csv, aliases) {
  const res = E.normalizeRows(E.parseDelimited(csv), { trade: 'electrical' });
  E.applyAliases(res.items, aliases || {});
  return res;
}
const CONTACT = { contact_name: 'Test Buyer', contact_email: 'buyer@example.com', company: 'Acme Contractors' };

console.log('buildQuoteLines');
{
  const res = run(SAMPLE, { 'EMT-075|': '34-075-EMT', 'THHN12BLK|': 'W-12-BLK' });
  const q = Q.buildQuoteLines(res.items);
  check('ok with the intentionally-bad line skipped', q.ok === true, q.errors);
  check('2 conduit rows merged into 1 quote line', q.lines.filter(l => /EMT CONDUIT/.test(l.description)).length === 1);
  const conduit = q.lines.find(l => /EMT CONDUIT/.test(l.description));
  check('conduit: (125+80) ft x1.1 waste, rounded to 10 ft sticks = 230 ft', conduit.quantity === 230 && conduit.unit === 'ft', conduit);
  const thhn = q.lines.find(l => /THHN/.test(l.description));
  check('THHN: 5 C = 500 each + 5% waste = 525 each', thhn.quantity === 525 && thhn.unit === 'each', thhn);
  check('THHN: vendor SKU carried into notes', thhn.notes === 'Customer stock ref: W-12-BLK', thhn.notes);
  const coupling = q.lines.find(l => /COUPLING/.test(l.description));
  check('coupling: 2-1/2 C = 250 each + 5% = 262.5 each', coupling.quantity === 262.5 && coupling.unit === 'each', coupling);
  check('unknown-unit row is skipped, not sent as garbage', q.skipped.length === 1 && q.skipped[0].description === 'FIRESTANT CABLE', q.skipped);
  check('every quote line has quantity, unit and description', q.lines.every(l => l.quantity > 0 && l.unit && l.description));
}
{
  // Minimal takeoff: no part numbers at all. Description alone must be sendable.
  const res = run('Item,Qty,UOM\nBOLT,5,EA\n');
  const q = Q.buildQuoteLines(res.items);
  check('description-only line is sendable', q.ok && q.lines.length === 1 && q.lines[0].description === 'BOLT', q);
}
{
  const q = Q.buildQuoteLines([{ order_qty: 0, order_unit: 'EA', description: 'ZERO QTY', part_number: '', manufacturer: '' }]);
  check('zero-qty line skipped and reported', q.ok === false && q.skipped.length === 1 && /quantity/.test(q.skipped[0].reason), q);
}
{
  const many = Array.from({ length: 501 }, (_, i) => ({ order_qty: 1, order_unit: 'EA', description: 'ITEM ' + i, part_number: 'P' + i, manufacturer: '', rows: [i + 1] }));
  const q = Q.buildQuoteLines(many);
  check('501 lines rejected with the desk limit named', q.ok === false && /500/.test(q.errors[0]), q.errors);
}
{
  const q = Q.buildQuoteLines([]);
  check('empty takeoff rejected', q.ok === false, q.errors);
}
{
  // Regression: a bare "Item" header used to be claimed as the part number, so a
  // minimal takeoff (Item,Qty,UOM) produced lines with an empty description.
  const res = run('Item,Qty,UOM\nBOLT,5,EA\nWASHER,2,EA\n');
  check('bare "Item" header maps to the description', res.map.description === 0 && res.map.part_number === undefined, res.map);
  const q = Q.buildQuoteLines(res.items);
  check('minimal Item,Qty,UOM takeoff is fully sendable', q.ok && q.lines.length === 2 && q.lines[0].description === 'BOLT', q);
  const numbered = run('Item #,Item Description,Mfr. Part No.,Order Qty,UOM\n1,BOLT,ACME-1,5,EA\n');
  check('"Item #" still maps to the line item when a description column exists', numbered.map.line_item === 0 && numbered.map.description === 1 && numbered.map.part_number === 2, numbered.map);
}

console.log('buildQuoteBody');
{
  const res = run('Item,Qty,UOM\nWIDGET,5,EA\n');
  const out = Q.buildQuoteBody(CONTACT, res.items, { ship_to: '123 Main St', need_by: '2026-12-20', notes: 'Call before delivery' });
  check('ok', out.ok === true, out.errors);
  check('contact fields passed through', out.body.contact_name === 'Test Buyer' && out.body.contact_email === 'buyer@example.com' && out.body.company === 'Acme Contractors', out.body);
  check('parts carry only the five desk fields', Object.keys(out.body.parts[0]).sort().join() === 'description,manufacturer,part_number,quantity,unit', out.body.parts[0]);
  check('ship_to and need_by passed', out.body.ship_to === '123 Main St' && out.body.need_by === '2026-12-20', out.body);
  check('notes = provenance prefix + buyer note', /^Quantity and unit normalised by Trade BOM Normalizer/.test(out.body.notes) && /Buyer note: Call before delivery$/.test(out.body.notes), out.body.notes);
}
{
  const res = run('Item,Qty,UOM\nWIDGET,5,EA\n');
  const out = Q.buildQuoteBody(CONTACT, res.items, {});
  check('no buyer note -> provenance only', /^Quantity and unit normalised by Trade BOM Normalizer \([^)]*\)\.$/.test(out.body.notes), out.body.notes);
}
{
  const res = run('Item,Qty,UOM\nWIDGET,5,EA\n');
  const out = Q.buildQuoteBody(CONTACT, res.items, { notes: 'x'.repeat(600) });
  check('buyer note clipped to 500 chars', out.ok && out.body.notes.length < 700, out.body && out.body.notes.length);
}
console.log('validateContact');
{
  const res = run('Item,Qty,UOM\nWIDGET,5,EA\n');
  const bad = Q.buildQuoteBody({ contact_name: 'Test Buyer', contact_email: 'nope' }, res.items, {});
  check('invalid email rejected', bad.ok === false && /valid/.test(bad.errors[0]), bad.errors);
  const noName = Q.buildQuoteBody({ contact_email: 'buyer@example.com' }, res.items, {});
  check('missing name rejected', noName.ok === false && /name/.test(noName.errors[0]), noName.errors);
  const short = Q.buildQuoteBody({ contact_name: 'T', contact_email: 'buyer@example.com' }, res.items, {});
  check('too-short name rejected', short.ok === false, short.errors);
  const noEmail = Q.buildQuoteBody({ contact_name: 'Test Buyer' }, res.items, {});
  check('missing email rejected', noEmail.ok === false && /required/.test(noEmail.errors[0]), noEmail.errors);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
