// Trade BOM Normalizer - quote-desk UI glue. Uses window.TradeBOM (engine) and
// window.TradeBOMQuote (payload builder). Nothing is sent over the network by
// this file; it only prepares a payload the buyer hands to the quote desk.
(function () {
  'use strict';
  var E = window.TradeBOM;
  var Q = window.TradeBOMQuote;
  var $ = function (id) { return document.getElementById(id); };

  var DESK = {
    name: 'Cintra Supply',
    url: 'https://www.cintrasupply.com/bom-pricing',
    // Verified 2026-12-07: POST /api/quote from a GitHub Pages origin is not
    // allowed cross-origin (no Access-Control-Allow-Origin on the response),
    // so the desk's JSON endpoint cannot be called from this static page.
    // The buyer hands the prepared request to the desk's own form instead.
    jsonUrl: 'https://www.cintrasupply.com/api/quote',
    responseNote: 'Quote returned by email in ~15 min during US business hours.'
  };

  var last = null; // last { ok, lines, skipped, body }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function readContact() {
    return {
      contact_name: $('qName').value.trim(),
      contact_email: $('qEmail').value.trim(),
      company: $('qCompany').value.trim()
    };
  }

  function rerun() {
    var res = window.__tbnLastResult;
    if (!res || !res.items || !res.items.length) {
      last = null;
      $('qOut').innerHTML = '<p class="muted">Normalize a takeoff above first; the quote request is built from the normalized lines.</p>';
      setButtons(false);
      return;
    }
    var out = Q.buildQuoteBody(readContact(), res.items, { notes: $('qNote').value.trim() });
    last = out;
    var warnHtml = '';
    if (out.skipped && out.skipped.length) {
      warnHtml = '<details class="issues" open><summary>' + out.skipped.length + ' line' + (out.skipped.length === 1 ? '' : 's') + ' not sent</summary><ul>' +
        out.skipped.map(function (s) { return '<li class="warn">' + esc(s.description) + ': ' + esc(s.reason) + '</li>'; }).join('') + '</ul></details>';
    }
    if (!out.ok) {
      $('qOut').innerHTML = '<p class="warn-text">' + esc(out.errors[0] || 'The request could not be built.') + '</p>' + warnHtml;
      setButtons(false);
      return;
    }
    var total = out.lines.length;
    $('qOut').innerHTML =
      '<div class="stats"><div><b>' + total + '</b> lines to send</div>' +
      '<div><b>' + (out.skipped ? out.skipped.length : 0) + '</b> not sent</div>' +
      '<div><b>By email</b> priced quote from ' + esc(DESK.name) + '</div></div>' +
      '<p class="muted small">The quote desk is a third party. Clicking send hands them your contact details and the list below. They email the priced quote; nothing is ordered and nothing is billed by this tool.</p>' +
      '<table class="grid small"><thead><tr><th>Line</th><th>Qty</th><th>Unit</th><th>Mfr</th><th>Part #</th><th>Description</th></tr></thead><tbody>' +
      out.lines.map(function (l) {
        return '<tr><td>' + esc(l.line_number) + '</td><td class="num">' + esc(l.quantity) + '</td><td>' + esc(l.unit) + '</td><td>' + esc(l.manufacturer) + '</td><td><code>' + esc(l.part_number) + '</code></td><td>' + esc(l.description) + '</td></tr>';
      }).join('') +
      '</tbody></table>' + warnHtml;
    setButtons(true);
  }

  function setButtons(on) {
    $('qDownloadJson').disabled = !on;
    $('qCopyJson').disabled = !on;
    $('qDownloadRfq').disabled = !on;
    $('qOpenDesk').disabled = !on;
  }

  $('qName').addEventListener('input', rerun);
  $('qEmail').addEventListener('input', rerun);
  $('qCompany').addEventListener('input', rerun);
  $('qNote').addEventListener('input', rerun);
  $('qRefresh').addEventListener('click', rerun);

  $('qDownloadJson').addEventListener('click', function () {
    if (!last || !last.ok) return;
    download('quote-request.json', JSON.stringify(last.body, null, 2), 'application/json');
  });
  $('qCopyJson').addEventListener('click', function () {
    if (!last || !last.ok) return;
    var text = JSON.stringify(last.body, null, 2);
    navigator.clipboard.writeText(text).then(function () { flash($('qCopyJson'), 'Copied'); }, function () { flash($('qCopyJson'), 'Clipboard unavailable'); });
  });
  $('qDownloadRfq').addEventListener('click', function () {
    if (!last || !last.ok) return;
    download('rfq-' + (last.body.company ? last.body.company.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'takeoff') + '.txt', buildRfqText(last), 'text/plain');
  });
  $('qOpenDesk').addEventListener('click', function () {
    // Opens the desk's public page in a new tab; the buyer pastes or attaches there.
    window.open(DESK.url, '_blank', 'noopener');
  });

  function flash(btn, text) {
    var old = btn.textContent;
    btn.textContent = text;
    setTimeout(function () { btn.textContent = old; }, 1500);
  }

  function buildRfqText(out) {
    var b = out.body;
    var lines = [
      'Request for quote - material takeoff',
      'Prepared: ' + new Date().toISOString().slice(0, 10),
      'From: ' + b.contact_name + ' <' + b.contact_email + '>' + (b.company ? ', ' + b.company : ''),
      '',
      'Line\tQty\tUnit\tMfr\tPart #\tDescription'
    ];
    out.lines.forEach(function (l) { lines.push([l.line_number, l.quantity, l.unit, l.manufacturer, l.part_number, l.description].join('\t')); });
    lines.push('', 'Notes: ' + b.notes);
    return lines.join('\n');
  }
  window.__tbnQuote = { rerun: rerun, desk: DESK, last: function () { return last; } };
})();
