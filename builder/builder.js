/* Trade BOM Normalizer - white-label profile builder. All logic is client-side; nothing leaves the browser. */
(function () {
  'use strict';
  var E = window.TradeBOM;
  var $ = function (id) { return document.getElementById(id); };

  var SAMPLE = [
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

  var SAMPLE_FIELDS = { erp_part: 'erp_part', vendor_sku: 'vendor_sku', description: 'description', qty: 'order_qty', unit: 'order_unit', location: 'location', line_item: 'line_item', manufacturer: 'manufacturer' };
  var FIELD_HELP = {
    erp_part: 'Part number (falls back to your SKU)',
    vendor_sku: 'Your SKU',
    description: 'Description',
    qty: 'Order quantity',
    unit: 'Order unit',
    location: 'Location / room',
    line_item: 'Line item #',
    manufacturer: 'Manufacturer'
  };

  var ownTakeoff = null; // user-supplied test takeoff text, or null for the built-in sample

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function msg(text, cls) { var el = $('bmsg'); el.textContent = text || ''; el.className = cls || 'muted small'; }

  // ---------- inputs -> config object ----------
  function parseAliases(text) {
    var rows = E.parseDelimited(String(text || '').replace(/^\uFEFF/, '')), out = [];
    if (!rows.length) return out;
    var head = rows[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
    var headered = head.length > 0 && /^(part[_ -]?number|part[_ -]?no|part|partnum|mfr.*)$/.test(head[0]) && /^(your[_ -]?sku|sku|stock[_ -]?(no|num|number|#)|vendor[_ -]?sku|item[_ -]?(code|id))$/.test(head[1] || '');
    var start = headered ? 1 : 0;
    for (var i = start; i < rows.length; i++) {
      var r = rows[i];
      if (!r || r.length < 2) continue;
      var pn = String(r[0] || '').trim(), sku = String(r[1] || '').trim();
      if (!pn || !sku) continue;
      out.push({ part_number: pn, sku: sku });
    }
    return out;
  }

  function parsePackLine(line) {
    // "10 FT stick : EMT CONDUIT"  ->  { qty, unit, packUnit, match }
    var m = /^\s*([\d./]+)\s+([A-Za-z]+)(?:\s+([A-Za-z]+))?\s*:\s*(.+?)\s*$/.exec(line);
    if (!m) return null;
    var qty = E.parseQtyToken(m[1]);
    if (!qty || !(qty.qty > 0)) return null;
    var unit = E.canonicalUnit(m[2]);
    if (!unit.known) return null;
    var terms = m[4].split(/[,;|]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!terms.length) return null;
    var safe = terms.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'); });
    var kind = unit.kind === 'length' ? 'length' : (unit.kind === 'area' ? 'area' : 'count');
    return {
      key: 'rule_' + safe.join('_').replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '').slice(0, 30).toLowerCase() || 'rule',
      desc: line.trim(),
      kind: kind,
      match: '\\b(?:' + safe.join('|') + ')\\b',
      qty: qty.qty,
      unit: String(m[2]).toUpperCase(),
      packUnit: m[3] ? m[3].toLowerCase() : 'pack'
    };
  }

  function parsePackRules(text) {
    var rules = [], bad = [];
    String(text || '').split(/\r?\n/).forEach(function (line, i) {
      if (!line.trim()) return;
      var r = parsePackLine(line);
      if (r) rules.push(r); else bad.push('Pack rule line ' + (i + 1) + ' is not understood: "' + line.trim() + '" (use: quantity unit pack-name : text to match)');
    });
    return { rules: rules, bad: bad };
  }

  function parseColumns(text) {
    var cols = [], bad = [];
    String(text || '').split(/\r?\n/).forEach(function (line, i) {
      var l = line.trim();
      if (!l) return;
      var m = /^(.*?)\s*:\s*([A-Za-z_]+)\s*$/.exec(l);
      if (!m || !m[1] || !SAMPLE_FIELDS[m[2]]) { bad.push('ERP column line ' + (i + 1) + ' is not understood: "' + l + '" (use: label : field)'); return; }
      cols.push({ label: m[1].trim(), field: m[2] });
    });
    return { cols: cols, bad: bad };
  }

  function buildConfig() {
    var aliasRows = parseAliases($('bAliases').value);
    var packs = parsePackRules($('bPacks').value);
    var cols = parseColumns($('bCols').value);
    var cfg = {
      format: 'trade-bom-normalizer/preview-config/v1',
      slug: $('bSlug').value.trim(),
      display_name: $('bName').value.trim(),
      description: 'Profile built with the self-serve white-label builder.',
      version: '1.0.0',
      trade: $('bTrade').value,
      waste_profile: {
        default: num($('bWasteDefault').value), length: num($('bWasteLength').value),
        area: num($('bWasteArea').value), pack: num($('bWastePack').value)
      },
      pack_rules: packs.rules,
      sku_aliases: aliasRows,
      erp_template: { label: ($('bName').value.trim() || 'Custom') + ' ERP export', columns: cols.cols }
    };
    var problems = [];
    ['default', 'length', 'area', 'pack'].forEach(function (k) {
      var v = cfg.waste_profile[k];
      if (v < 0 || v > 100) problems.push('Waste % ' + k + ' must be between 0 and 100.');
    });
    return { cfg: cfg, problems: problems.concat(packs.bad, cols.bad) };
  }

  // Register cfg with the engine and return the merge result. A fresh key per run avoids
  // piling up registered profiles while the user types.
  var lastKey = null;
  function register(cfg) {
    if (lastKey) { delete E.TRADES[lastKey]; delete E.ERP_TEMPLATES[lastKey]; }
    var m = E.mergePreviewConfig(cfg);
    lastKey = m.ok ? 'cfg_' + m.slug : null;
    if (!m.errors) m.errors = [];
    return m;
  }

  function run(m) {
    var res = E.normalizeRows(E.parseDelimited(ownTakeoff === null ? SAMPLE : ownTakeoff), { trade: m.tradeKey });
    E.applyAliases(res.items, m.aliases);
    return res;
  }

  // ---------- render ----------
  function renderPreview(m) {
    var res = run(m);
    var warns = res.issues.filter(function (i) { return i.level === 'warn'; }).length;
    var infos = res.issues.filter(function (i) { return i.level === 'info'; }).length;
    var hits = res.items.filter(function (it) { return it.vendor_sku; }).length;
    $('bStats').innerHTML =
      '<div><b>' + res.items.length + '</b> merged lines</div>' +
      '<div><b>' + hits + '</b> SKU aliases matched</div>' +
      '<div><b>' + warns + '</b> warnings</div>' +
      '<div><b>' + infos + '</b> duplicates merged</div>';
    var html = '<div class="table-scroll" tabindex="0" role="region" aria-label="Preview lines, scrolls horizontally"><table class="grid small"><thead><tr><th>Description</th><th>Part #</th><th>Raw</th><th>Pack rule</th><th class="num">Order qty</th><th>Unit</th><th>Your SKU</th></tr></thead><tbody>';
    res.items.forEach(function (it) {
      html += '<tr><td>' + esc(it.description) + '</td><td><code>' + esc(it.part_number) + '</code></td>' +
        '<td>' + esc(it.qty_raw + ' ' + it.unit_raw) + '</td><td>' + esc(it.pack_rule || '-') + '</td>' +
        '<td class="num"><b>' + it.order_qty + '</b></td><td>' + esc(it.order_unit) + '</td><td><code>' + esc(it.vendor_sku || '') + '</code></td></tr>';
    });
    html += '</tbody></table></div>';
    if (res.issues.length) {
      html += '<details class="issues"' + (warns ? ' open' : '') + '><summary>' + res.issues.length + ' issue' + (res.issues.length === 1 ? '' : 's') + '</summary><ul>';
      res.issues.forEach(function (i) { html += '<li class="' + esc(i.level) + '">Row ' + esc(i.row) + ': ' + esc(i.msg) + '</li>'; });
      html += '</ul></details>';
    }
    if (ownTakeoff !== null) html += '<p class="muted small">Showing your test takeoff. Use "Back to sample takeoff" to return to the built-in sample.</p>';
    $('bOut').innerHTML = html;
  }

  function renderExportPreview(m) {
    var res = run(m);
    return E.toERP(res.items, m.templateKey);
  }

  function update() {
    var b = buildConfig();
    var m = register(b.cfg);
    // Local parse problems name the exact line, so they lead. Engine errors add the
    // structural ones (empty alias list, empty pack rules, unknown trade).
    var problems = b.problems.slice();
    m.errors.forEach(function (e) { problems.push(e); });
    if (problems.length) {
      $('bStats').innerHTML = '';
      $('bOut').innerHTML = '<p class="muted">Fix the problem shown below the ERP columns to see the preview.</p>';
      $('profileOut').value = '';
      $('bDownload').disabled = true;
      $('bCopyMail').disabled = true;
      msg(problems[0] + (problems.length > 1 ? ' (+' + (problems.length - 1) + ' more)' : ''), 'err');
      return;
    }
    $('bDownload').disabled = false;
    $('bCopyMail').disabled = false;
    renderPreview(m);
    var cfgOut = b.cfg;
    cfgOut.erp_template.label = m.template_label;
    $('profileOut').value = JSON.stringify(cfgOut, null, 2);
    msg('Profile validates. ' + m.pack_rule_count + ' pack rules (' + b.cfg.pack_rules.length + ' yours), ' + m.alias_rows.length + ' SKU aliases, ' + b.cfg.erp_template.columns.length + ' export columns.', 'ok');
  }

  // ---------- events ----------
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  ['bName', 'bSlug', 'bTrade', 'bAliases', 'bPacks', 'bCols', 'bWasteDefault', 'bWasteLength', 'bWasteArea', 'bWastePack'].forEach(function (id) {
    on(id, 'input', update); on(id, 'change', update);
  });

  function readFile(input, cb) {
    var f = input.files && input.files[0];
    if (!f) return;
    f.text().then(cb).catch(function () { msg('Could not read that file.', 'err'); });
    input.value = '';
  }
  on('bAliasFile', 'change', function (ev) {
    readFile(ev.target, function (t) {
      var rows = parseAliases(t);
      if (!rows.length) { msg('No alias rows found. Use two columns: part number, your SKU.', 'err'); return; }
      $('bAliases').value = 'part_number,your_sku\n' + rows.map(function (r) { return r.part_number + ',' + r.sku; }).join('\n');
      msg('Imported ' + rows.length + ' alias rows.', 'ok');
      update();
    });
  });
  on('bAliasPreset', 'click', function () {
    $('bAliases').value = 'part_number,your_sku\nEMT-075,34-075-EMT\nTHHN12BLK,W-12-BLK\nMC122,C-MC-12-2';
    update();
  });
  on('bPackPreset', 'click', function () {
    $('bPacks').value = '10 FT stick : EMT CONDUIT\n500 FT spool : THHN, XHHW\n25 EA box : JUNCTION BOX';
    update();
  });
  on('bColPreset', 'click', function () {
    $('bCols').value = 'Part Number : erp_part\nYour SKU : vendor_sku\nQty Ordered : qty\nUOM : unit';
    update();
  });
  on('bOwnFile', 'change', function (ev) {
    readFile(ev.target, function (t) {
      if (!String(t).trim()) { msg('That file is empty.', 'err'); return; }
      ownTakeoff = String(t);
      update();
    });
  });
  on('bResetSample', 'click', function () { ownTakeoff = null; update(); });
  on('bRun', 'click', update);
  on('bDownload', 'click', function () {
    var text = $('profileOut').value;
    if (!text) return;
    var name = (E.sanitizeSlug($('bSlug').value) || 'profile') + '-profile.json';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });
  on('bCopyMail', 'click', function () {
    var m = register(buildConfig().cfg);
    if (!m.ok) return;
    var csv = renderExportPreview(m);
    var lines = csv.split('\n');
    var text = [
      'Subject: Trade BOM Normalizer white-label - profile for ' + m.display_name,
      '',
      'Please quote the fixed-price white-label build for the attached profile.',
      'Profile: ' + $('profileOut').value.split('\n').length + ' lines of JSON, attached as ' + (E.sanitizeSlug($('bSlug').value) || 'profile') + '-profile.json',
      'Base trade: ' + $('bTrade').value,
      'Pack rules: ' + m.pack_rule_count + ' (' + buildConfig().cfg.pack_rules.length + ' yours)',
      'Export columns: ' + m.template_label,
      '',
      'First lines of the export the profile produces on the sample takeoff:',
      lines.slice(0, 5).join('\n')
    ].join('\n');
    navigator.clipboard.writeText(text).then(function () {
      msg('Summary copied. Attach the downloaded profile file and send it to info@cincinnatusmanagement.com.', 'ok');
    }).catch(function () { msg('Clipboard unavailable. Copy from the profile box instead.', 'err'); });
  });
  $('bSlug').addEventListener('blur', function () {
    if (!$('bSlug').value.trim() && $('bName').value.trim()) { $('bSlug').value = $('bName').value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); update(); }
  });

  update();
})();
