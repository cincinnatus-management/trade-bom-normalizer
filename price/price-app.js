/* Price File Cleaner - UI glue. All logic is client-side; nothing leaves the browser.
 * User file data is only ever placed with textContent / .value, never innerHTML. */
(function () {
  'use strict';
  var P = window.PriceClean;
  var $ = function (id) { return document.getElementById(id); };
  var state = { result: null, rules: {}, header: [], delimiter: ',' };

  var SAMPLE = [
    'Part Number,Description,UOM,List Price,Cost,Price Break Qty,Vendor Code',
    'E-2401-THHN,"THHN 12 AWG Black 500FT Roll",RL, $182.40 , 121.60 ,1,ACME',
    'e-2402-thhn,"THHN 12 AWG Red 500FT Roll",FT.,182.40,121.60,5,ACME',
    'EMT-100,"EMT Conduit 1in x 10FT",RL,78.90,52.60,1,ACME',
    'BOX-4S,"4 Square Box 2-1/8 Deep",EACH,4.25,2.83,10,ACME',
    'SW-1,"Single Pole Switch",N/A,N/A,-,1,ACME'
  ].join('\n');

  var SAMPLE_RULES = {
    version: 1,
    vendor: 'Acme Wire & Cable (sample)',
    numericColumns: ['List Price', 'Cost'],
    integerColumns: ['Price Break Qty'],
    requiredColumns: ['Part Number', 'UOM', 'List Price'],
    upperColumns: ['Part Number', 'UOM'],
    valueMaps: { UOM: { 'FT.': 'FT' } }
  };

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k === 'checked') n.checked = !!attrs[k];
      else if (k === 'disabled') n.disabled = !!attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c === null || c === undefined || c === false) return; n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function baseName() {
    var m = ($('pcFileName').dataset.name || 'price-file').replace(/\.[^.]+$/, '');
    return (m || 'price-file').replace(/[^\w.\- ]+/g, '_');
  }
  function snake(s) { return String(s || 'vendor').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'vendor'; }

  function readInput() {
    var text = $('pcInput').value;
    if (!text.trim()) return null;
    var delim = P.detectDelimiter(text);
    var table = P.parseDelimited(text, delim);
    if (!table.length) return null;
    return { text: text, delim: delim, header: table[0].map(function (h) { return String(h).trim(); }) };
  }

  // ---------- rules <-> form ----------
  var LIST_KEYS = ['numericColumns', 'integerColumns', 'requiredColumns', 'upperColumns'];
  var ROWS = [
    { key: 'numericColumns', label: 'Plain number' },
    { key: 'integerColumns', label: 'Whole number' },
    { key: 'requiredColumns', label: 'Must not be blank' },
    { key: 'upperColumns', label: 'Upper-case' }
  ];

  function collectRules() {
    var r = {
      version: 1,
      vendor: $('pcVendor').value.trim(),
      trimWhitespace: $('pcTrim').checked,
      fixCurlyQuotes: $('pcCurly').checked,
      collapseInternalSpaces: $('pcCollapse').checked,
      decimalMark: $('pcDecimal').value,
      numericColumns: [], integerColumns: [], requiredColumns: [], upperColumns: [],
      valueMaps: {}
    };
    var saved = state.rules;
    // Start from the checkboxes for every column on screen, so unchecking a box really
    // removes that rule. Rules for columns the current file does not show are carried
    // over, so a loaded rule file is not silently emptied by loading a smaller file.
    LIST_KEYS.forEach(function (k) {
      (saved[k] || []).forEach(function (name) {
        if (state.header.indexOf(name) < 0 && r[k].indexOf(name) < 0) r[k].push(name);
      });
    });
    state.header.forEach(function (name) {
      ROWS.forEach(function (row) {
        var box = $('pc_' + row.key + '_' + state.header.indexOf(name));
        if (!box) return;
        var i = r[row.key].indexOf(name);
        if (box.checked && i < 0) r[row.key].push(name);
        else if (!box.checked && i >= 0) r[row.key].splice(i, 1);
      });
    });
    Object.keys((saved.valueMaps || {})).forEach(function (col) { r.valueMaps[col] = {}; Object.keys(saved.valueMaps[col]).forEach(function (from) { r.valueMaps[col][from] = saved.valueMaps[col][from]; }); });
    return r;
  }

  function renderColumns() {
    var host = $('pcColumns'), mapCol = $('pcMapCol');
    host.textContent = '';
    mapCol.textContent = '';
    if (!state.header.length) { host.appendChild(el('p', { class: 'muted small', text: 'Load a file to see its columns.' })); return; }
    state.header.forEach(function (name, idx) {
      mapCol.appendChild(el('option', { value: String(idx), text: name }));
    });
    var table = el('table', { class: 'grid', 'aria-label': 'Column rules' });
    var thead = el('thead'), hr = el('tr');
    hr.appendChild(el('th', { text: 'Column' }));
    ROWS.forEach(function (row) { hr.appendChild(el('th', { text: row.label })); });
    thead.appendChild(hr); table.appendChild(thead);
    var tbody = el('tbody');
    state.header.forEach(function (name, idx) {
      var tr = el('tr');
      tr.appendChild(el('td', { text: name }));
      ROWS.forEach(function (row) {
        var td = el('td'), on = (state.rules[row.key] || []).indexOf(name) >= 0;
        td.appendChild(el('input', { type: 'checkbox', id: 'pc_' + row.key + '_' + idx, checked: on, 'aria-label': row.label + ': ' + name }));
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody); host.appendChild(table);
    renderMaps();
  }

  function renderMaps() {
    var host = $('pcMapList');
    host.textContent = '';
    var maps = state.rules.valueMaps || {}, any = false;
    Object.keys(maps).forEach(function (col) {
      Object.keys(maps[col]).forEach(function (from) {
        any = true;
        var chip = el('label');
        chip.appendChild(el('span', { text: col + ': ' + from + ' \u2192 ' + maps[col][from] + ' ' }));
        var x = el('button', { type: 'button', class: 'link', text: 'remove', 'aria-label': 'Remove replacement ' + from });
        x.onclick = function () { delete state.rules.valueMaps[col][from]; if (!Object.keys(state.rules.valueMaps[col]).length) delete state.rules.valueMaps[col]; renderMaps(); };
        chip.appendChild(x); host.appendChild(chip);
      });
    });
    if (!any) host.appendChild(el('span', { class: 'muted small', text: 'No replacements yet.' }));
  }

  function applyRulesToForm(rules) {
    var r = P.normalizeRules(rules);
    $('pcVendor').value = r.vendor || '';
    $('pcTrim').checked = !!r.trimWhitespace;
    $('pcCurly').checked = !!r.fixCurlyQuotes;
    $('pcCollapse').checked = !!r.collapseInternalSpaces;
    $('pcDecimal').value = r.decimalMark;
    state.rules = r;
    // Rebuild the column boxes so they show the loaded rule file's choices.
    renderColumns();
    // maxLengths / padColumns / extraColumns are honoured by the engine and round-trip
    // through save/download, but have no form control; they are preserved in state.rules.
    ['maxLengths', 'padColumns', 'extraColumns'].forEach(function (k) { if (rules && rules[k]) state.rules[k] = rules[k]; });
  }

  // ---------- run ----------
  function run() {
    var input = readInput();
    var out = $('pcOut'), log = $('pcLog'), stats = $('pcStats'), openList = $('pcOpen');
    stats.hidden = true; $('pcOpenTitle').hidden = true; openList.textContent = '';
    $('pcDownload').disabled = true; $('pcDownloadLog').disabled = true;
    state.result = null;
    if (!input) {
      out.value = ''; log.value = '';
      $('pcRulesMsg').textContent = 'Load a price file first.';
      return;
    }
    var rules = collectRules();
    state.rules = rules;
    var res = P.clean(input.text, rules, input.delim);
    state.result = res;
    if (res.error) { out.value = ''; log.value = res.error; $('pcRulesMsg').textContent = res.error; return; }
    var csv = P.toCleanCSV(res);
    var preview = csv.split('\n').slice(0, 201).join('\n');
    out.value = preview + (csv.split('\n').length > 201 ? '\n\u2026' : '');
    var text = P.toChangeLog(res, rules.vendor);
    log.value = text;
    stats.hidden = false;
    stats.textContent = '';
    stats.appendChild(el('span', {}, [el('b', { text: String(res.summary.rows) }), ' rows']));
    stats.appendChild(el('span', {}, [el('b', { text: String(res.summary.columns) }), ' columns']));
    stats.appendChild(el('span', {}, [el('b', { text: String(res.summary.changes) }), ' cells changed']));
    stats.appendChild(el('span', { class: res.summary.open ? 'bad' : '' }, [el('b', { text: String(res.summary.open) }), ' open items']));
    stats.appendChild(el('span', { text: 'Decimal mark: ' + (res.summary.decimalMark === ',' ? 'comma' : 'point') }));
    if (res.open.length) {
      $('pcOpenTitle').hidden = false;
      var shown = {};
      res.open.slice(0, 500).forEach(function (o) {
        var key = o.column + '|' + o.rule;
        if (shown[key]) return; shown[key] = true;
        var count = res.open.filter(function (x) { return x.column === o.column && x.rule === o.rule; }).length;
        openList.appendChild(el('li', { class: 'warn', text: o.column + ' (' + o.rule + (count > 1 ? ', ' + count + ' rows' : '') + '): ' + o.detail }));
      });
      if (res.open.length > 500) openList.appendChild(el('li', { class: 'info', text: 'Showing the first 500 open items; the change log download lists all ' + res.open.length + '.' }));
    }
    $('pcDownload').disabled = false; $('pcDownloadLog').disabled = false;
    $('pcRulesMsg').textContent = '';
  }

  // ---------- wiring ----------
  function loadText(text, name) {
    $('pcInput').value = text;
    $('pcFileName').textContent = name ? 'Loaded: ' + name : '';
    if (name) $('pcFileName').dataset.name = name;
    var input = readInput();
    state.header = input ? input.header : [];
    renderColumns();
    run();
  }

  $('pcFile').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () { loadText(String(rd.result), f.name); };
    rd.readAsText(f);
    e.target.value = '';
  });
  $('pcSample').onclick = function () {
    // The sample carries its own starter rule file, so it replaces any rule file already
    // loaded. Say so instead of letting a loaded rule file appear to vanish.
    applyRulesToForm(SAMPLE_RULES);
    loadText(SAMPLE, 'sample-price-file.csv');
    $('pcRulesMsg').textContent = 'Sample loaded with its starter rule file. Any rule file you had loaded was replaced; load it again to apply it to your own file.';
  };
  $('pcClear').onclick = function () {
    $('pcInput').value = ''; $('pcFileName').textContent = ''; delete $('pcFileName').dataset.name;
    state.header = []; state.result = null;
    renderColumns(); run();
  };
  $('pcInput').addEventListener('input', function () {
    var input = readInput();
    state.header = input ? input.header : [];
    renderColumns();
  });
  $('pcMapAdd').onclick = function () {
    var idx = $('pcMapCol').value, from = $('pcMapFrom').value.trim(), to = $('pcMapTo').value;
    var msg = $('pcMapMsg');
    if (state.header.length === 0) { msg.textContent = 'Load a file first.'; return; }
    if (from === '') { msg.textContent = 'Type the value the vendor sends.'; return; }
    if (to === '') { msg.textContent = 'Type the value your import wants.'; return; }
    var col = state.header[Number(idx)];
    state.rules = collectRules();
    state.rules.valueMaps[col] = state.rules.valueMaps[col] || {};
    state.rules.valueMaps[col][from] = to;
    $('pcMapFrom').value = ''; $('pcMapTo').value = ''; msg.textContent = '';
    renderMaps();
  };
  $('pcRulesSave').onclick = function () {
    state.rules = collectRules();
    try {
      localStorage.setItem('pc.rules.' + snake(state.rules.vendor), JSON.stringify(state.rules));
      $('pcRulesMsg').textContent = 'Saved in this browser' + (state.rules.vendor ? ' as "' + state.rules.vendor + '"' : '') + '. Use "Download rule file" to keep a copy.';
    } catch (e) { $('pcRulesMsg').textContent = 'Could not save in this browser. Use "Download rule file" instead.'; }
    $('pcVendorBadge').textContent = state.rules.vendor ? 'rule file: ' + state.rules.vendor : 'no rule file loaded';
  };
  $('pcRulesDownload').onclick = function () {
    state.rules = collectRules();
    var errs = P.validateRules(state.rules);
    if (errs.length) { $('pcRulesMsg').textContent = errs.join(' '); return; }
    var v = snake(state.rules.vendor) || 'vendor';
    download('price-rules.' + v + '.json', JSON.stringify(state.rules, null, 2), 'application/json');
    $('pcRulesMsg').textContent = 'Rule file downloaded.';
  };
  $('pcRulesLoad').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var rules, errs;
      try { rules = JSON.parse(String(rd.result)); } catch (err) { errs = ['That file is not valid JSON.']; }
      if (!errs) errs = P.validateRules(rules);
      if (errs.length) { $('pcRulesMsg').textContent = 'Rule file rejected: ' + errs.join(' '); return; }
      applyRulesToForm(rules);
      $('pcVendorBadge').textContent = rules.vendor ? 'rule file: ' + rules.vendor : 'rule file loaded';
      // Run without letting the "no price file yet" message overwrite this one: the rule
      // file loaded fine and will apply as soon as a price file is loaded.
      var priceFileLoaded = !!readInput();
      run();
      $('pcRulesMsg').textContent = priceFileLoaded
        ? 'Rule file loaded and applied.'
        : 'Rule file loaded. Now load a vendor price file and the rules will apply.';
    };
    rd.readAsText(f);
    e.target.value = '';
  });
  $('pcRun').onclick = run;
  $('pcDownload').onclick = function () {
    if (!state.result || state.result.error) return;
    download(baseName() + '.clean.csv', P.toCleanCSV(state.result), 'text/csv');
  };
  $('pcDownloadLog').onclick = function () {
    if (!state.result || state.result.error) return;
    download(baseName() + '.change-log.csv', P.toChangeLog(state.result, state.rules.vendor), 'text/csv');
  };

  renderColumns();
})();
