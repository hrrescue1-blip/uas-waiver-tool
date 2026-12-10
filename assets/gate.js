/* UAS Waiver Map: entry screen, access codes and usage logging.
   Plain script, loaded after config.js and before app.js. Honour-system screen, not security.
   Active when UWT_CONFIG.live === true or the page is not on the public host (previews, localhost).
   When not active nothing here runs and the app behaves exactly as before. */
(function () {
  'use strict';
  var cfg = window.UWT_CONFIG || {};
  var ACTIVE = cfg.live === true || location.hostname !== cfg.publicHost;
  var DEBUG = /(?:^|[?&])uwtdebug=1(?:&|$)/.test(location.search.slice(1));
  if (DEBUG) window.UWT_DEBUG_LOG = window.UWT_DEBUG_LOG || [];
  if (!ACTIVE) {
    // Entry screen is off on the public copy; view counting can still be on by itself.
    if (cfg.countViews === true) { if (document.body) goat(); else document.addEventListener('DOMContentLoaded', goat); }
    return;
  }

  /* ---------- storage: a first-party cookie (may be unavailable in sandboxed iframes; falls back to memory) ---------- */
  var mem = {};
  var store = {
    get: function (k) { try { var m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)')); if (m) return decodeURIComponent(m[1]); } catch (e) { /* memory only */ } return mem[k] == null ? null : mem[k]; },
    set: function (k, v) { mem[k] = v; try { document.cookie = k + '=' + encodeURIComponent(v) + '; Max-Age=31536000; Path=/; SameSite=None; Secure; Partitioned'; } catch (e) { /* memory only */ } },
    del: function (k) { delete mem[k]; try { document.cookie = k + '=; Max-Age=0; Path=/; SameSite=None; Secure; Partitioned'; } catch (e) { /* memory only */ } },
  };
  var CODE_KEY = 'uwt_code';

  /* ---------- session ---------- */
  function hexId(bytes) {
    var a = new Uint8Array(bytes);
    try { window.crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < bytes; i++) a[i] = Math.floor(Math.random() * 256); }
    return Array.prototype.map.call(a, function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
  }
  var SESSION = hexId(6);
  var HOST = location.hostname;

  /* ---------- transport ---------- */
  function params(obj) {
    var p = new URLSearchParams();
    var map = cfg.logFields || {};
    Object.keys(obj).forEach(function (k) { p.append(map[k] || k, obj[k] == null ? '' : String(obj[k])); });
    return p;
  }
  function send(obj, beacon) {
    if (DEBUG) window.UWT_DEBUG_LOG.push({ via: beacon ? 'beacon' : 'fetch', sent: !!cfg.logUrl, payload: obj });
    if (!cfg.logUrl) return;
    try {
      var body = params(obj);
      if (beacon && navigator.sendBeacon) { if (navigator.sendBeacon(cfg.logUrl, body)) return; }
      fetch(cfg.logUrl, { method: 'POST', mode: 'no-cors', body: body, keepalive: !!beacon }).catch(function () {});
    } catch (e) { /* never break the app */ }
  }

  /* ---------- usage events ---------- */
  var admitted = false, t0 = 0, queue = [], flushTimer = null;
  var MAX_CHARS = 3400;
  function clip(v) { v = v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); return v.length > 80 ? v.slice(0, 80) : v; }
  function flush(beacon) {
    clearTimeout(flushTimer); flushTimer = null;
    while (queue.length) {
      var batch = [], len = 2;
      while (queue.length) {
        var s = JSON.stringify(queue[0]).length + 1;
        if (batch.length && len + s > MAX_CHARS) break;
        batch.push(queue.shift()); len += s;
      }
      send({ kind: 'usage', session: SESSION, host: HOST, events: JSON.stringify(batch) }, beacon);
    }
  }
  function push(e, v) {
    if (!admitted) return;
    queue.push({ t: Math.max(0, Math.round((Date.now() - t0) / 1000)), e: e, v: clip(v) });
    if (queue.length >= 25) { flush(false); return; }
    clearTimeout(flushTimer);
    flushTimer = setTimeout(function () { flush(false); }, 15000);
  }
  window.addEventListener('pagehide', function () { flush(true); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(true); });

  // filter state diffing (app.js calls UWT_TRACK('_apply', S.f) at the end of every apply())
  var GROUPS = { cats: 'category', parts: 'part', status: 'status', srcs: 'source', tiers: 'tier', alt: 'altitude', auth: 'authority', topics: 'topic' };
  var prev = null, suppress = {}, suppressTimer = null, searchTimer = null, lastSearch = '';
  var lastView = 'map', lastDetail = { v: '', t: 0 };
  function suppressNow(keys) {
    keys.forEach(function (k) { suppress[k] = true; });
    clearTimeout(suppressTimer);
    suppressTimer = setTimeout(function () { suppress = {}; }, 0);
  }
  function snap(f) {
    var o = { q: f.q || '', state: f.state || '', reg: f.reg || '', sub: f.sub || '', agHide: !!f.agHide };
    Object.keys(GROUPS).forEach(function (g) { o[g] = f[g] && f[g].forEach ? Array.from(f[g]).map(String) : []; });
    return o;
  }
  function diff(f) {
    var cur = snap(f), p = prev;
    prev = cur;
    if (!p || !admitted || suppress.all) return;
    Object.keys(GROUPS).forEach(function (g) {
      if (suppress[g]) return;
      var name = GROUPS[g];
      var added = cur[g].filter(function (k) { return p[g].indexOf(k) < 0; });
      var removed = p[g].filter(function (k) { return cur[g].indexOf(k) < 0; });
      if (!added.length && !removed.length) return;
      if (added.length > 1 && !removed.length) { push('filter', name + '=all:on'); return; }
      if (cur[g].length === 1 && removed.length > 1) { push('filter', name + '=' + cur[g][0] + ':only'); return; }
      added.slice(0, 8).forEach(function (k) { push('filter', name + '=' + k + ':on'); });
      removed.slice(0, 8).forEach(function (k) { push('filter', name + '=' + k + ':off'); });
    });
    [['reg', 'regulation'], ['sub', 'subtype']].forEach(function (x) {
      var k = x[0];
      if (suppress[k] || cur[k] === p[k]) return;
      if (p[k]) push('filter', x[1] + '=' + p[k] + ':off');
      if (cur[k]) push('filter', x[1] + '=' + cur[k] + ':on');
    });
    if (cur.state !== p.state) push('state', cur.state || 'all');
    if (cur.agHide !== p.agHide) push('ag', cur.agHide ? 'off' : 'on');
    if (cur.q !== p.q) {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        var el = document.getElementById('q');
        var q = (el ? el.value : cur.q).trim();
        if (q.length >= 3 && q.toLowerCase() !== lastSearch) { lastSearch = q.toLowerCase(); push('search', q); }
      }, 2000);
    }
  }

  window.UWT_TRACK = function (e, v) {
    try {
      if (e === '_apply') { diff(v); return; }
      if (!admitted) return;
      if (e === 'view') { if (v === lastView) return; lastView = v; }
      if (e === 'detail') { var now = Date.now(); if (v === lastDetail.v && now - lastDetail.t < 4000) return; lastDetail = { v: v, t: now }; }
      push(e, v);
    } catch (err) { /* never break the app */ }
  };

  // delegated listeners for controls whose meaning is not visible in the filter state
  var PSW = { all: 'all', '107': '107', '91': '91', EX: 'other approvals' };
  var DASH = [['data-reg', 'regulation'], ['data-sub', 'subtype'], ['data-st', 'state'], ['data-showpart', 'showpart'], ['data-alt1', 'altitude'],
    ['data-agtoggle', 'ag'], ['data-topic1', 'topic'], ['data-auth1', 'authority'], ['data-cat1', 'category']];
  function dashTarget(t) {
    var view = document.getElementById('view-dash');
    if (!view || !view.contains(t)) return null;
    for (var i = 0; i < DASH.length; i++) {
      var el = t.closest('[' + DASH[i][0] + ']');
      if (el && view.contains(el) && !(DASH[i][0] === 'data-st' && t.closest('th'))) return DASH[i][1] + ':' + (el.getAttribute(DASH[i][0]) || 'on');
    }
    return null;
  }
  document.addEventListener('click', function (ev) {
    if (!admitted || !(ev.target instanceof Element)) return;
    try {
      var t = ev.target, el;
      if ((el = t.closest('[data-pswitch]'))) { push('part', PSW[el.getAttribute('data-pswitch')] || el.getAttribute('data-pswitch')); suppressNow(['parts']); return; }
      if ((el = t.closest('#alt-1199'))) { push('filter', 'altitude=1199:' + (el.getAttribute('aria-pressed') === 'true' ? 'off' : 'on')); suppressNow(['alt']); return; }
      if (t.closest('#reset')) { push('reset', ''); suppressNow(['all']); return; }
      if ((el = t.closest('.seg-mode [data-mode]'))) { push('mapmode', el.getAttribute('data-mode')); return; }
      if ((el = t.closest('#view-map .stm[data-st]'))) { push('state', el.getAttribute('data-st')); return; }
      var d = dashTarget(t); if (d) push('dashclick', d);
    } catch (e) { /* ignore */ }
  }, true);
  document.addEventListener('keydown', function (ev) {
    if (!admitted || (ev.key !== 'Enter' && ev.key !== ' ') || !(ev.target instanceof Element)) return;
    var tr = ev.target.closest('#view-dash tr[data-st]');
    if (tr) push('dashclick', 'state:' + tr.getAttribute('data-st'));
  }, true);

  /* ---------- access codes ---------- */
  var codesP = null;
  function loadCodes() {
    if (!codesP) {
      codesP = fetch(cfg.codesUrl || './data/access_codes.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : { codes: [] }; })
        .then(function (j) { return (j && Array.isArray(j.codes)) ? j.codes : []; })
        .catch(function () { codesP = null; return []; });
    }
    return codesP;
  }
  function normCode(c) { return String(c || '').trim().toUpperCase(); }
  function sha256(s) {
    if (!(window.crypto && window.crypto.subtle && window.TextEncoder)) return Promise.reject(new Error('no-crypto'));
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
    });
  }
  // resolves to the code id ("C03") or null
  function checkCode(code) {
    code = normCode(code);
    if (!code) return Promise.resolve(null);
    return Promise.all([sha256(code), loadCodes()]).then(function (r) {
      var h = r[0], list = r[1];
      for (var i = 0; i < list.length; i++) if (list[i] && String(list[i].sha256 || '').toLowerCase() === h && !list[i].revoked) return String(list[i].id || '');
      return null;
    });
  }

  /* ---------- entry screen ---------- */
  var GROUP_OPTS = [
    ['Public safety', ['Law Enforcement', 'Fire', 'Search and Rescue', 'Emergency Management', 'Military']],
    ['Government', ['Federal Government', 'State Government', 'Local Government', 'Tribal Government']],
    ['Organizations', ['Non Profit', 'Government Contractor']],
    ['Industry', ['Agriculture', 'UAS Displays (drone light shows)', 'Construction', 'Utilities / Energy', 'Real Estate', 'Film / Television Production', 'News Media',
      'Education / Academia', 'UAS Manufacturer or Vendor', 'Drone Service Provider', 'Insurance', 'Legal']],
    ['General', ['Hobbyist / General Public', 'Other']],
  ];
  var FED = ['FAA', 'Department of Transportation (other)', 'Department of the Interior', 'USDA / Forest Service', 'Department of Homeland Security', 'FEMA',
    'Department of Justice', 'Department of Defense', 'NASA', 'NOAA / Department of Commerce', 'Department of Energy', 'Congress / legislative staff', 'Other federal agency'];
  var STATE = ['Transportation', 'Elected official', 'Department of aviation', 'Other state agency'];
  // group -> follow-up: {sel: options, other: option needing text, otherLabel} or {text: label}
  var FOLLOW = {
    'Federal Government': { sel: FED, selLabel: 'Which federal agency?', other: 'Other federal agency', otherLabel: 'Agency name' },
    'State Government': { sel: STATE, selLabel: 'Which part of state government?', other: 'Other state agency', otherLabel: 'Agency name' },
    'Local Government': { text: 'Agency or department' },
    'Non Profit': { text: 'Name of non profit' },
    'Government Contractor': { text: 'Company name' },
    'Other': { text: 'Please describe' },
  };
  var PURPOSES = ['Work', 'Research', 'General information', 'Government', 'Training / education', 'News reporting'];

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function opts(list) { return list.map(function (o) { return '<option value="' + esc(o) + '">' + esc(o) + '</option>'; }).join(''); }

  var root = null, lastFocus = null;
  function outsiders() { return Array.prototype.filter.call(document.body.children, function (el) { return el !== root && el.tagName !== 'SCRIPT'; }); }
  function lockApp(on) {
    outsiders().forEach(function (el) {
      if (on) { el.setAttribute('inert', ''); el.inert = true; el.setAttribute('aria-hidden', 'true'); }
      else { el.removeAttribute('inert'); el.inert = false; el.removeAttribute('aria-hidden'); }
    });
  }

  function buildGate() {
    root = document.createElement('div');
    root.className = 'gate';
    root.id = 'uwt-gate';
    root.innerHTML =
      '<div class="gate-panel" role="dialog" aria-modal="true" aria-labelledby="gate-title" aria-describedby="gate-intro gate-disclose" tabindex="-1">' +
        '<div class="gate-checking" id="gate-checking" hidden><span class="spinner" aria-hidden="true"></span>Checking access code…</div>' +
        '<form class="gate-form" id="gate-form" novalidate>' +
          '<h2 id="gate-title">Before you continue</h2>' +
          '<p id="gate-intro">This tool shows publicly available FAA data. Please answer the two questions below; they are required on every visit.</p>' +
          '<p class="gate-disclose" id="gate-disclose">Your answers and how you use the tool (views, filters, searches, records opened) are recorded to help improve it. No name or contact information is asked for.</p>' +
          '<div class="gate-field" id="gf-group">' +
            '<label for="g-group">1. Which best describes you? <span class="gate-req">Required</span></label>' +
            '<select id="g-group" required aria-describedby="ge-group"><option value="">Choose one…</option>' +
              GROUP_OPTS.map(function (g) { return '<optgroup label="' + esc(g[0]) + '">' + opts(g[1]) + '</optgroup>'; }).join('') +
            '</select>' +
            '<p class="gate-err" id="ge-group" hidden></p>' +
            '<div class="gate-follow" id="g-follow" hidden>' +
              '<div class="gate-sub" id="gs-sel" hidden><label for="g-sel" id="gl-sel"></label><select id="g-sel" aria-describedby="ge-sel"></select><p class="gate-err" id="ge-sel" hidden></p></div>' +
              '<div class="gate-sub" id="gs-text" hidden><label for="g-text" id="gl-text"></label><input id="g-text" type="text" maxlength="80" autocomplete="off" aria-describedby="ge-text"><p class="gate-err" id="ge-text" hidden></p></div>' +
            '</div>' +
          '</div>' +
          '<fieldset class="gate-field" id="gf-purpose" aria-describedby="ge-purpose">' +
            '<legend>2. What are you using this for? <span class="gate-req">Required</span></legend>' +
            '<div class="gate-radios">' + PURPOSES.map(function (p, i) {
              return '<label class="gate-radio"><input type="radio" name="g-purpose" value="' + esc(p) + '"' + (i === 0 ? ' required' : '') + '><span>' + esc(p) + '</span></label>';
            }).join('') + '</div>' +
            '<p class="gate-err" id="ge-purpose" hidden></p>' +
          '</fieldset>' +
          '<button class="btn btn-primary gate-go" id="g-go" type="submit">Continue</button>' +
        '</form>' +
        '<form class="gate-code" id="gate-code" novalidate>' +
          '<label for="g-code">Have an access code?</label>' +
          '<div class="gate-code-row"><input id="g-code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="64" aria-describedby="ge-code">' +
          '<button class="btn" id="g-code-go" type="submit">Use code</button></div>' +
          '<p class="gate-err" id="ge-code" role="status" hidden></p>' +
          '<a class="gate-request" id="g-request" target="_blank" rel="noopener" hidden>Request an access code</a>' +
        '</form>' +
      '</div>';
    document.body.appendChild(root);
    document.documentElement.classList.add('gate-open');
    lockApp(true);

    var req = root.querySelector('#g-request');
    if (cfg.codeRequestUrl && /^https?:\/\//i.test(cfg.codeRequestUrl)) { req.href = cfg.codeRequestUrl; req.hidden = false; }

    var $ = function (s) { return root.querySelector(s); };
    var group = $('#g-group'), sel = $('#g-sel'), txt = $('#g-text');
    function setErr(id, msg, field) {
      var p = $('#' + id); p.textContent = msg || ''; p.hidden = !msg;
      if (field) { if (msg) field.setAttribute('aria-invalid', 'true'); else field.removeAttribute('aria-invalid'); }
    }
    function syncFollow() {
      var f = FOLLOW[group.value];
      var wrap = $('#g-follow'), ss = $('#gs-sel'), st = $('#gs-text');
      wrap.hidden = !f;
      if (!f) { ss.hidden = st.hidden = true; return; }
      if (f.sel) {
        if (sel.getAttribute('data-for') !== group.value) {
          sel.innerHTML = '<option value="">Choose one…</option>' + opts(f.sel);
          sel.setAttribute('data-for', group.value);
          $('#gl-sel').innerHTML = esc(f.selLabel) + ' <span class="gate-req">Required</span>';
          setErr('ge-sel', '', sel);
        }
        ss.hidden = false;
        var needText = sel.value === f.other;
        st.hidden = !needText;
        if (needText) $('#gl-text').innerHTML = esc(f.otherLabel) + ' <span class="gate-req">Required</span>';
      } else {
        ss.hidden = true; sel.removeAttribute('data-for');
        st.hidden = false;
        $('#gl-text').innerHTML = esc(f.text) + ' <span class="gate-req">Required</span>';
      }
      if (st.hidden) setErr('ge-text', '', txt);
    }
    group.addEventListener('change', function () { txt.value = ''; setErr('ge-group', '', group); setErr('ge-sel', '', sel); setErr('ge-text', '', txt); syncFollow(); });
    sel.addEventListener('change', function () { setErr('ge-sel', '', sel); syncFollow(); });
    txt.addEventListener('input', function () { if (txt.value.trim()) setErr('ge-text', '', txt); });
    root.querySelectorAll('input[name="g-purpose"]').forEach(function (r) { r.addEventListener('change', function () { setErr('ge-purpose', ''); }); });

    $('#gate-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var first = null, f = FOLLOW[group.value];
      var mark = function (el) { if (!first) first = el; };
      if (!group.value) { setErr('ge-group', 'Please choose the option that best describes you.', group); mark(group); }
      var detail = [];
      if (f && f.sel) {
        if (!sel.value) { setErr('ge-sel', 'Please choose one.', sel); mark(sel); }
        else detail.push(sel.value);
        if (sel.value === f.other) {
          if (!txt.value.trim()) { setErr('ge-text', 'Please fill this in.', txt); mark(txt); } else detail.push(txt.value.trim());
        }
      } else if (f && f.text) {
        if (!txt.value.trim()) { setErr('ge-text', 'Please fill this in.', txt); mark(txt); } else detail.push(txt.value.trim());
      }
      var pr = root.querySelector('input[name="g-purpose"]:checked');
      if (!pr) { setErr('ge-purpose', 'Please choose what you are using this for.'); mark(root.querySelector('input[name="g-purpose"]')); }
      if (first) { first.focus(); return; }
      admit({ group: group.value, detail: detail.join(' / ').slice(0, 200), purpose: pr.value, code: '' });
    });

    $('#gate-code').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var inp = $('#g-code'), btn = $('#g-code-go'), raw = normCode(inp.value);
      if (!raw) { setErr('ge-code', 'Enter your access code.', inp); inp.focus(); return; }
      btn.disabled = true;
      checkCode(raw).then(function (id) {
        btn.disabled = false;
        if (id !== null) { store.set(CODE_KEY, raw); admit({ group: '', detail: '', purpose: '', code: id }); }
        else { store.del(CODE_KEY); setErr('ge-code', 'That code is not valid. Check it and try again, or answer the questions above.', inp); inp.focus(); inp.select(); }
      }, function () {
        btn.disabled = false;
        setErr('ge-code', 'Codes cannot be checked in this browser. Please answer the questions above.', inp);
      });
    });
    $('#g-code').addEventListener('input', function () { setErr('ge-code', '', $('#g-code')); });

    // focus trap + Escape cannot dismiss
    document.addEventListener('keydown', trapKeys, true);
    document.addEventListener('focusin', trapFocus, true);
  }
  function focusables() {
    return Array.prototype.filter.call(root.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'), function (el) {
      return !el.disabled && !el.closest('[hidden]') && el.offsetParent !== null && !(el.type === 'radio' && !el.checked && root.querySelector('input[name="' + el.name + '"]:checked'));
    });
  }
  function trapKeys(ev) {
    if (!root) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
    if (ev.key !== 'Tab') return;
    var f = focusables(); if (!f.length) { ev.preventDefault(); return; }
    var a = document.activeElement, i = f.indexOf(a);
    if (ev.shiftKey && (i <= 0)) { ev.preventDefault(); f[f.length - 1].focus(); }
    else if (!ev.shiftKey && (i === f.length - 1 || i < 0)) { ev.preventDefault(); f[0].focus(); }
  }
  function trapFocus(ev) {
    if (root && !root.contains(ev.target)) { var f = focusables(); (f[0] || root.querySelector('.gate-panel')).focus(); }
  }
  function showForm(msg) {
    root.querySelector('#gate-checking').hidden = true;
    root.querySelector('#gate-form').hidden = false;
    root.querySelector('#gate-code').hidden = false;
    if (msg) { var p = root.querySelector('#ge-code'); p.textContent = msg; p.hidden = false; }
    var g = root.querySelector('#g-group');
    try { g.focus({ preventScroll: true }); } catch (e) { g.focus(); }
  }
  function showChecking() {
    root.querySelector('#gate-checking').hidden = false;
    root.querySelector('#gate-form').hidden = true;
    root.querySelector('#gate-code').hidden = true;
    root.querySelector('.gate-panel').focus();
  }

  function admit(info) {
    if (admitted) return;
    document.removeEventListener('keydown', trapKeys, true);
    document.removeEventListener('focusin', trapFocus, true);
    if (root) { root.remove(); root = null; }
    document.documentElement.classList.remove('gate-open');
    lockApp(false);
    admitted = true;
    t0 = Date.now();
    send({ kind: 'visit', session: SESSION, host: HOST, group: info.group, detail: info.detail, purpose: info.purpose, code: info.code });
    syncForget();
    var target = lastFocus && document.contains(lastFocus) ? lastFocus : document.querySelector('.tab[aria-selected="true"]');
    if (target) try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  /* ---------- credit block: forget link + view counter ---------- */
  function credit() { return document.querySelector('.provenance.credit'); }
  function syncForget() {
    var c = credit(); if (!c) return;
    var p = c.querySelector('.credit-forget');
    if (!store.get(CODE_KEY)) { if (p) p.hidden = true; return; }
    if (!p) {
      p = document.createElement('p');
      p.className = 'credit-forget';
      p.innerHTML = '<button class="btn btn-link" type="button">Forget access code on this device</button>';
      p.querySelector('button').addEventListener('click', function () {
        store.del(CODE_KEY);
        p.textContent = 'Access code removed from this device.';
        setTimeout(function () { p.hidden = true; }, 4000);
      });
      c.appendChild(p);
    }
    p.hidden = false;
  }
  function goat() {
    var code = String(cfg.goatcounter || '').trim();
    if (!/^[a-z0-9-]+$/i.test(code)) return;
    var base = 'https://' + code + '.goatcounter.com';
    if (location.hostname === cfg.publicHost) { // count views on the public copy only, not in previews
      var s = document.createElement('script');
      s.async = true; s.src = 'https://gc.zgo.at/count.js';
      s.setAttribute('data-goatcounter', base + '/count');
      s.setAttribute('data-goatcounter-settings', '{"allow_frame": true}');
      document.head.appendChild(s);
    }
    // Count for this page's own path (falls back to the site total). GoatCounter caches each answer for up to four hours.
    var cpath = String(cfg.countPath || 'TOTAL');
    fetch(base + '/counter/' + encodeURIComponent(cpath) + '.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || j.count == null) return;
      var c = credit(); if (!c) return;
      var p = document.createElement('p');
      p.className = 'credit-views';
      var n = String(j.count).replace(/[^\d,. ]/g, '').trim();
      p.textContent = n + (n === '1' ? ' view' : ' views');
      c.appendChild(p);
    }).catch(function () {});
  }

  /* ---------- boot ---------- */
  function boot() {
    lastFocus = null;
    buildGate();
    goat();
    var saved = store.get(CODE_KEY);
    if (!saved) { showForm(); return; }
    showChecking();
    checkCode(saved).then(function (id) {
      if (id !== null) admit({ group: '', detail: '', purpose: '', code: id });
      else { store.del(CODE_KEY); showForm('Your saved access code is no longer valid. Please answer the questions or enter a new code.'); }
    }, function () { showForm(); });
  }
  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
