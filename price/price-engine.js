/* Price File Cleaner - pure client-side engine (no network, no dependencies).
 * Cleans a vendor price file (CSV/TSV) into a tidy CSV plus a change log, using a
 * saved per-vendor rule file. Works in the browser (window.PriceClean) or in Node.
 *
 * Design rules:
 *  - Every original column is kept, in order, and every original row is kept. Nothing
 *    is dropped or re-ordered, so the output can always be diffed against the input.
 *  - No value is ever guessed. A fix is applied only when the rule file says so or when
 *    the change is unambiguous (trimming, quote normalisation). A value is never
 *    truncated: over-length cells are reported, not cut.
 *  - Every change is logged with row, column, the old value and the new value.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PriceClean = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CURLY = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u00a0': ' ', '\u2007': ' ', '\u202f': ' ', '\u200b': '', '\ufeff': '' };
  var CURLY_RE = /[\u2018\u2019\u201c\u201d\u2013\u2014\u00a0\u2007\u202f\u200b\ufeff]/g;
  var PLACEHOLDER = /^(?:n\/?a|nan|null|none|-|\u2013|\u2014|\?)$/i;
  var CURRENCY_RE = /^[\$\u20ac\u00a3]\s*/;
  var CODE_SUFFIX_RE = /\s*(?:usd|cad|eur|gbp)$/i;

  function stripBom(s) { return String(s || '').replace(/^\ufeff/, ''); }
  function asciiChars(s) { return String(s).replace(CURLY_RE, function (m) { return CURLY[m]; }); }

  // ---------- CSV ----------
  function detectDelimiter(text) {
    var head = stripBom(text).split(/\r?\n/).slice(0, 20).join('\n');
    var keys = [',', '\t', ';', '|'], score = { ',': 0, '\t': 0, ';': 0, '|': 0 }, inQ = false, best = ',', bestN = 0;
    for (var i = 0; i < head.length; i++) {
      var c = head[i];
      if (c === '"') inQ = !inQ;
      else if (!inQ && Object.prototype.hasOwnProperty.call(score, c)) score[c]++;
    }
    keys.forEach(function (k) { if (score[k] > bestN) { bestN = score[k]; best = k; } });
    return best;
  }

  function parseDelimited(text, delimiter) {
    var src = stripBom(text), d = delimiter || detectDelimiter(src);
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

  function csvEscape(v) {
    var s = String(v === undefined || v === null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) { return rows.map(function (r) { return r.map(csvEscape).join(','); }).join('\n'); }

  function normalizeHeader(h) {
    return asciiChars(h).toLowerCase().replace(/[._\-#*\/()]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function findColumn(header, name) {
    var want = normalizeHeader(name);
    for (var i = 0; i < header.length; i++) { if (normalizeHeader(header[i]) === want) return i; }
    return -1;
  }

  // ---------- numbers: strict and locale-explicit ----------
  // Returns { ok, value } only when the string round-trips to the same digits.
  function parseNumber(raw, mark) {
    var t = String(raw === undefined || raw === null ? '' : raw).trim();
    if (t === '') return { ok: false, reason: 'blank' };
    t = asciiChars(t);
    var neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1).trim(); }
    t = t.replace(CURRENCY_RE, '').replace(CODE_SUFFIX_RE, '').trim();
    var body = mark === ',' ? /^(\d{0,3}(?:\.\d{3})*|\d+)(,\d+)?$/ : /^(\d{0,3}(?:,\d{3})*|\d+)(\.\d+)?$/;
    var m = t.match(body);
    if (!m) return { ok: false, reason: 'not_a_number', raw: raw };
    if (/\d{4}/.test(m[1]) && /\./.test(m[1])) return { ok: false, reason: 'not_a_number', raw: raw };   // 12.34.5678 is not a grouped number
    var digits = m[1].replace(/[.,]/g, ''), frac = m[2] ? m[2].slice(1) : '';
    var v = parseFloat(digits + '.' + (frac || '0'));
    if (!isFinite(v)) return { ok: false, reason: 'not_a_number', raw: raw };
    return { ok: true, value: neg ? -v : v, places: frac.length };
  }

  // Guess the decimal mark only from cells that discriminate between the two formats.
  function detectDecimalMark(values) {
    var votes = { '.': 0, ',': 0 };
    values.slice(0, 2000).forEach(function (raw) {
      var t = asciiChars(String(raw === undefined || raw === null ? '' : raw).trim()).replace(CURRENCY_RE, '').replace(CODE_SUFFIX_RE, '').trim();
      if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) votes[',']++;            // 1.234,56
      else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(t)) votes['.']++;       // 1,234.56
      else if (/^\d{1,3}(\.\d{3})+$/.test(t)) votes[',']++;            // 1.234  (thousands dot)
      else if (/^\d+\.\d{1,2}$/.test(t)) votes['.']++;                 // 12.50
      else if (/^\d+,\d{1,2}$/.test(t)) votes[',']++;                  // 12,50
    });
    if (votes[','] > votes['.']) return ',';
    return '.';
  }

  function formatNumber(v, mark, places) {
    var s = Math.abs(v).toFixed(places);
    if (mark === ',') return (v < 0 ? '-' : '') + s.replace('.', ',');
    return (v < 0 ? '-' : '') + s;
  }

  function isBlank(v) { return String(v === undefined || v === null ? '' : v).trim() === ''; }
  function isPlaceholder(v) { return PLACEHOLDER.test(String(v === undefined || v === null ? '' : v).trim()); }

  // ---------- rule file ----------
  var DEFAULT_RULES = {
    version: 1,
    vendor: '',
    trimWhitespace: true,
    fixCurlyQuotes: true,
    collapseInternalSpaces: false,
    numericColumns: [],
    decimalMark: 'auto',
    integerColumns: [],
    requiredColumns: [],
    maxLengths: {},
    padColumns: {},
    upperColumns: [],
    valueMaps: {},
    extraColumns: {}
  };
  var LIST_KEYS = ['numericColumns', 'integerColumns', 'requiredColumns', 'upperColumns'];
  var MAP_KEYS = ['maxLengths', 'padColumns', 'valueMaps', 'extraColumns'];

  function normalizeRules(rules) {
    var r = {};
    Object.keys(DEFAULT_RULES).forEach(function (k) { r[k] = DEFAULT_RULES[k]; });
    Object.keys(rules || {}).forEach(function (k) { if (k in DEFAULT_RULES) r[k] = rules[k]; });
    LIST_KEYS.forEach(function (k) { r[k] = Array.isArray(r[k]) ? r[k].map(String) : []; });
    MAP_KEYS.forEach(function (k) { r[k] = (r[k] && typeof r[k] === 'object' && !Array.isArray(r[k])) ? r[k] : {}; });
    if (r.decimalMark !== '.' && r.decimalMark !== ',') r.decimalMark = 'auto';
    if (typeof r.vendor !== 'string') r.vendor = '';
    return r;
  }

  function validateRules(rules) {
    var errs = [];
    if (!rules || typeof rules !== 'object' || Array.isArray(rules)) return ['Rule file must be a JSON object.'];
    if (rules.decimalMark !== undefined && rules.decimalMark !== 'auto' && rules.decimalMark !== '.' && rules.decimalMark !== ',') errs.push('decimalMark must be "auto", "." or ",".');
    LIST_KEYS.forEach(function (k) {
      if (rules[k] !== undefined && !Array.isArray(rules[k])) errs.push(k + ' must be a list of column names.');
    });
    MAP_KEYS.forEach(function (k) {
      if (rules[k] !== undefined && (!rules[k] || typeof rules[k] !== 'object' || Array.isArray(rules[k]))) errs.push(k + ' must be an object keyed by column name.');
    });
    Object.keys(rules.padColumns || {}).forEach(function (col) {
      var p = rules.padColumns[col];
      if (!p || !/^\d+$/.test(String(p.width)) || Number(p.width) < 1) errs.push('padColumns["' + col + '"].width must be a positive whole number.');
      if (p && p.char !== undefined && String(p.char).length !== 1) errs.push('padColumns["' + col + '"].char must be exactly one character.');
    });
    return errs;
  }

  // ---------- the cleaner ----------
  // Returns { header, rows, changes[], open[], summary }.
  //   changes : applied fixes, each { row, column, rule, from, to }
  //   open    : things the engine refused to decide, each { row, column, rule, value, detail }
  function clean(textOrRows, rules, delimiter) {
    var table = Array.isArray(textOrRows) ? textOrRows : parseDelimited(textOrRows, delimiter);
    if (!table.length) return { header: [], rows: [], changes: [], open: [], summary: { rows: 0, columns: 0, changes: 0, open: 0 }, error: 'The file is empty.' };
    var r = normalizeRules(rules);
    var header = table[0].map(function (h) { return r.trimWhitespace ? String(h).trim() : String(h); });
    var body = table.slice(1);
    var out = body.map(function (row) {
      var copy = row.slice();
      while (copy.length < header.length) copy.push('');
      return copy;
    });

    // Columns the rule file adds that the file does not carry yet are appended on the
    // right, so every output row still lines up with the output header.
    var missing = extraMissing(header, r);
    missing.forEach(function (name) { header.push(name); });
    out.forEach(function (row) { missing.forEach(function (name) { row.push(String(r.extraColumns[name])); }); });

    // Index the rule file against this file's headers once.
    var listIndex = {};
    LIST_KEYS.forEach(function (k) {
      listIndex[k] = r[k].map(function (name) { return { name: name, idx: findColumn(header, name) }; }).filter(function (x) { return x.idx >= 0; });
    });
    var mapIndex = {};
    MAP_KEYS.forEach(function (k) {
      mapIndex[k] = Object.keys(r[k]).map(function (name) { return { name: name, idx: findColumn(header, name), spec: r[k][name] }; }).filter(function (x) { return x.idx >= 0; });
    });
    var mark = r.decimalMark;
    if (mark === 'auto') {
      var samples = [];
      listIndex.numericColumns.forEach(function (c) { out.forEach(function (row) { samples.push(row[c.idx]); }); });
      mark = detectDecimalMark(samples);
    }

    var changes = [], open = [];
    var seenExact = {};
    out.forEach(function (row, n) {
      var lineNo = n + 2;                                   // 1-based file line of this data row
      for (var c = 0; c < header.length; c++) {
        var raw = row[c], val = String(raw);
        // 1. Character and whitespace normalisation (always safe).
        var next = r.fixCurlyQuotes ? asciiChars(val) : val;
        if (r.trimWhitespace) next = next.trim();
        if (r.collapseInternalSpaces) next = next.replace(/\s+/g, ' ');
        if (next !== val) { changes.push({ row: lineNo, column: header[c], rule: 'normalise', from: val, to: next }); val = next; }
        // 2. Value maps come before the blank/number checks so 'FT.' -> 'FT' is a fix, not an open item.
        for (var v = 0; v < mapIndex.valueMaps.length; v++) {
          var vm = mapIndex.valueMaps[v];
          if (vm.idx !== c) continue;
          var hit = Object.keys(vm.spec).filter(function (k) { return normalizeHeader(k) === normalizeHeader(val) && val !== ''; });
          if (hit.length && vm.spec[hit[0]] !== val) {
            changes.push({ row: lineNo, column: header[c], rule: 'valueMap', from: val, to: String(vm.spec[hit[0]]) });
            val = String(vm.spec[hit[0]]);
          }
        }
        // 3. Upper-case.
        for (var u = 0; u < listIndex.upperColumns.length; u++) {
          if (listIndex.upperColumns[u].idx === c && val !== val.toUpperCase()) {
            changes.push({ row: lineNo, column: header[c], rule: 'upper', from: val, to: val.toUpperCase() });
            val = val.toUpperCase();
          }
        }
        // 4. Numbers.
        var isNumeric = listIndex.numericColumns.some(function (x) { return x.idx === c; });
        var isInteger = listIndex.integerColumns.some(function (x) { return x.idx === c; });
        if ((isNumeric || isInteger) && !isBlank(val)) {
          var p = parseNumber(val, mark);
          if (!p.ok) {
            open.push({ row: lineNo, column: header[c], rule: 'number', value: val, detail: 'Not a number' + (mark === ',' ? ' (decimal mark ",")' : ' (decimal mark ".")') + '; left as sent.' });
          } else if (isInteger && Math.abs(p.value - Math.round(p.value)) > 1e-9) {
            open.push({ row: lineNo, column: header[c], rule: 'integer', value: val, detail: 'Expected a whole number; left as sent.' });
          } else if (isInteger) {
            var iv = String(p.value < 0 ? -Math.round(Math.abs(p.value)) : Math.round(p.value));
            if (iv !== val) { changes.push({ row: lineNo, column: header[c], rule: 'integer', from: val, to: iv }); val = iv; }
          } else if (isNumeric) {
            var nv = formatNumber(p.value, mark, p.places);
            if (nv !== val) { changes.push({ row: lineNo, column: header[c], rule: 'number', from: val, to: nv }); val = nv; }
          }
        }
        // 5. Zero-padding.
        for (var pc = 0; pc < mapIndex.padColumns.length; pc++) {
          var pd = mapIndex.padColumns[pc];
          if (pd.idx !== c || isBlank(val)) continue;
          var width = Number(pd.spec.width), ch = pd.spec.char === undefined ? '0' : String(pd.spec.char);
          var padded = padLeft(val, width, ch);
          if (padded !== val) { changes.push({ row: lineNo, column: header[c], rule: 'pad', from: val, to: padded }); val = padded; }
        }
        // 6. Length limits: reported, never truncated.
        for (var ml = 0; ml < mapIndex.maxLengths.length; ml++) {
          var lm = mapIndex.maxLengths[ml];
          if (lm.idx === c && !isBlank(val) && val.length > Number(lm.spec)) {
            open.push({ row: lineNo, column: header[c], rule: 'max_length', value: val, detail: val.length + ' characters; the limit is ' + lm.spec + '. Not truncated.' });
          }
        }
        // 7. Required columns.
        for (var rc = 0; rc < listIndex.requiredColumns.length; rc++) {
          var rq = listIndex.requiredColumns[rc];
          if (rq.idx === c && isBlank(val)) open.push({ row: lineNo, column: header[c], rule: 'required', value: '', detail: 'Required column is blank.' });
          else if (rq.idx === c && isPlaceholder(val)) open.push({ row: lineNo, column: header[c], rule: 'required', value: val, detail: 'Placeholder "' + val + '" in a required column; left as sent.' });
        }
        row[c] = val;
      }
      // 8. A constant column that exists in the file but is blank on this row gets the
      //    rule file's value. A value the vendor already sent is left alone.
      mapIndex.extraColumns.forEach(function (ex) {
        if (isBlank(row[ex.idx])) {
          var fill = String(ex.spec);
          if (fill !== row[ex.idx]) { changes.push({ row: lineNo, column: header[ex.idx], rule: 'fill_blank', from: row[ex.idx], to: fill }); row[ex.idx] = fill; }
        }
      });
      // 9. Exact duplicate rows are reported, never removed.
      var sig = row.map(function (f) { return String(f); }).join('\u0001');
      if (seenExact[sig] !== undefined) open.push({ row: lineNo, column: '*', rule: 'duplicate_row', value: '', detail: 'Identical to row ' + seenExact[sig] + ' after cleaning. Not removed.' });
      else seenExact[sig] = lineNo;
    });

    return {
      header: header, rows: out, changes: changes, open: open,
      summary: {
        rows: out.length, columns: header.length, changes: changes.length, open: open.length,
        decimalMark: mark, delimiter: delimiter || (Array.isArray(textOrRows) ? ',' : detectDelimiter(textOrRows))
      }
    };
  }

  function padLeft(s, width, ch) {
    s = String(s);
    var neg = s.charAt(0) === '-';
    var body = neg ? s.slice(1) : s;
    if (body.length >= width) return s;
    var padded = new Array(width - body.length + 1).join(ch) + body;
    return neg ? '-' + padded : padded;
  }

  function newHeader(header, extra) {
    // Columns the rule file adds that are not in the file yet are appended on the right.
    var h = header.slice();
    Object.keys(extra || {}).forEach(function (name) { if (findColumn(h, name) < 0) h.push(name); });
    return h;
  }

  function extraMissing(header, rules) {
    var r = normalizeRules(rules);
    return Object.keys(r.extraColumns).filter(function (name) { return findColumn(header, name) < 0; });
  }

  // ---------- output ----------
  function toCleanCSV(result) {
    if (!result || !result.header.length) return '';
    var h = result.header.slice(), missing = [];
    (result.extraColumns || []).forEach(function (name) { if (findColumn(h, name) < 0) { h.push(name); missing.push(name); } });
    return toCSV([h].concat(result.rows.map(function (row) {
      var r = row.slice();
      missing.forEach(function () { r.push(''); });
      return r;
    })));
  }

  function toChangeLog(result, vendor) {
    var lines = [];
    lines.push('Price file change log');
    lines.push('Vendor: ' + (vendor || '(none named)'));
    lines.push('Rows: ' + result.summary.rows + '   Columns: ' + result.summary.columns);
    lines.push('Changes applied: ' + result.summary.changes + '   Open items (not changed): ' + result.summary.open);
    lines.push('Decimal mark in the cleaned file: ' + (result.summary.decimalMark === ',' ? 'comma' : 'point'));
    lines.push('');
    if (!result.changes.length && !result.open.length) {
      lines.push('Nothing to change. The file was already clean under these rules.');
      return lines.join('\n');
    }
    if (result.changes.length) {
      lines.push('CHANGES APPLIED');
      lines.push('row,column,rule,old value,new value');
      result.changes.forEach(function (ch) { lines.push([ch.row, ch.column, ch.rule, ch.from, ch.to].map(csvEscape).join(',')); });
      lines.push('');
    }
    if (result.open.length) {
      lines.push('OPEN ITEMS - LEFT AS SENT');
      lines.push('row,column,rule,value,detail');
      result.open.forEach(function (o) { lines.push([o.row, o.column, o.rule, o.value, o.detail].map(csvEscape).join(',')); });
    }
    return lines.join('\n');
  }

  return {
    DEFAULT_RULES: DEFAULT_RULES,
    detectDelimiter: detectDelimiter, parseDelimited: parseDelimited, toCSV: toCSV, csvEscape: csvEscape,
    normalizeHeader: normalizeHeader, findColumn: findColumn,
    parseNumber: parseNumber, detectDecimalMark: detectDecimalMark, formatNumber: formatNumber,
    normalizeRules: normalizeRules, validateRules: validateRules,
    clean: clean, toCleanCSV: toCleanCSV, toChangeLog: toChangeLog,
    newHeader: newHeader, extraMissing: extraMissing, padLeft: padLeft
  };
});
