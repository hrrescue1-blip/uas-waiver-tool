/* UAS Waiver Map — static client. Loads ./data/waivers.json (FINAL schema) and ./data/states.geojson. */

const CAT = {
  fire: { label: 'Fire service', short: 'Fire', color: '#d7263d' },
  law: { label: 'Law enforcement', short: 'Law', color: '#1d5fd6' },
  sar: { label: 'Search & rescue', short: 'SAR', color: '#f28c00' },
  other: { label: 'All other', short: 'Other', color: '#8c929b' },
};
const CATS = ['fire', 'law', 'sar', 'other'];
const PART = {
  '107': { label: 'Part 107', color: '#0b8f82' },
  '91': { label: 'Part 91 (91.113)', short: 'Part 91', color: '#a21caf' },
};
PART['107'].ink = '#08766c';
PART['91'].ink = '#8f1a9b';
// "Other approvals": FAA exemptions, Section 363 authorizations, published public-aircraft COAs. NOT waivers.
PART.EX = { label: 'Other approvals', short: 'Other approvals', tiny: 'Other', color: '#1f2933', ink: '#1f2933' };
const PARTS = ['107', '91', 'EX'];
const WPARTS = ['107', '91']; // waiver parts
const isW = (r) => r.part !== 'EX';
let PRESENT = ['107', '91']; // parts present in the data (set at load)
// part swatch: Part 107 = filled circle, Part 91 = filled diamond, Other approvals = filled triangle
const partSw = (p) => (p === '91'
  ? `<span class="sw sw-dia" style="--c:${PART[p].color}" aria-hidden="true"></span>`
  : p === 'EX' ? `<span class="sw sw-tri" style="--c:${PART.EX.color}" aria-hidden="true"></span>`
  : `<span class="sw sw-fill" style="background:${PART[p].color}" aria-hidden="true"></span>`);
const partMk = (p, ring, pending) => `<span class="mk${p === '91' ? ' mk-91' : p === 'EX' ? ' mk-ex' : ''}${pending ? ' mk-pending' : ''}" style="--f:${PART[p].color};--r:${ring === '#fff' ? '#52606d' : ring};background:${ring}"></span>`;
const STATUS = {
  active: { label: 'Active', color: '#2f7d32' },
  upcoming: { label: 'Upcoming', color: '#b7791f' },
  expired: { label: 'Expired', color: '#a3a9b2' },
  pending: { label: 'Pending, not granted', short: 'Pending', color: '#ffffff' },
  unknown: { label: 'Status unknown', short: 'Unknown', color: '#d5d9df' },
};
const STATUSES = ['active', 'upcoming', 'expired', 'pending', 'unknown'];
const SRC = {
  faa107: { label: 'FAA Part 107 list' },
  faa91: { label: 'FAA Part 91 list' },
  foia: { label: 'FOIA release' },
  ex: { label: 'Exemption dockets & posted COAs' },
};
const SRCS = ['faa107', 'faa91', 'foia', 'ex'];
const TIERS = ['200 ft shielded', '400 ft DAA'];
const TOPIC = {
  over_55lb: '55 lb and over', aerial_ignition: 'Aerial ignition', avalanche_explosives: 'Avalanche explosives',
  pyrotechnics: 'Pyrotechnics', ag_spraying: 'Ag spraying', above_400ft: 'Above 400 ft',
};
const TOPICS = Object.keys(TOPIC);
// authority values come from the data (filled at load; array mutated in place so ALLS keeps the reference)
const AUTHS = [];
const AUTH_NONE = 'Authority not listed';
const authNo = (a) => (/exemption/i.test(a || '') ? 'Exemption no.' : /COA/.test(a || '') ? 'COA no.' : /authoriz/i.test(a || '') ? 'Authorization no.' : /agreement|MOA/i.test(a || '') ? 'Agreement no.' : /approval/i.test(a || '') ? 'Document no.' : 'Number');
const authDoc = (a) => (/exemption/i.test(a || '') ? 'Exemption document' : /COA/.test(a || '') ? 'COA document' : /authoriz/i.test(a || '') ? 'Authorization document' : /agreement|MOA/i.test(a || '') ? 'Agreement document' : 'Approval document');
// altitude-ceiling buckets (highest altitude the document authorizes)
const ALT = [
  { k: 'le200', label: 'Up to 200 ft', test: (v) => v <= 200 },
  { k: 'a400', label: '201–400 ft', test: (v) => v > 200 && v <= 400 },
  { k: 'a1198', label: '401–1,198 ft', test: (v) => v > 400 && v < 1199 },
  { k: 'a1200', label: '1,199–1,200 ft', test: (v) => v >= 1199 && v <= 1200 },
  { k: 'gt1200', label: 'Above 1,200 ft', test: (v) => v > 1200 },
  { k: 'msl', label: 'MSL ceiling', test: () => false }, // MSL ceilings are never mixed with AGL buckets
  { k: 'none', label: 'Not stated', test: () => false },
];
const ALTS = ALT.map((a) => a.k);
const ALTL = Object.fromEntries(ALT.map((a) => [a.k, a.label]));
const ALLS = { cats: CATS, parts: PARTS, status: STATUSES, srcs: SRCS, tiers: TIERS, alt: ALTS, auth: AUTHS, topics: TOPICS };
const AG_AUTOHIDE = 250; // if more ag-spraying exemptions than this, hide them by default (one-click toggle)
function altBucket(v, ref) { if (typeof v !== 'number' || !isFinite(v)) return 'none'; if (ref === 'MSL') return 'msl'; const b = ALT.find((a) => a.test(v)); return b ? b.k : 'none'; }
function fmtAlt(r) { return typeof r.alt_ceiling_ft === 'number' ? `${new Intl.NumberFormat('en-US').format(r.alt_ceiling_ft)} ft${r.alt_ref ? ' ' + r.alt_ref : ''}` : ''; }
// noun helpers: anything that includes an "other approval" is called a record, never a waiver
const recNoun = (rs, one) => (rs.some((r) => r.part === 'EX') ? (one ? 'record' : 'records') : (one ? 'waiver' : 'waivers'));
const pKey = (p) => (p === '91' ? 'p91' : p === 'EX' ? 'pex' : 'p107');

const REG_NAMES = {
  '107.25': 'Operation from a moving vehicle or aircraft',
  '107.29': 'Operation at night',
  '107.31': 'Visual line of sight',
  '107.33': 'Visual observer',
  '107.35': 'Multiple aircraft, one pilot',
  '107.37': 'Operation near aircraft / right-of-way',
  '107.39': 'Operations over people',
  '107.41': 'Operations in certain airspace',
  '107.43': 'Operation near airports',
  '107.45': 'Prohibited or restricted areas',
  '107.51': 'Operating limitations',
  '107.51(a)': 'Operating limitations — groundspeed',
  '107.51(b)': 'Operating limitations — altitude',
  '107.51(c)': 'Operating limitations — visibility',
  '107.51(d)': 'Operating limitations — cloud clearance',
  '107.145': 'Operations over moving vehicles',
  '91.113': 'Right-of-way / see-and-avoid (BVLOS)',
  '91.119': 'Minimum safe altitudes',
  '91.126': 'Airport / airspace operating rules (Class G)',
  '91.127': 'Airport / airspace operating rules (Class E)',
  '91.129': 'Airport / airspace operating rules (Class D)',
  '91.130': 'Airport / airspace operating rules (Class C)',
  '91.131': 'Airport / airspace operating rules (Class B)',
  '91.155': 'Basic VFR weather minimums',
  '91.209': 'Aircraft lights',
  '107.36': 'Carriage of hazardous material',
  '61.3': 'Pilot certificate requirements',
  '91.7': 'Civil aircraft airworthiness',
  '91.9': 'Flight manual, markings and placards',
  '91.105': 'Flight crewmembers at stations',
  '91.121': 'Altimeter settings',
  '91.151': 'Fuel requirements for VFR flight',
  '91.203': 'Airworthiness and registration certificates',
  '91.403': 'Maintenance responsibility',
  '91.405': 'Maintenance required',
  '91.407': 'Operation after maintenance',
  '91.409': 'Inspections',
  '91.417': 'Maintenance records',
  '137.19': 'Agricultural aircraft operator certificate',
  '137.31': 'Agricultural aircraft requirements',
  '137.33': 'Carrying of certificate',
  '137.41': 'Personnel',
  '137.42': 'Safety belts and shoulder harnesses',
};
const GEO_NOTE = {
  zip: 'ZIP code centroid',
  city: 'city centroid',
  county: 'county centroid',
  state: 'state centroid — very approximate',
};

const REGIONS = {
  L48: [[-125.0, 24.2], [-66.8, 49.6]],
  AK: [[-179.2, 51.2], [-129.9, 71.5]],
  HI: [[-160.6, 18.8], [-154.6, 22.4]],
  PR: [[-67.4, 17.8], [-64.5, 18.6]],
};

const STATE_NAMES = {};
const STATE_BBOX = {};

/* ---------------- helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const fmt = new Intl.NumberFormat('en-US');
const n = (x) => fmt.format(x);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const isDesktop = () => window.matchMedia('(min-width: 901px)').matches;
const canHover = () => window.matchMedia('(hover: hover)').matches;

function fmtDate(d) {
  if (!d) return 'Not listed';
  const [y, m, day] = d.split('-').map(Number);
  if (!y) return esc(d);
  return new Date(Date.UTC(y, (m || 1) - 1, day || 1)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function regKey(raw) {
  const s = String(raw || '').replace(/§/g, '').replace(/\s+/g, '').replace(/\.{2,}/g, '.').toLowerCase();
  const m = s.match(/(\d{2,3}\.\d+)(.*)$/);
  if (!m) return String(raw || '').trim();
  const base = m[1];
  if (base === '107.51') {
    const sub = (m[2] || '').match(/^\(([a-d])/);
    return sub ? `107.51(${sub[1]})` : '107.51';
  }
  return base;
}
function regName(key) {
  return REG_NAMES[key] || REG_NAMES[key.replace(/\(.*$/, '')] || 'Other section';
}

function holderKey(w) {
  const h = String(w.holder || '').toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b(inc|llc|l\.l\.c|corp|corporation|co|ltd|the)\b\.?/g, ' ')
    .replace(/\bdept\b\.?/g, 'department')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return `${h}|${w.state || ''}`;
}

/* ---------------- state ---------------- */
const S = {
  all: [],
  filtered: [],
  meta: {},
  f: { q: '', cats: new Set(CATS), parts: new Set(PARTS), status: new Set(STATUSES), srcs: new Set(SRCS), tiers: new Set(TIERS), alt: new Set(ALTS), auth: new Set(AUTHS), topics: new Set(), agHide: false, state: '', reg: '', sub: '', unmapped: false },
  agDefault: false,
  noticeHidden: false,
  sort: { key: 'issued', dir: -1 },
  page: 0,
  pageSize: 100,
  view: 'map',
  selected: null,
  tgroup: 'part',
  statesAll: false,
  stSort: { k: 't', dir: -1 },
  pendingFit: null,
};

/* ---------------- data load ---------------- */
async function load() {
  const [wRes, sRes] = await Promise.all([fetch('./data/waivers.json'), fetch('./data/states.geojson')]);
  if (!wRes.ok) throw new Error(`waivers.json: HTTP ${wRes.status}`);
  const data = await wRes.json();
  const states = sRes.ok ? await sRes.json() : { type: 'FeatureCollection', features: [] };
  for (const f of states.features) {
    STATE_NAMES[f.properties.code] = f.properties.name;
    const b = f.properties.bbox;
    STATE_BBOX[f.properties.code] = [[b[0], b[1]], [b[2], b[3]]];
  }
  STATE_BBOX.AK = REGIONS.AK;
  S.meta = data.meta || {};
  const t0 = new Date();
  const today = `${t0.getFullYear()}-${String(t0.getMonth() + 1).padStart(2, '0')}-${String(t0.getDate()).padStart(2, '0')}`;
  S.all = (data.waivers || []).map((w, i) => {
    const pr = String(w.part || '').toUpperCase();
    const part = pr === 'EX' ? 'EX' : pr.startsWith('91') ? '91' : '107';
    const category = CAT[w.category] ? w.category : 'other';
    // status is computed client-side from dates (stored field can be stale between refreshes);
    // a pending petition is never shown as active, whatever its dates say
    let status = w.issued && w.issued > today ? 'upcoming' : (w.expires && w.expires < today ? 'expired' : 'active');
    if (!w.issued && !w.expires) status = STATUS[w.status] ? w.status : (part === 'EX' ? 'unknown' : status);
    if (w.status === 'pending') status = 'pending';
    const regs = Array.isArray(w.regs) ? w.regs : (w.regs ? [w.regs] : []);
    const rkeys = [...new Set(regs.map(regKey).filter(Boolean))];
    const hasGeo = typeof w.lat === 'number' && typeof w.lon === 'number' && isFinite(w.lat) && isFinite(w.lon);
    const state = w.state && /^[A-Za-z]{2}$/.test(String(w.state).trim()) ? String(w.state).trim().toUpperCase() : null;
    const okUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);   // links are only ever made from https addresses
    if (w.pdf_url) w = { ...w, pdf_url: okUrl(w.pdf_url) };
    if (w.extra && typeof w.extra === 'object' && (w.extra.docket_url || w.extra.source_url)) w = { ...w, extra: { ...w.extra, docket_url: okUrl(w.extra.docket_url), source_url: okUrl(w.extra.source_url) } };
    const r = { ...w, _i: i, part, category, status, regs, state, _rk: rkeys, _geo: hasGeo, _year: w.issued ? +w.issued.slice(0, 4) : null };
    r._src = part === 'EX' ? 'ex' : w.extra && w.extra.source ? 'foia' : (part === '91' ? 'faa91' : 'faa107');
    r.topics = Array.isArray(w.topics) ? w.topics.filter((t) => TOPIC[t]) : [];
    r.alt_ceiling_ft = typeof w.alt_ceiling_ft === 'number' && isFinite(w.alt_ceiling_ft) ? w.alt_ceiling_ft : null;
    r._alt = altBucket(r.alt_ceiling_ft, r.alt_ref);
    r.authority = part === 'EX' && typeof w.authority === 'string' && w.authority.trim() ? w.authority.trim() : null;
    r._auth = part === 'EX' ? (r.authority || AUTH_NONE) : null;
    r._isAg = part === 'EX' && r.topics.includes('ag_spraying');
    r._tier = part === '91' && w.extra && TIERS.includes(w.extra.tier) ? w.extra.tier : null;
    r._hk = holderKey(r);
    const X = w.extra && typeof w.extra === 'object' ? w.extra : {};
    r._q = [w.holder, w.city, w.waiver_number, X.source, w.responsible_person, w.subtype, state, STATE_NAMES[state], r.authority, X.docket_id, X.aircraft, ...r.topics.map((t) => TOPIC[t])].filter(Boolean).join(' | ').toLowerCase();
    return r;
  });
  PRESENT = PARTS.filter((p) => S.all.some((r) => r.part === p));
  { const ac = countBy(S.all.filter((r) => r.part === 'EX'), (r) => r._auth); AUTHS.length = 0; AUTHS.push(...Object.keys(ac).sort((a, b) => (a === AUTH_NONE) - (b === AUTH_NONE) || ac[b] - ac[a] || a.localeCompare(b))); S.f.auth = new Set(AUTHS); }
  if (!PRESENT.length) PRESENT = ['107', '91'];
  S.agDefault = S.all.filter((r) => r._isAg).length > AG_AUTOHIDE;
  S.f.agHide = S.agDefault;
  return states;
}

/* ---------------- filtering ---------------- */
function passes(r, skip) {
  const f = S.f;
  if (skip !== 'cats' && !f.cats.has(r.category)) return false;
  if (skip !== 'parts' && !f.parts.has(r.part)) return false;
  if (skip !== 'status' && !f.status.has(r.status)) return false;
  if (skip !== 'srcs' && !f.srcs.has(r._src)) return false;
  if (skip !== 'tiers' && r._tier && !f.tiers.has(r._tier)) return false;
  if (skip !== 'alt' && !f.alt.has(r._alt)) return false;
  if (skip !== 'topics' && f.topics.size && !r.topics.some((t) => f.topics.has(t))) return false;
  if (skip !== 'auth' && r.part === 'EX' && !f.auth.has(r._auth)) return false;
  if (skip !== 'ag' && f.agHide && r._isAg) return false;
  if (skip !== 'state' && f.state && r.state !== f.state) return false;
  if (skip !== 'reg' && f.reg && !r._rk.includes(f.reg)) return false;
  if (skip !== 'sub' && f.sub && (r.subtype || 'Not specified') !== f.sub) return false;
  if (f.q && !r._q.includes(f.q)) return false;
  return true;
}

function apply() {
  S.filtered = S.all.filter((r) => passes(r));
  S.page = 0;
  renderFacetCounts();
  renderSummary();
  updateMap();
  renderDash();
  renderTable();
  renderSearchResults();
  const narrowed = (g) => ALLS[g].some((k) => !S.f[g].has(k));
  const active = (S.f.q ? 1 : 0) + ['cats', 'status', 'srcs', 'tiers', 'alt', 'auth'].filter(narrowed).length + (PRESENT.some((p) => !S.f.parts.has(p)) ? 1 : 0)
    + (S.f.topics.size ? 1 : 0) + (S.f.state ? 1 : 0) + (S.f.reg ? 1 : 0) + (S.f.sub ? 1 : 0);
  const b = $('#filter-count');
  b.textContent = active;
  b.hidden = !active;
  window.UWT_TRACK && window.UWT_TRACK('_apply', S.f);
}

/* ---------------- search results (under the search box) ---------------- */
const Q_MAX = 8;
function renderSearchResults() {
  const box = $('#q-results');
  if (!box) return;
  const q = S.f.q;
  box.hidden = !q;
  if (!q) { $('#q-count').textContent = ''; $('#q-body').innerHTML = ''; return; }
  const rs = S.filtered;
  let all = 0; for (const r of S.all) if (r._q.includes(q)) all++;
  const hidden = all - rs.length;
  const inName = (v) => String(v || '').toLowerCase().includes(q);
  const rank = (r) => (inName(r.holder) ? 0 : inName(r.responsible_person) ? 1 : 2);
  const top = rs.slice().sort((a, b) => rank(a) - rank(b) || String(b.issued || '').localeCompare(String(a.issued || '')) || String(a.holder).localeCompare(String(b.holder))).slice(0, Q_MAX);
  $('#q-count').textContent = rs.length
    ? `${n(rs.length)} ${recNoun(rs, rs.length === 1)} found`
    : `No records found for “${$('#q').value.trim()}”`;
  const hiddenLine = hidden > 0
    ? `<p class="q-note">${n(hidden)} more ${hidden === 1 ? 'matches but is' : 'match but are'} hidden by other filters. <button type="button" class="btn btn-link" data-qact="unhide">Show ${hidden === 1 ? 'it' : 'them'}</button></p>`
    : '';
  const noneHint = !rs.length && !hidden
    ? '<p class="q-note">Names of responsible persons are listed for Part 107 waivers only. Search Part 91 waivers and other approvals by holder, city or number.</p>'
    : '';
  const list = top.length ? `<ul class="q-list">${top.map((r) => {
    const kind = r.part === 'EX' ? (r.authority || 'Other approval') : (PART[r.part].short || PART[r.part].label);
    const person = rank(r) === 1 ? `<span class="q-who">Responsible: ${esc(r.responsible_person)}</span>` : '';
    return `<li><button type="button" data-i="${r._i}">${partMk(r.part, CAT[r.category].color, r.status === 'pending')}<span class="t"><b>${esc(r.holder)}</b><span>${esc([kind, [r.city, r.state].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</span><span class="q-no">${esc(r.waiver_number || 'No. not listed')}</span>${person}</span></button></li>`;
  }).join('')}</ul>` : '';
  const more = rs.length > top.length
    ? `<p class="q-note">Showing ${n(top.length)} of ${n(rs.length)}. <button type="button" class="btn btn-link" data-qact="table">See all in the table</button></p>`
    : '';
  $('#q-body').innerHTML = list + more + hiddenLine + noneHint;
}
function bindSearchResults() {
  const box = $('#q-results');
  if (!box) return;
  box.addEventListener('click', (e) => {
    const hit = e.target.closest('[data-i]');
    const act = e.target.closest('[data-qact]');
    if (hit) {
      if (!isDesktop()) openFilters(false);
      selectRecord(S.all[+hit.dataset.i]);
    } else if (act && act.dataset.qact === 'table') {
      if (!isDesktop()) openFilters(false);
      switchView('table');
    } else if (act && act.dataset.qact === 'unhide') {
      // keep the search, clear every other filter (including the default hiding of agricultural spraying exemptions)
      const q = S.f.q, text = $('#q').value;
      resetFilters();
      S.f.q = q; $('#q').value = text; S.f.agHide = false;
      syncChips();
      apply();
    }
  });
}

/* ---------------- filter UI ---------------- */
function chip(group, key, swatch, label, extraCls) {
  return `<button class="chip${extraCls ? ' ' + extraCls : ''}" type="button" data-group="${group}" data-key="${esc(key)}" aria-pressed="true">${swatch}<span>${esc(label)}</span><span class="n" data-n></span></button>`;
}
const has = (fn) => S.all.some(fn);

function buildFilters() {
  $('#f-cat').innerHTML = CATS.map((c) => chip('cats', c, `<span class="sw sw-ring" style="color:${CAT[c].color}"></span>`, CAT[c].label)).join('');
  $('#f-part').innerHTML = PRESENT.map((p) => chip('parts', p, partSw(p), PART[p].label)).join('');
  const stPresent = STATUSES.filter((k) => ['active', 'upcoming', 'expired'].includes(k) || has((r) => r.status === k));
  $('#f-status').innerHTML = stPresent.map((s) => chip('status', s, s === 'pending' ? '<span class="sw sw-pending"></span>' : `<span class="sw" style="background:${STATUS[s].color}"></span>`, STATUS[s].label)).join('');
  $('#f-tier').innerHTML = TIERS.map((k) => chip('tiers', k, '', k)).join('');
  $('#f-src').innerHTML = SRCS.filter((k) => k !== 'ex' || PRESENT.includes('EX')).map((k) => chip('srcs', k, '', SRC[k].label)).join('');
  // altitude ceiling buckets + one-click 1,199 ft
  $('#f-alt').innerHTML = ALT.map((a) => chip('alt', a.k, '', a.label, a.k === 'none' ? 'chip-muted' : '')).join('');
  $('#alt-1199').addEventListener('click', () => {
    const only = S.f.alt.size === 1 && S.f.alt.has('a1200');
    S.f.alt = new Set(only ? ALTS : ['a1200']); syncChips(); apply();
  });
  // topics: multi-select, none selected = no topic filter; only topics present in the data
  const tp = TOPICS.filter((t) => has((r) => r.topics.includes(t)));
  $('#f-topics').innerHTML = tp.length ? tp.map((t) => chip('topics', t, '', TOPIC[t])).join('') : '<span class="muted-txt fine">No topic tags in this data yet</span>';
  // other approvals: authority chips + ag-spraying bulk toggle
  const exOn = PRESENT.includes('EX');
  $('#f-ex-wrap').hidden = !exOn;
  $('#f-auth').innerHTML = AUTHS.map((a) => chip('auth', a, '', a)).join('');
  $('#f-ag').checked = !S.f.agHide;
  $('#f-ag').addEventListener('change', (e) => { S.f.agHide = !e.target.checked; apply(); });

  document.querySelectorAll('.chip[data-group]').forEach((b) => b.addEventListener('click', () => {
    const set = S.f[b.dataset.group];
    const k = b.dataset.key;
    if (b.dataset.group === 'topics') {
      if (set.has(k)) set.delete(k); else set.add(k);
    } else if (set.has(k)) {
      // keep at least one selected; clicking the last one re-selects all
      if (set.size === 1) { const all = ALLS[b.dataset.group]; all.forEach((x) => set.add(x)); }
      else set.delete(k);
    } else set.add(k);
    syncChips();
    apply();
  }));
  // Alt/long semantics: double-click isolates a chip
  document.querySelectorAll('.chip[data-group]').forEach((b) => b.addEventListener('dblclick', (e) => {
    e.preventDefault();
    const set = S.f[b.dataset.group];
    set.clear(); set.add(b.dataset.key);
    syncChips(); apply();
  }));

  const states = [...new Set(S.all.map((r) => r.state).filter(Boolean))].sort((a, b) => (STATE_NAMES[a] || a).localeCompare(STATE_NAMES[b] || b));
  $('#f-state').innerHTML = '<option value="">All states</option>' + states.map((s) => `<option value="${s}">${esc(STATE_NAMES[s] || s)} (${s})</option>`).join('');
  $('#f-state').addEventListener('change', (e) => setState(e.target.value, true));

  const regCounts = {};
  S.all.forEach((r) => r._rk.forEach((k) => { regCounts[k] = (regCounts[k] || 0) + 1; }));
  const regs = Object.keys(regCounts).sort((a, b) => regCounts[b] - regCounts[a]);
  $('#f-reg').innerHTML = '<option value="">Any regulation</option>' + regs.map((k) => `<option value="${esc(k)}">${esc(k)} — ${esc(regName(k))}</option>`).join('');
  $('#f-reg').addEventListener('change', (e) => { S.f.reg = e.target.value; apply(); });

  buildSubOptions();
  $('#f-sub').addEventListener('change', (e) => { S.f.sub = e.target.value; apply(); });

  // Part switch: a shortcut onto the same S.f.parts set as the "Regulation part" chips
  const psw = [['all', 'All', ''], ['107', 'Part 107', partSw('107')], ['91', 'Part 91', partSw('91')]];
  if (PRESENT.includes('EX')) psw.push(['EX', 'Other approvals', partSw('EX')]);
  $('#pswitch').innerHTML = psw
    .map(([k, label, sw]) => `<button class="pswitch-btn" type="button" data-pswitch="${k}" aria-pressed="false">${sw}<span class="pl">${k === 'EX' ? '<span class="pl-long">Other approvals</span><span class="pl-short">Other</span>' : label}</span><span class="n" data-n></span></button>`).join('');
  document.querySelectorAll('[data-pswitch]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.pswitch;
    S.f.parts = new Set(k === 'all' ? PARTS : [k]);
    syncChips(); apply();
  }));

  let t;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => { S.f.q = e.target.value.trim().toLowerCase(); apply(); }, 140);
  });
  $('#reset').addEventListener('click', resetFilters);
  bindSearchResults();

  // Legend
  const LEG = { '107': 'Part 107 waiver (circle)', '91': 'Part 91 waiver (diamond)', EX: 'Other approval (triangle)' };
  if (PRESENT.includes('EX')) { const lt = $('#legend-st-text'); if (lt) lt.innerHTML = 'Records per state: total, then <b class="ink-107">Part&nbsp;107</b> | <b class="ink-91">Part&nbsp;91</b> waivers, plus a dark tab for <b>other approvals</b> when a state has any. Click a state to show its locations.'; const dp = document.querySelector('.stm-demo .stm-pill'); if (dp && !dp.querySelector('.seg-ex')) { dp.insertAdjacentHTML('beforeend', '<i class="seg-ex">2</i>'); const dt = document.querySelector('.stm-demo .stm-top b'); if (dt) dt.textContent = '59'; } }
  $('#legend-part').innerHTML = PRESENT.map((p) => `<li>${partMk(p, '#fff')}${esc(LEG[p])}</li>`).join('')
    + (has((r) => r.status === 'pending') ? `<li>${partMk('EX', '#fff', true)}Hollow = pending petition, not granted</li>` : '');
  if (exOn) $('.brand-sub').textContent = 'FAA UAS waivers & other approvals';
  $('#legend-cat').innerHTML = CATS.map((c) => `<li><span class="mk" style="--f:#fff;background:${CAT[c].color}"></span>${esc(CAT[c].label)}</li>`).join('');

  // Provenance
  const gen = S.meta.generated ? new Date(S.meta.generated) : null;
  $('#asof').innerHTML = gen && !isNaN(gen) ? `Data as of <b>${gen.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</b>` : 'Data date unknown';
  if (S.meta.location_note) $('#loc-note').textContent = S.meta.location_note;
  const src = (S.meta.sources || []);
  const defaults = [
    { part: '107', url: 'https://www.faa.gov/uas/commercial_operators/part_107_waivers/waivers_issued' },
    { part: '91', url: 'https://www.faa.gov/uas/advanced_operations/part_91_waivers/waivers_issued' },
  ];
  const list = src.length ? src : defaults;
  $('#sources').innerHTML = list.map((s) => {
    const label = s.label || (String(s.part) === 'EX' ? 'Other approvals (exemptions, authorizations, COAs)' : `FAA ${String(s.part) === '91' ? 'Part 91.113' : 'Part 107'} waivers issued`);
    const link = s.url && /^https:\/\//i.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label);
    const tag = String(s.part) === 'EX' ? '<span class="src-tag">Other approvals</span>' : '';
    return `<li>${tag}${link}${s.count != null ? ` · ${n(s.count)} records` : ''}${s.retrieved ? ` · retrieved ${esc(s.retrieved)}` : ''}${s.note ? `<span class="src-note">${esc(s.note)}</span>` : ''}</li>`;
  }).join('');
  renderNotice();
}

/* ---------------- public-data notice ---------------- */
function noticeText() {
  if (S.meta.coa_note) return S.meta.coa_note;
  const coa = S.all.some((r) => r.authority === 'Public aircraft COA');
  return 'Publicly available data only. FAA publishes Certificates of Waiver (CoW) but not Certificates of Waiver or Authorization (COAs), so COAs are not shown here'
    + (coa ? ' — except the few that agencies have posted themselves, listed under Other approvals.' : '.');
}
function noticeHtml() {
  const t = esc(noticeText());
  return t.replace(/^(Publicly available data only\.)/, '<b>$1</b>');
}
function renderNotice() {
  const bar = $('#notice');
  $('#notice-text').innerHTML = noticeHtml();
  $('#prov-notice').innerHTML = noticeHtml();
  bar.hidden = S.noticeHidden;
  $('#notice-show').hidden = !S.noticeHidden;
  document.documentElement.style.setProperty('--notice-h', S.noticeHidden ? '0px' : `${bar.offsetHeight}px`);
  if (map) requestAnimationFrame(() => map.resize());
}

function buildSubOptions() {
  const by = {};
  S.all.forEach((r) => { const k = r.subtype || 'Not specified'; by[k] = by[k] || { n: 0, c: {} }; by[k].n++; by[k].c[r.category] = (by[k].c[r.category] || 0) + 1; });
  const groups = CATS.map((c) => {
    const subs = Object.keys(by).filter((k) => Object.keys(by[k].c).sort((a, b) => by[k].c[b] - by[k].c[a])[0] === c).sort((a, b) => by[b].n - by[a].n);
    return subs.length ? `<optgroup label="${esc(CAT[c].label)}">${subs.map((k) => `<option value="${esc(k)}">${esc(k)} (${n(by[k].n)})</option>`).join('')}</optgroup>` : '';
  }).join('');
  $('#f-sub').innerHTML = '<option value="">Any subtype</option>' + groups;
}

function setSub(v) { S.f.sub = v; $('#f-sub').value = v; apply(); }

function partMode() {
  const on = PRESENT.filter((p) => S.f.parts.has(p));
  return on.length === PRESENT.length ? 'all' : on.length === 1 ? on[0] : 'mix';
}
function partScope() {
  const m = partMode();
  if (m === 'all') return PRESENT.includes('EX') ? 'all records' : 'both parts';
  if (m === 'mix') return PRESENT.filter((p) => S.f.parts.has(p)).map((p) => PART[p].short || PART[p].label).join(' + ');
  return `${PART[m].short || PART[m].label} only`;
}
function syncChips() {
  document.querySelectorAll('.chip[data-group]').forEach((b) => b.setAttribute('aria-pressed', String(S.f[b.dataset.group].has(b.dataset.key))));
  const m = partMode();
  document.querySelectorAll('[data-pswitch]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pswitch === m)));
  const a1 = $('#alt-1199'); if (a1) a1.setAttribute('aria-pressed', String(S.f.alt.size === 1 && S.f.alt.has('a1200')));
  const ag = $('#f-ag'); if (ag) ag.checked = !S.f.agHide;
}

function renderFacetCounts() {
  for (const g of ['cats', 'parts', 'status', 'srcs', 'tiers', 'alt', 'auth', 'topics']) {
    const field = { cats: 'category', parts: 'part', status: 'status', srcs: '_src', tiers: '_tier', alt: '_alt', auth: '_auth' }[g];
    const c = {};
    if (g === 'topics') { for (const r of S.all) if (r.topics.length && passes(r, g)) r.topics.forEach((t) => { c[t] = (c[t] || 0) + 1; }); }
    else for (const r of S.all) if (passes(r, g)) c[r[field]] = (c[r[field]] || 0) + 1;
    document.querySelectorAll(`.chip[data-group="${g}"]`).forEach((b) => { b.querySelector('[data-n]').textContent = n(c[b.dataset.key] || 0); });
    if (g === 'parts') {
      document.querySelectorAll('[data-pswitch]').forEach((b) => {
        const k = b.dataset.pswitch;
        b.querySelector('[data-n]').textContent = n(k === 'all' ? PRESENT.reduce((a, p) => a + (c[p] || 0), 0) : (c[k] || 0));
      });
    }
  }
  const a1 = $('#alt-1199 [data-n]'); if (a1) { let k = 0; for (const r of S.all) if (r._alt === 'a1200' && passes(r, 'alt')) k++; a1.textContent = n(k); }
  const agN = $('#f-ag-n'); if (agN) { let k = 0; for (const r of S.all) if (r._isAg && passes(r, 'ag')) k++; agN.textContent = n(k); }
}

function resetFilters() {
  S.f.q = ''; $('#q').value = '';
  S.f.cats = new Set(CATS); S.f.parts = new Set(PARTS); S.f.status = new Set(STATUSES); S.f.srcs = new Set(SRCS); S.f.tiers = new Set(TIERS);
  S.f.alt = new Set(ALTS); S.f.auth = new Set(AUTHS); S.f.topics = new Set(); S.f.agHide = S.agDefault;
  S.f.reg = ''; $('#f-reg').value = '';
  S.f.sub = ''; $('#f-sub').value = '';
  S.f.unmapped = false;
  setState('', false);
  syncChips();
  apply();
}

function setState(code, fit) {
  S.f.state = code || '';
  if (!code) ST.focus = null;
  $('#f-state').value = S.f.state;
  if (map && mapReady) map.setFilter('states-sel', ['==', ['get', 'code'], S.f.state || '__none__']);
  if (fit !== false) {
    if (code && STATE_BBOX[code]) fitTo(STATE_BBOX[code]);
    else if (!code) fitTo(REGIONS.L48);
  }
  if (fit !== null) apply();
}

function renderSummary() {
  const F = S.filtered;
  const holders = new Set(F.map((r) => r._hk)).size;
  const unm = F.filter((r) => !r._geo).length;
  const pc = countBy(F, (r) => r.part);
  const exPart = PRESENT.includes('EX');
  $('#summary').classList.toggle('has-ex', exPart);
  $('#summary').innerHTML = `<b>${n(F.length)}</b> ${recNoun(F)}<span class="sum-parts">: <span class="sum-part">${partSw('107')}Part 107 <b>${n(pc['107'] || 0)}</b></span> · <span class="sum-part">${partSw('91')}Part 91 <b>${n(pc['91'] || 0)}</b></span>${exPart ? ` · <span class="sum-part">${partSw('EX')}Other <b>${n(pc.EX || 0)}</b></span>` : ''}</span><span class="sum-holders"> · <b>${n(holders)}</b> holders</span>${unm ? ` · <button class="unmapped" type="button" id="unmapped-link">${n(unm)} not mapped</button>` : ''}`;
  const ul = $('#unmapped-link');
  if (ul) ul.addEventListener('click', () => { S.f.unmapped = true; switchView('table'); renderTable(); });
  const mapped = F.length - unm;
  let agAll = 0; if (PRESENT.includes('EX')) for (const r of S.all) if (r._isAg && passes(r, 'ag')) agAll++;
  $('#map-status').innerHTML = `<b>${n(mapped)}</b> mapped${unm ? ` · <b>${n(unm)}</b> not mapped (in table &amp; counts)` : ''}${agAll ? ` · <button class="btn-link btn ag-link" type="button" id="ag-link">${S.f.agHide ? `Show agricultural spraying exemptions (${n(agAll)})` : `Hide agricultural spraying exemptions (${n(agAll)})`}</button>` : ''}`;
  const al = $('#ag-link'); if (al) al.addEventListener('click', () => { S.f.agHide = !S.f.agHide; syncChips(); apply(); });
}

/* ---------------- map ---------------- */
let map = null;
let mapReady = false;
let popup = null;
let hoverPopup = null;
const CLUSTER_MAX_ZOOM = 11;

function pointColorExpr(field, dict, fallback) {
  const e = ['match', ['get', field]];
  for (const k of Object.keys(dict)) e.push(k, dict[k].color);
  e.push(fallback);
  return e;
}

function isNarrow() { return (map ? map.getContainer().clientWidth : window.innerWidth) < 600; }
function l48Pad() { return isNarrow() ? { top: 120, bottom: 56, left: 4, right: 30 } : 30; }
function fitTo(b, opts = {}) {
  if (!map) return;
  if (b === REGIONS.L48 && isNarrow()) { map.fitBounds(b, { padding: l48Pad(), duration: opts.duration ?? 700 }); return; }
  const right = isDesktop() && !$('#detail').hidden ? 400 : 40;
  map.fitBounds(b, { padding: { top: 60, bottom: 40, left: 40, right }, maxZoom: 9, duration: opts.duration ?? 700 });
}

function initMap(statesGeo) {
  if (typeof maplibregl === 'undefined') {
    const l = $('#map-loading'); l.classList.add('err'); l.textContent = 'Map library failed to load. Table and dashboard still work.';
    return;
  }
  map = new maplibregl.Map({
    container: 'map',
    style: 'https://tiles.openfreemap.org/styles/positron',
    bounds: REGIONS.L48,
    fitBoundsOptions: { padding: l48Pad() },
    minZoom: 1.5,
    maxZoom: 16,
    attributionControl: { compact: true },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'imperial', maxWidth: 90 }), 'bottom-right');

  map.on('styleimagemissing', (e) => {
    const id = e.id;
    if (id.startsWith('c|')) addClusterImage(id);
    else if (id.startsWith('stk|')) addStackImage(id);
    else if (id === 'pdia') addDiamondImage(id);
    else if (id === 'ptri' || id === 'ptri-h') addTriangleImage(id);
  });

  map.on('load', () => {
    map.addSource('states', { type: 'geojson', data: statesGeo });
    map.addLayer({ id: 'states-fill', type: 'fill', source: 'states', paint: { 'fill-color': '#18202b', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.045, 0] } });
    map.addLayer({ id: 'states-sel', type: 'line', source: 'states', filter: ['==', ['get', 'code'], '__none__'], paint: { 'line-color': '#18202b', 'line-width': 1.6, 'line-opacity': 0.7 } });

    map.addSource('w', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      cluster: true,
      clusterRadius: 17,
      clusterMaxZoom: CLUSTER_MAX_ZOOM,
      clusterProperties: {
        fire: ['+', ['case', ['==', ['get', 'c'], 'fire'], 1, 0]],
        law: ['+', ['case', ['==', ['get', 'c'], 'law'], 1, 0]],
        sar: ['+', ['case', ['==', ['get', 'c'], 'sar'], 1, 0]],
        other: ['+', ['case', ['==', ['get', 'c'], 'other'], 1, 0]],
        p107: ['+', ['case', ['==', ['get', 'p'], '107'], 1, 0]],
        pex: ['+', ['case', ['==', ['get', 'p'], 'EX'], 1, 0]],
      },
    });
    const ringR = ['interpolate', ['linear'], ['zoom'], 3, 6.6, 7, 8.6, 11, 9.8, 14, 11.2];
    map.addLayer({
      id: 'pt-ring', type: 'circle', source: 'w', filter: ['!', ['has', 'point_count']],
      // pending petitions (not granted) draw as a hollow ring: white fill, category-coloured outline
      paint: {
        'circle-radius': ringR,
        'circle-color': ['case', ['==', ['get', 'pd'], 1], '#ffffff', pointColorExpr('c', CAT, CAT.other.color)],
        'circle-stroke-width': ['case', ['==', ['get', 'pd'], 1], 2.2, 0.8],
        'circle-stroke-color': ['case', ['==', ['get', 'pd'], 1], pointColorExpr('c', CAT, CAT.other.color), 'rgba(20,30,45,0.55)'],
      },
    });
    map.addLayer({
      id: 'pt-fill', type: 'circle', source: 'w', filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'p'], '107']],
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3, 7, 4.6, 11, 5.6, 14, 6.6], 'circle-color': pointColorExpr('p', PART, PART['107'].color), 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 3, 1, 11, 1.4], 'circle-stroke-color': '#ffffff' },
    });
    // Part 91 inner mark = fuchsia diamond (shape redundancy); same visual weight as the 107 circle
    map.addLayer({
      id: 'pt-dia', type: 'symbol', source: 'w', filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'p'], '91']],
      layout: { 'icon-image': 'pdia', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.46, 7, 0.68, 11, 0.82, 14, 0.97] },
    });
    // Other approvals inner mark = near-black triangle (hollow when pending)
    map.addLayer({
      id: 'pt-tri', type: 'symbol', source: 'w', filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'p'], 'EX']],
      layout: { 'icon-image': ['case', ['==', ['get', 'pd'], 1], 'ptri-h', 'ptri'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.46, 7, 0.68, 11, 0.82, 14, 0.97] },
    });
    map.addLayer({
      id: 'pt-stack', type: 'symbol', source: 'w', filter: ['all', ['!', ['has', 'point_count']], ['>', ['coalesce', ['get', 'k'], 0], 1]],
      layout: { 'icon-image': ['concat', 'stk|', ['to-string', ['get', 'k']], '|', ['to-string', ['coalesce', ['get', 'k7'], 0]], '|', ['to-string', ['coalesce', ['get', 'kx'], 0]]], 'icon-offset': [10, -10], 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    });
    map.addLayer({
      id: 'pt-sel', type: 'circle', source: 'w', filter: ['==', ['coalesce', ['get', 'i'], -2], -1],
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 10, 14, 15], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#18202b' },
    });
    map.addLayer({
      id: 'clusters', type: 'symbol', source: 'w', filter: ['has', 'point_count'],
      layout: {
        'icon-image': ['concat', 'c|', ['to-string', ['get', 'fire']], '|', ['to-string', ['get', 'law']], '|', ['to-string', ['get', 'sar']], '|', ['to-string', ['get', 'other']], '|', ['to-string', ['get', 'p107']], '|', ['to-string', ['get', 'pex']]],
        'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 2, 0.8, 4, 0.9, 6, 1],
      },
    });

    mapReady = true;
    $('#map-loading').hidden = true;
    map.setFilter('states-sel', ['==', ['get', 'code'], S.f.state || '__none__']);
    computeAnchors(statesGeo);
    ST.thr = stateThreshold();
    updateMap();
    bindMapEvents();
    bindStateLayer();
  });
  map.on('error', (e) => { if (e && e.error && /style/i.test(String(e.error.message))) { const l = $('#map-loading'); l.hidden = false; l.classList.add('err'); l.textContent = 'Basemap failed to load.'; } });
}

function clusterSize(total) {
  return total < 10 ? 15 : total < 50 ? 16.5 : total < 200 ? 18.5 : total < 1000 ? 21 : 23.5;
}
// Cluster bubble: outer ring = category mix, inner ring = part mix (teal 107 / fuchsia 91), count in the centre
function addClusterImage(id) {
  const nums = id.slice(2).split('|').map(Number);
  const counts = nums.slice(0, 4);
  const total = counts.reduce((a, b) => a + b, 0);
  const p107 = Math.min(nums[4] || 0, total);
  const pex = Math.min(nums[5] || 0, total - p107);
  const r = clusterSize(total);
  const pr = 2;
  const pad = 2;
  const size = Math.ceil((r + pad) * 2 * pr);
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.scale(pr, pr);
  const c = size / pr / 2;
  ctx.beginPath(); ctx.arc(c, c, r + 1, 0, Math.PI * 2); ctx.fillStyle = 'rgba(20,30,45,0.45)'; ctx.fill();
  ctx.beginPath(); ctx.arc(c, c, r + 0.2, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  const ring = (rad, th, parts) => {
    let a0 = -Math.PI / 2;
    for (const [v, col] of parts) {
      if (!v) continue;
      const a1 = a0 + (v / total) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(c, c, rad - th / 2, a0, a1);
      ctx.strokeStyle = col; ctx.lineWidth = th; ctx.lineCap = 'butt'; ctx.stroke();
      a0 = a1;
    }
  };
  const thO = r < 17 ? 3.4 : 4;
  const thI = r < 17 ? 3 : 3.6;
  const gap = 1.2;
  ring(r, thO, CATS.map((k, i) => [counts[i], CAT[k].color]));
  ring(r - thO - gap, thI, [[p107, PART['107'].color], [total - p107 - pex, PART['91'].color], [pex, PART.EX.color]]);
  const inner = r - thO - gap - thI - 0.4;
  ctx.beginPath(); ctx.arc(c, c, inner, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  const label = total >= 1000 ? (total / 1000).toFixed(total >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(total);
  ctx.fillStyle = '#18202b';
  ctx.font = `650 ${label.length >= 4 ? 9 : label.length === 3 ? 9.5 : 10.5}px Geist, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, c, c + 0.5);
  const img = ctx.getImageData(0, 0, size, size);
  if (!map.hasImage(id)) map.addImage(id, { width: size, height: size, data: img.data }, { pixelRatio: pr });
}
// Same-spot stack badge: count pill + a two-tone part bar underneath
function addStackImage(id) {
  const [, k, k7, kx] = id.split('|');
  const tot = +k; const n107 = Math.min(+k7 || 0, tot); const nex = Math.min(+kx || 0, tot - n107);
  const label = tot > 99 ? '99+' : k;
  const pr = 2;
  const w = label.length > 1 ? 21 : 16, h = 15, bh = 4;
  const cv = document.createElement('canvas');
  cv.width = w * pr; cv.height = (h + bh + 1) * pr;
  const ctx = cv.getContext('2d');
  ctx.scale(pr, pr);
  ctx.fillStyle = '#fff';
  roundRect(ctx, 0, 0, w, h + bh + 1, 7.5); ctx.fill();
  ctx.fillStyle = '#18202b';
  roundRect(ctx, 1.5, 1.5, w - 3, h - 3, 6); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '700 9px Geist, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h / 2 + 0.5);
  const bw = w - 4; const x107 = Math.round((n107 / tot) * bw * 2) / 2; const xex = Math.round((nex / tot) * bw * 2) / 2;
  if (x107 > 0) { ctx.fillStyle = PART['107'].color; ctx.fillRect(2, h, x107, bh - 0.5); }
  if (x107 + xex < bw) { ctx.fillStyle = PART['91'].color; ctx.fillRect(2 + x107, h, bw - x107 - xex, bh - 0.5); }
  if (xex > 0) { ctx.fillStyle = PART.EX.color; ctx.fillRect(2 + bw - xex, h, xex, bh - 0.5); }
  const img = ctx.getImageData(0, 0, w * pr, (h + bh + 1) * pr);
  if (!map.hasImage(id)) map.addImage(id, { width: w * pr, height: (h + bh + 1) * pr, data: img.data }, { pixelRatio: pr });
}
// Part 91 inner mark: fuchsia diamond with white separator (drawn at zoom-14 size, scaled down by icon-size)
function addDiamondImage(id) {
  const pr = 2; const hd = 8; const sw = 1.6; const half = hd + sw + 1;
  const size = Math.ceil(half * 2 * pr);
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'); ctx.scale(pr, pr);
  const c = size / pr / 2;
  const path = (d) => { ctx.beginPath(); ctx.moveTo(c, c - d); ctx.lineTo(c + d, c); ctx.lineTo(c, c + d); ctx.lineTo(c - d, c); ctx.closePath(); };
  path(hd + sw); ctx.fillStyle = '#fff'; ctx.fill();
  path(hd); ctx.fillStyle = PART['91'].color; ctx.fill();
  const img = ctx.getImageData(0, 0, size, size);
  if (!map.hasImage(id)) map.addImage(id, { width: size, height: size, data: img.data }, { pixelRatio: pr });
}
// Other approvals inner mark: near-black triangle with white separator; 'ptri-h' = hollow (pending petition)
function addTriangleImage(id) {
  const pr = 2; const hd = 8.6; const sw = 1.6; const half = hd + sw + 1.5;
  const size = Math.ceil(half * 2 * pr);
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d'); ctx.scale(pr, pr);
  const c = size / pr / 2;
  const path = (d) => { ctx.beginPath(); ctx.moveTo(c, c - d); ctx.lineTo(c + d * 0.93, c + d * 0.62); ctx.lineTo(c - d * 0.93, c + d * 0.62); ctx.closePath(); };
  ctx.translate(0, 1);
  path(hd + sw); ctx.fillStyle = '#fff'; ctx.fill();
  path(hd); ctx.fillStyle = PART.EX.color; ctx.fill();
  if (id === 'ptri-h') { path(hd - 3); ctx.fillStyle = '#fff'; ctx.fill(); }
  const img = ctx.getImageData(0, 0, size, size);
  if (!map.hasImage(id)) map.addImage(id, { width: size, height: size, data: img.data }, { pixelRatio: pr });
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function updateMap() {
  if (!map || !mapReady) return;
  const groups = new Map();
  const feats = [];
  for (const r of S.filtered) {
    if (!r._geo) continue;
    const key = r.lat.toFixed(5) + ',' + r.lon.toFixed(5);
    let g = groups.get(key);
    if (!g) { g = []; groups.set(key, g); }
    g.push(r);
  }
  for (const g of groups.values()) {
    // draw "other" first, so public-safety rings sit on top of a stack
    g.sort((a, b) => CATS.indexOf(b.category) - CATS.indexOf(a.category));
    g.forEach((r, j) => {
      feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] }, properties: { i: r._i, c: r.category, p: r.part, pd: r.status === 'pending' ? 1 : 0, k: j === g.length - 1 ? g.length : 0, k7: j === g.length - 1 ? g.filter((x) => x.part === '107').length : 0, kx: j === g.length - 1 ? g.filter((x) => x.part === 'EX').length : 0 } });
    });
  }
  map.getSource('w').setData({ type: 'FeatureCollection', features: feats });
  map.setFilter('pt-sel', ['==', ['coalesce', ['get', 'i'], -2], S.selected ? S.selected._i : -1]);
  renderStates();
}

function featsAt(point, pad = 5) {
  const bbox = [[point.x - pad, point.y - pad], [point.x + pad, point.y + pad]];
  const fs = map.queryRenderedFeatures(bbox, { layers: ['pt-ring', 'pt-fill', 'pt-dia', 'pt-tri', 'pt-stack'] });
  const ids = [...new Set(fs.map((f) => f.properties.i))];
  return ids.map((i) => S.all[i]).filter(Boolean);
}

// part composition bar; nex = Other approvals (shown only when present)
function partCompHtml(n107, total, nex = 0) {
  const n91 = total - n107 - nex;
  const seg = (v, c) => (v ? `<i style="width:${(v / total) * 100}%;background:${c}"></i>` : '');
  return `<div class="comp comp-part">${seg(n107, PART['107'].color)}${seg(n91, PART['91'].color)}${seg(nex, PART.EX.color)}</div>
    <div class="comp-legend"><span>${partSw('107')}Part 107 ${n(n107)}</span><span>${partSw('91')}Part 91 ${n(n91)}</span>${nex ? `<span>${partSw('EX')}Other approvals ${n(nex)}</span>` : ''}</div>`;
}
const pcOf = (rs) => [rs.filter((r) => r.part === '107').length, rs.length, rs.filter((r) => r.part === 'EX').length];
function compHtml(counts, total) {
  const bar = CATS.map((k, i) => counts[i] ? `<i style="width:${(counts[i] / total) * 100}%;background:${CAT[k].color}"></i>` : '').join('');
  const leg = CATS.map((k, i) => counts[i] ? `<span><span class="sw" style="background:${CAT[k].color}"></span>${CAT[k].short} ${n(counts[i])}</span>` : '').join('');
  return `<div class="comp">${bar}</div><div class="comp-legend">${leg}</div>`;
}

function listPopup(lngLat, recs, title) {
  closePopups();
  recs = recs.slice().sort((a, b) => CATS.indexOf(a.category) - CATS.indexOf(b.category) || String(a.holder).localeCompare(String(b.holder)));
  const counts = CATS.map((c) => recs.filter((r) => r.category === c).length);
  const html = `<div class="pop"><h4>${esc(title)}</h4><div class="muted">${n(recs.length)} ${recNoun(recs)}</div>${partCompHtml(...pcOf(recs))}${compHtml(counts, recs.length)}
    <ul class="pop-list">${recs.map((r) => `<li><button type="button" data-i="${r._i}">${partMk(r.part, CAT[r.category].color, r.status === 'pending')}<span class="t"><b>${esc(r.holder)}</b><span>${esc(r.waiver_number || 'No. not listed')} · ${esc(r.part === 'EX' ? (r.authority || 'Other approval') : (PART[r.part].short || PART[r.part].label))}${r.status === 'pending' ? ' · <em class="pend-txt">pending</em>' : ''}</span></span></button></li>`).join('')}</ul></div>`;
  popup = new maplibregl.Popup({ maxWidth: '320px', offset: 10, focusAfterOpen: false }).setLngLat(lngLat).setHTML(html).addTo(map);
  popup.getElement().querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => selectRecord(S.all[+b.dataset.i], { fly: false })));
}

function closePopups() {
  if (popup) { popup.remove(); popup = null; }
  if (hoverPopup) { hoverPopup.remove(); hoverPopup = null; }
}

function locTitle(r) {
  return [r.city, r.state].filter(Boolean).join(', ') || 'This location';
}

let hoveredState = null;
function bindMapEvents() {
  const src = map.getSource('w');

  map.on('click', async (e) => {
    // clusters first
    const cl = map.queryRenderedFeatures([[e.point.x - 3, e.point.y - 3], [e.point.x + 3, e.point.y + 3]], { layers: ['clusters'] });
    if (cl.length) {
      const f = cl[0];
      const id = f.properties.cluster_id;
      const total = f.properties.point_count;
      try {
        const leaves = await src.getClusterLeaves(id, 1000, 0);
        const coords = leaves.map((l) => l.geometry.coordinates.join(','));
        const same = new Set(coords).size === 1;
        if (same || map.getZoom() >= CLUSTER_MAX_ZOOM) {
          const recs = leaves.map((l) => S.all[l.properties.i]);
          listPopup(f.geometry.coordinates, recs, same ? locTitle(recs[0]) : `${n(total)} nearby ${recNoun(recs)}`);
        } else {
          const z = await src.getClusterExpansionZoom(id);
          closePopups();
          map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.3, 16), duration: 500 });
        }
      } catch (err) { console.warn(err); }
      return;
    }
    const recs = featsAt(e.point);
    if (recs.length === 1) { closePopups(); selectRecord(recs[0], { fly: false }); return; }
    if (recs.length > 1) {
      const same = new Set(recs.map((r) => `${r.lat},${r.lon}`)).size === 1;
      listPopup([recs[0].lon, recs[0].lat], recs, same ? locTitle(recs[0]) : `${n(recs.length)} ${recNoun(recs)} here`);
      return;
    }
    // state click
    const st = map.queryRenderedFeatures(e.point, { layers: ['states-fill'] })[0];
    closePopups();
    if (st) statePopup(st, e.lngLat);
  });

  const pointer = (on) => () => { map.getCanvas().style.cursor = on ? 'pointer' : ''; };
  ['clusters', 'pt-ring', 'pt-fill', 'pt-dia', 'pt-tri'].forEach((l) => { map.on('mouseenter', l, pointer(true)); map.on('mouseleave', l, pointer(false)); });

  if (canHover()) {
    map.on('mousemove', (e) => {
      const cl = map.queryRenderedFeatures([[e.point.x - 2, e.point.y - 2], [e.point.x + 2, e.point.y + 2]], { layers: ['clusters'] });
      const pts = cl.length ? [] : featsAt(e.point, 4);
      if (popup) { if (hoverPopup) { hoverPopup.remove(); hoverPopup = null; } return; }
      let html = null; let at = null;
      if (cl.length) {
        const p = cl[0].properties;
        const counts = [p.fire, p.law, p.sar, p.other];
        html = `<div class="pop"><h4>${n(p.point_count)} ${p.pex ? 'records' : 'waivers'}</h4>${partCompHtml(p.p107, p.point_count, p.pex || 0)}${compHtml(counts, p.point_count)}<div class="muted" style="margin-top:6px">Click to zoom in</div></div>`;
        at = cl[0].geometry.coordinates;
      } else if (pts.length) {
        const r = pts[0];
        html = pts.length > 1
          ? `<div class="pop"><h4>${n(pts.length)} ${recNoun(pts)} here</h4><div class="muted">${esc(locTitle(r))}</div>${partCompHtml(...pcOf(pts))}${compHtml(CATS.map((c) => pts.filter((x) => x.category === c).length), pts.length)}</div>`
          : `<div class="pop"><h4>${esc(r.holder)}</h4><div class="muted">${esc(r.part === 'EX' ? (r.authority || 'Other approval') : (PART[r.part].short || PART[r.part].label))}${r.status === 'pending' ? ' · pending, not granted' : ''} · ${esc(CAT[r.category].label)} · ${esc(locTitle(r))}</div></div>`;
        at = [r.lon, r.lat];
      }
      if (!html) { if (hoverPopup) { hoverPopup.remove(); hoverPopup = null; } }
      else {
        if (!hoverPopup) hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '280px', className: 'hover-pop' });
        hoverPopup.setLngLat(at).setHTML(html).addTo(map);
      }
      // state hover
      const st = map.queryRenderedFeatures(e.point, { layers: ['states-fill'] })[0];
      const sid = st ? st.id : null;
      if (sid !== hoveredState) {
        if (hoveredState != null) map.setFeatureState({ source: 'states', id: hoveredState }, { hover: false });
        hoveredState = sid;
        if (sid != null) map.setFeatureState({ source: 'states', id: sid }, { hover: true });
      }
    });
    map.getCanvas().addEventListener('mouseleave', () => {
      if (hoverPopup) { hoverPopup.remove(); hoverPopup = null; }
      if (hoveredState != null) map.setFeatureState({ source: 'states', id: hoveredState }, { hover: false });
      hoveredState = null;
    });
  }
}

function statePopup(st, lngLat) {
  const code = st.properties.code;
  const name = st.properties.name;
  const inState = S.filtered.filter((r) => r.state === code);
  const counts = CATS.map((c) => inState.filter((r) => r.category === c).length);
  const html = `<div class="pop"><h4>${esc(name)}</h4><div class="muted">${n(inState.length)} ${recNoun(inState)} in current filter</div>${inState.length ? partCompHtml(...pcOf(inState)) + compHtml(counts, inState.length) : ''}
    <div class="pop-actions"><button class="btn" type="button" data-act="zoom">Zoom to state</button><button class="btn btn-primary" type="button" data-act="filter">${S.f.state === code ? 'Clear state filter' : 'Filter to state'}</button></div></div>`;
  popup = new maplibregl.Popup({ maxWidth: '300px', focusAfterOpen: false }).setLngLat(lngLat).setHTML(html).addTo(map);
  const el = popup.getElement();
  el.querySelector('[data-act="zoom"]').addEventListener('click', () => { closePopups(); fitTo(STATE_BBOX[code]); });
  el.querySelector('[data-act="filter"]').addEventListener('click', () => { closePopups(); setState(S.f.state === code ? '' : code, true); });
}


/* ---------------- state-level view ---------------- */
// One marker per state at national zoom. Auto rule: zoom below (Lower-48 fit zoom + 1) and no state picked
// and no click-focus; the States | Locations toggle can force either.
const ST = { forced: null, focus: null, mode: null, counts: {}, anchors: {}, sizes: {}, thr: 5.5, laid: false };
const OFFMAP = ['AK', 'HI', 'PR', 'GU', 'VI', 'AS', 'MP'];
const ANCHOR_FIX = {
  AK: [-152, 64.2], HI: [-157.3, 20.7], FL: [-81.7, 28.3], MI: [-84.8, 43.5], LA: [-92.4, 31.0], ID: [-114.6, 43.9],
  CA: [-119.7, 37.0], NY: [-75.4, 42.9], MA: [-71.9, 42.3], NJ: [-74.6, 40.1], DE: [-75.5, 39.0], MD: [-76.8, 39.2],
  DC: [-77.03, 38.9], RI: [-71.55, 41.67], CT: [-72.7, 41.6], NH: [-71.6, 43.7], VT: [-72.7, 44.05], ME: [-69.2, 45.3],
  VA: [-78.7, 37.6], KY: [-85.2, 37.6], TN: [-86.4, 35.8], WV: [-80.6, 38.65], NC: [-79.3, 35.5], TX: [-99.2, 31.3],
  OK: [-97.3, 35.5], MN: [-94.4, 46.0], WA: [-120.5, 47.4], PR: [-66.45, 18.22], VI: [-64.8, 17.9], GU: [144.78, 13.45],
};
// Northeast small states get callouts with leader lines: an east column over the Atlantic, VT/NH lifted north.
const CALLOUT_COL = ['MA', 'RI', 'CT', 'NJ', 'DE', 'MD', 'DC'];
const CALLOUT_N = { VT: [-1.15, -1.9], NH: [0.05, -2.35] };

function computeAnchors(geo) {
  for (const f of geo.features) {
    const code = f.properties.code;
    if (ANCHOR_FIX[code]) { ST.anchors[code] = ANCHOR_FIX[code]; continue; }
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let best = null; let bestA = 0;
    for (const poly of polys) {
      const ring = poly[0]; let a = 0, cx = 0, cy = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const k = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
        a += k; cx += (ring[j][0] + ring[i][0]) * k; cy += (ring[j][1] + ring[i][1]) * k;
      }
      if (Math.abs(a) > bestA) { bestA = Math.abs(a); best = [cx / (3 * a), cy / (3 * a)]; }
    }
    if (best) ST.anchors[code] = best;
  }
}

function stateThreshold() {
  if (!map) return 5.5;
  const cam = map.cameraForBounds(REGIONS.L48, { padding: l48Pad() });
  return (cam && isFinite(cam.zoom) ? cam.zoom : 4.5) + 1.0;
}
function wantStates() {
  if (ST.forced) return ST.forced === 'states';
  if (S.f.state || ST.focus) return false;
  return map.getZoom() < ST.thr;
}
const POINT_LAYERS = ['pt-ring', 'pt-fill', 'pt-dia', 'pt-tri', 'pt-stack', 'pt-sel', 'clusters'];
function updateMode() {
  if (!map || !mapReady) return;
  const m = wantStates() ? 'states' : 'locations';
  if (m !== ST.mode) {
    ST.mode = m;
    POINT_LAYERS.forEach((l) => map.setLayoutProperty(l, 'visibility', m === 'states' ? 'none' : 'visible'));
    $('#st-layer').hidden = m !== 'states';
    $('#view-map').classList.toggle('mode-states', m === 'states');
    if (hoverPopup) { hoverPopup.remove(); hoverPopup = null; }
    hideStTip();
  }
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  if (m === 'states') layoutStates();
  else $('#st-offmap').hidden = true;
}

function stateCounts() {
  const c = {};
  for (const r of S.filtered) {
    if (!r.state) continue;
    const o = c[r.state] || (c[r.state] = { t: 0, p107: 0, p91: 0, pex: 0, fire: 0, law: 0, sar: 0, other: 0 });
    o.t++; o[pKey(r.part)]++; o[r.category]++;
  }
  return c;
}

const NE_CODES = () => [...CALLOUT_COL, ...Object.keys(CALLOUT_N)];
function stCardHtml(code, o, compact, dock) {
  const mode = partMode();
  const mini = compact && !dock && isNarrow() && !NE_CODES().includes(code);
  const seg = (k, v) => `<i class="seg-${k}${v ? '' : ' zero'}">${n(v)}</i>`;
  // pill = 107 | 91 waivers; a slim dark third segment for Other approvals only when nonzero
  const pill = compact || mode !== 'all' ? '' : `<span class="stm-pill">${seg('107', o.p107) + seg('91', o.p91)}${o.pex ? `<i class="seg-ex" title="Other approvals">${n(o.pex)}</i>` : ''}</span>`;
  const one = mode === 'all' ? '' : ` stm-one stm-one-${mode}`;
  const mark = mode === 'all' ? '' : partSw(mode);
  return `<button type="button" class="stm${compact ? ' compact' : ''}${mini ? ' mini' : ''}${one}" data-st="${code}" aria-label="${esc(STATE_NAMES[code] || code)}: ${o.t} ${o.pex ? 'records' : 'waivers'}, Part 107 ${o.p107}, Part 91 ${o.p91}${o.pex ? `, other approvals ${o.pex}` : ''}"><span class="stm-top">${mini ? '' : `<span class="stm-code">${code}</span>`}${mark}<b>${n(o.t)}</b></span>${pill}</button>`;
}

function renderStates() {
  if (!map || !mapReady) return;
  ST.counts = stateCounts();
  const compact = !isDesktop();
  const codes = Object.keys(ST.counts).filter((k) => ST.anchors[k] && ST.counts[k].t > 0);
  $('#st-cards').innerHTML = codes.map((k) => stCardHtml(k, ST.counts[k], compact)).join('');
  ST.sizes = {};
  $('#st-cards').querySelectorAll('.stm').forEach((el) => { ST.sizes[el.dataset.st] = [el.offsetWidth || 40, el.offsetHeight || 28]; });
  ST.laid = false;
  updateMode();
}

function layoutStates() {
  if (ST.mode !== 'states') return;
  const cont = map.getContainer();
  const W = cont.clientWidth, H = cont.clientHeight;
  const items = [];
  const off = [];
  const els = {};
  $('#st-cards').querySelectorAll('.stm').forEach((el) => { els[el.dataset.st] = el; });
  for (const code of Object.keys(els)) {
    const a = map.project(ST.anchors[code]);
    let [w, h] = ST.sizes[code] || [40, 28];
    if (els[code].offsetWidth) { w = els[code].offsetWidth; h = els[code].offsetHeight; ST.sizes[code] = [w, h]; }
    const outside = OFFMAP.includes(code)
      ? (map.getZoom() < ST.thr - 0.3 || a.x < w / 2 + 4 || a.y < h / 2 + 4 || a.x > W - w / 2 - 4 || a.y > H - h / 2 - 4)
      : (a.x < -10 || a.y < -10 || a.x > W + 10 || a.y > H + 10);
    if (outside) { els[code].style.display = 'none'; if (OFFMAP.includes(code)) off.push(code); continue; }
    els[code].style.display = '';
    items.push({ code, ax: a.x, ay: a.y, w, h, x: a.x - w / 2, y: a.y - h / 2, fixed: false, mini: els[code].classList.contains('mini') });
  }
  const by = Object.fromEntries(items.map((it) => [it.code, it]));
  // off-map panel is filled first so the state cards can be placed clear of it and the map controls
  const om = $('#st-offmap');
  const offKey = off.map((c) => c + ':' + JSON.stringify(ST.counts[c] || {})).join('|') + (isDesktop() ? 'd' : 'm');
  if (om.dataset.key !== offKey) {
    om.dataset.key = offKey;
    om.innerHTML = off.length ? `<span class="st-offmap-label">Outside this view</span>${off.map((c) => stCardHtml(c, ST.counts[c], !isDesktop(), true)).join('')}` : '';
  }
  om.hidden = !off.length;
  const cRect = cont.getBoundingClientRect();
  const obstacles = [];
  document.querySelectorAll('.map-tools > *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width && r.height) obstacles.push({ x: r.left - cRect.left - 3, y: r.top - cRect.top - 3, w: r.width + 6, h: r.height + 6 });
  });
  // Northeast callouts
  const col = CALLOUT_COL.map((c) => by[c]).filter(Boolean);
  if (col.length) {
    const ref = map.project([-69.4, 40.2]);
    const maxW = Math.max(...col.map((it) => it.w));
    const colX = Math.min(Math.max(ref.x, Math.max(...col.map((it) => it.ax)) + 22), W - maxW - 6);
    const gapY = 3;
    const totalH = col.reduce((a, it) => a + it.h + gapY, -gapY);
    let y = Math.min(Math.max(col[0].ay - col[0].h * 0.9, 8), H - totalH - 8);
    for (const it of col) { it.x = colX; it.y = y; it.fixed = true; y += it.h + gapY; }
  }
  for (const [c, [dx, dy]] of Object.entries(CALLOUT_N)) {
    const it = by[c]; if (!it) continue;
    it.x = it.ax - it.w / 2 + dx * it.w; it.y = it.ay - it.h / 2 + dy * it.h; it.fixed = true;
  }
  // greedy placement: fixed callouts first, then larger states keep their spot;
  // each card takes the nearest free candidate position around its anchor.
  const g = 2;
  const placed = obstacles.concat(items.filter((it) => it.fixed));
  const hits = (x, y, it) => placed.some((P) => x < P.x + P.w + g && x + it.w + g > P.x && y < P.y + P.h + g && y + it.h + g > P.y);
  const free = items.filter((it) => !it.fixed).sort((A, B) => (ST.counts[B.code]?.t || 0) - (ST.counts[A.code]?.t || 0));
  const overlapArea = (x, y, it) => placed.reduce((acc, P) => {
    const pd = it.mini ? 1.5 : 0;
    const ox = Math.min(x + it.w + pd, P.x + P.w) - Math.max(x - pd, P.x), oy = Math.min(y + it.h + pd, P.y + P.h) - Math.max(y - pd, P.y);
    return acc + (ox > 0 && oy > 0 ? ox * oy : 0);
  }, 0);
  for (const it of free) {
    const x0 = it.ax - it.w / 2, y0 = it.ay - it.h / 2;
    let best = null;
    if (it.mini) {
      // narrow screens: stay on the centroid, nudge at most ~half own width; else overlap underneath
      let bo = Infinity;
      const steps = [0, 0.25, 0.5];
      for (const fx of steps) for (const sx of [1, -1]) for (const fy of [0, 0.5, 0.8, 1.05]) for (const sy of [1, -1]) {
        const x = Math.min(Math.max(x0 + sx * fx * it.w, 1), W - it.w - 1), y = Math.min(Math.max(y0 + sy * fy * it.h, 1), H - it.h - 1);
        const o = overlapArea(x, y, it) * 1000 + Math.hypot(x - x0, y - y0);
        if (o < bo) { bo = o; best = [x, y]; }
      }
    } else {
      for (let r = 0; r <= 8 && !best; r++) {
        const cands = [];
        if (r === 0) cands.push([0, 0]);
        else for (let k = 0; k < 16; k++) {
          const t = (k / 16) * Math.PI * 2;
          cands.push([Math.cos(t) * r * it.w * 0.55, Math.sin(t) * r * (it.h + g) * 0.75]);
        }
        let bd = Infinity;
        for (const [dx, dy] of cands) {
          const x = Math.min(Math.max(x0 + dx, 2), W - it.w - 2), y = Math.min(Math.max(y0 + dy, 2), H - it.h - 2);
          if (hits(x, y, it)) continue;
          const d = Math.hypot(x - x0, (y - y0) * 1.2);
          if (d < bd) { bd = d; best = [x, y]; }
        }
      }
    }
    if (best) { it.x = best[0]; it.y = best[1]; }
    placed.push(it);
  }
  let lines = '';
  for (const it of items) {
    els[it.code].style.transform = `translate(${Math.round(it.x)}px, ${Math.round(it.y)}px)`;
    els[it.code].style.zIndex = it.mini ? String(Math.min(1 + Math.round(Math.log2(1 + (ST.counts[it.code]?.t || 0))), 20)) : '';
    const inside = it.mini || it.ax >= it.x - 1 && it.ax <= it.x + it.w + 1 && it.ay >= it.y - 1 && it.ay <= it.y + it.h + 1;
    if (!inside) {
      const tx = Math.max(it.x, Math.min(it.ax, it.x + it.w));
      const ty = Math.max(it.y, Math.min(it.ay, it.y + it.h));
      lines += `<line x1="${it.ax.toFixed(1)}" y1="${it.ay.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}"/><circle cx="${it.ax.toFixed(1)}" cy="${it.ay.toFixed(1)}" r="2"/>`;
    }
  }
  $('#st-leaders').innerHTML = lines;
}

function stTipHtml(code) {
  const o = ST.counts[code]; if (!o) return '';
  return `<div class="pop"><h4>${esc(STATE_NAMES[code] || code)}</h4><div class="muted">${n(o.t)} ${o.pex ? 'records' : 'waivers'} in current filter</div>${partCompHtml(o.p107, o.t, o.pex)}${compHtml(CATS.map((c) => o[c]), o.t)}<div class="muted" style="margin-top:6px">${canHover() ? 'Click' : 'Tap'} to show locations</div></div>`;
}
function showStTip(el) {
  const tip = $('#st-tip');
  tip.innerHTML = stTipHtml(el.dataset.st);
  tip.hidden = false;
  const r = el.getBoundingClientRect(); const pr = $('#view-map').getBoundingClientRect();
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = r.left - pr.left + r.width / 2 - tw / 2; let y = r.top - pr.top - th - 8;
  if (y < 8) y = r.bottom - pr.top + 8;
  x = Math.max(8, Math.min(x, pr.width - tw - 8));
  tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function hideStTip() { const t = $('#st-tip'); if (t) t.hidden = true; }

function focusState(code) {
  closePopups(); hideStTip();
  const b = (code !== 'L48' && REGIONS[code]) || STATE_BBOX[code];
  if (!b) return;
  ST.forced = null;
  ST.focus = { code, minZ: null };
  updateMode();
  const f = ST.focus;
  map.once('moveend', () => { if (ST.focus === f) f.minZ = map.getZoom() - 0.75; });
  fitTo(b);
  if (!canHover()) {
    // touch: no hover, so show the state's numbers once the map lands
    map.once('moveend', () => {
      const o = ST.counts[code]; if (!o || popup) return;
      popup = new maplibregl.Popup({ maxWidth: '280px', focusAfterOpen: false, offset: 6 }).setLngLat(ST.anchors[code]).setHTML(stTipHtml(code).replace(/<div class="muted" style="margin-top:6px">[^<]*<\/div>/, '')).addTo(map);
    });
  }
}

function bindStateLayer() {
  const layer = $('#view-map');
  layer.addEventListener('click', (e) => {
    const el = e.target.closest('.stm');
    if (!el) return;
    focusState(el.dataset.st);
  });
  if (canHover()) {
    layer.addEventListener('mouseover', (e) => { const el = e.target.closest('.stm'); if (el) showStTip(el); });
    layer.addEventListener('mouseout', (e) => { const el = e.target.closest('.stm'); if (el && !el.contains(e.relatedTarget)) hideStTip(); });
  }
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    ST.forced = b.dataset.mode; ST.focus = null; updateMode();
  }));
  map.on('move', () => { if (ST.mode === 'states') layoutStates(); });
  map.on('moveend', () => {
    if (ST.focus && ST.focus.minZ != null && map.getZoom() < ST.focus.minZ) ST.focus = null;
    updateMode();
  });
  map.on('resize', () => { ST.thr = stateThreshold(); updateMode(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (ST.mode === 'states') layoutStates(); });
}

/* ---------------- detail panel ---------------- */
function selectRecord(r, { fly = true } = {}) {
  if (!r) return;
  window.UWT_TRACK && window.UWT_TRACK('detail', r.waiver_number || r.id || '');
  S.selected = r;
  renderDetail(r);
  if (map && mapReady) map.setFilter('pt-sel', ['==', ['coalesce', ['get', 'i'], -2], r._i]);
  if (!fly && r._geo && map && S.view === 'map' && !isDesktop()) {
    // keep the selected dot visible above the bottom sheet
    map.easeTo({ center: [r.lon, r.lat], offset: [0, -Math.round(window.innerHeight * 0.28)], duration: 400 });
  }
  if (fly && r._geo && map && S.view === 'map') {
    map.flyTo({ center: [r.lon, r.lat], zoom: Math.max(map.getZoom(), CLUSTER_MAX_ZOOM + 1), offset: isDesktop() ? [-190, 0] : [0, -140], duration: 900 });
  }
}

// extra.history: superseded exemption numbers (strings or {number, issued}); shown compactly, first 6 + "+N more"
// strip a redundant leading label ("Exemption No.", "COA No.", "Authorization No."...) so the number reads bare
function bareNo(v) {
  if (v == null) return '';
  const s = String(v).trim();
  const t = s.replace(/^(?:FAA\s+)?(?:exemption|coa|certificate of waiver or authorization|authori[sz]ation|agreement|moa|waiver)\s*(?:no\.?|number|#)?\s*[:#]?\s*/i, '');
  return /\d/.test(t) ? t : s;
}
function histRow(h) {
  if (!h) return '';
  const arr = (Array.isArray(h) ? h : [h]).map((x) => (x && typeof x === 'object' ? [x.number || x.exemption || x.id, x.issued || x.date].filter(Boolean).join(' · ') : String(x))).filter((x) => x && x !== 'null');
  if (!arr.length) return '';
  const shown = arr.slice(0, 6).map((x) => `<span class="mono">${esc(bareNo(x))}</span>`).join(', ');
  return `<dt>History</dt><dd class="d-hist">Supersedes ${shown}${arr.length > 6 ? ` <span class="muted-txt">+${n(arr.length - 6)} more</span>` : ''}</dd>`;
}
function renderDetail(r) {
  const d = $('#detail');
  const isEx = r.part === 'EX';
  const X = r.extra && typeof r.extra === 'object' ? r.extra : {};
  $('#detail-kicker').textContent = isEx ? `Other approval · ${r.authority || 'type not listed'} · not a waiver` : `${PART[r.part].label} waiver`;
  const loc = [r.city, r.state].filter(Boolean).join(', ');
  const scope = typeof X.scope_note === 'string' && X.scope_note.trim() ? X.scope_note.trim() : null;
  const addrNote = isEx
    ? ' The point is the petitioner’s or holder’s address city/ZIP, not where flights occur.'
    : r.part === '107' ? ' Part 107 points are the holder’s mailing city/ZIP, not necessarily where flights occur.' : '';
  const geoNote = !r._geo
    ? (isEx && scope && /nationwide/i.test(scope) ? 'Not mapped — nationwide approval with no holder address on file. It appears in the table, counts and dashboard.' : `No map location — this ${isEx ? 'record' : 'waiver'} appears in the table and counts only.`)
    : GEO_NOTE[r.geo] ? `Location is approximate (${GEO_NOTE[r.geo]}).${addrNote}` : (isEx ? addrNote.trim() : null);
  const ws = r.part === '91' && Array.isArray(X.waived_sections) && X.waived_sections.length ? X.waived_sections.map(String) : null;
  const regList = ws || r.regs;
  const regs = regList.length
    ? `<ul class="regs">${regList.map((x) => `<li><code>${esc(x)}</code><span>${esc(regName(regKey(x)))}</span></li>`).join('')}</ul>`
    : '<p class="d-sub">Not listed</p>';
  const EXTRA_LABELS = { supersedes: 'Supersedes' };
  const extra = isEx ? [] : Object.keys(EXTRA_LABELS).filter((k) => X[k] != null && X[k] !== '' && typeof X[k] !== 'object').map((k) => [EXTRA_LABELS[k], X[k]]);
  const notes = ['later_waiver', 'location_note', 'faa_list_quirk'].map((k) => (typeof X[k] === 'string' && X[k].trim() ? X[k].trim() : null)).filter(Boolean);
  const link = (url, label) => (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label));
  const alt = fmtAlt(r);
  const altNote = typeof X.alt_note === 'string' && X.alt_note.trim() ? `<span class="d-subnote">${esc(X.alt_note.trim())}</span>` : '';
  const altRow = alt || altNote ? `<dt>Altitude ceiling</dt><dd>${alt ? `<b>${esc(alt)}</b>` : '<span class="muted-txt">Not stated</span>'}${altNote}</dd>` : '';
  const numLabel = isEx ? authNo(r.authority) : 'Waiver no.';
  const topics = r.topics.length ? `<dt>Topics</dt><dd>${r.topics.map((t) => esc(TOPIC[t])).join(', ')}</dd>` : '';
  const grid = isEx ? `
      <dt>Authority</dt><dd>${esc(r.authority || 'Not listed')}</dd>
      ${X.statutory_authority ? `<dt>Statutory basis</dt><dd>${esc(X.statutory_authority)}</dd>` : ''}
      <dt>${esc(numLabel)}</dt><dd>${r.waiver_number ? `<span class="mono">${esc(bareNo(r.waiver_number))}</span>` : '<span class="muted-txt">Not listed</span>'}</dd>
      ${X.aircraft ? `<dt>Aircraft</dt><dd>${esc(X.aircraft)}</dd>` : ''}
      ${typeof X.max_weight_lb === 'number' ? `<dt>Max weight</dt><dd>${n(X.max_weight_lb)} lb${X.weight_basis ? `<span class="d-subnote">${esc(X.weight_basis)}</span>` : ''}</dd>` : (X.weight_basis ? `<dt>Weight</dt><dd>${esc(X.weight_basis)}</dd>` : '')}
      ${altRow}
      ${topics}
      <dt>Issued</dt><dd>${r.status === 'pending' && !r.issued ? '<span class="muted-txt">Not granted</span>' : fmtDate(r.issued)}</dd>
      <dt>Expires</dt><dd>${fmtDate(r.expires)}</dd>
      ${r.responsible_person ? `<dt>Responsible</dt><dd>${esc(r.responsible_person)}</dd>` : ''}
      ${histRow(X.history)}
      ${X.docket_id || X.docket_url ? `<dt>Docket</dt><dd>${link(X.docket_url, X.docket_id || 'Docket')}</dd>` : ''}
      <dt>Source</dt><dd>${link(X.source_url, X.source_label || 'Source not listed')}</dd>
      ${scope ? `<dt>Scope</dt><dd>${esc(scope)}</dd>` : ''}
      ${X.verified ? `<dt>Verified</dt><dd>${esc(fmtDate(X.verified))}</dd>` : ''}`
    : `
      <dt>Waiver no.</dt><dd>${r.waiver_number ? `<span class="mono">${esc(r.waiver_number)}</span>` : '<span class="muted-txt">Not listed</span>'}</dd>
      ${X.tier ? `<dt>Operating tier</dt><dd>${esc(X.tier)}</dd>` : ''}
      ${altRow}
      ${typeof X.max_uas === 'number' && X.max_uas > 0 ? `<dt>Aircraft at once</dt><dd>Up to ${n(X.max_uas)}</dd>` : (X.multi_uas === true ? '<dt>Multiple aircraft</dt><dd>Yes</dd>' : '')}
      <dt>Issued</dt><dd>${fmtDate(r.issued)}</dd>
      <dt>Expires</dt><dd>${fmtDate(r.expires)}</dd>
      <dt>Responsible</dt><dd>${esc(r.responsible_person || '—')}</dd>
      ${r.subtype ? `<dt>Type</dt><dd>${esc(r.subtype)}</dd>` : ''}
      <dt>Source</dt><dd>${esc(recSource(r))}</dd>
      ${X.faa_category ? `<dt>FAA category</dt><dd>${esc(X.faa_category)}</dd>` : ''}`;
  const secTitle = isEx ? (/exemption/i.test(r.authority || '') ? 'Sections exempted' : 'Provisions listed') : 'Regulations waived';
  const pendNote = r.status === 'pending' ? '<p class="note note-pending"><span><b>Pending petition — not granted.</b> This is a request on file, not an approval.</span></p>' : '';
  const scopeNote = scope && r._geo ? `<p class="note"><span>${esc(/nationwide/i.test(scope) ? `${scope} — shown at the agency office.` : `Scope: ${scope}`)}</span></p>` : '';
  $('#detail-body').innerHTML = `
    <div>
      <h2 class="d-title">${esc(r.holder || 'Unknown holder')}</h2>
      <p class="d-sub">${esc(loc || 'Location not listed')}</p>
    </div>
    <div class="d-tags">
      <span class="tag">${partSw(r.part)}${esc(isEx ? (r.authority || 'Other approval') : (PART[r.part].short || PART[r.part].label))}</span>
      <span class="tag"><span class="sw sw-ring" style="color:${CAT[r.category].color}"></span>${esc(CAT[r.category].label)}${r.subtype ? ` · ${esc(r.subtype)}` : ''}</span>
      <span class="tag tag-status ${r.status}">${esc(STATUS[r.status].label)}</span>
    </div>
    ${pendNote}
    <dl class="d-grid">${grid}
    </dl>
    <section class="d-sec"><h3>${secTitle}</h3>${regs}</section>
    ${r.summary ? `<section class="d-sec"><h3>Summary</h3><p class="d-summary">${esc(r.summary)}</p></section>` : ''}
    ${extra.length ? `<section class="d-sec"><h3>Other details</h3><dl class="d-grid d-extra">${extra.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>` : ''}
    ${notes.map((t) => `<p class="note"><span>${esc(t)}</span></p>`).join('')}
    ${scopeNote}
    ${geoNote ? `<p class="note"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 8v5M12 16v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>${geoNote}</span></p>` : ''}
    <div class="d-actions">
      ${r.pdf_url ? `<a class="btn btn-primary" href="${esc(r.pdf_url)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>${isEx ? authDoc(r.authority) : 'FAA waiver PDF'}</a>` : ''}
      ${isEx && X.docket_url ? `<a class="btn" href="${esc(X.docket_url)}" target="_blank" rel="noopener">Docket</a>` : ''}
      ${r._geo && S.view !== 'map' ? '<button class="btn" type="button" id="d-showmap">Show on map</button>' : ''}
    </div>`;
  d.hidden = false;
  document.body.classList.add('detail-open');
  const sm = $('#d-showmap');
  if (sm) sm.addEventListener('click', () => { switchView('map'); requestAnimationFrame(() => selectRecord(r, { fly: true })); });
  $('#detail-body').scrollTop = 0;
}

function closeDetail() {
  $('#detail').hidden = true;
  document.body.classList.remove('detail-open');
  S.selected = null;
  if (map && mapReady) map.setFilter('pt-sel', ['==', ['coalesce', ['get', 'i'], -2], -1]);
}

function recSource(r) {
  const x = r.extra && typeof r.extra === 'object' ? r.extra : {};
  return (typeof x.source === 'string' && x.source) || (r.part === '91' ? 'FAA Part 91 list' : 'FAA Part 107 list');
}

/* ---------------- dashboard ---------------- */
function countBy(arr, fn) { const m = {}; for (const x of arr) { const k = fn(x); m[k] = (m[k] || 0) + 1; } return m; }
function uniq(arr) { return new Set(arr.map((r) => r._hk)).size; }

function renderDash() {
  const FA = S.filtered;
  const F = FA.filter(isW); // waiver-only metrics never include Other approvals
  const FX = FA.filter((r) => r.part === 'EX');
  const byCat = {}; CATS.forEach((c) => { byCat[c] = F.filter((r) => r.category === c); });
  const total = F.length;
  const st = countBy(F, (r) => r.status);
  const parts = countBy(F, (r) => r.part);
  const holders = uniq(F);
  const law = byCat.law, fire = byCat.fire;
  const lawH = uniq(law), fireH = uniq(fire);
  const sarH = uniq(byCat.sar), othH = uniq(byCat.other);
  const vsTotal = lawH + fireH || 1;

  // Part panels: Part 107 and Part 91 side by side (each computed ignoring the part filter, dimmed if filtered out)
  const base = S.all.filter((r) => passes(r, 'parts'));
  const vsBlock = (rs, small) => {
    const L = rs.filter((r) => r.category === 'law'), Fi = rs.filter((r) => r.category === 'fire');
    const lh = uniq(L), fh = uniq(Fi); const t = lh + fh || 1;
    return `<div class="vs${small ? ' vs-sm' : ''}">
        <div class="vs-side"><span class="kpi-label"><span class="sw sw-ring" style="color:${CAT.law.color}"></span>Law enforcement</span><span class="vs-value">${n(lh)}</span><span class="kpi-sub">agencies · <b>${n(L.length)}</b> waivers</span></div>
        <div class="vs-mid">vs</div>
        <div class="vs-side"><span class="kpi-label">Fire service<span class="sw sw-ring" style="color:${CAT.fire.color}"></span></span><span class="vs-value">${n(fh)}</span><span class="kpi-sub">agencies · <b>${n(Fi.length)}</b> waivers</span></div>
      </div>
      <div class="vs-bar" role="img" aria-label="Law enforcement ${lh} agencies versus fire service ${fh} agencies"><i style="width:${(lh / t) * 100}%;background:${CAT.law.color}"></i><i style="width:${(fh / t) * 100}%;background:${CAT.fire.color}"></i></div>`;
  };
  const secLine = (rs) => { const sr = rs.filter((r) => r.category === 'sar'), ot = rs.filter((r) => r.category === 'other'); return `<span class="kpi-sub ppanel-sec">Search &amp; rescue <b>${n(uniq(sr))}</b> holders / ${n(sr.length)} waivers · All other <b>${n(uniq(ot))}</b> / ${n(ot.length)}</span>`; };
  $('#part-panels').innerHTML = WPARTS.map((p) => {
    const rs = base.filter((r) => r.part === p);
    const off = !S.f.parts.has(p);
    return `<section class="ppanel ppanel-${p}${off ? ' is-off' : ''}" aria-label="${esc(PART[p].label)}">
      <header class="ppanel-head">${partSw(p)}<h2>${esc(PART[p].label)}</h2><span class="ppanel-tag">${p === '107' ? 'Small UAS rule waivers' : 'Right-of-way (BVLOS) waivers'}</span>${off ? `<button class="btn btn-link ppanel-show" type="button" data-showpart="${p}">Hidden by part switch · show all parts</button>` : ''}</header>
      <div class="ppanel-stats">
        <div><span class="kpi-label">Waivers</span><span class="kpi-value">${n(rs.length)}</span></div>
        <div><span class="kpi-label">Unique holders</span><span class="kpi-value">${n(uniq(rs))}</span></div>
      </div>
      <div class="ppanel-vs">${vsBlock(rs)}</div>
      ${secLine(rs)}
    </section>`;
  }).join('');
  $('#part-panels').querySelectorAll('[data-showpart]').forEach((b) => b.addEventListener('click', () => { S.f.parts = new Set(PARTS); syncChips(); apply(); }));
  renderV3Panels(FA, FX);

  const scope = partScope().replace('all records', 'all waivers').replace(/ \+ Other$/, '');
  $('#kpis').innerHTML = `
    <div class="kpi kpi-total"><span class="kpi-label">Waivers in view</span><span class="kpi-value kpi-value-sm">${n(total)}</span><span class="kpi-sub"><span class="nw">${partSw('107')} Part 107 <b>${n(parts['107'] || 0)}</b></span> · <span class="nw">${partSw('91')} Part 91 <b>${n(parts['91'] || 0)}</b></span>${FX.length ? `<span class="kpi-ex" title="Exemptions, authorizations and posted COAs are not waivers and are not counted here">${partSw('EX')}+ <b>${n(FX.length)}</b> other approvals, not counted</span>` : ''}</span></div>
    <div class="kpi"><span class="kpi-label">Unique holders · ${esc(scope)}</span><span class="kpi-value kpi-value-sm">${n(holders)}</span><span class="kpi-sub">Agencies, companies, people</span></div>
    <div class="kpi kpi-vs"><span class="kpi-label kpi-label-top">Law enforcement vs fire service · ${esc(scope)}</span>${vsBlock(F, true)}
      <span class="kpi-sub" style="margin-top:6px">SAR <b>${n(sarH)}</b> holders / ${n(byCat.sar.length)} waivers · Other <b>${n(othH)}</b> / ${n(byCat.other.length)}</span>
    </div>
    <div class="kpi kpi-active"><span class="kpi-label">Active now · ${esc(scope)}</span><span class="kpi-value kpi-value-sm">${n(st.active || 0)}</span><span class="kpi-sub">${pct(st.active || 0, total)}% · expired <b>${n(st.expired || 0)}</b>${st.upcoming ? ` · upcoming <b>${n(st.upcoming)}</b>` : ''}</span></div>`;
  document.querySelectorAll('[data-scope]').forEach((el) => { el.textContent = scope; });

  if (!total) {
    const empty = `<div class="empty"><b>No waivers match these filters</b>${FX.length ? `${n(FX.length)} other approvals match — see the Other approvals panel above.` : 'Loosen a filter or reset to see data.'}</div>`;
    ['#matrix', '#status-chart', '#time-chart', '#regs-chart', '#sub-chart'].forEach((s) => { $(s).innerHTML = empty; });
    renderStateTable();
    return;
  }

  // matrix
  const cell = (rs) => { const u = uniq(rs); return `<td><b>${n(rs.length)}</b><span>${n(u)}<span class="lbl"> holder${u === 1 ? '' : 's'}</span></span></td>`; };
  const exCol = PRESENT.includes('EX');
  const xcell = (c) => (exCol ? cell(c ? FX.filter((r) => r.category === c) : FX).replace('<td>', '<td class="mx-ex">') : '');
  $('#matrix').innerHTML = `<table class="matrix"><thead><tr><th>Category</th><th>Part 107</th><th>Part 91</th><th>All waivers</th>${exCol ? '<th class="mx-ex">Other approvals</th>' : ''}</tr></thead><tbody>
    ${CATS.map((c) => `<tr><th><span class="rowhead"><span class="sw sw-ring" style="color:${CAT[c].color}"></span>${CAT[c].label}</span></th>${cell(byCat[c].filter((r) => r.part === '107'))}${cell(byCat[c].filter((r) => r.part === '91'))}${cell(byCat[c])}${xcell(c)}</tr>`).join('')}
    </tbody><tfoot><tr><th>Total</th>${cell(F.filter((r) => r.part === '107'))}${cell(F.filter((r) => r.part === '91'))}${cell(F)}${xcell('')}</tr></tfoot></table>
    <p class="matrix-note">Bold = waivers; second line = unique holders (name + state); one holder can hold several waivers and both parts, so holder counts do not sum.${exCol ? ' Other approvals (exemptions, authorizations, posted COAs) are not waivers and are counted separately.' : ''}</p>`;

  // status
  const statusRow = (label, sw, rs) => {
    const c = countBy(rs, (r) => r.status); const t = rs.length || 1;
    return `<div class="strow"><span class="strow-label">${sw}${label}</span><div class="hbar-track" title="${STATUSES.map((s) => `${STATUS[s].label} ${c[s] || 0}`).join(' · ')}">${STATUSES.map((s) => c[s] ? `<i style="width:${(c[s] / t) * 100}%;background:${STATUS[s].color}"></i>` : '').join('')}</div><span class="hbar-val">${pct(c.active || 0, rs.length)}%</span></div>`;
  };
  const stP = STATUSES.filter((x) => F.some((r) => r.status === x));
  $('#status-chart').innerHTML = `<div class="chart-legend">${stP.map((s) => `<span><span class="sw" style="background:${STATUS[s].color}"></span>${STATUS[s].label}</span>`).join('')}<span style="margin-left:auto">% active</span></div>
    <div class="stbars">${CATS.map((c) => statusRow(CAT[c].short === 'Other' ? 'Other' : CAT[c].label, `<span class="sw sw-ring" style="color:${CAT[c].color}"></span>`, byCat[c])).join('')}${statusRow('All waivers', '', F)}</div>`;
  {
    const t91 = countBy(F.filter((r) => r.part === '91'), (r) => r._tier || 'none');
    const tt = TIERS.reduce((a, k) => a + (t91[k] || 0), 0);
    const op = ['#a21caf', '#d98ad9'];
    $('#status-chart').insertAdjacentHTML('beforeend', `<div class="tier-split"><h3>Part 91 operating tier</h3>
      <div class="hbar-track tier-track">${TIERS.map((k, i) => t91[k] ? `<i style="width:${(t91[k] / tt) * 100}%;background:${op[i]}"></i>` : '').join('')}</div>
      <div class="chart-legend">${TIERS.map((k, i) => `<span><span class="sw" style="background:${op[i]}"></span>${esc(k)} <b>${n(t91[k] || 0)}</b></span>`).join('')}${t91.none ? `<span class="muted">tier not listed ${n(t91.none)}</span>` : ''}</div></div>`);
  }

  renderTime();

  // regs
  const rc = {}; const rcp = {};
  F.forEach((r) => r._rk.forEach((k) => { rc[k] = (rc[k] || 0) + 1; rcp[k] = rcp[k] || { '107': 0, '91': 0 }; rcp[k][r.part]++; })); // waivers only
  const topRegs = Object.keys(rc).sort((a, b) => rc[b] - rc[a]).slice(0, 12);
  const rmax = rc[topRegs[0]] || 1;
  $('#regs-chart').innerHTML = `<div class="chart-legend">${WPARTS.map((p) => `<span><span class="sw" style="background:${PART[p].color}"></span>${PART[p].short || PART[p].label}</span>`).join('')}</div>
    <div class="hbars hbars-wide">${topRegs.map((k) => `<button class="hbar" type="button" data-reg="${esc(k)}" aria-pressed="${S.f.reg === k}" title="Filter to ${esc(k)}"><span class="hbar-label"><code>${esc(k)}</code><span class="muted">${esc(regName(k))}</span></span><span class="hbar-track">${WPARTS.map((p) => rcp[k][p] ? `<i style="width:${(rcp[k][p] / rmax) * 100}%;background:${PART[p].color}"></i>` : '').join('')}</span><span class="hbar-val">${n(rc[k])}</span></button>`).join('')}</div>`;
  $('#regs-chart').querySelectorAll('[data-reg]').forEach((b) => b.addEventListener('click', () => { S.f.reg = S.f.reg === b.dataset.reg ? '' : b.dataset.reg; $('#f-reg').value = S.f.reg; apply(); }));

  renderStateTable();
  // subtype breakdown of the grey "other" group (respects all filters)
  const oth = byCat.other;
  const sb = countBy(oth, (r) => r.subtype || 'Not specified');
  const sk = Object.keys(sb).sort((a, b) => sb[b] - sb[a]);
  const omax = sb[sk[0]] || 1;
  $('#sub-chart').innerHTML = oth.length
    ? `<div class="hbars hbars-wide">${sk.map((k) => `<button class="hbar" type="button" data-sub="${esc(k)}" aria-pressed="${S.f.sub === k}"><span class="hbar-label">${esc(k)}</span><span class="hbar-track"><i style="width:${(sb[k] / omax) * 100}%;background:${CAT.other.color}"></i></span><span class="hbar-val">${n(sb[k])}</span></button>`).join('')}</div>`
    : '<div class="empty">No “Other” waivers in this filter.</div>';
  $('#sub-chart').querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => setSub(S.f.sub === b.dataset.sub ? '' : b.dataset.sub)));
}

// v3 panels: altitude-ceiling distribution, Other approvals breakdown
function renderV3Panels(FA, FX) {
  const box = $('#v3-panels'); if (!box) return;
  const ring = (c) => `<span class="sw sw-ring" style="color:${CAT[c].color}"></span>`;
  // altitude: ignores the altitude filter
  const A = S.all.filter((r) => passes(r, 'alt'));
  const ac = {}; const acp = {};
  A.forEach((r) => { ac[r._alt] = (ac[r._alt] || 0) + 1; (acp[r._alt] = acp[r._alt] || {})[r.part] = (acp[r._alt][r.part] || 0) + 1; });
  const amax = Math.max(1, ...ALTS.filter((k) => k !== 'none').map((k) => ac[k] || 0));
  const only = (k) => S.f.alt.size === 1 && S.f.alt.has(k);
  const altHtml = `<section class="card v3-card" aria-labelledby="h-alt"><div class="card-head"><h2 id="h-alt">Altitude ceiling</h2><span class="card-sub">${esc(recNoun(A, false))} in view · click a bar to isolate</span></div>
    <div class="hbars hbars-wide">${ALTS.map((k) => { const c = ac[k] || 0; const pp = acp[k] || {}; const w = k === 'none' ? 0 : c / amax;
      return `<button class="hbar${k === 'none' ? ' hbar-none' : ''}" type="button" data-alt1="${k}" aria-pressed="${only(k)}"><span class="hbar-label">${esc(ALTL[k])}</span><span class="hbar-track">${k === 'none' ? '' : PRESENT.map((p) => pp[p] ? `<i style="width:${(pp[p] / c) * w * 100}%;background:${PART[p].color}"></i>` : '').join('')}</span><span class="hbar-val">${n(c)}</span></button>`; }).join('')}</div>
    <p class="matrix-note">Ceilings as stated on the document (AGL unless noted). Many Part 107 waivers do not state a ceiling.</p></section>`;
  // Other approvals
  let exHtml = '';
  if (PRESENT.includes('EX')) {
    const XB = S.all.filter((r) => r.part === 'EX' && passes(r, 'parts') && passes(r, 'ag')); // ignore part switch & ag toggle so the panel stays informative
    const agN = S.all.filter((r) => r.part === 'EX' && r._isAg && passes(r, 'ag')).length;
    const XV = XB.filter((r) => !S.f.agHide || !r._isAg);
    const tc = {}; XV.forEach((r) => r.topics.forEach((t) => { tc[t] = (tc[t] || 0) + 1; }));
    const au = countBy(XV, (r) => r._auth);
    const ca = countBy(XV, (r) => r.category);
    const pend = XV.filter((r) => r.status === 'pending').length;
    const bars = (keys, cnt, lab, attr, col) => { const mx = Math.max(1, ...keys.map((k) => cnt[k] || 0)); return `<div class="hbars">${keys.map((k) => `<button class="hbar" type="button" ${attr}="${esc(k)}"><span class="hbar-label">${lab(k)}</span><span class="hbar-track"><i style="width:${((cnt[k] || 0) / mx) * 100}%;background:${col(k)}"></i></span><span class="hbar-val">${n(cnt[k] || 0)}</span></button>`).join('')}</div>`; };
    const off = !S.f.parts.has('EX');
    exHtml = `<section class="card v3-card v3-ex${off ? ' is-off' : ''}" aria-labelledby="h-ex"><div class="card-head"><h2 id="h-ex">${partSw('EX')} Other approvals <span class="muted">· not waivers</span></h2>
      ${off ? '<button class="btn btn-link" type="button" data-showpart="EX">Hidden by part switch · show</button>' : ''}</div>
      <p class="v3-help">FAA exemptions, Section 363 authorizations, and COAs and agreements that agencies have posted themselves. <b>${n(XV.length)}</b> in view${pend ? ` · <b>${n(pend)}</b> pending (not granted)` : ''}.</p>
      ${agN ? `<p class="v3-ag">${S.f.agHide ? `<b>${n(agN)}</b> agricultural spraying exemptions are hidden by default so they don’t swamp the waiver picture.` : `Including <b>${n(agN)}</b> agricultural spraying exemptions.`} <button class="btn btn-link" type="button" data-agtoggle>${S.f.agHide ? `Show agricultural spraying exemptions (${n(agN)})` : 'Hide them'}</button></p>` : ''}
      <div class="v3-ex-grid">
        <div><h3>By topic</h3>${bars(TOPICS, tc, (k) => esc(TOPIC[k]), 'data-topic1', () => PART.EX.color)}</div>
        <div><h3>By authority</h3>${bars(Object.keys(au).sort((a, b) => au[b] - au[a]), au, (k) => esc(k), 'data-auth1', () => '#52606d')}</div>
        <div><h3>By category</h3>${bars(CATS, ca, (k) => `${ring(k)}${esc(CAT[k].label)}`, 'data-cat1', (k) => CAT[k].color)}</div>
      </div></section>`;
  }
  box.innerHTML = `<div class="v3-row v3-row-1">${altHtml}</div>${exHtml}`;
  box.querySelectorAll('[data-alt1]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.alt1; S.f.alt = only(k) ? new Set(ALTS) : new Set([k]); syncChips(); apply(); }));
  box.querySelectorAll('[data-showpart]').forEach((b) => b.addEventListener('click', () => { S.f.parts.add(b.dataset.showpart); syncChips(); apply(); }));
  box.querySelectorAll('[data-agtoggle]').forEach((b) => b.addEventListener('click', () => { S.f.agHide = !S.f.agHide; syncChips(); apply(); }));
  box.querySelectorAll('[data-topic1]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.topic1; S.f.topics = S.f.topics.size === 1 && S.f.topics.has(k) ? new Set() : new Set([k]); if (k === 'ag_spraying') S.f.agHide = false; syncChips(); apply(); }));
  box.querySelectorAll('[data-auth1]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.auth1; if (!AUTHS.includes(k)) return; S.f.auth = S.f.auth.size === 1 && S.f.auth.has(k) ? new Set(AUTHS) : new Set([k]); S.f.parts = new Set(['EX']); syncChips(); apply(); }));
  box.querySelectorAll('[data-cat1]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.cat1; S.f.cats = S.f.cats.size === 1 && S.f.cats.has(k) ? new Set(CATS) : new Set([k]); S.f.parts = new Set(['EX']); syncChips(); apply(); }));
}

// By-state table: all states (ignores the State filter so the list stays complete), selected state highlighted
const ST_COLS = [
  { k: 'name', label: 'State' }, { k: 't', label: 'Total' }, { k: 'p107', label: 'Part 107' }, { k: 'p91', label: 'Part 91' }, { k: 'pex', label: 'Other approvals', ex: true },
  { k: 'fire', label: 'Fire' }, { k: 'law', label: 'Law' }, { k: 'sar', label: 'SAR' }, { k: 'other', label: 'Other' },
];
function renderStateTable() {
  const rows = {};
  for (const r of S.all) {
    if (!passes(r, 'state')) continue;
    const k = r.state || '—';
    const o = rows[k] || (rows[k] = { code: k, name: k === '—' ? 'State not listed' : (STATE_NAMES[k] || k), t: 0, p107: 0, p91: 0, pex: 0, fire: 0, law: 0, sar: 0, other: 0 });
    o.t++; o[pKey(r.part)]++; o[r.category]++;
  }
  const cols = ST_COLS.filter((c) => !c.ex || PRESENT.includes('EX'));
  const { k: sk, dir } = S.stSort;
  const list = Object.values(rows).sort((a, b) => {
    if (a.code === '—') return 1; if (b.code === '—') return -1;
    const x = a[sk], y = b[sk];
    return (sk === 'name' ? String(x).localeCompare(String(y)) : x - y) * dir || b.t - a.t;
  });
  const sw = { p107: partSw('107'), p91: partSw('91'), pex: partSw('EX'), fire: `<span class="sw sw-ring" style="color:${CAT.fire.color}"></span>`, law: `<span class="sw sw-ring" style="color:${CAT.law.color}"></span>`, sar: `<span class="sw sw-ring" style="color:${CAT.sar.color}"></span>`, other: `<span class="sw sw-ring" style="color:${CAT.other.color}"></span>` };
  $('#states-chart').innerHTML = list.length ? `<div class="sttable-wrap"><table class="sttable"><thead><tr>${cols.map((c) => `<th scope="col" data-sk="${c.k}"${sk === c.k ? ` aria-sort="${dir > 0 ? 'ascending' : 'descending'}"` : ''}><button type="button">${sw[c.k] || ''}${c.label}</button></th>`).join('')}</tr></thead>
    <tbody>${list.map((o) => `<tr${o.code === '—' ? ' class="none"' : ` data-st="${o.code}" tabindex="0"`}${S.f.state === o.code ? ' class="sel" aria-selected="true"' : ''}>
      <th scope="row">${o.code === '—' ? '<span class="muted">State not listed</span>' : `<code>${o.code}</code><span class="stname" title="${esc(o.name)}">${esc(o.name)}</span>`}</th>
      <td class="num"><b>${n(o.t)}</b><span class="split" aria-hidden="true">${o.p107 ? `<i style="width:${(o.p107 / o.t) * 100}%;background:${PART['107'].color}"></i>` : ''}${o.p91 ? `<i style="width:${(o.p91 / o.t) * 100}%;background:${PART['91'].color}"></i>` : ''}${o.pex ? `<i style="width:${(o.pex / o.t) * 100}%;background:${PART.EX.color}"></i>` : ''}</span></td>
      <td class="num ink-107">${n(o.p107)}</td><td class="num ink-91">${n(o.p91)}</td>${cols.some((c) => c.ex) ? `<td class="num">${n(o.pex)}</td>` : ''}
      <td class="num">${n(o.fire)}</td><td class="num">${n(o.law)}</td><td class="num">${n(o.sar)}</td><td class="num">${n(o.other)}</td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty"><b>No records match these filters</b></div>';
  const tb = $('#states-chart');
  tb.querySelectorAll('th[data-sk] button').forEach((b) => b.addEventListener('click', () => {
    const k = b.parentElement.dataset.sk;
    if (S.stSort.k === k) S.stSort.dir *= -1; else S.stSort = { k, dir: k === 'name' ? 1 : -1 };
    renderStateTable();
  }));
  const pick = (tr) => { const c = tr.dataset.st; const next = S.f.state === c ? '' : c; S.pendingFit = next || 'L48'; setState(next, false); };
  tb.querySelectorAll('tr[data-st]').forEach((tr) => {
    tr.addEventListener('click', () => pick(tr));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(tr); } });
  });
}

function renderTime() {
  const F = S.filtered;
  const yrs = F.map((r) => r._year).filter(Boolean);
  if (!yrs.length) { $('#time-chart').innerHTML = '<div class="empty">No issue dates</div>'; return; }
  const y0 = Math.min(...yrs), y1 = Math.max(...yrs);
  const keys = S.tgroup === 'part' ? PRESENT : CATS;
  const dict = S.tgroup === 'part' ? PART : CAT;
  const field = S.tgroup === 'part' ? 'part' : 'category';
  const rows = [];
  for (let y = y0; y <= y1; y++) rows.push({ y, t: 0, c: Object.fromEntries(keys.map((k) => [k, 0])) });
  F.forEach((r) => { if (!r._year) return; const row = rows[r._year - y0]; row.t++; row.c[r[field]]++; });
  const max = Math.max(...rows.map((r) => r.t));
  const step = niceStep(max / 4);
  const top = Math.ceil(max / step) * step || 1;
  const ticks = []; for (let v = top; v >= 0; v -= step) ticks.push(v);
  const short = rows.length > 8 && window.innerWidth < 600;
  $('#time-chart').innerHTML = `<div class="chart-legend">${keys.map((k) => `<span><span class="sw" style="background:${dict[k].color}"></span>${dict[k].short || dict[k].label}</span>`).join('')}<span style="margin-left:auto">${F.some((r) => r.part === 'EX') ? 'Records issued per year (incl. other approvals)' : 'Waivers issued per year'}</span></div>
    <div class="tchart"><div class="tchart-plot"><div class="tchart-y">${ticks.map((t) => `<span style="top:${(1 - t / top) * 100}%">${n(t)}</span>`).join('')}</div>
    <div class="tchart-area"><div class="tchart-grid">${ticks.map(() => '<i></i>').join('')}</div>
    ${rows.map((r) => `<div class="tcol" title="${r.y}: ${n(r.t)} ${F.some((x) => x.part === 'EX') ? 'records' : 'waivers'} — ${keys.map((k) => `${dict[k].short || dict[k].label} ${r.c[k]}`).join(', ')}"><span class="tcol-v">${r.t ? n(r.t) : ''}</span><div class="tcol-stack" style="height:${(r.t / top) * 100}%">${keys.map((k) => r.c[k] ? `<i style="height:${(r.c[k] / r.t) * 100}%;background:${dict[k].color}"></i>` : '').join('')}</div><span class="tcol-x">${short ? `’${String(r.y).slice(2)}` : r.y}</span></div>`).join('')}
    </div></div><div class="tchart-foot"></div></div>`;
}
function niceStep(x) {
  if (x <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const m = x / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/* ---------------- table ---------------- */
const COLS = [
  { key: 'holder', label: 'Holder', get: (r) => r.holder || '' },
  { key: 'waiver_number', label: 'Number', get: (r) => r.waiver_number || '' },
  { key: 'part', label: 'Part', get: (r) => r.part },
  { key: 'alt', label: 'Ceiling', get: (r) => (typeof r.alt_ceiling_ft === 'number' ? r.alt_ceiling_ft : '') },
  { key: 'category', label: 'Category', get: (r) => CATS.indexOf(r.category) },
  { key: 'subtype', label: 'Subtype', get: (r) => r.subtype || '' },
  { key: 'city', label: 'City', get: (r) => r.city || '' },
  { key: 'state', label: 'State', get: (r) => r.state || '' },
  { key: 'issued', label: 'Issued', get: (r) => r.issued || '' },
  { key: 'expires', label: 'Expires', get: (r) => r.expires || '' },
  { key: 'status', label: 'Status', get: (r) => STATUSES.indexOf(r.status) },
  { key: 'regs', label: 'Regulations', get: (r) => r.regs.join(', ') },
];

function tableRows() {
  let rows = S.filtered;
  if (S.f.unmapped) rows = rows.filter((r) => !r._geo);
  const col = COLS.find((c) => c.key === S.sort.key) || COLS.find((c) => c.key === 'issued');
  const d = S.sort.dir;
  return rows.slice().sort((a, b) => {
    const x = col.get(a), y = col.get(b);
    if (x === y) return 0;
    if (x === '' ) return 1;
    if (y === '') return -1;
    return (x < y ? -1 : 1) * d;
  });
}

function buildTableHead() {
  $('#table thead tr').innerHTML = COLS.map((c) => `<th scope="col" data-k="${c.key}"><button type="button">${c.label}</button></th>`).join('');
  $('#table thead').querySelectorAll('th').forEach((th) => th.querySelector('button').addEventListener('click', () => {
    const k = th.dataset.k;
    if (S.sort.key === k) S.sort.dir *= -1; else { S.sort.key = k; S.sort.dir = ['issued', 'expires'].includes(k) ? -1 : 1; }
    S.page = 0;
    renderTable();
  }));
}

function renderTable() {
  const rows = tableRows();
  $('#table thead').querySelectorAll('th').forEach((th) => {
    if (th.dataset.k === S.sort.key) th.setAttribute('aria-sort', S.sort.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
  });
  const pages = Math.max(1, Math.ceil(rows.length / S.pageSize));
  S.page = Math.min(S.page, pages - 1);
  const slice = rows.slice(S.page * S.pageSize, (S.page + 1) * S.pageSize);
  const unm = S.filtered.filter((r) => !r._geo).length;
  $('#table-count').innerHTML = S.f.unmapped
    ? `<b>${n(rows.length)}</b> ${recNoun(rows)} without a map location · <button class="btn-link btn" type="button" id="clear-unmapped">Show all ${n(S.filtered.length)}</button>`
    : `<b>${n(rows.length)}</b> ${recNoun(rows)}${rows.some((r) => r.part === 'EX') ? ` (${n(rows.filter(isW).length)} waiver${rows.filter(isW).length === 1 ? '' : 's'} · ${n(rows.filter((r) => r.part === 'EX').length)} other approval${rows.filter((r) => r.part === 'EX').length === 1 ? '' : 's'})` : ''}${unm ? ` · ${n(unm)} not mapped` : ''}`;
  const cu = $('#clear-unmapped');
  if (cu) cu.addEventListener('click', () => { S.f.unmapped = false; renderTable(); });
  const tb = $('#table tbody');
  if (!rows.length) {
    tb.innerHTML = `<tr><td colspan="${COLS.length}"><div class="empty"><b>No records match these filters</b>Loosen a filter or reset to see data.</div></td></tr>`;
  } else {
    tb.innerHTML = slice.map((r) => `<tr data-i="${r._i}" tabindex="0">
      <td class="holder">${esc(r.holder)}${r._geo ? '' : `<span class="nomap">${r.part === 'EX' && /nationwide/i.test((r.extra && r.extra.scope_note) || '') ? 'Not mapped — nationwide' : 'Not mapped'}</span>`}</td>
      <td class="mono">${r.waiver_number ? esc(r.part === 'EX' ? bareNo(r.waiver_number) : r.waiver_number) : '<span class="muted-txt">Not listed</span>'}</td>
      <td class="nowrap"><span class="cell-mk">${partMk(r.part, '#fff', r.status === 'pending')}${r.part === 'EX' ? 'Other' : r.part}</span></td>
      <td class="nowrap num">${typeof r.alt_ceiling_ft === 'number' ? esc(fmtAlt(r)) : '<span class="muted-txt">—</span>'}</td>
      <td class="nowrap"><span class="cell-mk"><span class="mk" style="--f:#fff;background:${CAT[r.category].color}"></span>${CAT[r.category].short}</span></td>
      <td class="subtype">${esc(r.subtype || '')}</td>
      <td>${esc(r.city || '')}</td>
      <td>${esc(r.state || '')}</td>
      <td class="nowrap num">${r.issued ? esc(r.issued) : '<span class="muted-txt">Not listed</span>'}</td>
      <td class="nowrap num">${esc(r.expires || '')}</td>
      <td><span class="st ${r.status}">${STATUS[r.status].label}</span></td>
      <td class="mono">${esc(r.regs.join(', '))}</td></tr>`).join('');
  }
  $('#pager').innerHTML = pages > 1
    ? `<button class="btn" type="button" data-pg="-1" ${S.page === 0 ? 'disabled' : ''}>Previous</button><span>Page ${S.page + 1} of ${pages}</span><button class="btn" type="button" data-pg="1" ${S.page >= pages - 1 ? 'disabled' : ''}>Next</button>`
    : '';
  $('#pager').querySelectorAll('[data-pg]').forEach((b) => b.addEventListener('click', () => { S.page += +b.dataset.pg; renderTable(); $('.table-wrap').scrollTop = 0; }));
}

function csvField(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+@]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
let csvUrl = null;
function buildCsv(e) {
  const rows = tableRows();
  window.UWT_TRACK && window.UWT_TRACK('csv', String(rows.length));
  const head = ['id', 'record_kind', 'part', 'authority', 'number', 'holder', 'category', 'subtype', 'city', 'state', 'lat', 'lon', 'geo', 'issued', 'expires', 'status', 'alt_ceiling_ft', 'alt_ref', 'alt_ceiling', 'topics', 'regs', 'regs_plain', 'responsible_person', 'summary', 'pdf_url', 'source', 'tier', 'docket_id', 'docket_url', 'aircraft', 'max_weight_lb', 'scope_note', 'source_url'];
  const lines = [head.join(',')];
  for (const r of rows) {
    const X = r.extra && typeof r.extra === 'object' ? r.extra : {};
    const ex = r.part === 'EX';
    lines.push([r.id, ex ? 'other_approval' : 'waiver', r.part, ex ? r.authority || '' : '', r.waiver_number, r.holder, r.category, r.subtype, r.city, r.state, r.lat, r.lon, r.geo, r.issued, r.expires, r.status,
      typeof r.alt_ceiling_ft === 'number' ? r.alt_ceiling_ft : '', r.alt_ref || '', fmtAlt(r), r.topics.join('; '),
      r.regs.join('; '), r.regs.map((x) => regName(regKey(x))).join('; '), r.responsible_person, r.summary, r.pdf_url, ex ? (X.source_label || '') : recSource(r), X.tier || '',
      X.docket_id || '', X.docket_url || '', X.aircraft || '', typeof X.max_weight_lb === 'number' ? X.max_weight_lb : '', X.scope_note || '', X.source_url || ''].map(csvField).join(','));
  }
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  if (csvUrl) URL.revokeObjectURL(csvUrl);
  csvUrl = URL.createObjectURL(blob);
  const a = e.currentTarget;
  a.href = csvUrl;
  const bits = [];
  if (S.f.state) bits.push(S.f.state);
  if (S.f.cats.size < 4) bits.push([...S.f.cats].join('-'));
  if (PRESENT.some((p) => !S.f.parts.has(p))) bits.push([...S.f.parts].filter((p) => PRESENT.includes(p)).map((p) => (p === 'EX' ? 'other' : 'part' + p)).join('-'));
  if (S.f.srcs.size < SRCS.length) bits.push([...S.f.srcs].join('-'));
  if (S.f.alt.size < ALTS.length) bits.push('alt-' + [...S.f.alt].join('-'));
  if (S.f.topics.size) bits.push([...S.f.topics].join('-'));
  if (PRESENT.includes('EX') && S.f.auth.size < AUTHS.length) bits.push([...S.f.auth].map((a) => a.split(/[ (]/)[0].toLowerCase()).join('-'));
  if (S.f.tiers.size < 2) bits.push([...S.f.tiers].map((t) => t.split(' ')[0] + 'ft').join('-'));
  a.download = `faa-uas-${rows.some((r) => r.part === 'EX') ? 'records' : 'waivers'}${bits.length ? '-' + bits.join('_') : ''}-${new Date().toISOString().slice(0, 10)}.csv`;
}

/* ---------------- views & shell ---------------- */
function switchView(v) {
  window.UWT_TRACK && window.UWT_TRACK('view', v);
  S.view = v;
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === v)));
  $('#view-map').hidden = v !== 'map';
  $('#view-dash').hidden = v !== 'dash';
  $('#view-table').hidden = v !== 'table';
  if (v === 'map' && map) requestAnimationFrame(() => {
    map.resize();
    if (S.pendingFit) { const k = S.pendingFit; S.pendingFit = null; if (k === 'L48') { ST.focus = null; fitTo(REGIONS.L48); } else if (STATE_BBOX[k]) fitTo(STATE_BBOX[k]); }
    if (mapReady) { renderStates(); }
  });
  if (v !== 'map') closePopups();
}

function openFilters(open) {
  const f = $('#filters');
  f.classList.toggle('open', open);
  $('#filters-toggle').setAttribute('aria-expanded', String(open));
  $('#scrim').hidden = !open;
}

function bindShell() {
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchView(t.dataset.view)));
  $('#filters-toggle').addEventListener('click', () => openFilters(!$('#filters').classList.contains('open')));
  $('#filters-close').addEventListener('click', () => openFilters(false));
  $('#scrim').addEventListener('click', () => openFilters(false));
  $('#detail-close').addEventListener('click', closeDetail);
  $('#notice-close').addEventListener('click', () => { S.noticeHidden = true; renderNotice(); $('#notice-show').focus({ preventScroll: true }); });
  $('#notice-show').addEventListener('click', () => { S.noticeHidden = false; renderNotice(); });
  window.addEventListener('resize', () => { if (!S.noticeHidden) document.documentElement.style.setProperty('--notice-h', `${$('#notice').offsetHeight}px`); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('#filters').classList.contains('open')) openFilters(false);
    else if (popup) closePopups();
    else if (!$('#detail').hidden) closeDetail();
  });
  document.querySelectorAll('[data-region]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.region;
    if (!map) return;
    if (k === 'L48') { ST.forced = null; ST.focus = null; fitTo(REGIONS.L48); updateMode(); }
    else focusState(k === 'AK' ? 'AK' : k);
  }));
  document.querySelectorAll('[data-tgroup]').forEach((b) => b.addEventListener('click', () => {
    S.tgroup = b.dataset.tgroup;
    document.querySelectorAll('[data-tgroup]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderTime();
  }));
  const lt = $('#legend-toggle');
  const setLegend = (open) => { lt.setAttribute('aria-expanded', String(open)); $('#legend-body').hidden = !open; };
  setLegend(isDesktop() && window.innerWidth >= 1200 && window.innerHeight >= 780);   // start collapsed in small windows and embedded frames so it never covers state cards
  lt.addEventListener('click', () => setLegend(lt.getAttribute('aria-expanded') !== 'true'));
  $('#csv').addEventListener('click', buildCsv);
  const tb = $('#table tbody');
  tb.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-i]'); if (tr) selectRecord(S.all[+tr.dataset.i], { fly: false }); });
  tb.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const tr = e.target.closest('tr[data-i]'); if (tr) selectRecord(S.all[+tr.dataset.i], { fly: false }); } });
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(renderTime, 150); });
}

/* ---------------- boot ---------------- */
(async function boot() {
  bindShell();
  buildTableHead();
  let states;
  try {
    states = await load();
  } catch (err) {
    console.error(err);
    const l = $('#map-loading'); l.classList.add('err'); l.textContent = 'Could not load waiver data.';
    $('#summary').textContent = 'Data unavailable';
    return;
  }
  buildFilters();
  initMap(states);
  apply();
})();
// test/debug hook (read-only use)
window.__uas = { get map() { return map; }, state: S };
