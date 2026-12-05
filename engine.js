/* Trade BOM Normalizer - pure client-side engine (no network, no dependencies).
 * Works on CSV/TSV text in the browser (window.TradeBOM) or in Node (tests/run.mjs). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TradeBOM = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var UNITS = {
    EA: 1, EACH: 1, PCS: 1, PC: 1, NO: 1,
    C: 100, CT: 100, HUNDRED: 100,
    M: 1000, ML: 1000, THOUSAND: 1000, K: 1000,
    FT: 1, LF: 1, BF: 1, FEET: 1, FOOT: 1,
    IN: 1 / 12, INCH: 1 / 12,
    YD: 3, METER: 3.28084,
    SQFT: 1, SF: 1, SY: 9,
    BOX: 1, BX: 1, CTN: 1, KIT: 1, RL: 1, ROLL: 1, SET: 1
  };
  var LENGTH_LIKE = { FT: 1, LF: 1, BF: 1, IN: 1, YD: 1, METER: 1 };
  var PACK_LIKE = { BOX: 1, BX: 1, CTN: 1, KIT: 1, RL: 1, ROLL: 1, SET: 1 };

  var TRADES = {
    electrical: {
      label: 'Commercial Electrical',
      packs: [
        { key: 'emt10', desc: 'EMT conduit sold as 10 ft sticks', match: /\bEMT\b/i, qty: 10, unit: 'FT', round: 'up' },
        { key: 'wire250', desc: 'THHN/XHHW wire sold as 250 ft coils', match: /\bTHHN\b|\bXHHW\b/i, qty: 250, unit: 'FT', round: 'up' },
        { key: 'mc250', desc: 'MC cable sold as 250 ft coils', match: /\bMC\b/i, qty: 250, unit: 'FT', round: 'up' }
      ],
      waste: { default: 5, length: 10 }
    },
    low_voltage: {
      label: 'Low Voltage / Structured Cabling',
      packs: [
        { key: 'cat6_1000', desc: 'Cat6/Cat5e cable sold as 1,000 ft boxes', match: /CAT\s*6|CAT\s*5E/i, qty: 1000, unit: 'FT', round: 'up' }
      ],
      waste: { default: 10, length: 0 }
    },
    hvac: {
      label: 'HVAC / Sheet Metal',
      packs: [
        { key: 'sheet_per', desc: 'Sheet/duct board sold per sheet', match: /duct\s*board|sheet\s*metal/i, qty: 1, unit: 'EA', round: 'up' }
      ],
      waste: { default: 10, length: 0 }
    }
  };

  function detectDelimiter(text) {
    var first = String(text || '').split(/\r?\n/)[0] || '';
    return (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
  }

  function parseDelimited(text, delimiter) {
    var d = delimiter || detectDelimiter(text);
    var rows = [], row = [], field = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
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
    description: ['description', 'desc', 'item description', 'material', 'product', 'name', 'part name', 'detail'],
    part_number: ['part number', 'part no', 'part', 'pn', 'sku', 'mfr part', 'manufacturer part', 'mpn', 'item', 'item no', 'item code', 'cid', 'cin'],
    quantity: ['quantity', 'qty', 'quant', 'amount', 'count', 'total qty', 'order qty'],
    unit: ['unit', 'uom', 'u of m', 'unit of measure', 'measure', 'um'],
    manufacturer: ['manufacturer', 'mfr', 'brand', 'vendor', 'make'],
    location: ['location', 'room', 'area', 'zone', 'floor', 'system', 'building'],
    note: ['note', 'notes', 'comment', 'remarks', 'remark']
  };

  function normalizeHeader(h) {
    return String(h || '').toLowerCase().replace(/[._\-#*]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function mapHeaders(headerRow) {
    var used = {}, map = {};
    Object.keys(HEADER_ALIASES).forEach(function (role) {
      for (var i = 0; i < headerRow.length; i++) {
        if (used[i]) continue;
        var h = normalizeHeader(headerRow[i]);
        if (HEADER_ALIASES[role].indexOf(h) >= 0) { map[role] = i; used[i] = true; break; }
      }
    });
    return map;
  }

  function parseQtyToken(token) {
    var s = String(token || '').trim().replace(/,/g, '');
    var m = s.match(/^(-?\d*\.?\d+)(?:\s*-?\s*(\d+)\s*\/\s*(\d+))?\s*([A-Za-z\u201d]*)$/);
    if (!m) return { qty: parseFloat(s), unit: '' };
    var qty = parseFloat(m[1]);
    if (m[2] && m[3]) {
      var frac = parseInt(m[2], 10) / parseInt(m[3], 10);
      qty = (qty < 0 ? -1 : 1) * (Math.abs(qty) + frac);
    }
    var unit = (m[4] || '').toUpperCase().replace(/\u201d/g, '"');
    if (unit === 'DQUOTE') unit = '"';
    return { qty: qty, unit: unit };
  }

  function canonicalUnit(u) {
    var s = String(u || '').toUpperCase().replace(/\./g, '').trim();
    if (!s) return { unit: 'EA', factor: 1, known: true };
    if (Object.prototype.hasOwnProperty.call(UNITS, s)) return { unit: s, factor: UNITS[s], known: true };
    if (s === 'INCHES') return { unit: 'IN', factor: 1 / 12, known: true };
    if (s === 'CENTS') return { unit: 'C', factor: 100, known: true };
    if (s === 'METERS' || s === 'METRES') return { unit: 'METER', factor: 3.28084, known: true };
    return { unit: s, factor: NaN, known: false };
  }

  function roundTo(v, step) { return Math.ceil((v - 1e-9) / step) * step; }

  function normalizePartNumber(s) {
    return String(s || '').trim().replace(/\s+/g, ' ').replace(/[\u2018\u2019]/g, "'").toUpperCase();
  }

  function normalizeRows(rows, opts) {
    opts = opts || {};
    var tradeKey = opts.trade || 'electrical';
    var trade = TRADES[tradeKey] || TRADES.electrical;
    var headerRow = rows[0] || [];
    var map = opts.columnMap || mapHeaders(headerRow);
    var items = [], issues = [];
    var wasteDefault = (trade.waste && trade.waste.default) || 0;
    var wasteLength = (trade.waste && trade.waste.length) || 0;

    function cell(r, role) { return map[role] === undefined ? '' : r[map[role]]; }

    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      var rawDesc = String(cell(r, 'description')).trim();
      var rawPn = String(cell(r, 'part_number')).trim();
      if (!rawDesc && !rawPn) continue;
      var qCell = cell(r, 'quantity');
      var qtok = parseQtyToken(qCell);
      var explicitUnit = String(cell(r, 'unit') || '').trim();
      var unit = explicitUnit || qtok.unit || 'EA';
      var qty = qtok.qty;
      if (isNaN(qty)) { issues.push({ row: i + 1, level: 'warn', msg: 'Unparsed quantity "' + qCell + '" treated as 0' }); qty = 0; }
      var cu = canonicalUnit(unit);
      if (!cu.known) issues.push({ row: i + 1, level: 'warn', msg: 'Unknown unit "' + unit + '" kept as EA' });
      var factor = cu.known ? cu.factor : 1;
      var baseQty = qty * factor;
      var kind = 'count';
      if (LENGTH_LIKE[cu.unit]) kind = 'length';
      if (PACK_LIKE[cu.unit]) kind = 'pack';

      var wastePct = typeof opts.wasteOverride === 'number' ? opts.wasteOverride
        : (kind === 'length' ? wasteLength : (kind === 'count' ? wasteDefault : 0));
      var withWaste = baseQty * (1 + wastePct / 100);

      var pack = null;
      for (var p = 0; p < trade.packs.length; p++) {
        if (trade.packs[p].match.test(rawDesc)) { pack = trade.packs[p]; break; }
      }
      var orderQty = withWaste, orderUnit = cu.unit;
      if (pack && kind === 'length') {
        orderQty = roundTo(withWaste, pack.qty);
        orderUnit = pack.unit;
      }

      items.push({
        row: i + 1, description: rawDesc, part_number: normalizePartNumber(rawPn),
        manufacturer: String(cell(r, 'manufacturer')).trim(),
        location: String(cell(r, 'location')).trim(),
        note: String(cell(r, 'note')).trim(),
        qty_raw: qty, unit_raw: unit, unit_base: cu.unit, qty_base: baseQty, kind: kind,
        waste_pct: wastePct, pack_rule: pack ? pack.key : '', order_qty: orderQty, order_unit: orderUnit
      });
    }

    var merged = [], index = {};
    items.forEach(function (it) {
      var key = [it.part_number, it.description.toLowerCase(), it.order_unit, it.pack_rule, it.manufacturer.toLowerCase()].join('|');
      if (index[key] === undefined) {
        index[key] = merged.length;
        var copy = {}; Object.keys(it).forEach(function (k) { copy[k] = it[k]; });
        copy.rows = [it.row];
        merged.push(copy);
      } else {
        var t = merged[index[key]];
        t.rows.push(it.row);
        t.qty_base += it.qty_base;
        var w = t.qty_base * (1 + t.waste_pct / 100);
        if (t.pack_rule) {
          var pk = trade.packs.filter(function (x) { return x.key === t.pack_rule; })[0];
          t.order_qty = pk ? roundTo(w, pk.qty) : w;
        } else t.order_qty = w;
        issues.push({ row: it.row, level: 'info', msg: 'Merged duplicate of row ' + t.row });
      }
    });
    return { headers: headerRow, map: map, items: merged, issues: issues, trade: tradeKey };
  }

  function round6(v) { return Math.round(v * 1e6) / 1e6; }
  function csvEscape(v) {
    var s = String(v === undefined || v === null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(items, issues) {
    var cols = ['Row(s)', 'Description', 'Part Number', 'Manufacturer', 'Location', 'Raw Qty', 'Raw Unit', 'Base Qty', 'Base Unit', 'Waste %', 'Pack Rule', 'Order Qty', 'Order Unit', 'Note'];
    var out = [cols.join(',')];
    items.forEach(function (it) {
      out.push([it.rows.join(';'), it.description, it.part_number, it.manufacturer, it.location, it.qty_raw, it.unit_raw, round6(it.qty_base), it.unit_base, it.waste_pct, it.pack_rule, it.order_qty, it.order_unit, it.note].map(csvEscape).join(','));
    });
    if (issues && issues.length) {
      out.push('', 'Issues');
      issues.forEach(function (s) { out.push(csvEscape('Row ' + s.row + ' [' + s.level + '] ' + s.msg)); });
    }
    return out.join('\n');
  }

  var ERP_TEMPLATES = {
    generic: { label: 'Generic RFQ CSV', cols: [['Part Number', 'part_number'], ['Quantity', 'order_qty'], ['UOM', 'order_unit'], ['Description', 'description'], ['Manufacturer', 'manufacturer'], ['Location', 'location']] },
    eclipse: { label: 'Epicor Eclipse quote import', cols: [['Part', 'part_number'], ['Qty', 'order_qty'], ['UM', 'order_unit'], ['Description', 'description'], ['Mfr', 'manufacturer']] },
    p21: { label: 'Epicor Prophet 21 quote import', cols: [['PartNum', 'part_number'], ['OrderQty', 'order_qty'], ['IUM', 'order_unit'], ['ShortChar01', 'description'], ['VendorName', 'manufacturer']] },
    accubid: { label: 'Accubid material import', cols: [['Item', 'description'], ['Qty', 'order_qty'], ['Unit', 'order_unit'], ['Part', 'part_number'], ['Location', 'location']] },
    conest: { label: 'ConEst intelligence import', cols: [['Description', 'description'], ['Quantity', 'order_qty'], ['Unit', 'order_unit'], ['Item Code', 'part_number']] }
  };

  function toERP(items, templateKey, extraCols) {
    var tpl = ERP_TEMPLATES[templateKey] || ERP_TEMPLATES.generic;
    var cols = tpl.cols.slice();
    if (extraCols && extraCols.length) cols = extraCols.map(function (c) { return [c.label, c.field]; });
    var out = [cols.map(function (c) { return csvEscape(c[0]); }).join(',')];
    items.forEach(function (it) {
      out.push(cols.map(function (c) { return csvEscape(it[c[1]] !== undefined ? it[c[1]] : ''); }).join(','));
    });
    return out.join('\n');
  }

  function aliasKey(pn, desc) {
    return String(pn || '').trim().toUpperCase() + '|' + String(desc || '').trim().toUpperCase();
  }

  return {
    UNITS: UNITS, TRADES: TRADES, ERP_TEMPLATES: ERP_TEMPLATES, HEADER_ALIASES: HEADER_ALIASES,
    detectDelimiter: detectDelimiter, parseDelimited: parseDelimited, mapHeaders: mapHeaders,
    parseQtyToken: parseQtyToken, canonicalUnit: canonicalUnit, roundTo: roundTo, aliasKey: aliasKey,
    normalizeRows: normalizeRows, toCSV: toCSV, toERP: toERP
  };
});
