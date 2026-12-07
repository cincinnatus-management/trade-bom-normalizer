// Quote-desk handoff tests for the Trade BOM Normalizer.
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

console.log('desk directory');
{
  const desks = Q.listDesks();
  check('three desks listed', desks.length === 3, desks.map(d => d.id));
  check('each desk has name, https url, email and a verified date', desks.every(d => d.name && /^https:\/\/.+/.test(d.url) && /.+@.+\..+/.test(d.email) && /^\d{4}-\d{2}-\d{2}$/.test(d.verified)), desks);
  check('unknown desk id resolves to null', Q.getDesk('nope') === null);
  check('default desk is real', !!Q.getDesk(Q.DEFAULT_DESK) && Q.getDesk(Q.DEFAULT_DESK).id === Q.DEFAULT_DESK);
}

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
  check('location carried per line as a string', q.lines.every(l => typeof l.location === 'string'), q.lines.map(l => l.location));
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

console.log('toCSV');
{
  const res = run('Item,Qty,UOM,Room\nBOLT,5,EA,PANEL A\nWASHER "BIG",2,EA,\n');
  const q = Q.buildQuoteLines(res.items);
  const csv = Q.toCSV(q.lines);
  const rows = csv.split('\r\n').filter(Boolean);
  check('header row then one row per line, CRLF terminated', rows.length === 3 && csv.endsWith('\r\n'), rows);
  check('header names', rows[0] === '"Line","Quantity","Unit","Manufacturer","Part Number","Description","Location","Notes"', rows[0]);
  check('a comma inside a field cannot shift columns', Q.toCSV([{ line_number: '1', quantity: 1, unit: 'each', manufacturer: 'A, Inc', part_number: 'X', description: 'BOX', location: '', notes: '' }]).split('\r\n')[1].split('","').length === 8);
  check('embedded quote doubled (RFC 4180)', rows[2].includes('"WASHER ""BIG"""'), rows[2]);
  check('each data row has 8 fields when parsed', rows[1].match(/"(?:[^"]|"")*"/g).length === 8, rows[1]);
}

console.log('toEmailBody / subject');
{
  const res = run('Item,Qty,UOM\nWIDGET,5,EA\n');
  const q = Q.buildQuoteLines(res.items);
  const c = { contact_name: 'Test Buyer', contact_email: 'buyer@example.com', company: 'Acme Contractors' };
  const body = Q.toEmailBody(c, q.lines, { need_by: '2026-12-20', ship_to: '123 Main St', notes: 'Call before delivery' });
  check('states the line count', /attached material takeoff \(1 line\)\./.test(body), body);
  check('singular for one line', !/1 lines/.test(body));
  check('need_by, ship_to and notes included', body.includes('Needed by: 2026-12-20') && body.includes('Ship to: 123 Main St') && body.includes('Notes: Call before delivery'));
  check('tab-separated line block with header (engine adds 5% waste: 5 -> 5.25; row 2 = first data row)', /^Line\tQty\tUnit\tMfr\tPart #\tDescription$/m.test(body) && /\n2\t5\.25\teach\t\t\tWIDGET\n/.test(body), body);
  check('reply-to names the sender', body.includes('Reply to Test Buyer at Acme Contractors <buyer@example.com>.'), body);
  check('provenance names the tool', /normalised with Trade BOM Normalizer/.test(body));
  const bare = Q.toEmailBody({ contact_name: 'Test Buyer', contact_email: 'buyer@example.com' }, q.lines, {});
  check('no company -> reply line omits it', bare.includes('Reply to Test Buyer <buyer@example.com>.'), bare);
  check('no extras -> no empty fields', !bare.includes('Needed by') && !bare.includes('Ship to') && !bare.includes('Notes:'), bare);
  const h = Q.buildHandoff(CONTACT, res.items, {});
  check('subject = RFQ + count + company', h.subject === 'RFQ: 1-line material takeoff from Acme Contractors', h.subject);
  const h2 = Q.buildHandoff({ contact_name: 'Test Buyer', contact_email: 'buyer@example.com' }, res.items, {});
  check('subject falls back to contact name without a company', h2.subject === 'RFQ: 1-line material takeoff from Test Buyer', h2.subject);
  const h9 = Q.buildHandoff(CONTACT, run(SAMPLE).items, {});
  check('subject pluralises', /^RFQ: \d+-line material takeoff/.test(h9.subject) && !/1-line\b.*\b1 lines/.test(h9.subject), h9.subject);
}

console.log('buildHandoff');
{
  const res = run('Item,Qty,UOM\nWIDGET,5,EA\n');
  const out = Q.buildHandoff(CONTACT, res.items, { desk: 'westmark' });
  check('ok', out.ok === true, out.errors);
  check('desk resolved by id', out.desk && out.desk.id === 'westmark' && out.desk.email === 'westmarksupplyco@outlook.com', out.desk);
  check('csv present and matches toCSV(lines)', out.csv === Q.toCSV(out.lines));
  check('mailto = RFC 6068 to the desk with encoded subject and body', out.mailto === 'mailto:' + out.desk.email + '?subject=' + encodeURIComponent(out.subject) + '&body=' + encodeURIComponent(out.body), out.mailto);
  check('mailto decodes back to subject and body', decodeURIComponent(out.mailto.split('?subject=')[1].split('&body=')[0]) === out.subject && decodeURIComponent(out.mailto.split('&body=')[1]) === out.body);
  check('default desk when none given', Q.buildHandoff(CONTACT, res.items, {}).desk.id === Q.DEFAULT_DESK);
  check('unknown desk id falls back to default, never throws', Q.buildHandoff(CONTACT, res.items, { desk: 'nope' }).desk.id === Q.DEFAULT_DESK);
  check('tool name can be overridden (white-label builds)', /normalised with Metro Electric/.test(Q.buildHandoff(CONTACT, res.items, { tool: 'Metro Electric' }).body));
}
{
  const res = run('Item,Qty,UOM\nWIDGET,5,EA\n');
  const bad = Q.buildHandoff({ contact_name: 'Test Buyer', contact_email: 'nope' }, res.items, {});
  check('invalid email rejected', bad.ok === false && /valid/.test(bad.errors[0]), bad.errors);
  const noName = Q.buildHandoff({ contact_email: 'buyer@example.com' }, res.items, {});
  check('missing name rejected', noName.ok === false && /name/.test(noName.errors[0]), noName.errors);
  const short = Q.buildHandoff({ contact_name: 'T', contact_email: 'buyer@example.com' }, res.items, {});
  check('too-short name rejected', short.ok === false, short.errors);
  const noEmail = Q.buildHandoff({ contact_name: 'Test Buyer' }, res.items, {});
  check('missing email rejected', noEmail.ok === false && /required/.test(noEmail.errors[0]), noEmail.errors);
  check('empty takeoff rejected before contact validation', Q.buildHandoff({}, [], {}).ok === false);
}

console.log('mailto stays within what mail clients accept');
{
  // mailto: URLs are percent-encoded. Desktop Outlook truncates the body near
  // 2,000 characters, so a full list cannot travel in the link for big takeoffs.
  // The guard is on the ENCODED BODY LENGTH, not the line count: a few lines
  // with long descriptions overflow just as surely as many short ones.
  const mk = (n, descLen) => Array.from({ length: n }, (_, i) => ({ order_qty: 12.5, order_unit: i % 3 === 0 ? 'ft' : 'each', description: ('3/4" EMT CONDUIT ' + i).padEnd(descLen || 0, 'X').slice(0, Math.max(18, descLen || 18)), part_number: 'EMT-075-' + i, manufacturer: 'SOUTHWIRE', rows: [i + 1], location: '2ND FLOOR' }));
  const listed = h => h.body.split('\n').filter(l => /^\d+\t/.test(l)).length;
  const encBody = h => encodeURIComponent(h.body).length;
  const small = Q.buildHandoff(CONTACT, mk(10), {});
  check('a 10-line takeoff: the email lists every line', small.ok && small.bodyListsLines === true && listed(small) === 10, [small.bodyListsLines, listed(small)]);
  const over = Q.buildHandoff(CONTACT, mk(60), {});
  check('a 60-line takeoff: switches to a summary cover note', over.ok && over.bodyListsLines === false && listed(over) === 0, [over.bodyListsLines, listed(over)]);
  check('cover note points the desk to the CSV', /full detail in the attached CSV/.test(over.body), over.body);
  // The case a line-count guard would miss: only 12 lines, but 200-char descriptions.
  const wide = Q.buildHandoff(CONTACT, mk(12, 200), {});
  check('12 lines with 200-char descriptions: too long to list, so it summarises', wide.ok && wide.bodyListsLines === false && listed(wide) === 0, [wide.bodyListsLines, encBody(wide)]);
  // The budget is honoured for every size from 1 to 500 lines, short and long fields.
  let worst = 0, worstAt = null;
  for (const n of [1, 5, 10, 20, 30, 50, 100, 200, 500]) {
    for (const d of [18, 200]) {
      const h = Q.buildHandoff(CONTACT, mk(n, d), { notes: 'n'.repeat(500), ship_to: 's'.repeat(300), need_by: 'd'.repeat(40) });
      if (!h.ok) { check('buildHandoff ok at n=' + n + ' d=' + d, false, h.errors); continue; }
      if (encBody(h) > worst) { worst = encBody(h); worstAt = [n, d, h.bodyListsLines]; }
    }
  }
  check('encoded body never exceeds the ' + Q.BODY_ENCODED_LIMIT + '-char budget (1..500 lines, short and long fields, max-length notes)', worst <= Q.BODY_ENCODED_LIMIT, { worst, worstAt });
  // encodedLength must agree with the REAL encoder on non-ASCII, because a
  // 2-byte character encodes to 6 chars (%C3%A9), not 3. Fuzzed against
  // encodeURIComponent on 11,780 strings; this pins the trade-BOM cases:
  // 3/4" written as a fraction, accented names, degree/number signs, emoji.
  for (const s of ['¾″ EMT', 'Müller Électricité', '№ 5 Ø 20°C ²', 'cañon — "quote" + 100%', 'wire 😀 ok', 'A-Za-z0-9-_.!~*\'()', ' ;,/?:@&=+$#']) {
    check('encodedLength matches encodeURIComponent for ' + JSON.stringify(s), Q.encodedLength(s) === encodeURIComponent(s).length, [Q.encodedLength(s), encodeURIComponent(s).length]);
  }
  // And end to end: a takeoff of accented, 200-char descriptions must still be
  // held to the budget by the real encoder, not by our estimate of it.
  const accented = Array.from({ length: 30 }, (_, i) => ({ order_qty: 2, order_unit: 'ea', description: ('¾″ émeraude Ø '.repeat(20)).slice(0, 200), part_number: 'Ünïcødé-' + i, manufacturer: 'Müller', rows: [i + 1], location: 'Salle №' + i }));
  const acc = Q.buildHandoff({ contact_name: 'Zoë Nuñez', contact_email: 'zoe@example.com', company: 'Électricité Müller' }, accented, { notes: 'Livrés avant Noël'.repeat(20).slice(0, 500) });
  check('non-ASCII takeoff: the REAL encoded body stays within the budget', acc.ok && encodeURIComponent(acc.body).length <= Q.BODY_ENCODED_LIMIT, [encodeURIComponent(acc.body).length, Q.BODY_ENCODED_LIMIT, acc.bodyListsLines]);
  const huge = Q.buildHandoff(CONTACT, mk(500), {});
  check('the CSV still carries all 500 lines', huge.csv.split('\r\n').filter(Boolean).length === 501);
  const units = huge.body.split('\n').filter(l => /^  [\d.]+ /.test(l));
  check('summary totals both units', units.length === 2, units);
  check('summary sums are correct (167 ft lines x 12.5 = 2087.5; 333 each x 12.5 = 4162.5)', units.some(l => /^  2087\.5 ft$/.test(l)) && units.some(l => /^  4162\.5 each$/.test(l)), units);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
