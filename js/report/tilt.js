// Tilt and settlement calculation sheet (quick start tool, v3.45.0): a short report in the report frame — a page header
// instead of a cover, 1 Results (job and tank, method, readings and results against the limit, edge settlement; for
// API 653 Annex B the plan and cosine-fit figure; notes and sign-off) and 2 Calculation (the five-part layout).
// Values come from smallcalc.js (tiltEval, edgeEvalSmall: the small-tank rules, hand-checked in S2) and settle.js
// (settleCalc, hand-checked in R5). Clause numbers only: no standards text is reproduced.
import { tankRecordApp, TANKREC_CSS } from './tankrec.js';
import { assembleReport, layoutOf, numbering } from './frame.js';
import { block, calcSettle, step } from './calcapp.js';
import { SMALL_CSS } from './small.js';
import { edgeEvalSmall, tiltEval } from '../smallcalc.js';
import { settleChartSVG, settlePlanSVG } from '../settle.js';
import { COMPASS, SETTLE_BASIS } from '../small.js';
import { personName } from '../personnel.js';
import { CORRECTIONS } from '../calc.js';
import { fmt, unitLabel } from '../units.js';
import { esc as h } from '../util.js';

export const TILT_TITLE = 'Tilt and Settlement Evaluation';
const stCls = (s) => (/^(Acceptable|OK)/.test(s || '') ? 'sm-ok' : /Exceeds|Not acceptable|Fails/.test(s || '') ? 'sm-bad' : 'sm-warn');
const stTxt = (s) => (s ? `<span class="${stCls(s)}">${h(s)}</span>` : '—');

export function buildTiltReport(job, company, opts = {}) {
  const I = job.info || {}, T = job.tank || {}, S = job.small, N = numbering(), X = tiltEval(job), P = X.planar, E = edgeEvalSmall(job), b = X.basis;
  const sm = (v) => (v == null ? '—' : fmt(v, 'small', job, false)), big = (v) => (v == null ? '—' : fmt(v, 'big', job));
  const U = { s: unitLabel('small', job), big: unitLabel('big', job) }, smU = (v) => (v == null ? '—' : `${sm(v)} ${U.s}`);
  const c4 = (pairs) => `<tr>${pairs.map(([k, v]) => `<th>${k}</th><td>${v === '' || v == null ? '—' : v}</td>`).join('')}</tr>`;
  const insp = personName(job, 'insp653') || job.status?.inspector || '', zero = I.zeroRef || 'N';
  const basisTxt = (SETTLE_BASIS.find(([k]) => k === b) || [])[1] || '';
  const haveSt = S.tilt.some((x) => x.elev != null || x.lean != null), haveEdge = S.edge.some((x) => x.max != null);
  const met = job.units === 'metric', fS = (mm) => (mm == null ? '—' : met ? mm.toFixed(1) : (mm / 25.4).toFixed(2));

  /* ---- 1 Results ---- */
  const resultsCh = () => {
    const head = `<table class="sm-head"><tbody>
      <tr class="cap"><th colspan="4">Job and tank</th></tr>
      ${c4([['Client', h(I.client)], ['Inspection date', h(I.inspDate)]])}${c4([['Facility / LSD', h(I.site)], ['Report number', h(I.reportNo)]])}
      ${c4([['Tank', h(I.tankId)], ['API 653 inspector', h(insp)]])}${c4([['Diameter', big(T.diameter)], ['Shell height', big(P.H || null)]])}
      ${c4([['0° reference', h(zero)], ['Method', `${h(basisTxt)}${X.refs ? ` <small>(${h(X.refs)})</small>` : ''}`]])}</tbody></table>`;
    let tilt = '';
    if (b === '653') {
      const c = X.annexB, F = c?.fit;
      tilt = `${N.sub('Shell settlement — API 653 Annex B')}<p>Result: <b>${stTxt(X.status)}</b>.</p>${F ? `${N.table('Shell settlement results')}<table class="grid small"><thead><tr><th>Check</th><th class="n">Result</th><th class="n">Limit</th><th>Status</th><th>Basis</th></tr></thead><tbody>
        <tr data-k="R2"><td>Cosine fit R²</td><td class="n" data-c="v">${F.R2.toFixed(3)}</td><td class="n">≥ 0.90</td><td>${c.valid ? 'Valid' : '<b class="sm-bad">Not valid</b>'}</td><td>B.2.2.4</td></tr>
        <tr data-k="tilt"><td>Planar tilt across the diameter</td><td class="n" data-c="v">${fS(F.tilt)} ${U.s}</td><td class="n">—</td><td>—</td><td>Low side ${Math.round(F.loDeg)}° from ${h(zero)}</td></tr>
        <tr data-k="plumb"><td>Out of plumb at the top of the shell</td><td class="n" data-c="v">${fS(F.plumb)} ${U.s}</td><td class="n">≤ ${fS(F.plumbLim)} ${U.s}</td><td>${c.tiltOk === true ? '<span class="sm-ok">OK</span>' : c.tiltOk === false ? '<b class="sm-bad">Exceeds</b>' : '—'}</td><td>§10.5.2.1</td></tr>
        <tr data-k="S"><td>Largest out-of-plane |S|</td><td class="n" data-c="v">${F.maxS == null ? '—' : `${fS(Math.abs(F.maxS))} ${U.s} (stn ${F.maxAt})`}</td><td class="n">${c.Smax == null ? '—' : `≤ ${fS(c.Smax)} ${U.s}`}</td><td>${c.oopOk === true ? '<span class="sm-ok">OK</span>' : c.oopOk === false ? '<b class="sm-bad">Exceeds</b>' : '—'}</td><td>B.3.2.1</td></tr>
        </tbody></table>${c.warnings.length ? `<p class="sm-n">${c.warnings.slice(0, -1).map(h).join(' ')}</p>` : ''}
        <div class="tl-fig"><div class="set-print"><div>${settlePlanSVG(job, c, { fmt: (v) => fS(v) })}</div><div>${settleChartSVG(job, c, { fmt: (v) => fS(v), unit: U.s })}</div></div>${N.figure('Shell settlement — plan and measured points against the cosine fit')}</div>` : '<p class="sm-n">No Annex B survey readings.</p>'}`;
    } else if (haveSt) {
      const res = [];
      if (P.slope !== undefined) {
        res.push(['diff', 'Height difference across the diameter', smU(P.diff), P.lowDeg == null ? 'level' : `low side at ${Math.round(P.lowDeg)}° from ${h(zero)}`]);
        res.push(['twist', 'Twist (out of plane)', `±${smU(Math.abs(P.twist))}`, X.twistTrig != null ? `trigger ${smU(X.twistTrig)}${X.twistOk === false ? ' — <b>full API 653 Annex B survey recommended</b>' : ''}` : 'reported only']);
        res.push(['free', 'Loss of freeboard on the low side', smU(P.freeboard), P.drain ? `the low side is ${P.drain.rel} drain ${h(P.drain.mark)} (${P.drain.angle}°)` : '']);
      }
      if (P.plumbElev != null) res.push(['pe', 'Out of plumb from the elevations', smU(P.plumbElev), 'tilt × shell height']);
      if (P.leanMax != null) res.push(['pl', 'Out of plumb from the level readings', smU(P.leanMax), `largest reading over ${big(S.level)} scaled to the shell height`]);
      res.push(['plumb', 'Out of plumb used', `<b>${smU(X.plumb)}</b>`, X.plumbLim == null ? 'no limit entered' : `limit ${smU(X.plumbLim)} (${h(X.limSrc)})`]);
      tilt = `${N.sub('Tilt')}<p>Result: <b>${stTxt(X.status)}</b>.</p>${N.table('Tilt stations')}<table class="grid small"><thead><tr><th>Station</th><th class="n">Angle</th><th class="n">Shell-base elevation (${U.s})</th><th class="n">Out of plumb over ${big(S.level)} (${U.s})</th></tr></thead><tbody>${S.tilt.map((x) => `<tr><td>${h(x.loc)}</td><td class="n">${COMPASS.indexOf(x.loc) * 90}°</td><td class="n">${sm(x.elev)}</td><td class="n">${sm(x.lean)}</td></tr>`).join('')}</tbody></table>
        ${N.table('Tilt results')}<table class="grid small"><tbody>${res.map(([k, a, v, c]) => `<tr data-k="${k}"><th>${a}</th><td data-c="v">${v}</td><td>${c}</td></tr>`).join('')}</tbody></table>
        ${b === 'small' ? '<p class="sm-n">Four-station planar method: the tank is treated as a rigid body. It is not an API 653 Annex B evaluation; a twist above the trigger, or any doubt, calls for the full survey.</p>' : ''}`;
    } else tilt = `${N.sub('Tilt')}<p class="sm-n">No tilt readings.</p>`;
    const edge = haveEdge ? `${N.sub('Edge settlement')}<p>Result: <b>${stTxt(E.status)}</b>.</p>${N.table('Edge settlement stations')}<table class="grid small"><thead><tr><th>Station</th><th class="n">Max. settlement (${U.s})</th><th class="n">Breakover from shell (${U.s})</th><th class="n">Limit (${U.s})</th><th>Status</th></tr></thead><tbody>${E.rows.map((r, i) => `<tr data-k="edge-${i + 1}"><td>${h(r.st)}</td><td class="n">${sm(r.B)}</td><td class="n">${sm(r.R)}</td><td class="n">${sm(r.allow)}</td><td>${stTxt(r.status)}</td></tr>`).join('')}</tbody></table>
      <p class="sm-n">${E.src ? `Limit: ${h(E.src)}${E.dist != null && E.basis !== '653' ? `, where the breakover is within ${smU(E.dist)} of the shell` : ''}.` : 'No limit entered: readings reported only.'}</p>` : '';
    const notes = String(job.summary?.narrative || '').trim();
    const sign = `${N.sub('Notes and sign-off')}${notes ? notes.split(/\n{2,}/).map((p) => `<p>${h(p).replace(/\n/g, '<br>')}</p>`).join('') : '<p class="sm-n">No notes.</p>'}
      <table class="sm-head tm-sign"><tbody>${c4([['Prepared by', h(insp)], ['Signature and date', '']])}${c4([['Checked by', h(job.status?.reviewer || '')], ['Signature and date', '']])}</tbody></table>`;
    return `<section>${head}${tilt}${edge}${sign}</section>`;
  };

  /* ---- 2 Calculation (five parts) ---- */
  const calcCh = () => {
    if (b === '653') {
      const c = X.annexB; if (!c?.fit) return '';
      const F = c.fit;
      const working = () => `${N.table('Cosine fit, U and S by station')}<table class="grid small"><thead><tr><th>Station</th><th class="n">Angle</th><th class="n">Measured (${U.s})</th><th class="n">Cosine fit (${U.s})</th><th class="n">U (${U.s})</th><th class="n">S (${U.s})</th></tr></thead><tbody>
        ${c.pts.map((p) => `<tr class="${p.ok === false ? 'is-bad' : ''}"><td>${p.i}</td><td class="n">${p.angle.toFixed(1)}°</td><td class="n">${p.z == null ? '—' : fS(p.z - F.a)}</td><td class="n">${p.fit === undefined ? '—' : fS(p.fit - F.a)}</td><td class="n">${p.U === undefined ? '—' : fS(p.U)}</td><td class="n">${p.S == null ? '—' : fS(p.S)}</td></tr>`).join('')}</tbody></table>
        <p class="note">Measured and fit relative to the mean plane (a).</p>`;
      return `<section>${calcSettle({ job, N, c, working })}</section>`;
    }
    if (P.slope === undefined && P.leanMax == null) return '';
    const D = T.diameter, inputs = [
      ['Tank diameter D', big(D), 'S', 'Entered'], ['Shell height H', big(P.H || null), 'S', job.settle?.H ? 'Entered' : 'Sum of the course heights'],
      ...S.tilt.filter((x) => x.elev != null).map((x) => [`Shell-base elevation ${h(x.loc)} (${COMPASS.indexOf(x.loc) * 90}°)`, smU(x.elev), 'M', 'Level and rod']),
      ...S.tilt.filter((x) => x.lean != null).map((x) => [`Out of plumb over the level ${h(x.loc)}`, smU(x.lean), 'M', `Over ${big(S.level)}`]),
      ['Out-of-plumb limit', smU(X.plumbLim), X.limSrc === 'API 653 §10.5.2.1' ? 'C' : 'S', h(X.limSrc || 'none')],
      ...(X.twistTrig != null ? [['Twist trigger', smU(X.twistTrig), 'S', h(X.refs || 'Entered')]] : [])];
    const assumptions = ['The tank is treated as a rigid body: the four shell-base elevations define a plane (planar tilt).', 'Stations are at 0°, 90°, 180° and 270° clockwise from the 0° reference.', 'The twist is what the plane does not explain; with four stations it is not an API 653 Annex B out-of-plane evaluation.', 'With both elevations and level readings, the larger out of plumb is used.'];
    const refs = ['API 653 §10.5.2.1 (out-of-plumbness)', 'Annex B (B.2.2, B.3.2.1) for reference only', ...(b === '12r1' ? ['API 12R1 as entered'] : [])];
    const working = () => (P.slope !== undefined ? step('Tilt, E–W', '(E − W) / D', `(${sm(P.z.E)} − ${sm(P.z.W)}) ${U.s} / ${big(D)}`, P.sx.toExponential(3), 'sx') + step('Tilt, N–S', '(N − S) / D', `(${sm(P.z.N)} − ${sm(P.z.S)}) ${U.s} / ${big(D)}`, P.sy.toExponential(3), 'sy')
      + step('Height difference', '√(sx² + sy²) × D', '', smU(P.diff), 'diff') + step('Low side', 'bearing of the steepest fall', '', P.lowDeg == null ? 'level' : `${Math.round(P.lowDeg)}°`, 'low')
      + step('Twist', '[(N + S) − (E + W)] / 4', `[(${sm(P.z.N)} + ${sm(P.z.S)}) − (${sm(P.z.E)} + ${sm(P.z.W)})] / 4`, smU(P.twist), 'twist')
      + (P.plumbElev != null ? step('Out of plumb (elevations)', 'height difference / D × H', `${sm(P.diff)} ${U.s} / ${big(D)} × ${big(P.H)}`, smU(P.plumbElev), 'pe') : '')
      + step('Loss of freeboard', 'height difference / 2', '', smU(P.freeboard), 'free') : '')
      + (P.leanMax != null ? step('Out of plumb (level)', 'largest reading / level length × H', '', smU(P.leanMax), 'pl') : '')
      + (X.plumbLim != null && X.limSrc === 'API 653 §10.5.2.1' ? step('Limit', 'lesser of H / 100 and 5 in (127 mm)', '', smU(X.plumbLim), 'lim') : '');
    const results = [['Out of plumb', smU(X.plumb), X.plumbLim == null ? '—' : `≤ ${smU(X.plumbLim)}`, stTxt(X.status), 'res-plumb'],
      ...(P.twist !== undefined ? [['Twist', `±${smU(Math.abs(P.twist))}`, X.twistTrig == null ? 'reported only' : `≤ ${smU(X.twistTrig)}`, X.twistOk === false ? '<b class="sm-bad">Above the trigger</b>' : X.twistOk ? '<span class="sm-ok">Below the trigger</span>' : '—', 'res-twist']] : [])];
    return `<section>${block(N, { name: 'Tilt', inputs, assumptions, refs, working, results, assess: undefined })}</section>`;
  };

  const base = layoutOf(opts);
  const LY = { ...base, front: base.front.map((f) => ({ ...f, on: false })), chapters: [{ id: 'results', title: 'Results', on: true }, { id: 'calc', title: 'Calculation', on: true }], appendices: opts.tankRecOther === true ? [{ id: 'tankrec', title: 'Tank data record', on: true }] : [] }; // T4: off by default in quick reports
  return assembleReport({ job, company, opts, layout: LY, N, chapterBody: { results: resultsCh, calc: calcCh }, appendixBody: { tankrec: () => `<section>${tankRecordApp({ job, N, calc: null })}</section>` }, extraCSS: SMALL_CSS + TILT_CSS + TANKREC_CSS, cls: 'rp-small rp-tmin', tocLists: false,
    cover: { title: TILT_TITLE, sub: b === '653' ? 'API 653 Annex B' : b === '12r1' ? 'API 12R1 limits as entered' : 'Four-station planar method; API 653 §10.5.2.1' },
    footer: `<footer class="rp-foot">${job.rev ? `${h(I.tankId || '')} Rev ${job.rev} (${h(new Date(job.savedAt).toLocaleDateString())}). ` : ''}${h(company.footer || '')} Tilt and settlement evaluation (quick job); corrections ${h(CORRECTIONS)}.</footer>` });
}

const TILT_CSS = `
.rp2.rp-tmin .rp-chap:first-of-type{break-before:auto}
.rp2 table.tm-sign{margin-top:10px}.rp2 table.tm-sign td{height:22px}
.rp2 .tl-fig{break-inside:avoid;margin:8px 0}
.rp2 .tl-fig .set-print{display:grid;grid-template-columns:1fr 1.6fr;gap:10px;align-items:center}
.rp2 .tl-fig svg{width:100%;height:auto;max-height:3.6in}`;
