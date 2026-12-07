// Trade BOM Normalizer - quote-desk UI glue. Uses window.TradeBOM (engine) and
// window.TradeBOMQuote (handoff builder). Nothing is sent over the network by
// this file; the buyer sends the prepared RFQ from their own mail client.
(function () {
  'use strict';
  var E = window.TradeBOM;
  var Q = window.TradeBOMQuote;
  var $ = function (id) { return document.getElementById(id); };

  var last = null; // last handoff { ok, lines, skipped, desk, csv, subject, body, mailto }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }

  function readContact() {
    return {
      contact_name: $('qName').value.trim(),
      contact_email: $('qEmail').value.trim(),
      company: $('qCompany').value.trim()
    };
  }
  function readDesk() { return $('qDesk').value; }

  function fillDeskSelect() {
    var sel = $('qDesk');
    var cur = sel.value;
    sel.innerHTML = Q.listDesks().map(function (d) {
      return '<option value="' + d.id + '">' + esc(d.name) + '</option>';
    }).join('');
    sel.value = Q.getDesk(cur) ? cur : Q.DEFAULT_DESK;
  }

  function deskNote(d) {
    return '<p class="muted small">Quote desk: <a href="' + esc(d.url) + '" target="_blank" rel="noopener">' + esc(d.name) + '</a>' +
      ' &mdash; third party, not affiliated with Cincinnatus; page checked ' + esc(d.verified) + '. ' + esc(d.note) +
      ' Accepts: ' + esc(d.formats) + '. When you send, they get your name, email, company and the line list; the priced quote comes back from them. Nothing is ordered or billed here.</p>';
  }

  function rerun() {
    var res = window.__tbnLastResult;
    var desk = Q.getDesk(readDesk());
    // The link must point at the selected desk at all times, not only on click.
    $('qOpenDesk').href = desk.url;
    if (!res || !res.items || !res.items.length) {
      last = null;
      $('qOut').innerHTML = deskNote(desk) + '<p class="muted">Normalize a takeoff above first; the RFQ is built from the normalized lines.</p>';
      setButtons(false);
      return;
    }
    var out = Q.buildHandoff(readContact(), res.items, { notes: $('qNote').value.trim(), desk: desk.id });
    last = out;
    var warnHtml = '';
    if (out.skipped && out.skipped.length) {
      warnHtml = '<details class="issues" open><summary>' + out.skipped.length + ' line' + (out.skipped.length === 1 ? '' : 's') + ' not sent</summary><ul>' +
        out.skipped.map(function (s) { return '<li class="warn">' + esc(s.description) + ': ' + esc(s.reason) + '</li>'; }).join('') + '</ul></details>';
    }
    if (!out.ok) {
      $('qOut').innerHTML = deskNote(desk) + '<p class="warn-text">' + esc(out.errors[0] || 'The RFQ could not be built.') + '</p>' + warnHtml;
      setButtons(false);
      return;
    }
    var total = out.lines.length;
    // When the email body is only a summary (long takeoffs, see BODY_ENCODED_LIMIT
    // in quote.js), the desk can only price from the CSV - say so, prominently.
    var attachHtml = out.bodyListsLines ? '' :
      '<p class="warn-text"><b>Attach the CSV before you send.</b> This takeoff is too long for an email link, ' +
      'so the draft carries a summary by unit only. The desk needs the full list: download the CSV below and add it as an attachment.</p>';
    $('qOut').innerHTML = deskNote(desk) + attachHtml +
      '<div class="stats"><div><b>' + total + '</b> lines to send</div>' +
      '<div><b>' + (out.skipped ? out.skipped.length : 0) + '</b> not sent</div>' +
      '<div><b>By email</b> to ' + esc(desk.name) + '</div></div>' +
      '<p class="muted small">The email draft is prepared below. Nothing is sent until you press send in your own mail client; the CSV is attached or uploaded on the desk\u2019s page.</p>' +
      '<table class="grid small"><thead><tr><th>Line</th><th>Qty</th><th>Unit</th><th>Mfr</th><th>Part #</th><th>Description</th></tr></thead><tbody>' +
      out.lines.map(function (l) {
        return '<tr><td>' + esc(l.line_number) + '</td><td class="num">' + esc(l.quantity) + '</td><td>' + esc(l.unit) + '</td><td>' + esc(l.manufacturer) + '</td><td><code>' + esc(l.part_number) + '</code></td><td>' + esc(l.description) + '</td></tr>';
      }).join('') +
      '</tbody></table>' + warnHtml;
    setButtons(true);
  }

  function setButtons(on) {
    $('qEmailRfq').disabled = !on;
    $('qCopyBody').disabled = !on;
    $('qDownloadCsv').disabled = !on;
    $('qDownloadRfq').disabled = !on;
    $('qOpenDesk').classList.toggle('disabled', !on);
  }

  function fileName(ext) {
    var c = last && last.body ? readContact() : {};
    var who = slug(c.company) || slug(c.contact_name) || 'takeoff';
    return 'rfq-' + who + '.' + ext;
  }

  $('qDesk').addEventListener('change', rerun);
  $('qName').addEventListener('input', rerun);
  $('qEmail').addEventListener('input', rerun);
  $('qCompany').addEventListener('input', rerun);
  $('qNote').addEventListener('input', rerun);
  $('qRefresh').addEventListener('click', rerun);

  $('qEmailRfq').addEventListener('click', function () {
    if (!last || !last.ok) return;
    // Opens the buyer's mail client with the draft; the CSV still needs attaching.
    window.location.href = last.mailto;
    flash($('qEmailRfq'), last.bodyListsLines ? 'Draft opened - attach the CSV' : 'Draft opened - you MUST attach the CSV');
  });

  $('qCopyBody').addEventListener('click', function () {
    if (!last || !last.ok) return;
    var text = 'To: ' + last.desk.email + '\nSubject: ' + last.subject + '\n\n' + last.body;
    navigator.clipboard.writeText(text).then(function () { flash($('qCopyBody'), 'Copied'); }, function () { flash($('qCopyBody'), 'Clipboard unavailable'); });
  });

  $('qDownloadCsv').addEventListener('click', function () {
    if (!last || !last.ok) return;
    download(fileName('csv'), last.csv, 'text/csv;charset=utf-8');
  });

  $('qDownloadRfq').addEventListener('click', function () {
    if (!last || !last.ok) return;
    download(fileName('txt'), last.body, 'text/plain;charset=utf-8');
  });

  function flash(btn, text) {
    var old = btn.textContent;
    btn.textContent = text;
    setTimeout(function () { btn.textContent = old; }, 2200);
  }

  fillDeskSelect();
  window.__tbnQuote = { rerun: rerun, desk: function () { return Q.getDesk(readDesk()); }, last: function () { return last; } };
})();
