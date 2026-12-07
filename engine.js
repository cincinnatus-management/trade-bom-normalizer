/* Trade BOM Normalizer - pure client-side engine (no network, no dependencies).
 * Works on CSV/TSV/clipboard text in the browser (window.TradeBOM) or in Node (tests/run.mjs). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TradeBOM = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var UNIT_DEFS = {
    EA: { unit: 'EA', factor: 1, kind: 'count' },
    EACH: { unit: 'EA', factor: 1, kind: 'count' },
    PCS: { unit: 'EA', factor: 1, kind: 'count' },
    PC: { unit: 'EA', factor: 1, kind: 'count' },
    NO: { unit: 'EA', factor: 1, kind: 'count' },
    UNIT: { unit: 'EA', factor: 1, kind: 'count' },
    UNITS: { unit: 'EA', factor: 1, kind: 'count' },
    DZ: { unit: 'EA', factor: 12, kind: 'count' },
    DOZ: { unit: 'EA', factor: 12, kind: 'count' },
    DOZEN: { unit: 'EA', factor: 12, kind: 'count' },
    C: { unit: 'EA', factor: 100, kind: 'count' },
    CT: { unit: 'EA', factor: 100, kind: 'count' },
    HUNDRED: { unit: 'EA', factor: 100, kind: 'count' },
    CENTS: { unit: 'EA', factor: 100, kind: 'count' },
    M: { unit: 'EA', factor: 1000, kind: 'count' },
    ML: { unit: 'EA', factor: 1000, kind: 'count' },
    THOUSAND: { unit: 'EA', factor: 1000, kind: 'count' },
    K: { unit: 'EA', factor: 1000, kind: 'count' },

    FT: { unit: 'FT', factor: 1, kind: 'length' },
    LF: { unit: 'FT', factor: 1, kind: 'length' },
    LFT: { unit: 'FT', factor: 1, kind: 'length' },
    BF: { unit: 'FT', factor: 1, kind: 'length' },
    FEET: { unit: 'FT', factor: 1, kind: 'length' },
    FOOT: { unit: 'FT', factor: 1, kind: 'length' },
    "'": { unit: 'FT', factor: 1, kind: 'length' },
    IN: { unit: 'FT', factor: 1 / 12, kind: 'length' },
    INCH: { unit: 'FT', factor: 1 / 12, kind: 'length' },
    INCHES: { unit: 'FT', factor: 1 / 12, kind: 'length' },
    '"': { unit: 'FT', factor: 1 / 12, kind: 'length' },
    YD: { unit: 'FT', factor: 3, kind: 'length' },
    YDS: { unit: 'FT', factor: 3, kind: 'length' },
    YARD: { unit: 'FT', factor: 3, kind: 'length' },
    YARDS: { unit: 'FT', factor: 3, kind: 'length' },
    METER: { unit: 'FT', factor: 3.28084, kind: 'length' },
    METERS: { unit: 'FT', factor: 3.28084, kind: 'length' },
    METRE: { unit: 'FT', factor: 3.28084, kind: 'length' },
    METRES: { unit: 'FT', factor: 3.28084, kind: 'length' },
    CFT: { unit: 'FT', factor: 100, kind: 'length' },
    CLF: { unit: 'FT', factor: 100, kind: 'length' },
    MFT: { unit: 'FT', factor: 1000, kind: 'length' },
    MLF: { unit: 'FT', factor: 1000, kind: 'length' },

    SQFT: { unit: 'SQFT', factor: 1, kind: 'area' },
    SF: { unit: 'SQFT', factor: 1, kind: 'area' },
    SQF: { unit: 'SQFT', factor: 1, kind: 'area' },
    SY: { unit: 'SQFT', factor: 9, kind: 'area' },
    SQYD: { unit: 'SQFT', factor: 9, kind: 'area' },

    BOX: { unit: 'BX', factor: 1, kind: 'pack' },
    BX: { unit: 'BX', factor: 1, kind: 'pack' },
    BOXES: { unit: 'BX', factor: 1, kind: 'pack' },
    RL: { unit: 'RL', factor: 1, kind: 'pack' },
    ROLL: { unit: 'RL', factor: 1, kind: 'pack' },
    ROLLS: { unit: 'RL', factor: 1, kind: 'pack' },
    REEL: { unit: 'RL', factor: 1, kind: 'pack' },
    REELS: { unit: 'RL', factor: 1, kind: 'pack' },
    SPOOL: { unit: 'RL', factor: 1, kind: 'pack' },
    SPL: { unit: 'RL', factor: 1, kind: 'pack' },
    CTN: { unit: 'CTN', factor: 1, kind: 'pack' },
    CARTON: { unit: 'CTN', factor: 1, kind: 'pack' },
    CASE: { unit: 'CTN', factor: 1, kind: 'pack' },
    CS: { unit: 'CTN', factor: 1, kind: 'pack' },
    KIT: { unit: 'KIT', factor: 1, kind: 'pack' },
    KITS: { unit: 'KIT', factor: 1, kind: 'pack' },
    SET: { unit: 'SET', factor: 1, kind: 'pack' },
    SETS: { unit: 'SET', factor: 1, kind: 'pack' },
    BAG: { unit: 'BG', factor: 1, kind: 'pack' },
    BG: { unit: 'BG', factor: 1, kind: 'pack' },
    BAGS: { unit: 'BG', factor: 1, kind: 'pack' },
    STK: { unit: 'STK', factor: 1, kind: 'pack' },
    STICK: { unit: 'STK', factor: 1, kind: 'pack' },
    STICKS: { unit: 'STK', factor: 1, kind: 'pack' },
    SHT: { unit: 'SHT', factor: 1, kind: 'pack' },
    SHEET: { unit: 'SHT', factor: 1, kind: 'pack' },
    SHEETS: { unit: 'SHT', factor: 1, kind: 'pack' },
    PK: { unit: 'PK', factor: 1, kind: 'pack' },
    PKG: { unit: 'PK', factor: 1, kind: 'pack' },
    PACK: { unit: 'PK', factor: 1, kind: 'pack' }
  };

  var UNITS = {};
  Object.keys(UNIT_DEFS).forEach(function (k) { UNITS[k] = UNIT_DEFS[k].factor; });

  var FITTING_EXCLUDE = /\b(?:COUPLING|CONNECTOR|CONN|STRAP|CLAMP|ELBOW|BEND|LOCKNUT|BUSHING|NIPPLE|HANGER|TEE|WYE|COLLAR|DAMPER|REDUCER|CAP|DIFFUSER|GRILLE|REGISTER|JACK|KEYSTONE|FACEPLATE|PATCH\s*CORD|PATCH\s*CABLE|PIGTAIL|ADAPTER|COUPLER|CASSETTE|BOX|BODY)\b/i;
  var SMALL_GAUGE_WIRE = /(?:#\s*(?:14|12|10)\b|\b(?:14|12|10)\s*AWG\b|\b500\s*(?:FT|'|SPOOL|COIL)\b)/i;
  var EXPLICIT_250_COIL = /\b250\s*(?:FT|'|COIL|REEL)\b/i;

  var TRADES = {
    electrical: {
      label: 'Commercial Electrical',
      packs: [
        {
          key: 'emt10',
          desc: 'Conduit (EMT/IMC/Rigid/PVC) sold as 10 ft sticks',
          kind: 'length',
          match: /\b(?:EMT|IMC|RMC|RIGID|PVC)\b.*\bCONDUIT\b|\bEMT\b|\bRIGID\s+CONDUIT\b/i,
          exclude: FITTING_EXCLUDE,
          qty: 10,
          unit: 'FT',
          packUnit: 'stick',
          round: 'up'
        },
        {
          key: 'mc250',
          desc: 'MC/AC/NM-B cable sold as 250 ft coils',
          kind: 'length',
          match: /\bMC\b(?:\s+CABLE)?|\bAC\s+CABLE\b|\bNM-?B\b|\bROMEX\b/i,
          exclude: FITTING_EXCLUDE,
          qty: 250,
          unit: 'FT',
          packUnit: 'coil',
          round: 'up'
        },
        {
          key: 'wire500',
          desc: 'THHN/XHHW building wire sold as 500 ft coils/spools',
          kind: 'length',
          match: /\b(?:THHN|THWN|XHHW|TFFN)\b/i,
          exclude: FITTING_EXCLUDE,
          coilSize: 500,
          qty: 500,
          unit: 'FT',
          packUnit: 'coil',
          round: 'up'
        },
        {
          key: 'wire250',
          desc: 'THHN/XHHW wire sold as 250 ft coils',
          kind: 'length',
          match: /\b(?:THHN|THWN|XHHW|TFFN)\b/i,
          exclude: FITTING_EXCLUDE,
          coilSize: 250,
          qty: 250,
          unit: 'FT',
          packUnit: 'coil',
          round: 'up'
        }
      ],
      waste: { default: 5, length: 10, area: 10, pack: 0 }
    },
    low_voltage: {
      label: 'Low Voltage / Structured Cabling',
      packs: [
        {
          key: 'cat6_1000',
          desc: 'Cat6/Cat6A/Cat5e bulk cable sold as 1,000 ft pull boxes',
          kind: 'length',
          match: /\bCAT\s*6A?\b|\bCAT\s*5E\b/i,
          exclude: FITTING_EXCLUDE,
          qty: 1000,
          unit: 'FT',
          packUnit: 'box',
          round: 'up'
        },
        {
          key: 'fiber_1000',
          desc: 'Bulk fiber optic cable sold as 1,000 ft reels',
          kind: 'length',
          match: /\b(?:OM[34]|OS2|FIBER)\b.*\bCABLE\b|\bFIBER\s+OPTIC\b/i,
          exclude: FITTING_EXCLUDE,
          qty: 1000,
          unit: 'FT',
          packUnit: 'reel',
          round: 'up'
        },
        {
          key: 'lv_500',
          desc: 'Fire alarm / access / control cable sold as 500 ft reels',
          kind: 'length',
          match: /\b(?:FPLP|FPLR|CMP|CMR|RG6|RG59|SHIELDED|ACCESS\s+CONTROL|FIRE\s+ALARM|SPEAKER|THERMOSTAT)\b|\b(?:18|20|22)\/(?:2|4|6)\b/i,
          exclude: FITTING_EXCLUDE,
          qty: 500,
          unit: 'FT',
          packUnit: 'reel',
          round: 'up'
        }
      ],
      waste: { default: 5, length: 10, area: 10, pack: 0 }
    },
    hvac: {
      label: 'HVAC / Sheet Metal',
      packs: [
        {
          key: 'flex25',
          desc: 'Insulated flex duct sold as 25 ft bags/boxes',
          kind: 'length',
          match: /\bFLEX(?:IBLE)?\s+DUCT\b/i,
          exclude: FITTING_EXCLUDE,
          qty: 25,
          unit: 'FT',
          packUnit: 'bag',
          round: 'up'
        },
        {
          key: 'lineset50',
          desc: 'ACR copper refrigerant line set sold as 50 ft coils',
          kind: 'length',
          match: /\bLINE\s*SET\b|\bACR\s+COPPER\b|\bREFRIGERANT\s+(?:COPPER|TUBING|LINE)\b/i,
          exclude: FITTING_EXCLUDE,
          qty: 50,
          unit: 'FT',
          packUnit: 'coil',
          round: 'up'
        },
        {
          key: 'duct10',
          desc: 'Spiral / round metal duct sold as 10 ft joints',
          kind: 'length',
          match: /\b(?:SPIRAL|ROUND|SNAP-?LOCK|GALVANIZED)\s+(?:DUCT|PIPE)\b/i,
          exclude: FITTING_EXCLUDE,
          qty: 10,
          unit: 'FT',
          packUnit: 'joint',
          round: 'up'
        },
        {
          key: 'sheet_per',
          desc: 'Sheet metal / duct board rounded up to whole sheets',
          kind: 'count',
          match: /\bDUCT\s*BOARD\b|\bSHEET\s*METAL\b|\bGALV(?:ANIZED)?\s+SHEET\b/i,
          qty: 1,
          unit: 'EA',
          packUnit: 'sheet',
          round: 'up'
        }
      ],
      waste: { default: 5, length: 10, area: 10, pack: 0 }
    }
  };

  function stripBom(text) {
    var s = String(text || '');
    return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
  }

  function countUnquoted(line, ch) {
    var q = false, n = 0;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') q = !q;
      else if (!q && c === ch) n++;
    }
    return n;
  }

  function detectDelimiter(text) {
    var lines = stripBom(text).split(/\r?\n/);
    var first = '';
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].trim()) { first = lines[i]; break; }
    }
    var candidates = ['\t', ',', ';', '|'];
    var best = ',', bestCount = countUnquoted(first, ',');
    for (var j = 0; j < candidates.length; j++) {
      var cnt = countUnquoted(first, candidates[j]);
      if (cnt > bestCount) { best = candidates[j]; bestCount = cnt; }
    }
    return best;
  }

  function parseDelimited(text, delimiter) {
    var src = stripBom(text);
    var d = delimiter || detectDelimiter(src);
    var rows = [], row = [], field = '', q = false;
    for (var i = 0; i < src.length; i++) {
      var c = src[i];
      if (q) {
        if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"' && field === '') q = true;
      else if (c === d) { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (f) { return String(f).trim() !== ''; }); });
  }

  var HEADER_ALIASES = {
    description: ['item description', 'material description', 'description', 'desc', 'material', 'product', 'part name', 'name', 'detail', 'spec'],
    part_number: ['mfr part no', 'mfr part number', 'manufacturer part no', 'manufacturer part number', 'mfr part', 'manufacturer part', 'part number', 'part no', 'catalog no', 'catalog number', 'cat no', 'mpn', 'sku', 'pn', 'model no', 'model number', 'stock no', 'item code', 'part', 'item no', 'item', 'cid', 'cin'],
    quantity: ['order qty', 'total qty', 'takeoff qty', 'quantity', 'qty', 'quant', 'amount', 'count'],
    unit: ['uom', 'u of m', 'unit of measure', 'unit', 'measure', 'um'],
    manufacturer: ['manufacturer', 'mfr', 'brand', 'vendor', 'make'],
    sheet: ['sheet', 'sheet no', 'sheet number', 'drawing', 'drawing no', 'drawing number', 'dwg', 'dwg no', 'plan', 'page'],
    location: ['location', 'room', 'area', 'zone', 'floor', 'closet', 'idf', 'panel', 'system', 'building', 'room zone', 'room area'],
    line_item: ['line', 'line no', 'line item', 'item no', 'item', 'ref', 'tag', 'id'],
    note: ['notes', 'note', 'comment', 'comments', 'remarks', 'remark']
  };

  function normalizeHeader(h) {
    return String(h || '').toLowerCase().replace(/[._\-#*/]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function mapHeaders(headerRow) {
    var used = {}, map = {};
    var normalized = headerRow.map(normalizeHeader);
    Object.keys(HEADER_ALIASES).forEach(function (role) {
      var aliases = HEADER_ALIASES[role];
      for (var a = 0; a < aliases.length; a++) {
        var found = false;
        for (var i = 0; i < normalized.length; i++) {
          if (used[i]) continue;
          if (normalized[i] === aliases[a]) {
            map[role] = i;
            used[i] = true;
            found = true;
            break;
          }
        }
        if (found) break;
      }
    });
    // A bare "Item" column is ambiguous: it is in the part_number alias list and
    // the line_item list, but on a minimal takeoff (Item,Qty,UOM) it holds the
    // description. If nothing else is the description, treat it as the
    // description instead; "Item #"/"Item No" still map to the line item.
    if (map.description === undefined) {
      for (var d = 0; d < normalized.length; d++) {
        if (used[d] && normalized[d] === 'item' && (map.part_number === d || map.line_item === d)) {
          if (map.part_number === d) { delete map.part_number; }
          else if (map.line_item === d) { delete map.line_item; }
          map.description = d;
          break;
        }
      }
    }
    return map;
  }

  function parseQtyToken(token) {
    var s = String(token || '').trim().replace(/,/g, '');
    if (!s) return { qty: NaN, unit: '' };
    var fracOnly = s.match(/^(-?\d+)\s*\/\s*(\d+)\s*([A-Za-z'"\u201d\u2019]*)$/);
    if (fracOnly) {
      var num = parseInt(fracOnly[1], 10), den = parseInt(fracOnly[2], 10);
      var u0 = (fracOnly[3] || '').toUpperCase().replace(/\u201d/g, '"').replace(/\u2019/g, "'");
      return { qty: den ? num / den : NaN, unit: u0 };
    }
    var m = s.match(/^(-?\d*\.?\d+)(?:(?:\s*-\s*|\s+)(\d+)\s*\/\s*(\d+))?\s*([A-Za-z'"\u201d\u2019]*)$/);
    if (!m) return { qty: parseFloat(s), unit: '' };
    var qty = parseFloat(m[1]);
    if (m[2] && m[3]) {
      var d = parseInt(m[3], 10);
      var frac = d ? parseInt(m[2], 10) / d : 0;
      qty = (qty < 0 ? -1 : 1) * (Math.abs(qty) + frac);
    }
    var unit = (m[4] || '').toUpperCase().replace(/\u201d/g, '"').replace(/\u2019/g, "'");
    if (unit === 'DQUOTE') unit = '"';
    return { qty: qty, unit: unit };
  }

  function canonicalUnit(u) {
    var s = String(u || '').toUpperCase().replace(/\./g, '').trim();
    if (!s) return { unit: 'EA', raw: 'EA', factor: 1, kind: 'count', known: true };
    if (Object.prototype.hasOwnProperty.call(UNIT_DEFS, s)) {
      var def = UNIT_DEFS[s];
      return { unit: def.unit, raw: s, factor: def.factor, kind: def.kind, known: true };
    }
    return { unit: 'EA', raw: s, factor: 1, kind: 'count', known: false };
  }

  function roundTo(v, step) { return Math.ceil((v - 1e-9) / step) * step; }
  function round6(v) { return Math.round(v * 1e6) / 1e6; }

  function normalizePartNumber(s) {
    return String(s || '')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .toUpperCase();
  }

  function matchPackRule(trade, rawDesc, kind, opts) {
    var wireCoil = opts && opts.wireCoil !== undefined ? opts.wireCoil : 'auto';
    for (var p = 0; p < trade.packs.length; p++) {
      var rule = trade.packs[p];
      if (rule.kind && rule.kind !== kind) continue;
      if (!rule.match.test(rawDesc)) continue;
      if (rule.exclude && rule.exclude.test(rawDesc)) continue;
      if (rule.coilSize) {
        if (wireCoil === 250 || wireCoil === '250') {
          if (rule.coilSize !== 250) continue;
        } else if (wireCoil === 500 || wireCoil === '500') {
          if (rule.coilSize !== 500) continue;
        } else {
          var prefer500 = SMALL_GAUGE_WIRE.test(rawDesc) && !EXPLICIT_250_COIL.test(rawDesc);
          if (prefer500 && rule.coilSize !== 500) continue;
          if (!prefer500 && rule.coilSize !== 250) continue;
        }
      }
      return rule;
    }
    return null;
  }

  function findPackByKey(trade, key) {
    if (!key) return null;
    for (var i = 0; i < trade.packs.length; i++) {
      if (trade.packs[i].key === key) return trade.packs[i];
    }
    return null;
  }

  function pushUnique(arr, val) {
    if (!val) return;
    if (arr.indexOf(val) < 0) arr.push(val);
  }

  function formatProvenanceEntry(p) {
    var where = [p.sheet, p.location].filter(Boolean).join('/');
    var tag = p.line_item ? p.line_item + '/r' + p.row : 'r' + p.row;
    var qtyStr = p.qty_raw + ' ' + p.unit_raw;
    return (where ? where + ' ' : '') + '(' + tag + ': ' + qtyStr + ')';
  }

  function aliasKey(pn, desc) {
    return normalizePartNumber(pn) + '|' + String(desc || '').trim().toUpperCase();
  }

  function applyAliases(items, aliases) {
    var dict = aliases || {};
    var hits = 0;
    items.forEach(function (it) {
      var kExact = aliasKey(it.part_number, it.description);
      var kPn = aliasKey(it.part_number, '');
      var rawPn = normalizePartNumber(it.part_number);
      var a = dict[kExact] || dict[kPn] || dict[rawPn] || '';
      it.vendor_sku = a;
      it.erp_part = a || it.part_number;
      if (a) hits++;
    });
    return hits;
  }

  function normalizeRows(rows, opts) {
    opts = opts || {};
    var tradeKey = opts.trade || 'electrical';
    var trade = TRADES[tradeKey] || TRADES.electrical;
    var headerRow = rows[0] || [];
    var map = opts.columnMap || mapHeaders(headerRow);
    var items = [], issues = [];
    var startIdx = 1;

    if (!opts.columnMap && rows.length > 0 && Object.keys(map).length === 0) {
      map = { description: 0, part_number: 1, quantity: 2, unit: 3, location: 4 };
      startIdx = 0;
      issues.push({ row: 1, level: 'info', msg: 'No header row detected; using positional columns (Description, Part #, Qty, Unit, Location)' });
    }

    var wasteCfg = trade.waste || { default: 0, length: 0, area: 0, pack: 0 };
    var wasteMult = typeof opts.wasteMultiplier === 'number' && !isNaN(opts.wasteMultiplier) ? opts.wasteMultiplier : 1;

    function cell(r, role) { return map[role] === undefined ? '' : (r[map[role]] !== undefined ? r[map[role]] : ''); }

    for (var i = startIdx; i < rows.length; i++) {
      var r = rows[i];
      var rawDesc = String(cell(r, 'description')).trim();
      var rawPn = String(cell(r, 'part_number')).trim();
      if (!rawDesc && !rawPn) continue;

      var qCell = cell(r, 'quantity');
      var qtok = parseQtyToken(qCell);
      var explicitUnit = String(cell(r, 'unit') || '').trim();
      // A recognised unit written in the quantity cell ("2-1/2 C") outranks a UOM cell
      // that is not a unit at all (a shifted column, a sheet name). Only a known UOM wins.
      var explicitCu = canonicalUnit(explicitUnit);
      var unit = (explicitUnit && explicitCu.known) ? explicitUnit : (qtok.unit || explicitUnit || 'EA');
      var qty = qtok.qty;
      if (isNaN(qty)) {
        issues.push({ row: i + 1, level: 'warn', msg: 'Unparsed quantity "' + qCell + '" treated as 0' });
        qty = 0;
      }
      var cu = canonicalUnit(unit);
      if (!cu.known) {
        issues.push({ row: i + 1, level: 'warn', msg: 'Unknown unit "' + unit + '" kept as EA' });
      }
      var baseQty = round6(qty * cu.factor);
      var kind = cu.kind;

      var baseWaste = kind === 'length' ? (wasteCfg.length || 0)
        : (kind === 'area' ? (wasteCfg.area || wasteCfg.default || 0)
          : (kind === 'pack' ? (wasteCfg.pack || 0) : (wasteCfg.default || 0)));
      var wastePct = typeof opts.wasteOverride === 'number'
        ? opts.wasteOverride
        : round6(baseWaste * wasteMult);
      var withWaste = round6(baseQty * (1 + wastePct / 100));

      var pack = matchPackRule(trade, rawDesc, kind, opts);
      var orderQty = withWaste;
      var orderUnit = cu.unit;
      var packCount = null;
      if (pack) {
        orderQty = roundTo(withWaste, pack.qty);
        orderUnit = pack.unit;
        packCount = Math.round(orderQty / pack.qty);
      }

      var sheetVal = String(cell(r, 'sheet')).trim();
      var locVal = String(cell(r, 'location')).trim();
      var lineVal = String(cell(r, 'line_item')).trim();
      var noteVal = String(cell(r, 'note')).trim();
      var mfrVal = String(cell(r, 'manufacturer')).trim();
      var normPn = normalizePartNumber(rawPn);
      var prov = {
        row: i + 1,
        line_item: lineVal,
        sheet: sheetVal,
        location: locVal,
        qty_raw: qty,
        unit_raw: unit,
        qty_base: baseQty
      };

      items.push({
        row: i + 1,
        line_item: lineVal,
        line_items: lineVal ? [lineVal] : [],
        description: rawDesc,
        part_number: normPn,
        vendor_sku: '',
        erp_part: normPn,
        manufacturer: mfrVal,
        sheet: sheetVal,
        sheets: sheetVal ? [sheetVal] : [],
        location: locVal,
        locations: locVal ? [locVal] : [],
        note: noteVal,
        notes: noteVal ? [noteVal] : [],
        provenance: [prov],
        provenance_summary: formatProvenanceEntry(prov),
        qty_raw: qty,
        unit_raw: unit,
        unit_base: cu.unit,
        qty_base: baseQty,
        kind: kind,
        waste_pct: wastePct,
        pack_rule: pack ? pack.key : '',
        pack_unit: pack ? pack.packUnit : '',
        pack_count: packCount,
        order_qty: orderQty,
        order_unit: orderUnit
      });
    }

    var merged = [], index = {};
    items.forEach(function (it) {
      var key = it.part_number
        ? ['PN', it.part_number, it.order_unit, it.pack_rule].join('|')
        : ['DESC', it.description.toLowerCase(), it.order_unit, it.pack_rule, it.manufacturer.toLowerCase()].join('|');
      if (index[key] === undefined) {
        index[key] = merged.length;
        var copy = {};
        Object.keys(it).forEach(function (k) { copy[k] = Array.isArray(it[k]) ? it[k].slice() : it[k]; });
        copy.rows = [it.row];
        copy.rows_str = String(it.row);
        merged.push(copy);
      } else {
        var t = merged[index[key]];
        t.rows.push(it.row);
        t.rows_str = t.rows.join(';');
        pushUnique(t.line_items, it.line_item);
        t.line_item = t.line_items.join('; ');
        pushUnique(t.sheets, it.sheet);
        t.sheet = t.sheets.join('; ');
        pushUnique(t.locations, it.location);
        t.location = t.locations.join('; ');
        pushUnique(t.notes, it.note);
        t.note = t.notes.join('; ');
        if (!t.manufacturer && it.manufacturer) t.manufacturer = it.manufacturer;
        t.provenance.push(it.provenance[0]);
        t.provenance_summary = t.provenance.map(formatProvenanceEntry).join('; ');
        t.qty_base = round6(t.qty_base + it.qty_base);
        var w = round6(t.qty_base * (1 + t.waste_pct / 100));
        var pk = findPackByKey(trade, t.pack_rule);
        if (pk) {
          t.order_qty = roundTo(w, pk.qty);
          t.pack_count = Math.round(t.order_qty / pk.qty);
        } else {
          t.order_qty = w;
        }
        var whereLabel = [it.sheet, it.location].filter(Boolean).join(' / ');
        issues.push({
          row: it.row,
          level: 'info',
          msg: 'Merged duplicate of row ' + t.row + (whereLabel ? ' (' + whereLabel + ')' : '')
        });
      }
    });

    var aliasHits = opts.aliases ? applyAliases(merged, opts.aliases) : 0;
    return {
      headers: headerRow,
      map: map,
      items: merged,
      issues: issues,
      trade: tradeKey,
      wireCoil: opts.wireCoil || 'auto',
      aliasHits: aliasHits
    };
  }

  // ---------- preview distributor configs (?config=<slug>) ----------
  // Pure helper (no DOM, no fetch): validates a preview config object and
  // registers its derived trade profile, ERP template and SKU alias dict so
  // app.js's ?config= loader can apply it. Returns {ok:false, errors:[...]}
  // instead of throwing so a bad config can never half-apply.
  function sanitizeSlug(s) {
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(s || '')) ? String(s) : '';
  }

  // Extract a valid config slug from a URL query string ('?config=graybar-style').
  // Pure string function so tests can cover it without a DOM. Fail-closed:
  // any value that is not a full valid slug yields ''.
  function parseConfigQuery(search) {
    var m = /[?&]config=([^&]*)/i.exec(String(search || ''));
    if (!m) return '';
    var v = m[1].toLowerCase();
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(v) ? v : '';
  }

  function compilePackRule(r) {
    if (!r || typeof r.match !== 'string' || !r.match) return 'pack rule "' + (r && r.key || '?') + '" needs a match regex';
    if (typeof r.qty !== 'number' || !(r.qty > 0)) return 'pack rule "' + (r && r.key || '?') + '" needs a positive qty';
    if (!r.unit) return 'pack rule "' + (r && r.key || '?') + '" needs a unit';
    var out = {
      key: String(r.key || 'cfg_rule'),
      desc: String(r.desc || ''),
      kind: r.kind ? String(r.kind) : undefined,
      match: new RegExp(r.match, r.flags || 'i'),
      qty: r.qty,
      unit: String(r.unit),
      packUnit: String(r.packUnit || 'pack'),
      round: 'up'
    };
    if (r.exclude) out.exclude = new RegExp(r.exclude, r.flags || 'i');
    if (r.coilSize) out.coilSize = r.coilSize;
    return out;
  }

  function mergePreviewConfig(cfg) {
    var errors = [];
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return { ok: false, errors: ['config is not an object'] };
    var slug = sanitizeSlug(cfg.slug);
    if (!slug) errors.push('slug missing or invalid (lowercase letters, digits, hyphens)');
    if (!cfg.display_name || !String(cfg.display_name).trim()) errors.push('display_name missing');
    var src = TRADES[cfg.trade];
    if (!src) errors.push('trade "' + cfg.trade + '" is not a known base trade');
    if (!Array.isArray(cfg.pack_rules) || cfg.pack_rules.length < 1) errors.push('pack_rules must be a non-empty array');
    if (!cfg.waste_profile || typeof cfg.waste_profile !== 'object') errors.push('waste_profile missing');
    if (!Array.isArray(cfg.sku_aliases) || cfg.sku_aliases.length < 1) errors.push('sku_aliases must be a non-empty array');
    var cols = cfg.erp_template && Array.isArray(cfg.erp_template.columns) ? cfg.erp_template.columns : null;
    if (!cols || cols.length < 1) errors.push('erp_template.columns must be a non-empty array');
    else cols.forEach(function (c) { if (!c || !c.label || !c.field) errors.push('erp_template column needs label and field'); });
    if (errors.length) return { ok: false, errors: errors };

    var tradeKey = 'cfg_' + slug;
    var templateKey = tradeKey;
    var derived = {
      label: String(cfg.display_name).trim(),
      packs: [],
      waste: {
        default: Number(cfg.waste_profile.default) || 0,
        length: Number(cfg.waste_profile.length) || 0,
        area: Number(cfg.waste_profile.area) || 0,
        pack: Number(cfg.waste_profile.pack) || 0
      }
    };
    var configPacks = [];
    cfg.pack_rules.forEach(function (r) {
      var compiled = compilePackRule(r);
      if (typeof compiled === 'string') { errors.push(compiled); return; }
      configPacks.push(compiled);
    });
    if (errors.length) return { ok: false, errors: errors };
    // Config rules are matched first so a profile overrides its base trade.
    derived.packs = configPacks.concat(src.packs);
    TRADES[tradeKey] = derived;
    ERP_TEMPLATES[templateKey] = {
      label: String(cfg.erp_template.label || derived.label + ' ERP export').trim(),
      cols: cols.map(function (c) { return [String(c.label), String(c.field)]; })
    };

    var aliases = {}, aliasRows = [];
    cfg.sku_aliases.forEach(function (a) {
      if (!a || !a.part_number || !a.sku) { errors.push('sku_aliases rows need part_number and sku'); return; }
      aliases[aliasKey(a.part_number, '')] = String(a.sku);
      aliasRows.push({ part_number: String(a.part_number), description: String(a.description || ''), sku: String(a.sku) });
    });
    if (errors.length) {
      delete TRADES[tradeKey];
      delete ERP_TEMPLATES[templateKey];
      return { ok: false, errors: errors };
    }
    return {
      ok: true,
      slug: slug,
      display_name: derived.label,
      description: String(cfg.description || '').trim(),
      trade: cfg.trade,
      tradeKey: tradeKey,
      templateKey: templateKey,
      template_label: ERP_TEMPLATES[templateKey].label,
      aliases: aliases,
      alias_rows: aliasRows,
      pack_rule_count: derived.packs.length,
      base_pack_count: src.packs.length,
      waste_profile: derived.waste
    };
  }

  function csvEscape(v) {
    var s = String(v === undefined || v === null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(items, issues) {
    var cols = [
      'Row(s)', 'Line Item(s)', 'Sheet(s)', 'Location(s)', 'Description',
      'Part Number', 'Vendor SKU', 'Manufacturer', 'Raw Qty', 'Raw Unit',
      'Base Qty', 'Base Unit', 'Waste %', 'Pack Rule', 'Packs',
      'Order Qty', 'Order Unit', 'Provenance', 'Note'
    ];
    var out = [cols.join(',')];
    items.forEach(function (it) {
      var packsStr = it.pack_count !== null && it.pack_count !== undefined
        ? it.pack_count + (it.pack_unit ? ' ' + it.pack_unit + (it.pack_count === 1 ? '' : 's') : '')
        : '';
      out.push([
        it.rows.join(';'),
        it.line_item || '',
        it.sheet || '',
        it.location || '',
        it.description,
        it.part_number,
        it.vendor_sku || '',
        it.manufacturer,
        it.qty_raw,
        it.unit_raw,
        round6(it.qty_base),
        it.unit_base,
        it.waste_pct,
        it.pack_rule,
        packsStr,
        it.order_qty,
        it.order_unit,
        it.provenance_summary || '',
        it.note
      ].map(csvEscape).join(','));
    });
    if (issues && issues.length) {
      out.push('', 'Issues');
      issues.forEach(function (s) { out.push(csvEscape('Row ' + s.row + ' [' + s.level + '] ' + s.msg)); });
    }
    return out.join('\n');
  }

  var ERP_TEMPLATES = {
    generic: {
      label: 'Generic RFQ CSV',
      cols: [
        ['Part Number', 'erp_part'],
        ['Quantity', 'order_qty'],
        ['UOM', 'order_unit'],
        ['Description', 'description'],
        ['Manufacturer', 'manufacturer'],
        ['Sheet', 'sheet'],
        ['Location', 'location'],
        ['Source Rows', 'rows_str']
      ]
    },
    eclipse: {
      label: 'Epicor Eclipse quote import',
      cols: [
        ['Part', 'erp_part'],
        ['Qty', 'order_qty'],
        ['UM', 'order_unit'],
        ['Description', 'description'],
        ['Mfr', 'manufacturer']
      ]
    },
    p21: {
      label: 'Epicor Prophet 21 quote import',
      cols: [
        ['PartNum', 'erp_part'],
        ['OrderQty', 'order_qty'],
        ['IUM', 'order_unit'],
        ['ShortChar01', 'description'],
        ['VendorName', 'manufacturer']
      ]
    },
    accubid: {
      label: 'Accubid material import',
      cols: [
        ['Item', 'description'],
        ['Qty', 'order_qty'],
        ['Unit', 'order_unit'],
        ['Part', 'erp_part'],
        ['Location', 'location']
      ]
    },
    conest: {
      label: 'ConEst intelligence import',
      cols: [
        ['Description', 'description'],
        ['Quantity', 'order_qty'],
        ['Unit', 'order_unit'],
        ['Item Code', 'erp_part']
      ]
    }
  };

  function toERP(items, templateKey, extraCols) {
    var tpl = ERP_TEMPLATES[templateKey] || ERP_TEMPLATES.generic;
    var cols = tpl.cols.slice();
    if (extraCols && extraCols.length) cols = extraCols.map(function (c) { return [c.label, c.field]; });
    var out = [cols.map(function (c) { return csvEscape(c[0]); }).join(',')];
    items.forEach(function (it) {
      out.push(cols.map(function (c) {
        var val = it[c[1]];
        if (val === undefined && c[1] === 'erp_part') val = it.vendor_sku || it.part_number;
        return csvEscape(val !== undefined ? val : '');
      }).join(','));
    });
    return out.join('\n');
  }

  return {
    UNITS: UNITS, UNIT_DEFS: UNIT_DEFS, TRADES: TRADES, ERP_TEMPLATES: ERP_TEMPLATES, HEADER_ALIASES: HEADER_ALIASES,
    detectDelimiter: detectDelimiter, parseDelimited: parseDelimited, mapHeaders: mapHeaders,
    parseQtyToken: parseQtyToken, canonicalUnit: canonicalUnit, roundTo: roundTo, aliasKey: aliasKey,
    applyAliases: applyAliases, normalizePartNumber: normalizePartNumber,
    sanitizeSlug: sanitizeSlug, parseConfigQuery: parseConfigQuery, mergePreviewConfig: mergePreviewConfig,
    normalizeRows: normalizeRows, toCSV: toCSV, toERP: toERP
  };
});
