// Tilt and settlement (quick start tool, v3.45.0): the four-station planar method (or API 12R1 limits entered) on this
// page, or the API 653 Annex B survey on the Settlement page with its results summarised here; edge settlement
// stations; notes. Data: job.small (tilt, level, basis.settle, lim, edge), job.settle (Annex B), job.summary.narrative
// (notes). Calculations: smallcalc.js tiltEval / edgeEvalSmall and settle.js settleCalc.
import { S, nextMark } from '../app/state.js';
import { defineView, go, renderView } from '../app/nav.js';
import { onAction, onChange } from '../app/actions.js';
import { commit } from '../app/persist.js';
import { field, readInput, rerenderKeep } from '../app/fields.js';
import { uid } from '../model.js';
import { COMPASS, SETTLE_BASIS, newEdge, company12R1, suggest12R1 } from '../small.js';
import { edgeEvalSmall, tiltEval } from '../smallcalc.js';
import { hasSettle, stationCount } from '../settle.js';
import { fmt, inVal, u } from '../units.js';
import { $, toast } from '../ui.js';
import { esc as h } from '../util.js';

export const TILT_BASIS = SETTLE_BASIS.map(([k, l]) => [k, k === 'small' ? 'Four-station planar method (small tank)' : k === '653' ? 'API 653 Annex B (full survey, 8 stations or more)' : l]);
const STATUS_CLS = (s) => (/^(Acceptable|OK)/.test(s || '') ? 'st-OK' : /Exceeds|Not acceptable|Fails/.test(s || '') ? 'st-below-MRT' : 'st-pending');
export const statusChip = (s) => (s ? `<span class="st ${STATUS_CLS(s)}">${h(s)}</span>` : '');
export const drainOf = (job) => (job.nozzles || []).find((n) => /drain|water draw/i.test(n.type || ''));

function viewTilt() {
  const job = S.job, U = u(job), s = job.small, b = s.basis.settle, T = tiltEval(job), P = T.planar, E = edgeEvalSmall(job);
  const sm = (v) => (v == null ? '—' : fmt(v, 'small', job)), dr = drainOf(job), zero = job.info.zeroRef || 'N';
  const angleOf = (k) => COMPASS.indexOf(k) * 90;

  const tank = `<section class="card"><h2>Tank and method</h2><div class="fgrid g4">
      ${field('Tank diameter', 'tank.diameter', 'big')}
      ${field('Shell height', 'settle.H', 'big', { ph: job.tank.height ? inVal(job.tank.height, 'big', job) : '', hint: 'Out of plumb is worked at the top of the shell.' })}
      ${field('0° reference', 'info.zeroRef', 'text', { ph: 'e.g. N, manway' })}
      <label class="fld"><span class="lbl">Drain / water draw at</span><span class="ctl"><input data-tlt="drain" data-kind="num" inputmode="decimal" value="${dr?.angle ?? ''}" placeholder="angle"><i class="unit">°</i></span><small>Clockwise from the 0° reference; shows whether the low side is toward it.</small></label>
      ${field('Method', 'small.basis.settle', 'sel', { options: TILT_BASIS, cls: 'span2' })}
      ${suggest12R1(job) && b !== '12r1' ? `<div class="span2 small">Built to ${h(job.tank.code)}: API 12R1 is the usual basis. <button class="btn sm" data-act="tlt-12r1">Use API 12R1</button></div>` : ''}
      ${b !== '653' ? field('Level length', 'small.level', 'big', { hint: 'Out-of-plumb readings over this length' }) : ''}
    </div></section>`;

  let main;
  if (b === '653') {
    const c = T.annexB, F = c?.fit;
    const rows = [['Stations', c ? `${c.n} of ${c.N} read` : `${stationCount(job)} set`, '8 or more, no more than 32 ft (9.8 m) apart'],
      ['Cosine fit R²', F ? F.R2.toFixed(3) : '—', '≥ 0.90 for the out-of-plane check (B.2.2.4)'],
      ['Planar tilt', F ? `${sm(F.tilt)} across the diameter` : '—', F ? `low side at ${Math.round(F.loDeg)}° from ${h(zero)}` : ''],
      ['Out of plumb at the top of the shell', F ? sm(F.plumb) : '—', F ? `limit ${sm(F.plumbLim)} (API 653 §10.5.2.1)` : ''],
      ['Largest out-of-plane |S|', F?.maxS != null ? sm(Math.abs(F.maxS)) : '—', c?.Smax != null ? `Smax ${sm(c.Smax)} (B.3.2.1)` : '']];
    main = `<section class="card"><div class="sp-head"><h2>API 653 Annex B survey</h2>${statusChip(T.status)}</div>
      <p class="small">Enter the station elevations on the <b>Settlement survey</b> page (edge settlement profiles and depressions too). Its results are summarised here and printed on the calculation sheet.</p>
      <div class="acts"><button class="btn primary" data-act="tilt-survey">Open the settlement survey →</button></div>
      ${hasSettle(job) ? `<table class="kv small tl-kv">${rows.map(([a, v, c2]) => `<tr><th>${a}</th><td><b>${v}</b></td><td class="muted">${c2}</td></tr>`).join('')}</table>` : '<p class="muted small">No survey readings yet.</p>'}
      ${c?.warnings?.length ? `<ul class="callout warn tm-warn">${c.warnings.slice(0, -1).map((w) => `<li>${h(w)}</li>`).join('')}</ul>` : ''}</section>`;
  } else {
    const cell = (i, f) => `<input data-bind="small.tilt.${i}.${f}" data-kind="small" inputmode="decimal" value="${h(inVal(s.tilt[i]?.[f], 'small', job))}">`;
    const st = s.tilt.map((r, i) => `<tr><th>${h(r.loc)} <span class="muted small">${angleOf(r.loc)}°</span></th><td>${cell(i, 'elev')}</td><td>${cell(i, 'lean')}</td></tr>`).join('');
    const res = [];
    if (P.slope !== undefined) {
      res.push(['Height difference across the diameter', sm(P.diff), P.lowDeg == null ? 'level' : `low side at ${Math.round(P.lowDeg)}° from ${h(zero)}`]);
      res.push(['Twist (out of plane)', `±${sm(Math.abs(P.twist))}`, T.twistTrig != null ? `trigger ${sm(T.twistTrig)}${T.twistOk === false ? ' — <b>full Annex B survey recommended</b>' : ''}` : `reported only${P.smaxRef ? `; Annex B Smax with 4 stations ${sm(P.smaxRef)} (reference only)` : ''}`]);
      res.push(['Loss of freeboard on the low side', sm(P.freeboard), 'check the overfill set-point']);
      if (P.drain) res.push(['Drain', `${h(P.drain.mark)} at ${P.drain.angle}°`, `the low side is ${P.drain.rel} the drain`]);
    }
    if (P.plumbElev != null) res.push(['Out of plumb from the elevations', sm(P.plumbElev), 'tilt × shell height']);
    if (P.leanMax != null) res.push(['Out of plumb from the level readings', sm(P.leanMax), 'largest reading scaled to the shell height']);
    res.push(['Out of plumb used', `<b>${T.plumb == null ? '—' : sm(T.plumb)}</b>`, T.plumbLim == null ? 'no limit entered' : `limit ${sm(T.plumbLim)} (${h(T.limSrc)})`]);
    const C12 = company12R1(), co = (k, ph) => (b === '12r1' && C12[k] != null ? `company: ${fmt(C12[k], 'small', job)}` : ph);
    const lim = `<div class="fgrid">${field('Out-of-plumb limit', 'small.lim.plumb', 'small', { ph: co('plumb', b === '12r1' ? 'from API 12R1' : 'blank: API 653 §10.5.2.1') })}${field('Twist trigger (out of plane)', 'small.lim.twist', 'small', { ph: co('twist', 'blank: reported only') })}${field('Source of entered limits', 'small.lim.refs', 'text', { ph: b === '12r1' && C12.refs ? `company: ${C12.refs}` : b === '12r1' ? 'API 12R1 clause / table numbers' : 'e.g. company standard', hint: b === '12r1' ? 'Blank fields use the company’s API 12R1 limits (Jobs page).' : 'Clause or table numbers only.' })}</div>`;
    main = `<section class="card"><div class="sp-head"><h2>Tilt stations</h2>${statusChip(T.status)}</div>
      <p class="muted small">Four stations at 0°, 90°, 180° and 270° clockwise from the 0° reference. Shell-base elevations from a level and rod (higher = larger); out of plumb over the level, outward positive. Either set of readings gives the out of plumb; with both, the larger is used.</p>
      <div class="tblwrap"><table class="grid tl-tbl"><thead><tr><th>Station</th><th>Shell-base elevation (${U.small})</th><th>Out of plumb over the level (${U.small})</th></tr></thead><tbody>${st}</tbody></table></div>
      ${lim}
      <table class="kv small tl-kv">${res.map(([a, v, c2]) => `<tr><th>${a}</th><td>${v}</td><td class="muted">${c2}</td></tr>`).join('')}</table>
      ${b === 'small' ? '<p class="muted small">The planar method treats the tank as a rigid body; it is not an API 653 Annex B evaluation. A twist above the trigger, or any doubt, calls for the full survey (choose Annex B above).</p>' : ''}</section>`;
  }

  const eCell = (i, f, kind = 'small', ph = '') => `<input data-bind="small.edge.${i}.${f}" data-kind="${kind}" ${kind === 'small' ? 'inputmode="decimal"' : ''} value="${h(kind === 'small' ? inVal(s.edge[i]?.[f], 'small', job) : s.edge[i]?.[f] ?? '')}" placeholder="${h(ph)}">`;
  const eRows = s.edge.map((r, i) => { const e = E.rows[i] || {}; return `<tr><td>${eCell(i, 'st', 'text')}</td><td>${eCell(i, 'max')}</td><td>${eCell(i, 'bo')}</td><td class="n">${e.allow == null ? '—' : fmt(e.allow, 'small', job, false)}</td><td>${statusChip(e.status)}</td><td class="n muted">${e.ref == null ? '—' : fmt(e.ref, 'small', job, false)}</td><td><button class="btn sm icon ghost danger" aria-label="Remove" data-act="tilt-edge-del" data-id="${r.id}">✕</button></td></tr>`; }).join('');
  const edge = `<section class="card"><h2>Edge settlement</h2>
    <p class="muted small">The largest settlement of the bottom near the shell at each station, and its breakover distance from the shell. ${b === '653' ? 'Checked against API 653 Annex B Bew (lap welds taken as parallel to the shell). For full profiles use the Settlement survey page.' : 'Checked against the limit entered below, else reported only; Annex B Bew is shown for reference.'}</p>
    <div class="tblwrap"><table class="grid tl-tbl"><thead><tr><th>Station</th><th>Maximum settlement (${U.small})</th><th>Breakover from shell (${U.small})</th><th class="n">Limit (${U.small})</th><th>Status</th><th class="n" title="API 653 Fig. B.11 at the breakover distance, for reference">Annex B Bew (ref.)</th><th></th></tr></thead><tbody>${eRows || '<tr><td colspan="7" class="empty">No stations.</td></tr>'}</tbody></table></div>
    <div class="acts"><button class="btn sm" data-act="tilt-edge-add">+ Station</button></div>
    ${b !== '653' ? `<div class="fgrid">${field('Edge settlement limit', 'small.lim.edge', 'small', { ph: b === '12r1' && company12R1().edge != null ? `company: ${fmt(company12R1().edge, 'small', job)}` : b === '12r1' ? 'from API 12R1' : 'e.g. company rule' })}${field('Applies within (from the shell)', 'small.lim.edgeDist', 'small', { ph: b === '12r1' && company12R1().edgeDist != null ? `company: ${fmt(company12R1().edgeDist, 'small', job)}` : 'optional' })}${field('Source of the edge limit', 'small.lim.edgeRefs', 'text', { ph: 'clause or table numbers' })}</div>` : ''}</section>`;

  const notes = `<section class="card"><h2>Notes</h2>${field('Notes (printed with the calculation)', 'summary.narrative', 'area', { rows: 3, ph: 'e.g. survey instrument, benchmark, conditions, the tank full or empty' })}</section>`;
  return `<div class="page wide tl-page"><div class="page-head"><div><h1>Tilt and settlement</h1><p class="muted">Planar tilt, out of plumb, the low side and edge settlement, by the four-station planar method or API 653 Annex B. Results update as you type.</p></div>
    <div class="acts"><button class="btn primary" data-go="report">Calculation sheet →</button></div></div>${tank}${main}${edge}${notes}</div>`;
}

export function refreshTilt() { setTimeout(() => { const m = $('#main'); if (m && S.view === 'tilt') rerenderKeep(m, viewTilt()); }, 0); }

defineView('tilt', viewTilt);

onAction({
  'tlt-12r1': () => { S.job.small.basis.settle = '12r1'; commit(); renderView(); },
  'tilt-survey': async () => go('settle'),
  'tilt-edge-add': async () => { const e = S.job.small.edge; e.push(newEdge(e.length + 1)); commit(); refreshTilt(); },
  'tilt-edge-del': async (el) => { S.job.small.edge = S.job.small.edge.filter((x) => x.id !== el.dataset.id); commit(); refreshTilt(); }
});

onChange([
  { order: 166, when: (el) => el.matches('[data-tlt="drain"]'), run: async (el) => {
    const v = readInput(el), job = S.job;
    if (v !== null && (v < 0 || v >= 360)) { toast('Enter an angle from 0 to 359.9°.'); refreshTilt(); return; }
    let n = drainOf(job);
    if (v === null) { if (n) n.angle = null; }
    else if (n) n.angle = v;
    else { job.nozzles = job.nozzles || []; job.nozzles.push({ id: uid(), mark: nextMark('Water draw / drain'), type: 'Water draw / drain', angle: v, size: null, elev: null, service: 'Drain' }); }
    commit(); refreshTilt();
  } }
]);
