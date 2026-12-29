// Tank data record (stage T2): the tank's design data, service data and history, laid out by the categories of
// the tank data catalogue (js/tankfields.js), with Required / Conditional / Recommended badges, conditions, the
// status of each field (not available, N/A, source) and completeness. Edits the open job's copy of the tank:
// a registry tank being edited (job.regEdit, saved back to the registry) or a job.
import { S } from '../app/state.js';
import { rerenderKeep } from '../app/fields.js';
import { defineView, renderView } from '../app/nav.js';
import { onAction, onChange } from '../app/actions.js';
import { commit } from '../app/persist.js';
import { getPath, setPath, uid } from '../model.js';
import { $ } from '../ui.js';
import { fmt, inVal } from '../units.js';
import { esc as h } from '../util.js';
import { SRC_OPTS } from '../sources.js';
import {
  TANK_FIELDS, FIELD_CATEGORIES, FIELD, FACTS, LISTS, LIST_OPTIONS, isTankField, homeOf, kindOf, optionsOf, ruleOf, applies, fact,
  statusOf, valueOf, completeness, tankCalc, QUANTITY, qShow, qStore, qUnit, qFmt
} from '../tankdata.js';

export const TD_SRC = [...SRC_OPTS, ['datasheet', 'Data sheet / data book'], ['mtr', 'Mill test report'], ['owner', 'Owner records']];
const TD = { filter: 'all' };
const REQ_BADGE = { Required: ['R', 'Required'], Conditional: ['C', 'Conditional'], Recommended: ['Rec', 'Recommended'] };
/** Fields kept by another screen's own editor: shown here with a link. */
const LINKED = {
  'COD-01': ['setup', 'Tank setup'], 'COD-02': ['setup', 'Tank setup'], 'BTM-05': ['setup', 'Tank setup'], 'BTM-11': ['setup', 'Tank setup'],
  'BTM-13': ['setup', 'Tank setup'], 'CTG-01': ['setup', 'Tank setup'], 'SVC-07': ['setup', 'Tank setup'],
  'ROF-01': ['roofF', 'Fixed roof'], 'ROF-04': ['roofF', 'Fixed roof'], 'FLR-01': ['roofL', 'Floating roof'], 'FLR-11': ['roofL', 'Floating roof'],
  'FLR-08': ['seal', 'Rim seal'], 'FLR-09': ['seal', 'Rim seal'], 'SET-10': ['settle', 'Settlement']
};
const LEN = new Set(['big', 'small', 't']);
const blank = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const link = (view, text) => `<button type="button" class="linkbtn" data-go="${view}">${h(text)}</button>`;

/* --------------------------------------------------------------------------------- values --- */
function showVal(v, k) {
  const j = S.job;
  if (blank(v)) return '—';
  if (Array.isArray(v)) return v.map((x) => showVal(x, k)).join(' · ');
  if (LEN.has(k)) return fmt(v, k, j);
  if (k === 'rate') return `${fmt(v, 't', j, false)} ${j.units === 'metric' ? 'mm' : 'in'}/yr`;
  if (QUANTITY[k]) return qFmt(v, k, j);
  if (k === 'yn') return v === true ? 'Yes' : v === false ? 'No' : String(v);
  return String(v);
}

/** The input for one value at a path (or with custom data attributes for per-item and history cells). */
function input(f, path, v, attrs = `data-tp="${h(path)}"`) {
  const k = kindOf(f), j = S.job, opts = optionsOf(f), L = LIST_OPTIONS[f.id];
  const q = (x) => h(x);
  if (LEN.has(k)) return `<span class="td-in"><input ${attrs} data-tk="${k}" inputmode="decimal" value="${q(blank(v) ? '' : inVal(v, k, j))}" autocomplete="off"><em>${k === 'big' ? (j.units === 'metric' ? 'm' : 'ft') : j.units === 'metric' ? 'mm' : 'in'}</em></span>`;
  if (QUANTITY[k]) { const s = qShow(v, k, j); return `<span class="td-in"><input ${attrs} data-tk="${k}" inputmode="decimal" value="${s === null ? '' : q(+s.toFixed(4))}" autocomplete="off"><em>${q(qUnit(k, j))}</em></span>`; }
  if (k === 'rate') return `<span class="td-in"><input ${attrs} data-tk="rate" inputmode="decimal" value="${q(blank(v) ? '' : inVal(v, 't', j))}" autocomplete="off"><em>${j.units === 'metric' ? 'mm' : 'in'}/yr</em></span>`;
  if (k === 'yn') return `<select ${attrs} data-tk="yn"><option value=""${v == null || v === '' ? ' selected' : ''}>—</option><option value="yes"${v === true ? ' selected' : ''}>Yes</option><option value="no"${v === false ? ' selected' : ''}>No</option></select>`;
  if (k === 'list' && L?.multi) { const set = new Set(Array.isArray(v) ? v : []), grp = h(attrs.replace(/[^a-z0-9]+/gi, '')); return `<span class="td-multi">${opts.map((o) => `<label class="chk sm"><input type="checkbox" ${attrs} data-tk="multi" data-grp="${grp}" value="${q(o)}"${set.has(o) ? ' checked' : ''}><span>${q(o)}</span></label>`).join('')}</span>`; }
  if (k === 'list') return `<select ${attrs} data-tk="text"><option value="">—</option>${opts.map((o) => `<option${String(v) === o ? ' selected' : ''}>${q(o)}</option>`).join('')}${!blank(v) && !opts.includes(String(v)) ? `<option selected>${q(v)}</option>` : ''}</select>`;
  const dl = L?.suggest ? `list="tdl-${f.id}"` : '', dlh = L?.suggest ? `<datalist id="tdl-${f.id}">${L.suggest.map((o) => `<option value="${q(o)}">`).join('')}</datalist>` : '';
  const ph = k === 'date' ? 'YYYY-MM-DD' : k === 'file' ? 'File name or where it is kept' : f.units && !/^—$/.test(f.units) ? f.units : '';
  const num = ['num', 'int', 'yr', 'deg'].includes(k);
  return `<input ${attrs} data-tk="${num ? 'num' : 'text'}" ${num ? 'inputmode="decimal"' : ''} value="${q(v ?? '')}" placeholder="${q(ph)}" ${dl} autocomplete="off">${dlh}`;
}

/* ------------------------------------------------------------------------------- one field --- */
const badge = (f) => `<span class="td-b td-b-${REQ_BADGE[f.req][0].toLowerCase()}" title="${REQ_BADGE[f.req][1]}${f.req === 'Conditional' ? ': ' + h(f.cond) : ''}">${REQ_BADGE[f.req][0]}</span>`;
const refs = (f) => [f.r653 && `API 653 ${f.r653}`, f.r650 && `API 650 ${f.r650}`, f.rOther].filter(Boolean).join(' · ');
const info = (f) => `<details class="td-info"><summary title="About this field">i</summary><div><p><b>${h(f.id)}</b> · ${h(f.cls)} · recorded per ${h(f.per.toLowerCase())}</p>${f.use ? `<p>Used for: ${h(f.use)}</p>` : ''}${f.src ? `<p>Typical source: ${h(f.src)}</p>` : ''}${f.units ? `<p>Units / values: ${h(f.units)}</p>` : ''}${f.req === 'Conditional' ? `<p>When: ${h(f.cond)}</p>` : ''}${refs(f) ? `<p>References: ${h(refs(f))}</p>` : ''}</div></details>`;
const ST_TXT = { ok: 'Entered', part: 'Some items', missing: 'Missing', nav: 'Not available', na: 'N/A', ask: 'To answer', later: 'From the inspection' };

/** Status controls: not available / N/A with the reason, and the source of the value. */
function statusCtl(f, s) {
  const m = S.job.tank.ddm?.[f.id] || {};
  return `<span class="td-st"><select data-tdm="st" data-fid="${f.id}" title="Mark the field"><option value="">Mark as…</option><option value="nav"${m.st === 'nav' ? ' selected' : ''}>Not available</option><option value="na"${m.st === 'na' ? ' selected' : ''}>N/A</option></select>
    ${m.st ? `<input data-tdm="why" data-fid="${f.id}" value="${h(m.why || '')}" placeholder="Reason" autocomplete="off">` : `<select data-tdm="src" data-fid="${f.id}" title="Where the value came from">${TD_SRC.map(([k, l]) => `<option value="${k}"${(m.src || '') === k ? ' selected' : ''}>${k ? h(l) : 'Source'}</option>`).join('')}</select>`}</span>`;
}

function fieldRow(f, s, C) {
  const hm = homeOf(f), r = ruleOf(f), a = applies(S.job, f);
  let ctl;
  if ((hm.calc || hm.derived) && !blank(valueOf(S.job, f, C))) ctl = `<span class="td-ro">${showVal(valueOf(S.job, f, C), kindOf(f))}</span> <small class="muted">calculated</small>`;
  else if (a === undefined && r.ask && !r.fact && !r.any && !r.all) {
    ctl = `<span class="td-ask">${h(f.cond)}? <button class="btn sm" data-act="td-applies" data-fid="${f.id}" data-v="yes">Yes</button><button class="btn sm" data-act="td-applies" data-fid="${f.id}" data-v="no">No</button></span>`;
  } else if (a === undefined) {
    const fk = [r.fact, ...(r.all || []), ...(r.any || [])].find((k) => k && fact(S.job, k) === undefined);
    ctl = `<span class="td-ask muted">Answer <b>${h(FACTS[fk]?.label || f.cond)}</b> under Tank characteristics.</span>`;
  } else if (hm.calc || hm.derived) ctl = `<span class="td-ro">${showVal(valueOf(S.job, f, C), kindOf(f))}</span>${s === 'later' ? ' <small class="muted">worked out from the inspection</small>' : ' <small class="muted">calculated</small>'}`;
  else if (LINKED[f.id]) ctl = `<span class="td-ro">${showVal(valueOf(S.job, f, C), kindOf(f))}</span> ${link(...LINKED[f.id])}`;
  else ctl = input(f, hm.at, getPath(S.job, hm.at));
  const answered = S.job.tank.ddm?.[f.id]?.applies !== undefined && r.ask && !r.fact;
  return `<div class="td-row st-${s}" id="td-${f.id}">
    <div class="td-l">${badge(f)}<span class="td-lab">${h(f.label)}</span>${info(f)}${answered ? `<button class="linkbtn small" data-act="td-applies" data-fid="${f.id}" data-v="">change</button>` : ''}</div>
    <div class="td-c">${ctl}</div>
    <div class="td-r"><span class="cchip td-s-${s}">${ST_TXT[s] || ''}</span>${a !== undefined && !hm.calc && !hm.derived ? statusCtl(f, s) : ''}</div></div>`;
}

/* ---------------------------------------------------------- per-course, per-nozzle, history --- */
function itemTable(kind, fields, C) {
  const j = S.job, items = kind === 'course' ? (j.shell?.courses || []) : (j.nozzles || []);
  if (!items.length) return `<p class="muted small">${kind === 'course' ? `No shell courses yet — add them on ${link('shell', 'Shell courses')}.` : `No nozzles yet — add them on ${link('setup', 'Tank setup')}.`}</p>`;
  const cols = fields.filter((f) => applies(j, f) !== false);
  const head = cols.map((f) => `<th>${badge(f)} ${h(f.label)}${info(f)}</th>`).join('');
  const rows = items.map((it, i) => `<tr><th>${kind === 'course' ? `Course ${i + 1}` : h(it.mark || `Nozzle ${i + 1}`)}</th>${cols.map((f) => {
    const hm = homeOf(f);
    if (!hm.dd) { const v = valueOf(j, f, C)[i]; return `<td class="td-ro">${showVal(v, kindOf(f))}</td>`; }
    return `<td>${input(f, null, it.dd?.[hm[kind]], `data-ti="${kind}" data-iid="${it.id}" data-key="${hm[kind]}" data-fid="${f.id}"`)}</td>`;
  }).join('')}</tr>`).join('');
  const marks = cols.filter((f) => homeOf(f).dd).map((f) => { const s = statusOf(j, f, C); return `<span class="td-mark">${h(f.label)}: <span class="cchip td-s-${s}">${ST_TXT[s]}</span> ${statusCtl(f, s)}</span>`; }).join('');
  return `<div class="tblwrap"><table class="grid small td-tbl"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="small muted">${kind === 'course' ? `Heights, thicknesses, materials, joints and Y / T are edited on ${link('shell', 'Shell courses')}.` : `Mark, size, elevation and wall are edited on ${link('setup', 'Tank setup')} (nozzle table).`}</p>${marks ? `<div class="td-marks">${marks}</div>` : ''}`;
}

function histTable(key, C) {
  const L = LISTS[key], j = S.job, rows = j.tank.hist?.[key] || [], fs = L.fields.map((id) => FIELD.get(id));
  const head = `<th>Date</th>${L.to ? '<th>To</th>' : ''}${fs.map((f) => `<th>${badge(f)} ${h(f.label)}${info(f)}</th>`).join('')}<th></th>`;
  const body = rows.map((r) => `<tr><td><input data-th="${key}" data-rid="${r.id}" data-key="date" value="${h(r.date || '')}" placeholder="YYYY-MM-DD" autocomplete="off"></td>${L.to ? `<td><input data-th="${key}" data-rid="${r.id}" data-key="to" value="${h(r.to || '')}" placeholder="YYYY-MM-DD" autocomplete="off"></td>` : ''}${fs.map((f) => `<td>${input(f, null, r[f.key], `data-th="${key}" data-rid="${r.id}" data-key="${f.key}" data-fid="${f.id}"`)}</td>`).join('')}<td><button class="btn sm icon ghost danger" aria-label="Remove" data-act="td-hist-del" data-list="${key}" data-rid="${r.id}">✕</button></td></tr>`).join('')
    || `<tr><td colspan="${fs.length + 3}" class="empty">None recorded.</td></tr>`;
  const marks = fs.map((f) => { const s = statusOf(j, f, C); return s === 'hidden' ? '' : `<span class="td-mark">${h(f.label)}: <span class="cchip td-s-${s}">${ST_TXT[s]}</span> ${statusCtl(f, s)}</span>`; }).join('');
  return `<h4 class="td-h4">${h(L.label)}</h4><div class="tblwrap"><table class="grid small td-tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
    <div class="acts row-acts"><button class="btn sm" data-act="td-hist-add" data-list="${key}">+ ${h(L.label.replace(/s$/, '').toLowerCase())}</button></div>${marks ? `<div class="td-marks">${marks}</div>` : ''}`;
}

/* ------------------------------------------------------------------------------------ page --- */
function factsCard() {
  const j = S.job, derived = Object.entries(FACTS).filter(([k, F]) => F.from && F.from(j)).map(([, F]) => F.label);
  const asks = Object.entries(FACTS).filter(([, F]) => F.ask);
  return `<section class="card" id="td-facts"><h2>Tank characteristics</h2><p class="muted small">These decide which conditional fields apply. Most come from the tank data itself; answer the rest once.</p>
    ${derived.length ? `<p class="small"><b>From the tank data:</b> ${derived.map((x) => `<span class="cchip ok">${h(x)}</span>`).join(' ')}</p>` : ''}
    <div class="td-facts">${asks.map(([k, F]) => { const d = F.from && F.from(j), a = j.tank.facts?.[k]; return `<label class="fld"><span class="lbl">${h(F.label)}</span><span class="ctl">${d ? '<b>Yes</b> <small class="muted">(from the tank data)</small>' : `<select data-tfact="${k}"><option value=""${a === undefined ? ' selected' : ''}>Not answered</option><option value="yes"${a === true ? ' selected' : ''}>Yes</option><option value="no"${a === false ? ' selected' : ''}>No</option></select>`}</span></label>`; }).join('')}</div></section>`;
}

function viewTankData() {
  const j = S.job; if (!j) return '';
  const C = tankCalc(j, j.regEdit ? null : S.calc), comp = completeness(j, C), T = comp.total;
  const st = new Map(TANK_FIELDS.filter(isTankField).map((f) => [f.id, statusOf(j, f, C)]));
  const show = (f) => {
    const s = st.get(f.id);
    if (s === 'hidden') return false;
    if (TD.filter === 'missing') return ['missing', 'part'].includes(s) && f.req !== 'Recommended';
    if (TD.filter === 'ask') return s === 'ask';
    if (TD.filter === 'noRec') return f.req !== 'Recommended';
    return true;
  };
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 100);
  const nav = comp.cats.map((c) => `<a href="#tdc-${FIELD_CATEGORIES.indexOf(c.cat)}" class="td-nav${c.missing.length ? ' miss' : ''}"><span>${h(c.cat)}</span><em>${c.reqDone}/${c.req}${c.ask.length ? ` · ${c.ask.length}?` : ''}</em><i style="width:${pct(c.reqDone, c.req)}%"></i></a>`).join('');
  const cats = comp.cats.map((c) => {
    const fs = TANK_FIELDS.filter((f) => f.cat === c.cat && isTankField(f));
    const plain = fs.filter((f) => { const hm = homeOf(f); return !hm.course && !hm.nozzle && !hm.list && show(f); });
    const course = fs.filter((f) => homeOf(f).course), noz = fs.filter((f) => homeOf(f).nozzle);
    const lists = [...new Set(fs.filter((f) => homeOf(f).list && st.get(f.id) !== 'hidden').map((f) => homeOf(f).list))];
    const showTables = TD.filter === 'all' || TD.filter === 'noRec' || [...course, ...noz, ...fs.filter((f) => homeOf(f).list)].some(show);
    const body = [plain.map((f) => fieldRow(f, st.get(f.id), C)).join(''),
      showTables && course.length ? `<h4 class="td-h4">Per course</h4>${itemTable('course', course, C)}` : '',
      showTables && noz.length ? `<h4 class="td-h4">Per nozzle</h4>${itemTable('nozzle', noz, C)}` : '',
      showTables ? lists.map((k) => histTable(k, C)).join('') : ''].join('');
    if (!body.trim()) return '';
    return `<section class="card td-cat" id="tdc-${FIELD_CATEGORIES.indexOf(c.cat)}"><div class="sp-head"><h2>${h(c.cat)}</h2><span class="td-prog"><span>Required ${c.reqDone} / ${c.req}</span><i><b style="width:${pct(c.reqDone, c.req)}%"></b></i>${c.ask.length ? `<span class="muted">${c.ask.length} to answer</span>` : ''}</span></div>${body}</section>`;
  }).join('') || '<div class="card empty">Nothing to show with this filter.</div>';
  const chip = (k, l, n) => `<button class="btn sm${TD.filter === k ? ' primary' : ''}" data-act="td-filter" data-v="${k}">${l}${n != null ? ` <em>${n}</em>` : ''}</button>`;
  const who = j.regEdit ? `the registry record of <b>${h(j.info.tankId || 'this tank')}</b>` : `this job's copy of the tank data${j.tankRef ? ' (from the registry)' : ''}`;
  return `<div class="page wide td-page"><div class="page-head"><div><h1>Tank data</h1><p class="muted">Design data, service data and history of the tank, by the categories of the tank data requirements. Editing ${who}.</p></div></div>
    <section class="card td-sum"><div class="td-big"><b>${T.reqDone}</b> of <b>${T.req}</b> required fields done${T.ask.length ? ` · <b>${T.ask.length}</b> to answer` : ''} · ${T.done} of ${T.shown} fields shown entered or marked</div>
      <div class="td-bar"><b style="width:${pct(T.reqDone, T.req)}%"></b></div>
      <div class="acts">${chip('all', 'All')}${chip('missing', 'Required missing', T.missing.length)}${chip('ask', 'To answer', T.ask.length)}${chip('noRec', 'Hide recommended')}</div>
      <p class="small muted">Missing required data does not stop a job: the report prints it as <i>Not available</i>. Badges: <span class="td-b td-b-r">R</span> required · <span class="td-b td-b-c">C</span> conditional · <span class="td-b td-b-rec">Rec</span> recommended.</p></section>
    <div class="td-wrap"><nav class="td-navs">${nav}</nav><div class="td-main">${factsCard()}${cats}</div></div></div>`;
}
defineView('tankdata', viewTankData);

export function refreshTankData() { setTimeout(() => { const m = $('#main'); if (m && S.view === 'tankdata') rerenderKeep(m, viewTankData()); }, 0); }

/* ---------------------------------------------------------------------------------- changes --- */
function readTyped(el) {
  const k = el.dataset.tk, v = el.value.trim(), j = S.job;
  if (k === 'yn') return v === 'yes' ? true : v === 'no' ? false : null;
  if (v === '') return null;
  if (LEN.has(k)) { const n = parseFloat(v.replace(/,/g, '')); return Number.isFinite(n) ? n * (k === 'big' ? (j.units === 'metric' ? 1000 : 304.8) : j.units === 'metric' ? 1 : 25.4) : null; }
  if (k === 'rate') { const n = parseFloat(v); return Number.isFinite(n) ? n * (j.units === 'metric' ? 1 : 25.4) : null; }
  if (QUANTITY[k]) return qStore(v, k, j);
  if (k === 'num') { const n = parseFloat(v.replace(/,/g, '')); return Number.isFinite(n) ? n : v; }
  return v;
}
const multiOf = (el) => [...document.querySelectorAll(`input[data-grp="${CSS.escape(el.dataset.grp)}"]`)].filter((x) => x.checked).map((x) => x.value);
const value = (el) => (el.dataset.tk === 'multi' ? multiOf(el) : readTyped(el));
const ddm = (id) => { const t = S.job.tank; t.ddm = t.ddm || {}; return (t.ddm[id] = t.ddm[id] || {}); };
const done = () => { commit(); refreshTankData(); };

onChange([
  { order: 171, when: (el) => el.matches('[data-tp]'), run: (el) => {
    const p = el.dataset.tp, v = value(el);
    setPath(S.job, p, v);
    if (p === 'tank.dd.cp_present') S.job.tank.cp = !!v && !/^none/i.test(v); // keep the floor calculation's CP switch in step
    done();
  } },
  { order: 172, when: (el) => el.matches('[data-ti]'), run: (el) => {
    const list = el.dataset.ti === 'course' ? S.job.shell.courses : S.job.nozzles, it = list.find((x) => x.id === el.dataset.iid); if (!it) return;
    it.dd = { ...(it.dd || {}), [el.dataset.key]: value(el) }; done();
  } },
  { order: 173, when: (el) => el.matches('[data-th]'), run: (el) => {
    const r = (S.job.tank.hist[el.dataset.th] || []).find((x) => x.id === el.dataset.rid); if (!r) return;
    r[el.dataset.key] = el.dataset.key === 'date' || el.dataset.key === 'to' ? el.value.trim() : value(el); done();
  } },
  { order: 174, when: (el) => el.matches('[data-tdm]'), run: (el) => {
    const m = ddm(el.dataset.fid), k = el.dataset.tdm, v = el.value.trim();
    if (k === 'st') { if (v) m.st = v; else { delete m.st; delete m.why; } }
    else if (v) m[k] = v; else delete m[k];
    done();
  } },
  { order: 175, when: (el) => el.matches('[data-tfact]'), run: (el) => {
    const t = S.job.tank; t.facts = t.facts || {};
    if (el.value === 'yes') t.facts[el.dataset.tfact] = true; else if (el.value === 'no') t.facts[el.dataset.tfact] = false; else delete t.facts[el.dataset.tfact];
    done();
  } }
]);

onAction({
  'td-filter': (el) => { TD.filter = el.dataset.v; renderView(); },
  'td-applies': (el) => { const m = ddm(el.dataset.fid); if (el.dataset.v === 'yes') m.applies = true; else if (el.dataset.v === 'no') m.applies = false; else delete m.applies; done(); },
  'td-hist-add': (el) => { const t = S.job.tank, k = el.dataset.list; t.hist = t.hist || {}; (t.hist[k] = t.hist[k] || []).push({ id: uid(), date: '' }); done(); },
  'td-hist-del': (el) => { const t = S.job.tank, k = el.dataset.list; t.hist[k] = (t.hist[k] || []).filter((r) => r.id !== el.dataset.rid); done(); }
});

/** Completeness of a registry tank or a job, for cards and the New job picker. */
export function tankCompleteness(t) { try { return completeness(t, tankCalc(t)).total; } catch { return null; } }

