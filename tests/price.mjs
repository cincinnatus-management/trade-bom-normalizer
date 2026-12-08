// Tests for the Price File Cleaner engine.
// Run: node tests/price.mjs   (exit code 0 = all pass)
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const P = require(join(here, '..', 'price', 'price-engine.js'));

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail !== undefined ? '  -> ' + JSON.stringify(detail) : '')); }
}
function run(csv, rules) { return P.clean(csv, rules || {}); }
function col(r, name) { return r.header.indexOf(name); }

// Every row has 9 fields. Any cell containing a comma is quoted.
const SAMPLE = [
  'Part Number,Description,UOM,List Price,Cost,Price UOM,Price Break Qty,Vendor Code,Effective Date',
  ' "E-2401-THHN" ,"THHN 12 AWG Black 500FT Roll",RL, $182.40 , 823.04 ,RL,1,ACME,2026-12-01',
  'e-2402-thhn,"THHN 12 AWG Red 500FT Roll",FT.,1234.56,823.04,RL,5,ACME,2026-12-01',
  'EMT-100,"EMT Conduit 1in x 10FT",RL,"1,234.56",52.60,RL,1,ACME,2026-12-01',
  'BOX-4S,"4 Square Box 2-1/8 Deep",EACH,4.25,2.83,EACH,10,ACME,2026-12-01',
  'BOX-4S,"4 Square Box 2-1/8 Deep",EACH,4.25,2.83,EACH,10,ACME,2026-12-01',
  'SW-1,"Single Pole Switch",N/A,N/A,-,EACH,1,ACME,2026-12-01',
  '0012345,"Panel 225A",EACH,(45.00),22.50,EACH,1,ACME,2026-12-01'
].join('\n');

console.log('parseDelimited / detectDelimiter');
check('comma detected', P.detectDelimiter('a,b\nc,d') === ',');
check('tab detected', P.detectDelimiter('a\tb\nc\td') === '\t');
const pq = P.parseDelimited('A,B\r\n1,"x, y"\n\n');
check('quoted comma kept, blank row dropped', pq.length === 2 && pq[1][1] === 'x, y');
check('sample parses to 9 fields per row', P.parseDelimited(SAMPLE).every(r => r.length === 9), P.parseDelimited(SAMPLE).map(r => r.length));

console.log('parseNumber (strict, never guessed)');
check('plain', P.parseNumber('12.5', '.').value === 12.5);
check('US thousands', P.parseNumber('1,234.56', '.').value === 1234.56);
check('EU thousands', P.parseNumber('1.234,56', ',').value === 1234.56);
check('currency stripped', P.parseNumber('$ 182.40', '.').value === 182.4);
check('code suffix stripped', P.parseNumber('182.40 USD', '.').value === 182.4);
check('parentheses negative', P.parseNumber('(45.00)', '.').value === -45);
check('"N/A" rejected', P.parseNumber('N/A', '.').ok === false);
check('"-" rejected', P.parseNumber('-', '.').ok === false);
check('"12-34" rejected', P.parseNumber('12-34', '.').ok === false);
check('"1,23.4" rejected', P.parseNumber('1,23.4', '.').ok === false);
check('blank rejected', P.parseNumber('  ', '.').reason === 'blank');

console.log('detectDecimalMark (only discriminating cells vote)');
check('EU file -> comma', P.detectDecimalMark(['1.234,56', '12,50', '980']) === ',');
check('US file -> point', P.detectDecimalMark(['1,234.56', '12.50', '980']) === '.');
check('no evidence -> point', P.detectDecimalMark(['980', '1200', '']) === '.');

console.log('header matching');
check('"List  Price" matches "list_price"', P.findColumn(['List  Price', 'Part_Number'], 'list_price') === 0);
check('"Part_Number" matches "part number"', P.findColumn(['Part_Number'], 'part number') === 0);
check('missing column -> -1', P.findColumn(['A'], 'B') === -1);

console.log('clean: price survives, nothing dropped');
const RULES = {
  vendor: 'ACME',
  numericColumns: ['List Price', 'Cost', 'Price Break Qty'],
  integerColumns: ['Price Break Qty'],
  requiredColumns: ['Part Number', 'List Price', 'UOM'],
  upperColumns: ['Part Number', 'UOM'],
  valueMaps: { UOM: { 'FT.': 'FT' } },
  padColumns: { 'Part Number': { width: 10, char: '0' } },
  maxLengths: { Description: 40 },
  extraColumns: { 'Vendor Code': 'ACME', Currency: 'USD' }
};
const r1 = run(SAMPLE, RULES);
const priceCol = col(r1, 'List Price'), costCol = col(r1, 'Cost'), pnCol = col(r1, 'Part Number');
check('7 rows kept', r1.summary.rows === 7, r1.summary.rows);
check('9 original columns + Currency appended', r1.header.length === 10 && r1.header[9] === 'Currency', r1.header);
check('row 2 price " $182.40 " -> 182.40', r1.rows[0][priceCol] === '182.40', r1.rows[0][priceCol]);
check('row 2 cost " 823.04 " -> 823.04', r1.rows[0][costCol] === '823.04', r1.rows[0][costCol]);
check('quoted "1,234.56" -> 1234.56', r1.rows[2][priceCol] === '1234.56', r1.rows[2][priceCol]);
check('part numbers upper-cased', r1.rows[1][pnCol] === 'E-2402-THHN', r1.rows[1][pnCol]);
check('6-char part number padded to 10', r1.rows[3][pnCol] === '0000BOX-4S', r1.rows[3][pnCol]);
check('7-char part number padded to 10', r1.rows[6][pnCol] === '0000012345', r1.rows[6][pnCol]);
check('UOM value map FT. -> FT', r1.rows[1][2] === 'FT', r1.rows[1][2]);
check('Currency column filled on every row', r1.rows.every(row => row[9] === 'USD'));
check('Vendor Code the vendor sent is left alone', r1.rows.every(row => row[7] === 'ACME'));
check('parenthesised price becomes -45.00', r1.rows[6][priceCol] === '-45.00', r1.rows[6][priceCol]);

console.log('clean: nothing is guessed or silently cut');
// SW-1 is the 6th data row, which is file line 7. A placeholder in a required numeric
// column is reported twice on purpose: it is not a number AND a required field is unfilled.
const sw = r1.open.filter(o => o.row === 7 && o.column === 'List Price').map(o => o.rule);
check('N/A price is an open item (number + required), left as sent', sw.indexOf('number') >= 0 && sw.indexOf('required') >= 0 && r1.rows[5][priceCol] === 'N/A', sw);
check('"-" cost is an open item, left as sent', r1.open.some(o => o.row === 7 && o.column === 'Cost' && o.rule === 'number') && r1.rows[5][costCol] === '-');
const long = run('Part,Desc\nA,"' + 'x'.repeat(60) + '"', { maxLengths: { Desc: 10 } });
check('over-length reported with detail', long.open.length === 1 && long.open[0].rule === 'max_length' && /Not truncated/.test(long.open[0].detail), long.open);
check('over-length value untouched', long.rows[0][1].length === 60);
const dup = r1.open.filter(o => o.rule === 'duplicate_row');
check('duplicate row reported, not removed', dup.length === 1 && dup[0].row === 6 && /Not removed/.test(dup[0].detail), dup);
const frac = run('Part,Qty\nA,2.5', { integerColumns: ['Qty'] });
check('fractional integer is open, not rounded', frac.open.length === 1 && frac.open[0].rule === 'integer' && frac.rows[0][1] === '2.5', frac.open);

console.log('clean: decimal mark');
const eu = run('Part,Price\nA,"1.234,56"\nB,"0,99"', { numericColumns: ['Price'] });
check('auto-detected comma mark parsed', eu.summary.decimalMark === ',' && eu.rows[0][1] === '1234,56' && eu.rows[1][1] === '0,99', eu.rows);
const euDot = run('Part,Price\nA,"1.234,56"', { numericColumns: ['Price'], decimalMark: '.' });
check('forced wrong mark -> open item, value untouched', euDot.open.length === 1 && euDot.rows[0][1] === '1.234,56', euDot);
check('integer 5 stays "5"', r1.rows[1][col(r1, 'Price Break Qty')] === '5');

console.log('every change is logged with old and new');
const lp = r1.changes.filter(c => c.row === 2 && c.column === 'List Price');
check('row 2 List Price: normalise + number, old values logged', lp.length === 2 && lp[0].rule === 'normalise' && lp[0].from === ' $182.40 ' && lp[0].to === '$182.40' && lp[1].rule === 'number' && lp[1].to === '182.40', lp);
check('a clean file logs zero changes', run('Part,Price\nA,1.00', { numericColumns: ['Price'] }).changes.length === 0);
check('change count matches summary', r1.changes.length === r1.summary.changes);

console.log('rule file validation');
check('valid rules -> []', P.validateRules({ numericColumns: ['Price'], padColumns: { Part: { width: 8 } } }).length === 0);
check('bad decimalMark rejected', P.validateRules({ decimalMark: ';' }).length === 1);
check('list key given object rejected', P.validateRules({ numericColumns: { a: 1 } }).length === 1);
check('pad width must be positive integer', P.validateRules({ padColumns: { Part: { width: 0 } } }).length === 1 && P.validateRules({ padColumns: { Part: { width: 'abc' } } }).length === 1);
check('unknown keys ignored, defaults kept', P.normalizeRules({ nope: 1 }).trimWhitespace === true);
check('rule naming a column the file lacks is harmless', run('Part,Price\nA,1', { numericColumns: ['Nope'], requiredColumns: ['Nope'] }).open.length === 0);

console.log('output');
const csv = P.toCleanCSV(r1);
check('clean CSV has header + 7 lines', csv.split('\n').length === 8);
check('clean CSV row has 10 fields', P.parseDelimited(csv)[1].length === 10);
const log = P.toChangeLog(r1, 'ACME');
check('log names vendor and counts', /^Vendor: ACME$/m.test(log) && /Changes applied: \d+/.test(log));
check('log has CHANGES APPLIED and OPEN ITEMS sections', /CHANGES APPLIED/.test(log) && /OPEN ITEMS - LEFT AS SENT/.test(log));
check('empty file returns an error', run('').error !== undefined && run('').summary.rows === 0);
check('short row padded to header width', run('A,B,C\n1').rows[0].length === 3);
check('cell with comma is quoted in CSV', P.toCleanCSV(run('A,B\n1,"x,y"')).split('\n')[1] === '1,"x,y"');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
