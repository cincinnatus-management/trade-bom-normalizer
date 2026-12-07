// Trade BOM Normalizer - quote-desk adapter. Builds the payload for a
// distributor RFQ endpoint from a normalized takeoff. Pure functions only (no
// DOM, no fetch), so the UI and the Node tests share one mapping.
(function (root) {
  'use strict';
  var MAX_LINES = 500; // quote desk limit per RFQ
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

  // items: normalized items (E.normalizeRows(...).items).
  // Returns { ok, errors, lines, skipped, warnings }.
  function buildQuoteLines(items) {
    var errors = [], lines = [], skipped = [];
    if (!Array.isArray(items)) {
      return { ok: false, errors: ['items must be an array'], lines: lines, skipped: skipped };
    }
    if (!items.length) {
      return { ok: false, errors: ['No lines to send: the takeoff is empty or nothing parsed.'], lines: lines, skipped: skipped };
    }
    if (items.length > MAX_LINES) {
      errors.push('This takeoff has ' + items.length + ' lines; the quote desk accepts up to ' + MAX_LINES + ' per request. Split the takeoff and send it in parts.');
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
      // The desk needs a description, or a manufacturer + part number.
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
        notes: it.vendor_sku ? 'Customer stock ref: ' + clip(it.vendor_sku, 40) : ''
      });
    });
    if (!lines.length) {
      errors.push('No sendable lines: every line was skipped. Fix the warnings in the normalizer first.');
    }
    return { ok: errors.length === 0, errors: errors, lines: lines, skipped: skipped };
  }

  function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim()); }

  // contact: { contact_name, contact_email, company }. Returns array of problems.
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

  // Build the POST body for /api/quote (fields per the desk's OpenAPI schema).
  function buildQuoteBody(contact, items, extra) {
    var q = buildQuoteLines(items);
    if (!q.ok) return { ok: false, errors: q.errors };
    var errs = validateContact(contact);
    if (errs.length) return { ok: false, errors: errs };
    contact = contact || {};
    extra = extra || {};
    var body = {
      contact_name: clip(contact.contact_name, 80),
      contact_email: clip(contact.contact_email, 120),
      company: clip(contact.company, 120),
      parts: q.lines.map(function (l) {
        return { quantity: l.quantity, unit: l.unit, manufacturer: l.manufacturer, part_number: l.part_number, description: l.description };
      })
    };
    if (extra.ship_to) body.ship_to = clip(extra.ship_to, 300);
    if (extra.need_by) body.need_by = clip(extra.need_by, 40);
    // Provenance line the desk can read; the user's own note goes after it.
    body.notes = 'Quantity and unit normalised by Trade BOM Normalizer (order qty includes pack rounding and waste).' +
      (extra.notes ? ' Buyer note: ' + clip(extra.notes, 500) : '');
    return { ok: true, body: body, lines: q.lines, skipped: q.skipped };
  }

  var API = {
    MAX_LINES: MAX_LINES,
    buildQuoteLines: buildQuoteLines,
    validateContact: validateContact,
    validEmail: validEmail,
    buildQuoteBody: buildQuoteBody
  };
  root.TradeBOMQuote = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
