// Trade BOM Normalizer - quote-desk handoff. Pure functions only (no DOM, no
// fetch), so the UI and the Node tests share one mapping.
//
// Design note (2026-12-07): every desk below was read live. None of them takes
// a JSON POST from a third-party page; each takes an uploaded/emailed list in a
// common format plus contact details. So this module builds what a desk really
// accepts - a CSV attachment and a ready-to-send email - and the buyer sends it
// from their own mail client. Nothing is transmitted by this tool.
(function (root) {
  'use strict';
  var MAX_LINES = 500; // practical per-RFQ limit; larger takeoffs should be split

  // Verified desk directory. `verified` is the date the public page was read.
  var DESKS = {
    cintra: {
      id: 'cintra',
      name: 'Cintra Supply',
      url: 'https://www.cintrasupply.com/bom-pricing',
      email: 'quote@cintrasupply.com',
      formats: 'CSV, Excel, PDF or photo - any format',
      note: 'Upload the BOM on their page or email it; they return pricing, availability and lead times. No login required.',
      verified: '2026-12-07'
    },
    westmark: {
      id: 'westmark',
      name: 'Westmark Supply Co.',
      url: 'https://www.westmarksupplyco.com/',
      email: 'westmarksupplyco@outlook.com',
      formats: 'RFQ form (Company, Contact, Email + line items with Qty and UOM) or email',
      note: 'No account needed to request a quote. Their form takes line items with quantity and unit, which the CSV matches.',
      verified: '2026-12-07'
    },
    atek: {
      id: 'atek',
      name: 'ATEK Distribution',
      url: 'https://www.atekdistribution.com/contact',
      email: 'info@atekdistribution.com',
      formats: 'Contact form or email - attach the takeoff',
      note: 'They quote against an attached takeoff and state lead time per line.',
      verified: '2026-12-07'
    }
  };
  var DEFAULT_DESK = 'cintra';

  // Engine order units -> units a quote desk reads. Units not listed go as-is.
  var OUT_UNITS = {
    EA: 'each', BX: 'box', CTN: 'case', RL: 'reel', BG: 'bag', PK: 'pack', KIT: 'kit', SET: 'set',
    STK: 'stick', SHT: 'sheet', FT: 'ft', SQFT: 'sq ft'
  };
  var BAD_UNIT_RE = /zzz|unknown/i;

  function clip(s, n) {
    s = String(s === undefined || s === null ? '' : s).trim();
    return s.length > n ? s.slice(0, n) : s;
  }

  function listDesks() {
    return Object.keys(DESKS).map(function (k) {
      var d = DESKS[k];
      return { id: d.id, name: d.name, url: d.url, email: d.email, formats: d.formats, note: d.note, verified: d.verified };
    });
  }
  function getDesk(id) { return DESKS[id] || null; }

  // items: normalized items (E.normalizeRows(...).items).
  // Returns { ok, errors, lines, skipped }.
  function buildQuoteLines(items) {
    var errors = [], lines = [], skipped = [];
    if (!Array.isArray(items)) {
      return { ok: false, errors: ['items must be an array'], lines: lines, skipped: skipped };
    }
    if (!items.length) {
      return { ok: false, errors: ['No lines to send: the takeoff is empty or nothing parsed.'], lines: lines, skipped: skipped };
    }
    if (items.length > MAX_LINES) {
      errors.push('This takeoff has ' + items.length + ' lines; quote desks handle up to about ' + MAX_LINES + ' per request. Split the takeoff and send it in parts.');
    }
    items.forEach(function (it, idx) {
      var qty = Number(it.order_qty);
      var unit = String(it.order_unit || 'EA');
      var desc = String(it.description || '').trim();
      var pn = String(it.part_number || '').trim();
      var mfr = String(it.manufacturer || '').trim();
      var label = desc || pn || ('line ' + (idx + 1));
      if (!isFinite(qty) || qty <= 0) {
        skipped.push({ description: label, reason: 'quantity is zero or unparsed' });
        return;
      }
      if (BAD_UNIT_RE.test(unit) || BAD_UNIT_RE.test(String(it.unit_raw || ''))) {
        skipped.push({ description: label, reason: 'unit not recognised' });
        return;
      }
      // A desk needs a description, or a manufacturer + part number.
      if (!desc) {
        skipped.push({ description: label, reason: 'no description on the line' });
        return;
      }
      lines.push({
        quantity: Math.round(qty * 1e4) / 1e4,
        unit: OUT_UNITS[unit] || unit.toLowerCase(),
        manufacturer: mfr,
        part_number: pn,
        description: clip(desc, 200),
        line_number: it.rows && it.rows.length ? String(it.rows.join('-')) : '',
        location: clip(it.location, 60),
        notes: it.vendor_sku ? 'Customer stock ref: ' + clip(it.vendor_sku, 40) : ''
      });
    });
    if (!lines.length) {
      errors.push('No sendable lines: every line was skipped. Fix the warnings in the normalizer first.');
    }
    return { ok: errors.length === 0, errors: errors, lines: lines, skipped: skipped };
  }

  // Budget for the percent-encoded email body. Desktop Outlook truncates a
  // mailto: body near 2,000 characters, so the full line list is only put in
  // the email while it fits; otherwise the body is a cover note and the buyer
  // attaches the CSV (which every desk accepts and which carries every line).
  var BODY_ENCODED_LIMIT = 1700;

  function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim()); }

  // Length a string will have after encodeURIComponent. The encoder writes one
  // "%XX" per UTF-8 byte for everything except the unreserved ASCII set, so:
  // unreserved ASCII = 1, any other byte = 3. A 2-byte character (e) is
  // therefore 6, not 3, and an emoji is 12, not 6.
  function encodedLength(s) {
    var n = 0, i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) n += UNSAFE_ASCII.test(s[i]) ? 3 : 1;
      else if (c < 0x800) n += 6;                                  // 2 bytes
      else if (c >= 0xD800 && c <= 0xDBFF) { n += 12; i++; }       // 4 bytes (pair)
      else n += 9;                                                 // 3 bytes
    }
    return n;
  }
  var UNSAFE_ASCII = /[^A-Za-z0-9\-_.!~*'()]/;

  // Plain-text email body. Lists the lines only while the encoded body stays
  // within what mail clients carry; after that it is a summary cover note.
  // Always returns a string (public API).
  function toEmailBody(contact, lines, extra, tool) {
    extra = extra || {};
    function head() {
      var h = [];
      h.push('Hello,');
      h.push('');
      h.push('Please quote the attached material takeoff (' + plural(lines.length, 'line') + '). Quantities include pack rounding and waste.');
      if (extra.need_by) h.push('Needed by: ' + clip(extra.need_by, 40));
      if (extra.ship_to) h.push('Ship to: ' + clip(extra.ship_to, 300));
      if (extra.notes) h.push('Notes: ' + clip(extra.notes, 500));
      return h;
    }
    function tail() {
      var t = [];
      t.push('');
      t.push('Reply to ' + contact.contact_name + (contact.company ? ' at ' + contact.company : '') + ' <' + contact.contact_email + '>.');
      t.push('');
      t.push('--');
      t.push('Quantities and units were normalised with ' + (tool || 'Trade BOM Normalizer') + '. The CSV attachment has the same lines.');
      return t;
    }
    var mid = [''];
    mid.push('Line\tQty\tUnit\tMfr\tPart #\tDescription');
    lines.forEach(function (l) {
      mid.push([l.line_number, l.quantity, l.unit, l.manufacturer, l.part_number, l.description].join('\t'));
    });
    var full = head().concat(mid, tail()).join('\n');
    if (encodedLength(full) <= BODY_ENCODED_LIMIT) return full;

    // Too long for the link: same facts, bounded length.
    var units = {};
    lines.forEach(function (l) { units[l.unit] = (units[l.unit] || 0) + l.quantity; });
    var unitNames = Object.keys(units).sort();
    var sum = head().concat([''], ['Summary by unit (full detail in the attached CSV):'], unitNames.map(function (u) { return '  ' + units[u] + ' ' + u; }), tail()).join('\n');
    if (encodedLength(sum) <= BODY_ENCODED_LIMIT) return sum;

    // Even the unit summary is too long (many distinct units): totals only.
    var tiny = head().concat([''], [unitNames.length + ' different units across ' + plural(lines.length, 'line') + '; the attached CSV has every line with its unit.'], tail()).join('\n');
    return tiny;
  }

  // Contact validation returns an array of problems.
  function validateContact(contact) {
    contact = contact || {};
    var errs = [];
    var name = String(contact.contact_name || '').trim();
    var email = String(contact.contact_email || '').trim();
    if (!name) errs.push('Your name is required.');
    else if (name.length < 2) errs.push('Your name looks too short.');
    if (!email) errs.push('A reply email is required (the quote is emailed back).');
    else if (!validEmail(email)) errs.push('That email address does not look valid.');
    return errs;
  }

  // RFC 4180 CSV: every field quoted, embedded quotes doubled, CRLF rows.
  function csvField(v) { return '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"'; }
  function toCSV(lines) {
    var rows = [['Line', 'Quantity', 'Unit', 'Manufacturer', 'Part Number', 'Description', 'Location', 'Notes']];
    lines.forEach(function (l) { rows.push([l.line_number, l.quantity, l.unit, l.manufacturer, l.part_number, l.description, l.location, l.notes]); });
    return rows.map(function (r) { return r.map(csvField).join(','); }).join('\r\n') + '\r\n';
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  // Count of distinct items, useful when many source rows merged into one line.
  function countSourceRows(lines) {
    var n = 0;
    lines.forEach(function (l) {
      var m = /(\d+)(?:-(\d+))?$/.exec(String(l.line_number || ''));
      if (!m) return;
      n += m[2] ? (Number(m[2]) - Number(m[1]) + 1) : 1;
    });
    return n;
  }

  function subject(contact, n) {
    var who = contact && contact.company ? contact.company : (contact && contact.contact_name) || 'Contractor';
    return 'RFQ: ' + n + '-line material takeoff from ' + who;
  }

  // Build everything the UI needs for one desk. Never throws on bad input.
  // Returns { ok, errors, lines, skipped, desk, csv, subject, body, mailto }.
  function buildHandoff(contact, items, extra) {
    extra = extra || {};
    var q = buildQuoteLines(items);
    var desk = getDesk(extra.desk) || DESKS[DEFAULT_DESK];
    if (!q.ok) return { ok: false, errors: q.errors, lines: q.lines, skipped: q.skipped, desk: desk };
    var errs = validateContact(contact);
    if (errs.length) return { ok: false, errors: errs, lines: q.lines, skipped: q.skipped, desk: desk };
    contact = contact || {};
    var lines = q.lines;
    var subj = subject(contact, lines.length);
    var body = toEmailBody(contact, lines, extra, extra.tool);
    // RFC 6068: headers and body are percent-encoded; the body is the last part.
    var mailto = 'mailto:' + desk.email +
      '?subject=' + encodeURIComponent(subj) +
      '&body=' + encodeURIComponent(body);
    return {
      ok: true,
      errors: [],
      lines: lines,
      skipped: q.skipped,
      desk: desk,
      csv: toCSV(lines),
      subject: subj,
      body: body,
      mailto: mailto,
      // true when the email lists every line; false when it is a summary cover note
      bodyListsLines: body.indexOf('Line\tQty\tUnit') !== -1
    };
  }

  var API = {
    MAX_LINES: MAX_LINES,
    BODY_ENCODED_LIMIT: BODY_ENCODED_LIMIT,
    DESKS: DESKS,
    DEFAULT_DESK: DEFAULT_DESK,
    listDesks: listDesks,
    getDesk: getDesk,
    buildQuoteLines: buildQuoteLines,
    validateContact: validateContact,
    validEmail: validEmail,
    encodedLength: encodedLength,
    toCSV: toCSV,
    toEmailBody: toEmailBody,
    buildHandoff: buildHandoff
  };
  root.TradeBOMQuote = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
