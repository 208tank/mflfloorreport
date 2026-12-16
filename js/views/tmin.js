// t-min and remaining life (quick start tool, v3.44.0): design basis, shell courses with their calculated t-min,
// minimum readings, corrosion rate and remaining life, any other component with a typed t-min, and the API 653 shell
// intervals. The calculations are in js/tmin.js.
import { S } from '../app/state.js';
import { defineView } from '../app/nav.js';
import { onAction, onChange } from '../app/actions.js';
import { commit } from '../app/persist.js';
import { field, readInput, rerenderKeep } from '../app/fields.js';
import { uid } from '../model.js';
import { FLOOR_AREAS, FLOOR_RULES, FLOOR_SIDES, STATUS, floorCalc, newLine, newLoc, newScenario, tminCalc } from '../tmin.js';
import { rlText } from '../smallcalc.js';
import { CODES, MATERIALS, editionsFor, jointLabel, jointOptions } from '../tables.js';
import { defaultJoint } from '../design.js';
import { fmt, fmtRate, inVal, u } from '../units.js';
import { $, askConfirm, toast } from '../ui.js';
import { esc as h } from '../util.js';

const yr = (v) => (v == null ? '—' : String(Math.round(v * 10) / 10));
const stCls = (s) => (s === 'ok' ? 'st-OK' : s ? 'st-below-MRT' : '');
export const statusHTML = (s) => (s ? `<span class="st ${stCls(s)}">${h(STATUS[s])}</span>` : '');

function viewTmin() {
  const job = S.job, U = u(job), R = tminCalc(job), T = job.tmin, courses = job.shell?.courses || [];
  const t = (v) => (v == null ? '—' : fmt(v, 't', job, false)), big = (v) => (v == null ? '—' : fmt(v, 'big', job, false));
  const tin = (attr, v, ph = '', kind = 't') => `<input ${attr} data-kind="${kind}" inputmode="decimal" value="${h(kind === 'num' ? v ?? '' : inVal(v, kind, job))}" placeholder="${h(ph)}">`;
  const jo = jointOptions(job.tank?.code, job.tank?.edition), dj = defaultJoint(job);
  const sel = (bind, val, opts, blank) => `<select data-bind="${bind}" data-kind="text">${blank ? `<option value="">${h(blank)}</option>` : ''}${opts.map(([k, l]) => `<option value="${h(k)}" ${val === k ? 'selected' : ''}>${h(l)}</option>`).join('')}</select>`;
  const yPh = R.svc.years != null ? yr(R.svc.years) : '';

  const basis = `<section class="card"><h2>Design basis</h2><div class="fgrid g4">
      ${field('Tank diameter', 'tank.diameter', 'big')}${field('Product SG', 'tank.sg', 'num', { ph: 'e.g. 0.85' })}
      ${field('Maximum fill height', 'tank.fillH', 'big', { ph: R.B.H > 0 ? inVal(R.B.H, 'big', job) + ' (shell height)' : 'shell height' })}
      ${field('Inspection date', 'info.inspDate', 'date')}
      ${field('Year built', 'tank.yearBuilt', 'text', { ph: 'e.g. 1998' })}
      ${field('Years in service', 'tmin.yrs', 'num', { ph: yPh || 'from the year built', hint: R.svc.years != null ? `Using ${yr(R.svc.years)} yr (${h(R.svc.src)})` : '' })}
      ${field('Construction code', 'tank.code', 'sel', { options: CODES })}
      ${field('Code edition', 'tank.edition', 'sel', { options: ['', ...editionsFor(job.tank.code || 'Unknown')].map((x) => [x, x || '—']) })}
      <label class="fld span2"><span class="lbl">Shell material (all courses)</span><span class="ctl">${sel('shell.matl', job.shell?.matl || '', MATERIALS.map((m) => [m[0], m[0]]), 'Unknown (30,000 / 55,000 psi)')}</span></label>
      <label class="fld span2"><span class="lbl">Joint (all courses) — ${h(jo.group)}</span><span class="ctl">${sel('shell.joint', job.shell?.joint || '', jo.options, `Default: ${jointLabel(dj)}`)}</span></label>
    </div>${R.warnings.length ? `<ul class="callout warn tm-warn">${R.warnings.map((w) => `<li>${h(w)}</li>`).join('')}</ul>` : ''}</section>`;

  const rows = R.courses.slice().reverse().map((c) => {
    const e = T.shell?.[c.id] || {};
    return `<tr class="${c.status === 'fail' ? 'is-bad' : c.status === 'below' ? 'is-warn' : ''}"><td><b>${c.course}</b></td>
      <td>${tin(`data-tmc="h" data-course="${c.id}"`, courses.find((x) => x.id === c.id)?.h, '', 'big')}</td>
      <td>${tin(`data-tmc="tNom" data-course="${c.id}"`, c.tNom)}</td>
      <td class="n">${t(c.tMinCalc)}</td>
      <td>${tin(`data-tmc="tMin" data-course="${c.id}"`, c.tMinSet, c.tMinCalc ? inVal(c.tMinCalc, 't', job) : '')}</td>
      <td>${tin(`data-tms="act" data-course="${c.id}"`, e.act, c.gridMin != null ? inVal(c.gridMin, 't', job) : '')}</td>
      <td>${tin(`data-tms="prev" data-course="${c.id}"`, e.prev, c.tNom != null ? 'nominal' : '')}</td>
      <td>${tin(`data-tms="yrs" data-course="${c.id}"`, e.yrs, e.prev != null ? 'required' : yPh, 'num')}</td>
      <td class="n">${fmtRate(c.cr, job, false)}</td><td class="n"><b>${c.act != null && c.tMin != null ? rlText(c.rl, c.cr) : '—'}</b></td>
      <td class="n">${big(c.fillProd)}</td><td class="n">${big(c.fillHydro)}</td><td>${statusHTML(c.status)}</td>
      <td><button aria-label="Delete course" class="btn sm icon ghost danger" data-act="tm-course-del" data-course="${c.id}" title="Delete course">✕</button></td></tr>`;
  }).join('');
  const shell = `<section class="card"><div class="sp-head"><h2>Shell courses — API 653 §4.3.3</h2><span class="muted small">${courses.length} course${courses.length === 1 ? '' : 's'}${R.B.H > 0 ? ' · ' + fmt(R.B.H, 'big', job) + ' high' : ''}</span></div>
    <p class="muted small">Course 1 is the bottom course. Type the <b>minimum reading</b> for each course (blank: the lowest reading on the Shell UT page). Leave <b>previous t</b> blank to take the corrosion from the nominal thickness over the years in service; a previous reading needs the years since it was taken.</p>
    <div class="tblwrap"><table class="grid tm-tbl"><thead><tr><th>Course</th><th>Height (${U.big})</th><th>Nominal t (${U.small})</th><th class="n">t-min calc (${U.small})</th><th>t-min entered (${U.small})</th><th>Min reading (${U.small})</th><th>Previous t (${U.small})</th><th>Years</th><th class="n">CR (${U.rateUnit})</th><th class="n">RL (yr)</th><th class="n">Max fill (${U.big})</th><th class="n">Hydrotest (${U.big})</th><th>Status</th><th></th></tr></thead>
    <tbody>${rows || `<tr><td colspan="14" class="empty">No courses yet. Make ${[1, 2, 3, 4, 5, 6, 8].map((n) => `<button class="btn sm" data-act="tm-courses" data-n="${n}">${n}</button>`).join(' ')} course${'s'} of equal height${R.B.H > 0 || job.tank?.height > 0 ? ` (shell height ${fmt(job.tank?.height || R.B.H, 'big', job)})` : ' (8 ft / 2.4 m each)'}, or add them one at a time.</td></tr>`}</tbody></table></div>
    <div class="acts"><button class="btn sm" data-act="tm-course-add">+ Course on top</button></div></section>`;

  const lrows = R.lines.map((x, i) => {
    const L = T.lines[i], inp = (f, kind = 't', ph = '') => tin(`data-tml="${f}" data-lid="${L.id}"`, L[f], ph, kind);
    return `<tr class="${x.status === 'low' ? 'is-bad' : ''}"><td><input data-tml="comp" data-lid="${L.id}" data-kind="text" value="${h(L.comp)}" placeholder="e.g. Nozzle N2 neck"></td>
      <td><input data-tml="loc" data-lid="${L.id}" data-kind="text" value="${h(L.loc)}" placeholder="e.g. 6 o'clock"></td>
      <td>${inp('tNom')}</td><td>${inp('prev', 't', L.tNom != null ? 'nominal' : '')}</td><td>${inp('act')}</td><td>${inp('tMin')}</td><td>${inp('yrs', 'num', L.prev != null ? 'required' : yPh)}</td>
      <td class="n">${fmtRate(x.cr, job, false)}</td><td class="n"><b>${x.act != null && x.tMin != null ? rlText(x.rl, x.cr) : '—'}</b></td><td>${statusHTML(x.status)}</td>
      <td><button aria-label="Delete line" class="btn sm icon ghost danger" data-act="tm-line-del" data-lid="${L.id}" title="Delete">✕</button></td></tr>`;
  }).join('');
  const other = `<section class="card"><h2>Other components — t-min entered</h2>
    <p class="muted small">Roof plates, nozzle necks, a patch, piping — anything with a t-min you already know (from the code, the owner or an engineer). Give the source of the t-min in the notes.</p>
    <div class="tblwrap"><table class="grid tm-tbl"><thead><tr><th>Component</th><th>Location</th><th>Nominal t (${U.small})</th><th>Previous t (${U.small})</th><th>Min reading (${U.small})</th><th>t-min (${U.small})</th><th>Years</th><th class="n">CR (${U.rateUnit})</th><th class="n">RL (yr)</th><th>Status</th><th></th></tr></thead>
    <tbody>${lrows || '<tr><td colspan="11" class="empty">None.</td></tr>'}</tbody></table></div>
    <div class="acts"><button class="btn sm" data-act="tm-line-add">+ Component</button></div></section>`;

  const floor = floorCardHTML(job, U, t, yr);
  const g = R.gov, Iv = R.intervals, ivTxt = (x) => (x.years == null ? h(x.src) : `<b>${yr(x.years)} yr</b>${x.date ? ` — due ${h(x.date)}` : ''}<br><small class="muted">${h(x.src)}</small>`);
  const res = `<section class="card"><h2>Results</h2><div class="tm-res">
      <div><span>Shortest shell remaining life</span><b>${g && g.tMin != null ? `${rlText(g.rl, g.cr)} yr` : '—'}</b><small>${g ? `course ${g.course}${g.cr != null ? `, CR ${fmtRate(g.cr, job)}` : ', rate not known'}` : 'no minimum readings yet'}</small></div>
      <div><span>UT thickness interval (§6.3.3.2)</span><b>${ivTxt(Iv.ut)}</b></div>
      <div><span>External interval (§6.3.2.1)</span><b>${ivTxt(Iv.ext)}</b></div>
      <div><span>Maximum product fill</span><b>${R.fillProd ? fmt(R.fillProd.v, 'big', job) : '—'}</b><small>${R.fillProd ? `course ${R.fillProd.course}${R.B.fill > 0 && R.fillProd.v < R.B.fill - 1 ? ' · <b class="bad">below the fill height used</b>' : ''}` : ''}</small></div>
      <div><span>Hydrostatic test height</span><b>${R.fillHydro ? fmt(R.fillHydro.v, 'big', job) : '—'}</b><small>${R.fillHydro ? `course ${R.fillHydro.course}` : ''}</small></div>
    </div>
    ${field('Notes (printed with the calculation)', 'tmin.notes', 'area', { rows: 3, ph: 'e.g. source of an entered t-min, where the minimum readings were taken' })}
    <p class="muted small">t-min = 2.6 (H − 1) D G / (S E), not less than 0.100 in (SI: 4.9 D (H − 0.3) G / (S E), not less than 2.5 mm), API 653 §4.3.3.1 a. The minimum reading's place in the course is not known, so it is compared with the t-min at the bottom of the course. CR = (T-previous − T-actual) / years; RL = (T-actual − t-min) / CR, shown as 30 + when there is no loss or it is over 30 years. Print the calculation sheet from the Report.</p></section>`;

  return `<div class="page wide tm-page"><div class="page-head"><div><h1>t-min and remaining life</h1><p class="muted">Shell t-min to API 653 §4.3.3, corrosion rate and remaining life from your readings, and any other component with a known t-min. Results update as you type.</p></div>
    <div class="acts"><button class="btn primary" data-go="report">Calculation sheet →</button></div></div>${basis}${shell}${other}${floor}${res}</div>`;
}

/** Floor — API 653 §4.4.5 from typed locations, with repair scenarios side by side (v3.48). */
function floorCardHTML(job, U, t, yr) {
  const F = job.tmin.floor;
  if (!F.on) return `<section class="card"><div class="sp-head"><h2>Floor — API 653 §4.4.5</h2><button class="btn sm" data-act="tm-floor-on">+ Add the floor</button></div>
    <p class="muted small">Minimum remaining thickness, remaining life and the next internal inspection for the tank bottom, from the pits and readings you type, with repair scenarios side by side.</p></section>`;
  const FC = floorCalc(job), A = FC.areas, met = job.units === 'metric';
  const tin = (attr, v, ph = '', kind = 't') => `<input ${attr} data-kind="${kind}" inputmode="decimal" value="${h(kind === 'num' ? v ?? '' : inVal(v, kind, job))}" placeholder="${h(ph)}">`;
  const sel = (attr, val, opts) => `<select ${attr} data-kind="text">${opts.map(([k, l]) => `<option value="${k}" ${val === k ? 'selected' : ''}>${h(l)}</option>`).join('')}</select>`;
  const chk = (attr, on, label) => `<label class="chk sm"><input type="checkbox" ${attr} data-kind="bool" ${on ? 'checked' : ''}><span>${label}</span></label>`;
  const set = `<div class="fgrid g4">
      ${field('Bottom nominal t', 'tank.tBottom', 't')}
      ${field('Target interval Oᵣ', 'calc.Or', 'num', { unit: 'yr', hint: 'Years to the next internal inspection to check against.' })}
      ${field('Bottom limit', 'calc.mrtBottom', 't', { hint: met ? '2.5 mm; 1.27 mm with leak detection and containment (Table 4.4)' : '0.10 in; 0.05 in with leak detection and containment (Table 4.4)' })}
      ${field('MFL threshold', 'calc.mflThresholdPct', 'num', { unit: '% of nom.', hint: 'Soil-side rate floor for an MFL-scanned floor (§4.4.5.1 Note 1).' })}
      ${chk('data-bind="tmin.floor.mfl"', F.mfl, 'Floor MFL-scanned')}
      ${chk('data-bind="tmin.floor.annular"', F.annular, 'Annular ring')}
      ${chk('data-bind="tank.rpb"', job.tank.rpb, 'Release prevention barrier (30-year cap)')}
      <div></div>
      ${F.annular ? `${field('Annular nominal t', 'tank.tAnnular', 't', { ph: 'same as bottom' })}${field('Annular limit', 'calc.mrtAnnular', 't', { ph: A.annular ? inVal(A.annular.limit, 't', job) : '', hint: A.annular ? h(A.annular.src) : '' })}` : ''}
      ${field('Critical zone limit', 'calc.czLimit', 't', { ph: inVal(A.critical.limit, 't', job), hint: h(A.critical.src) })}
    </div>${FC.warnings.length ? `<ul class="callout warn tm-warn">${FC.warnings.map((w) => `<li>${h(w)}</li>`).join('')}</ul>` : ''}`;
  const areaOpts = FLOOR_AREAS.filter(([k]) => k !== 'annular' || F.annular);
  const locRows = F.locs.map((L, i) => { const l = FC.locs[i]; return `<tr><td><input data-tfl="label" data-lid="${L.id}" data-kind="text" value="${h(L.label)}" placeholder="e.g. 003, plate C4"></td>
      <td>${sel(`data-tfl="area" data-lid="${L.id}"`, L.area, areaOpts)}</td><td>${sel(`data-tfl="side" data-lid="${L.id}"`, L.side, FLOOR_SIDES)}</td>
      <td>${tin(`data-tfl="rem" data-lid="${L.id}"`, L.rem)}</td><td class="n">${l.loss == null ? '—' : t(l.loss)}</td>
      <td><button aria-label="Delete location" class="btn sm icon ghost danger" data-act="tm-loc-del" data-lid="${L.id}">✕</button></td></tr>`; }).join('');
  const locs = `<h3 class="tm-h3">Locations</h3><p class="muted small">Each pit or thin area: its area, the side of the loss (from the UT / VT prove-up) and the remaining thickness. Readings with the side not known count in RT but set no rate.</p>
    <div class="tblwrap"><table class="grid tm-tbl"><thead><tr><th>Location</th><th>Area</th><th>Side</th><th>Remaining t (${U.small})</th><th class="n">Loss (${U.small})</th><th></th></tr></thead><tbody>${locRows || '<tr><td colspan="6" class="empty">No locations yet: the floor is evaluated at its nominal thickness.</td></tr>'}</tbody></table></div>
    <div class="acts"><button class="btn sm" data-act="tm-loc-add">+ Location</button></div>`;
  const rate = (v) => fmtRate(v, job, false);
  const scRows = F.sc.map((S2, i) => { const r = FC.scenarios[i], gov = r.areas.find((a) => a.k === r.lifeArea);
    return `<tr class="${r.noBasis ? '' : r.ok ? '' : 'is-bad'}"><td><input data-tfs="name" data-lid="${S2.id}" data-kind="text" value="${h(S2.name)}" placeholder="Scenario ${i + 1}"></td>
      <td>${sel(`data-tfs="rule" data-lid="${S2.id}"`, S2.rule, FLOOR_RULES)}${S2.rule === 'below' ? tin(`data-tfs="below" data-lid="${S2.id}"`, S2.below, `below (${U.small})`) : ''}</td>
      <td class="tm-chk">${chk(`data-tfs="lining" data-lid="${S2.id}"`, S2.lining, 'Lining')}${chk(`data-tfs="cp" data-lid="${S2.id}"`, S2.cp, 'CP / cause removed')}</td>
      <td class="n" title="${h(r.repaired.map((l) => l.label || '?').join(', '))}">${r.repaired.length}${r.repaired.length ? `<br><small class="muted">${h(r.repaired.slice(0, 4).map((l) => l.label || '?').join(', '))}${r.repaired.length > 4 ? ' …' : ''}</small>` : ''}</td>
      <td class="n">${rate(r.StPr)}</td><td class="n">${rate(r.UPr)}</td>
      <td class="n">${gov ? `${t(gov.MRT)}<br><small class="muted">${h(gov.label)}, limit ${t(gov.limit)}</small>` : '—'}</td>
      <td class="n"><b>${r.noBasis ? '—' : r.life === Infinity ? 'no loss' : yr(r.life)}</b></td>
      <td class="n">${r.interval == null ? '—' : `<b>${yr(r.interval)} yr</b><br><small class="muted">${h(r.due)}</small>`}</td>
      <td>${r.noBasis ? '<span class="st st-pending">Not evaluated</span>' : r.ok ? `<span class="st st-OK">OK at ${r.Or} yr</span>` : `<span class="st st-below-MRT">Below limit at ${r.Or} yr</span>`}</td>
      <td><button aria-label="Delete scenario" class="btn sm icon ghost danger" data-act="tm-sc-del" data-lid="${S2.id}">✕</button></td></tr>`; }).join('');
  const scen = `<h3 class="tm-h3">Repair scenarios</h3><p class="muted small">Each scenario applies its repairs (welded patches take a location out of RT; soil-side corrosion under a patch keeps its rate), then a lining (StPᵣ = 0, expected life at least Oᵣ) and CP or removing the cause (UPᵣ = 0) if ticked. Remaining life is the largest Oᵣ the floor allows; the next internal inspection is the lesser of that and ${job.tank.rpb ? 30 : 20} years (§6.4.2.2.1).</p>
    <div class="tblwrap"><table class="grid tm-tbl tm-sc"><thead><tr><th>Scenario</th><th>Repairs</th><th>Then</th><th class="n">Repairs</th><th class="n">StPᵣ (${U.rateUnit})</th><th class="n">UPᵣ (${U.rateUnit})</th><th class="n">MRT at Oᵣ (${U.small})</th><th class="n">Life (yr)</th><th class="n">Next internal</th><th>At Oᵣ</th><th></th></tr></thead><tbody>${scRows || '<tr><td colspan="11" class="empty">No scenarios.</td></tr>'}</tbody></table></div>
    <div class="acts"><button class="btn sm" data-act="tm-sc-add">+ Scenario</button></div>`;
  return `<section class="card"><div class="sp-head"><h2>Floor — API 653 §4.4.5</h2><button class="btn sm ghost" data-act="tm-floor-off" title="Leave the floor out (its data is kept)">Remove the floor</button></div>${set}${locs}${scen}</section>`;
}

export function refreshTmin() { setTimeout(() => { const m = $('#main'); if (m && S.view === 'tmin') rerenderKeep(m, viewTmin()); }, 0); }

defineView('tmin', viewTmin);

const courseOf = (id) => S.job.shell?.courses?.find((c) => c.id === id);
onAction({
  'tm-courses': async (el) => {
    const n = Math.max(1, +el.dataset.n || 1), sh = S.job.shell; if (sh.courses?.length) return;
    const H = +S.job.tank?.height > 0 ? +S.job.tank.height : n * (S.job.units === 'metric' ? 2400 : 2438.4);
    sh.courses = Array.from({ length: n }, () => ({ id: uid(), h: Math.round((H / n) * 10) / 10, tNom: null, tMin: null }));
    commit(); refreshTmin();
  },
  'tm-course-add': async () => {
    const sh = S.job.shell; sh.courses = sh.courses || [];
    const last = sh.courses[sh.courses.length - 1];
    sh.courses.push({ id: uid(), h: last?.h ?? (S.job.units === 'metric' ? 2400 : 2438.4), tNom: last?.tNom ?? null, tMin: null });
    commit(); refreshTmin();
  },
  'tm-course-del': async (el) => {
    const c = courseOf(el.dataset.course); if (!c) return;
    if (!(await askConfirm('Delete this course and its readings here? The courses above it move down.', { ok: 'Delete', danger: true }))) return;
    S.job.shell.courses = S.job.shell.courses.filter((x) => x.id !== c.id); delete S.job.tmin.shell[c.id];
    commit(); refreshTmin();
  },
  'tm-floor-on': async () => { S.job.tmin.floor.on = true; if (!S.job.tmin.floor.locs.length) S.job.tmin.floor.locs.push(newLoc()); commit(); refreshTmin(); },
  'tm-floor-off': async () => { S.job.tmin.floor.on = false; commit(); refreshTmin(); },
  'tm-loc-add': async () => { const L = S.job.tmin.floor.locs, last = L[L.length - 1]; L.push(newLoc(last ? { area: last.area, side: last.side } : {})); commit(); refreshTmin(); },
  'tm-loc-del': async (el) => { const F = S.job.tmin.floor; F.locs = F.locs.filter((x) => x.id !== el.dataset.lid); commit(); refreshTmin(); },
  'tm-sc-add': async () => { const F = S.job.tmin.floor; F.sc.push(newScenario({ name: `Scenario ${F.sc.length + 1}`, rule: 'below' })); commit(); refreshTmin(); },
  'tm-sc-del': async (el) => { const F = S.job.tmin.floor; F.sc = F.sc.filter((x) => x.id !== el.dataset.lid); commit(); refreshTmin(); },
  'tm-line-add': async () => { S.job.tmin.lines.push(newLine()); commit(); refreshTmin(); },
  'tm-line-del': async (el) => {
    if (!(await askConfirm('Delete this component line?', { ok: 'Delete', danger: true }))) return;
    S.job.tmin.lines = S.job.tmin.lines.filter((x) => x.id !== el.dataset.lid); commit(); refreshTmin();
  }
});

onChange([
  { order: 164, when: (el) => el.matches('[data-tfl], [data-tfs]'), run: async (el) => {
    const v = readInput(el), F = S.job.tmin.floor;
    if (typeof v === 'number' && v < 0) { toast('Values can’t be negative.'); refreshTmin(); return; }
    const list = el.dataset.tfl ? F.locs : F.sc, it = list.find((x) => x.id === el.dataset.lid); if (!it) return;
    it[el.dataset.tfl || el.dataset.tfs] = v;
    commit(); refreshTmin();
  } },
  { order: 165, when: (el) => el.matches('[data-tmc], [data-tms], [data-tml]'), run: async (el) => {
    const v = readInput(el), kind = el.dataset.kind;
    if (typeof v === 'number' && v < 0) { toast('Values can’t be negative.'); refreshTmin(); return; }
    if ((kind === 'num' || el.dataset.tmc === 'h') && v === 0) { toast('Enter a value above 0, or leave it blank.'); refreshTmin(); return; }
    if (el.dataset.tmc) {
      const c = courseOf(el.dataset.course); if (!c) return;
      if (v === null && el.dataset.tmc === 'h') { refreshTmin(); return; }
      c[el.dataset.tmc] = v;
    } else if (el.dataset.tms) {
      const m = S.job.tmin.shell, id = el.dataset.course, e = { ...(m[id] || {}) };
      if (v === null) delete e[el.dataset.tms]; else e[el.dataset.tms] = v;
      if (Object.keys(e).length) m[id] = e; else delete m[id];
    } else {
      const L = S.job.tmin.lines.find((x) => x.id === el.dataset.lid); if (!L) return;
      L[el.dataset.tml] = v;
    }
    commit(); refreshTmin();
  } }
]);
