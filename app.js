/* Trade BOM Normalizer - UI glue. All logic is client-side; nothing leaves the browser. */
(function () {
  'use strict';
  var E = window.TradeBOM;
  var $ = function (id) { return document.getElementById(id); };
  var state = { result: null, template: 'generic', trade: 'electrical', aliases: {} };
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

  // ---------- persistence ----------
  var LS_ALIASES = 'tbn.aliases.v1', LS_RULES = 'tbn.rules.v1', LS_PROFILE = 'tbn.profile.v1';
  var LS_CONFIG_ALIASES = 'tbn.configAliases.v1';
  function loadJSON(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  // ---------- DOM builder (no innerHTML: user CSV data only ever lands in textContent) ----------
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) { Object.keys(attrs).forEach(function (k) { if (k === 'class') { n.className = attrs[k]; } else if (k === 'colspan') { n.setAttribute('colspan', attrs[k]); } else { n.setAttribute(k, attrs[k]); } }); }
    if (children != null) { (Array.isArray(children) ? children : [children]).forEach(function (c) { n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); }); }
    return n;
  }
  function clear(n) { while (n.firstChild) { n.removeChild(n.firstChild); } }

  // ---------- aliases (vendor SKU alias map) ----------
  function renderAliases() {
    var keys = Object.keys(state.aliases);
    var host = $('aliasRows');
    clear(host);
    if (!keys.length) {
      host.appendChild(el('tr', null, el('td', { colspan: '4', class: 'muted' }, 'No aliases yet. Add one below or import a catalog CSV (columns: part number, your SKU).')));
    } else {
      keys.forEach(function (k) {
        var v = state.aliases[k];
        var pretty = k.split('|');
        var btn = el('button', { class: 'link', 'data-del': k }, 'remove');
        host.appendChild(el('tr', null, [
          el('td', null, el('code', null, pretty[1] || '')),
          el('td', null, el('code', null, pretty[0] || '')),
          el('td', null, el('code', null, v)),
          el('td', null, btn)
        ]));
      });
    }
    $('aliasCount').textContent = keys.length;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  $('aliasAdd').addEventListener('click', function () {
    var pn = $('aliasPn').value.trim(), sku = $('aliasSku').value.trim();
    if (!pn || !sku) return;
    state.aliases[E.aliasKey(pn, '')] = sku;
    save(LS_ALIASES, state.aliases); renderAliases();
    $('aliasPn').value = ''; $('aliasSku').value = '';
    if (state.result) rerun();
  });
  $('aliasRows').addEventListener('click', function (ev) {
    var k = ev.target && ev.target.getAttribute('data-del');
    if (!k) return; delete state.aliases[k]; save(LS_ALIASES, state.aliases); renderAliases(); if (state.result) rerun();
  });
  $('aliasImport').addEventListener('change', function (ev) {
    var f = ev.target.files[0]; if (!f) return;
    f.text().then(function (t) {
      var rows = E.parseDelimited(t), n = 0;
      rows.forEach(function (r) {
        if (r.length >= 2 && r[0].trim() && r[1].trim()) { state.aliases[E.aliasKey(r[0].trim(), '')] = r[1].trim(); n++; }
      });
      save(LS_ALIASES, state.aliases); renderAliases(); $('aliasImportMsg').textContent = 'Imported ' + n + ' rows.'; if (state.result) rerun();
    });
    ev.target.value = '';
  });
  $('aliasExport').addEventListener('click', function () {
    var lines = ['part_number,vendor_sku'];
    Object.keys(state.aliases).forEach(function (k) { var p = k.split('|'); lines.push('"' + (p[0] || '').replace(/"/g, '""') + '","' + state.aliases[k].replace(/"/g, '""') + '"'); });
    download('vendor-sku-aliases.csv', lines.join('\n'), 'text/csv');
  });
  $('aliasExportJson').addEventListener('click', function () {
    var blob = { format: 'trade-bom-normalizer/aliases/v1', exported: new Date().toISOString(), aliases: state.aliases };
    download('vendor-sku-aliases.json', JSON.stringify(blob, null, 2), 'application/json');
  });
  $('aliasImportJson').addEventListener('change', function (ev) {
    var f = ev.target.files[0]; if (!f) return;
    f.text().then(function (t) {
      try {
        var o = JSON.parse(t); var a = o.aliases || o; var n = 0;
        Object.keys(a).forEach(function (k) { if (a[k]) { state.aliases[k] = a[k]; n++; } });
        save(LS_ALIASES, state.aliases); renderAliases(); $('aliasImportMsg').textContent = 'Restored ' + n + ' aliases.';
      } catch (e) { $('aliasImportMsg').textContent = 'Could not read that JSON.'; }
    });
    ev.target.value = '';
  });

  // ---------- input ----------
  $('fileInput').addEventListener('change', function (ev) {
    var f = ev.target.files[0]; if (!f) return;
    f.text().then(function (t) { $('input').value = t; $('fileName').textContent = f.name; });
    ev.target.value = '';
  });
  $('sampleBtn').addEventListener('click', function () {
    $('input').value = SAMPLE; $('fileName').textContent = 'sample electrical takeoff'; rerun();
  });
  $('clearBtn').addEventListener('click', function () { $('input').value = ''; $('fileName').textContent = ''; clear($('out')); state.result = null; });

  ['trade', 'waste'].forEach(function (id) { $(id).addEventListener('change', rerun); });
  $('template').addEventListener('change', function () { state.template = $('template').value; if (state.result) renderExport(); });

  $('run').addEventListener('click', rerun);

  function rerun() {
    var text = $('input').value;
    if (!text.trim()) { var host = $('out'); clear(host); host.appendChild(el('p', { class: 'muted' }, 'Paste a BOM or load a file to begin.')); return; }
    state.trade = $('trade').value;
    var wasteSel = $('waste').value;
    var opts = { trade: state.trade };
    if (wasteSel === 'none') opts.wasteOverride = 0;
    if (wasteSel === 'double') opts.wasteOverride = null; // handled below
    var rows = E.parseDelimited(text);
    if (wasteSel === 'double') { opts.wasteOverride = undefined; opts.wasteMultiplier = 2; }
    var res = E.normalizeRows(rows, opts);
    if (wasteSel === 'double') res.items.forEach(function (it) { it.waste_pct *= 2; it.order_qty = it.pack_rule ? E.roundTo(it.qty_base * (1 + it.waste_pct / 100), E.TRADES[state.trade].packs.filter(function (p) { return p.key === it.pack_rule; })[0].qty) : it.qty_base * (1 + it.waste_pct / 100); });
    applyAliases(res);
    state.result = res;
    render(res);
  }

  function applyAliases(res) {
    var hits = 0;
    res.items.forEach(function (it) {
      var a = state.aliases[E.aliasKey(it.part_number, '')] || state.aliases[E.aliasKey(it.part_number, it.description)];
      it.vendor_sku = a || '';
      if (a) hits++;
    });
    res.aliasHits = hits;
  }

  function render(res) {
    var items = res.items, issues = res.issues;
    var countLevel = function (lvl) { return issues.filter(function (i) { return i.level === lvl; }).length; };
    var stat = function (v, label) { return el('div', null, [el('b', null, v), label]); };
    var out = $('out');
    clear(out);
    out.appendChild(el('div', { class: 'stats' }, [
      stat(items.length, ' merged lines'),
      stat(countLevel('info'), ' duplicates merged'),
      stat(countLevel('warn'), ' warnings'),
      stat(res.aliasHits || 0, ' SKU aliases matched'),
      stat($('template').selectedOptions[0].textContent, ' export')
    ]));
    var thead = el('thead', null, el('tr', null, ['Row(s)', 'Description', 'Part #', 'Raw', 'Base', 'Waste', 'Pack rule', 'Order qty', 'Unit', 'Your SKU'].map(function (h, idx) {
      return idx === 7 ? el('th', { class: 'num' }, h) : el('th', null, h);
    })));
    var tbody = el('tbody');
    items.forEach(function (it) {
      var warn = issues.some(function (i) { return i.row === it.row && i.level === 'warn'; });
      var r4 = function (x) { return Math.round(x * 1e4) / 1e4; };
      tbody.appendChild(el('tr', warn ? { class: 'warn' } : null, [
        el('td', null, it.rows.join(', ')),
        el('td', null, it.description),
        el('td', null, el('code', null, it.part_number)),
        el('td', null, it.qty_raw + ' ' + it.unit_raw),
        el('td', null, r4(it.qty_base) + ' ' + it.unit_base),
        el('td', null, it.waste_pct + '%'),
        el('td', null, it.pack_rule || '-'),
        el('td', { class: 'num' }, el('b', null, it.order_qty)),
        el('td', null, it.order_unit),
        el('td', null, el('code', null, it.vendor_sku || ''))
      ]));
    });
    out.appendChild(el('table', { class: 'grid' }, [thead, tbody]));
    if (issues.length) {
      var list = el('ul');
      issues.forEach(function (i) { list.appendChild(el('li', { class: i.level }, 'Row ' + i.row + ': ' + i.msg)); });
      var det = el('details', { class: 'issues' }, [el('summary', null, issues.length + ' issue' + (issues.length === 1 ? '' : 's')), list]);
      if (issues.some(function (i) { return i.level === 'warn'; })) { det.open = true; }
      out.appendChild(det);
    }
    renderExport();
    // Hand the result to the optional quote-desk step (quote/ui.js), if loaded.
    window.__tbnLastResult = res;
    if (window.__tbnQuote) window.__tbnQuote.rerun();
  }

  function renderExport() {
    var res = state.result; if (!res) return;
    var csv = E.toERP(res.items, state.template);
    $('exportText').value = csv;
    $('dlErp').onclick = function () { download('bom-' + state.template + '.csv', csv, 'text/csv'); };
    $('dlFull').onclick = function () { download('bom-normalized.csv', E.toCSV(res.items, res.issues), 'text/csv'); };
    var rfq = buildRFQ(res);
    $('rfqText').value = rfq;
    $('copyRfq').onclick = function () { navigator.clipboard.writeText(rfq).then(function () { $('copyRfq').textContent = 'Copied'; setTimeout(function () { $('copyRfq').textContent = 'Copy RFQ text'; }, 1500); }); };
    $('dlRfq').onclick = function () { download('rfq.txt', rfq, 'text/plain'); };
  }

  function buildRFQ(res) {
    var lines = ['Request for Quote - material takeoff', 'Prepared: ' + new Date().toISOString().slice(0, 10), '', 'Qty\tUnit\tPart #\tYour SKU\tDescription\tLocation'];
    res.items.forEach(function (it) { lines.push([it.order_qty, it.order_unit, it.part_number, it.vendor_sku || '', it.description, it.location].join('\t')); });
    return lines.join('\n');
  }

  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ---------- preview distributor config loader (?config=<slug>) ----------
  // Fetches configs/preview-<slug>.json, registers its trade profile / ERP
  // template / SKU aliases through E.mergePreviewConfig, and updates the UI.
  // Never half-applies: the merge is validated first, and a bad or missing
  // config falls back to the default tool state.
  function applyPreviewConfig(cfg) {
    var m = E.mergePreviewConfig(cfg);
    if (!m.ok) return m;
    state.config = m;
    // Remove aliases a previous config added so switching previews swaps
    // catalogs cleanly; manually entered user aliases are untouched.
    loadJSON(LS_CONFIG_ALIASES, []).forEach(function (k) { delete state.aliases[k]; });
    var added = [];
    Object.keys(m.aliases).forEach(function (k) { state.aliases[k] = m.aliases[k]; added.push(k); });
    save(LS_CONFIG_ALIASES, added);
    save(LS_ALIASES, state.aliases);
    renderAliases();
    // Trade select: profile choice first, then its base trade as fallback.
    var opt = document.createElement('option');
    opt.value = m.tradeKey;
    opt.textContent = m.display_name + ' profile';
    $('trade').appendChild(opt);
    $('trade').value = m.tradeKey;
    state.trade = m.tradeKey;
    save(LS_PROFILE, m.tradeKey);
    // Template select: registered custom template.
    var topt = document.createElement('option');
    topt.value = m.templateKey;
    topt.textContent = m.template_label;
    $('template').appendChild(topt);
    $('template').value = m.templateKey;
    state.template = m.templateKey;
    renderConfigBanner(m);
    return m;
  }

  function renderConfigBanner(m) {
    var el = $('configBanner');
    if (!el) return;
    el.hidden = false;
    $('configBannerName').textContent = m.display_name;
    $('configBannerMeta').textContent =
      m.tradeKey + ' — ' + m.pack_rule_count + ' pack rules (' + (m.pack_rule_count - m.base_pack_count) + ' profile-specific)' +
      ', ' + m.alias_rows.length + ' SKU aliases preloaded, export: ' + m.template_label;
    var wl = $('white-label');
    if (wl) {
      var h2 = wl.querySelector('h2');
      if (h2 && !h2.dataset.orig) h2.dataset.orig = h2.textContent;
      h2.textContent = 'White-label build for your supply house — previewing: ' + m.display_name;
      var p = document.getElementById('configDesc');
      if (p) { p.hidden = false; p.textContent = m.description || ''; }
    }
  }

  function loadPreviewConfig(slug) {
    return fetch('configs/preview-' + slug + '.json')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (cfg) {
        var m = applyPreviewConfig(cfg);
        if (!m.ok) throw new Error(m.errors.join('; '));
        return m;
      })
      .catch(function (err) {
        var el = $('configBanner');
        if (el) { el.hidden = false; $('configBannerName').textContent = 'Unknown preview config "' + slug + '"'; $('configBannerMeta').textContent = 'Falling back to the default tool (' + err.message + ').'; }
        return null;
      });
  }

  // ---------- init ----------
  state.aliases = loadJSON(LS_ALIASES, {});
  renderAliases();
  var t = loadJSON(LS_PROFILE, null);
  if (t && E.TRADES[t]) $('trade').value = t;
  $('trade').addEventListener('change', function () { save(LS_PROFILE, $('trade').value); });
  var slug = E.parseConfigQuery(window.location.search);
  if (slug) loadPreviewConfig(slug);
})();
