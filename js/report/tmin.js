// t-min and remaining life calculation sheet (quick start tool, v3.44.0): a short report in the full report's frame —
// a page header instead of a cover, 1 Results (job and tank, shell courses, other components, intervals, notes and
// sign-off) and 2 Calculation (the five-part layout of the calculation appendices: inputs, assumptions, references,
// working, result). Every value comes from js/tmin.js. Clause numbers only: no standards text is reproduced.
import { tankRecordApp, TANKREC_CSS } from './tankrec.js';
import { assembleReport, layoutOf, numbering } from './frame.js';
import { block, step } from './calcapp.js';
import { SMALL_CSS } from './small.js';
import { FLOOR_RULES, FLOOR_SIDES, STATUS, floorCalc, tminCalc } from '../tmin.js';
import { rlText } from '../smallcalc.js';
import { jointLabel } from '../tables.js';
import { personName } from '../personnel.js';
import { CORRECTIONS } from '../calc.js';
import { fmt, fmtRate, unitLabel } from '../units.js';
import { esc as h } from '../util.js';

const r3 = (v, d = 3) => (v == null || !Number.isFinite(v) ? '—' : String(+v.toFixed(d)));
const yr = (v) => (v == null ? '—' : String(Math.round(v * 10) / 10));
const stTxt = (s) => (s ? `<span class="${s === 'ok' ? 'sm-ok' : s === 'below' ? 'sm-warn' : 'sm-bad'}">${h(STATUS[s])}</span>` : '—');

export const TMIN_TITLE = 't-min and Remaining Life Calculation';

export function buildTminReport(job, company, opts = {}) {
  const I = job.info || {}, T = job.tank || {}, R = tminCalc(job), N = numbering(), metric = job.units === 'metric';
  const t = (v) => (v == null ? '—' : fmt(v, 't', job, false)), big = (v) => (v == null ? '—' : fmt(v, 'big', job));
  const U = { t: unitLabel('small', job), big: unitLabel('big', job), rate: unitLabel('rate', job) };
  const rl = (x) => (x.act != null && x.tMin != null ? rlText(x.rl, x.cr) : '—');
  const yrsCell = (x) => (x.years == null ? '—' : yr(x.years));
  const c4 = (pairs) => `<tr>${pairs.map(([k, v]) => `<th>${k}</th><td>${v === '' || v == null ? '—' : v}</td>`).join('')}</tr>`;
  const tw = (v) => (v == null ? '—' : metric ? (+v).toFixed(2) : (v / 25.4).toFixed(4)); // the working: enough decimals to reproduce the answer
  const insp = personName(job, 'insp653') || job.status?.inspector || '';
  const courses = R.courses.slice().reverse(); // top course first, as on the screen

  const FC = floorCalc(job), rate = (v) => fmtRate(v, job, false);
  const lifeTxt = (r) => (r.noBasis ? '—' : r.life === Infinity ? 'no loss' : yr(r.life));
  const ruleTxt = (r) => `${(FLOOR_RULES.find(([k]) => k === r.rule) || [])[1] || ''}${r.rule === 'below' ? ` ${t(r.below)} ${U.t}` : ''}${r.lining ? '; lining' : ''}${r.cp ? '; CP / cause removed' : ''}`;

  /* ---- floor (v3.48): locations and the repair scenarios ---- */
  const floorResults = () => {
    const A = FC.areas, sideTxt = (k) => (FLOOR_SIDES.find(([x]) => x === k) || [])[1] || k;
    const areaT = `<table class="grid small"><thead><tr><th>Area</th><th class="n">Nominal (${U.t})</th><th class="n">Limit (${U.t})</th><th>Limit from</th></tr></thead><tbody>${Object.values(A).filter((a) => a.k !== 'critical' || FC.locs.some((l) => l.area === 'critical')).map((a) => `<tr><td>${h(a.label)}</td><td class="n">${t(a.nom)}</td><td class="n">${t(a.limit)}</td><td>${h(a.src)}</td></tr>`).join('')}</tbody></table>`;
    const locT = FC.locs.length ? `${N.table('Floor locations')}<table class="grid small"><thead><tr><th>Location</th><th>Area</th><th>Side</th><th class="n">Remaining (${U.t})</th><th class="n">Loss (${U.t})</th></tr></thead><tbody>${FC.locs.map((l) => `<tr><td>${h(l.label || '—')}</td><td>${h(A[l.area]?.label || l.area)}</td><td>${h(sideTxt(l.side))}</td><td class="n">${t(l.rem)}</td><td class="n">${t(l.loss)}</td></tr>`).join('')}</tbody></table>` : '<p class="sm-n">No locations: the floor is evaluated at its nominal thickness.</p>';
    const scT = `${N.table('Floor repair scenarios at the target interval')}<table class="grid small wrap tm-r"><thead><tr><th>Scenario</th><th>Repairs and treatment</th><th class="n">Repaired</th><th class="n">StPᵣ (${U.rate})</th><th class="n">UPᵣ (${U.rate})</th><th class="n">MRT at Oᵣ, governing (${U.t})</th><th class="n">Remaining life (yr)</th><th class="n">Next internal</th><th>At Oᵣ</th></tr></thead><tbody>
      ${FC.scenarios.map((r, i) => { const g = r.areas.find((a) => a.k === r.lifeArea); return `<tr data-k="sc-${i + 1}"><td>${h(r.name || `Scenario ${i + 1}`)}</td><td>${h(ruleTxt(r))}</td><td class="n">${r.repaired.length}${r.repaired.length ? `<br><small>${h(r.repaired.map((l) => l.label || '?').join(', '))}</small>` : ''}</td><td class="n" data-c="st">${rate(r.StPr)}</td><td class="n" data-c="up">${rate(r.UPr)}</td><td class="n" data-c="mrt">${g ? `${t(g.MRT)} <small>(${h(g.label)})</small>` : '—'}</td><td class="n" data-c="life"><b>${lifeTxt(r)}</b></td><td class="n" data-c="iv">${r.interval == null ? '—' : `${yr(r.interval)} yr<br><small>${h(r.due)}</small>`}</td><td>${r.noBasis ? '<span class="sm-warn">Not evaluated</span>' : r.ok ? '<span class="sm-ok">OK</span>' : '<b class="sm-bad">Below limit</b>'}</td></tr>`; }).join('')}
      </tbody></table><p class="sm-n">Target interval Oᵣ = ${FC.scenarios[0]?.Or ?? job.calc?.Or} years. Remaining life is the largest Oᵣ every area allows; the next internal inspection is the lesser of that and ${job.tank?.rpb ? 30 : 20} years (§6.4.2.2.1). A lining assumes an expected life of at least Oᵣ.</p>`;
    return `${N.sub('Floor — API 653 §4.4.5')}${FC.warnings.length ? `<ul class="tm-warn">${FC.warnings.map((w) => `<li>${h(w)}</li>`).join('')}</ul>` : ''}${areaT}${locT}${scT}`;
  };

  /* ---- 1 Results ---- */
  const resultsCh = () => {
    const head = `<table class="sm-head"><tbody>
      <tr class="cap"><th colspan="4">Job and tank</th></tr>
      ${c4([['Client', h(I.client)], ['Inspection date', h(I.inspDate)]])}${c4([['Facility / LSD', h(I.site)], ['Report number', h(I.reportNo)]])}
      ${c4([['Tank', h(I.tankId)], ['API 653 inspector', h(insp)]])}${c4([['Diameter', big(R.B.D)], ['Shell height', big(R.B.H || T.height)]])}
      ${c4([['Maximum fill height', big(R.B.fill)], ['Product SG', R.B.G ?? '—']])}
      ${c4([['Code of construction', h([T.code, T.edition].filter(Boolean).join(', '))], ['Years in service', R.svc.years == null ? '—' : `${yr(R.svc.years)} <small>(${h(R.svc.src)})</small>`]])}
      ${c4([['Shell material', h(job.shell?.matl || 'Unknown')], ['Joint', h(job.shell?.joint ? jointLabel(job.shell.joint) : 'Code default')]])}</tbody></table>`;
    const shellT = courses.length ? `${N.sub('Shell courses — API 653 §4.3.3')}${N.table('Shell courses: t-min, corrosion rate and remaining life')}<table class="grid small wrap tm-r"><thead><tr><th>Course</th><th class="n">Nominal (${U.t})</th><th class="n">t-min (${U.t})</th><th class="n">Min reading (${U.t})</th><th class="n">Previous (${U.t})</th><th class="n">Years</th><th class="n">CR (${U.rate})</th><th class="n">RL (yr)</th><th class="n">Max fill (${U.big})</th><th class="n">Hydrotest (${U.big})</th><th>Status</th></tr></thead><tbody>
      ${courses.map((c) => `<tr data-k="course-${c.course}"><td>${c.course}</td><td class="n">${t(c.tNom)}</td><td class="n">${t(c.tMin)}${c.tMinSet ? ' <small>(entered)</small>' : ''}</td><td class="n" data-c="act">${t(c.act)}</td><td class="n">${c.prev != null ? t(c.prev) : '<small>nominal</small>'}</td><td class="n">${yrsCell(c)}</td><td class="n" data-c="cr">${fmtRate(c.cr, job, false)}</td><td class="n" data-c="rl"><b>${rl(c)}</b></td><td class="n">${c.fillProd == null ? '—' : fmt(c.fillProd, 'big', job, false)}</td><td class="n">${c.fillHydro == null ? '—' : fmt(c.fillHydro, 'big', job, false)}</td><td>${stTxt(c.status)}</td></tr>`).join('')}
      </tbody></table><p class="sm-n">Course 1 is the bottom course. ${courses.some((c) => c.actSrc === 'Shell UT readings') ? 'Minimum readings not typed for a course are the lowest reading on its Shell UT grid. ' : ''}Each minimum reading is compared with the t-min at the bottom of its course.</p>` : '';
    const otherT = R.lines.length ? `${N.sub('Other components — t-min entered')}${N.table('Other components: corrosion rate and remaining life')}<table class="grid small wrap tm-r"><thead><tr><th>Component</th><th>Location</th><th class="n">Nominal (${U.t})</th><th class="n">Previous (${U.t})</th><th class="n">Min reading (${U.t})</th><th class="n">t-min (${U.t})</th><th class="n">Years</th><th class="n">CR (${U.rate})</th><th class="n">RL (yr)</th><th>Status</th></tr></thead><tbody>
      ${R.lines.map((x, i) => `<tr data-k="line-${i + 1}"><td>${h(x.comp || '—')}</td><td>${h(x.loc || '—')}</td><td class="n">${t(x.tNom)}</td><td class="n">${x.prev != null ? t(x.prev) : '<small>nominal</small>'}</td><td class="n" data-c="act">${t(x.act)}</td><td class="n">${t(x.tMin)}</td><td class="n">${yrsCell(x)}</td><td class="n" data-c="cr">${fmtRate(x.cr, job, false)}</td><td class="n" data-c="rl"><b>${rl(x)}</b></td><td>${stTxt(x.status)}</td></tr>`).join('')}
      </tbody></table><p class="sm-n">The t-min of each component is as entered; its source is given in the notes.</p>` : '';
    const Iv = R.intervals, ivRow = (l, x, k) => `<tr data-k="${k}"><td>${l}</td><td class="n" data-c="v">${x.years == null ? '—' : yr(x.years)}</td><td>${h(x.date || '—')}</td><td>${h(x.src)}</td></tr>`;
    const ivT = courses.length ? `${N.sub('Inspection intervals')}${N.table('API 653 shell intervals from the course with the shortest remaining life')}<table class="grid small wrap"><thead><tr><th>Interval</th><th class="n">Years</th><th>Due</th><th>Basis</th></tr></thead><tbody>
      ${ivRow('UT thickness', Iv.ut, 'iv-ut')}${ivRow('External (in service)', Iv.ext, 'iv-ext')}</tbody></table>
      ${R.fillProd ? `<p class="sm-n">Maximum product fill height supported by the minimum readings: <b>${big(R.fillProd.v)}</b> (course ${R.fillProd.course})${R.B.fill > 0 && R.fillProd.v < R.B.fill - 1 ? ` — <b class="sm-bad">below the ${big(R.B.fill)} fill height used</b>` : ''}; hydrostatic test height <b>${big(R.fillHydro?.v)}</b> (course ${R.fillHydro?.course ?? '—'}).</p>` : ''}` : '';
    const floorT = FC.on ? floorResults() : '';
    const notes = String(job.tmin?.notes || '').trim();
    const sign = `${N.sub('Notes and sign-off')}${notes ? notes.split(/\n{2,}/).map((p) => `<p>${h(p).replace(/\n/g, '<br>')}</p>`).join('') : '<p class="sm-n">No notes.</p>'}
      <table class="sm-head tm-sign"><tbody>${c4([['Prepared by', h(insp)], ['Signature and date', '']])}${c4([['Checked by', h(job.status?.reviewer || '')], ['Signature and date', '']])}</tbody></table>`;
    return `<section>${head}${R.warnings.length ? `<ul class="tm-warn">${R.warnings.map((w) => `<li>${h(w)}</li>`).join('')}</ul>` : ''}${shellT}${otherT}${ivT}${floorT}${sign}</section>`;
  };

  /* ---- 2 Calculation (five parts) ---- */
  const calcCh = () => {
    if (!courses.length && !R.lines.length) return FC.on ? floorCalcHTML() : '';
    const B = R.B, Dft = B.D / 304.8, Dm = B.D / 1000;
    const inputs = [
      ['Tank diameter D', big(B.D), 'S', 'Entered'], ['Product specific gravity G', B.G ?? '—', 'S', 'Entered'],
      ['Maximum fill height', big(B.fill), 'S', job.tank?.fillH > 0 ? 'Entered' : 'Shell height (sum of the course heights)'],
      ['Years in service', R.svc.years == null ? '—' : yr(R.svc.years), R.svc.src === 'entered' ? 'S' : 'C', h(R.svc.src)],
      ...R.courses.flatMap((c) => [
        [`Course ${c.course}: height, nominal t`, `${big(c.h)}, ${t(c.tNom)} ${U.t}`, 'S', 'Entered'],
        [`Course ${c.course}: material, S (product) / St (hydrotest), E`, c.d ? `${h(c.d.matl)}, ${metric ? `${r3(c.d.SdMPa, 1)} / ${r3(c.d.StMPa, 1)} MPa` : `${Math.round(c.d.Sd)} / ${Math.round(c.d.St)} psi`}, E ${c.d.Ej}` : '—', 'T', c.d ? h(`${c.d.sSrc}; ${jointLabel(c.d.jKey)}`) : ''],
        ...(c.act != null ? [[`Course ${c.course}: minimum reading`, `${t(c.act)} ${U.t}`, 'M', h(c.actSrc)]] : []),
        ...(c.prev != null ? [[`Course ${c.course}: previous reading`, `${t(c.prev)} ${U.t} (${yrsCell(c)} yr before)`, 'M', 'Entered']] : [])
      ]),
      ...R.lines.map((x, i) => [`${h(x.label)} (line ${i + 1})`, `nominal ${t(x.tNom)}, ${x.prev != null ? `previous ${t(x.prev)}, ` : ''}reading ${t(x.act)}, t-min ${t(x.tMin)} ${U.t}`, 'M', 't-min entered']),
    ];
    const assumptions = [
      'The minimum reading of each course may be anywhere in the course, so it is compared with the t-min at the bottom of the course (the largest in the course).',
      'With no previous reading the corrosion is the nominal thickness less the minimum reading, over the years in service (a long-term rate).',
      'A reading thicker than the nominal or previous thickness gives a corrosion rate of 0.',
      'A reading below t-min is to be evaluated as a corroded area per API 653 §4.3.2 (averaging lengths, t1 and t2); this sheet does not make that evaluation.',
    ];
    const refs = ['API 653 §4.3.3.1 a) (t-min)', '§4.3.3.1 (maximum fill height)', '§4.3.3.2 (hydrostatic test height)', '§4.3.2 and §4.3.2.1 (corroded areas, 60 % of t-min)', 'Table 4.1 (allowable stress)', 'Tables 4.2 / 4.3 (joint efficiency)', '§6.3.2.1 (external interval)', '§6.3.3.2 (UT thickness interval)'];
    const working = () => R.courses.map((c) => {
      const d = c.d, Hc = Math.max(0, B.fill - c.z0), out = [`<p class="calc-sub"><b>Course ${c.course}</b></p>`];
      if (c.tMinSet) out.push(step('t-min', 'entered', '', `${t(c.tMinSet)} ${U.t}`, `tmin-${c.course}`));
      else if (c.tMinCalc != null && d) {
        out.push(metric
          ? step('t-min', '4.9 D (H − 0.3) G / (S E), ≥ 2.5 mm', `4.9 × ${r3(Dm)} × (${r3(Hc / 1000)} − 0.3) × ${B.G} / (${r3(d.SdMPa, 1)} × ${d.Ej})`, `${t(c.tMinCalc)} ${U.t}`, `tmin-${c.course}`)
          : step('t-min', '2.6 (H − 1) D G / (S E), ≥ 0.100 in', `2.6 × (${r3(Hc / 304.8)} − 1) × ${r3(Dft)} × ${B.G} / (${Math.round(d.Sd)} × ${d.Ej})`, `${t(c.tMinCalc)} ${U.t}`, `tmin-${c.course}`));
      } else out.push('<p class="note">t-min not calculated: the diameter, specific gravity or fill height is missing.</p>');
      if (c.cr != null) out.push(step('CR', '(T-prev − T-act) / years', `(${tw(c.base)} − ${tw(c.act)}) / ${yr(c.years)}`, `${fmtRate(c.cr, job)}`, `cr-${c.course}`));
      else if (c.act != null) out.push(`<p class="note">CR not calculated: enter ${h(c.need.filter((n) => n !== 't-min').join(', ') || 'the missing values')}.</p>`);
      if (c.rl != null) out.push(step('RL', '(T-act − t-min) / CR', c.cr > 0 && c.rca > 0 ? `(${tw(c.act)} − ${tw(c.tMin)}) / ${fmtRate(c.cr, job, false)}` : c.rca <= 0 ? 'T-act at or below t-min' : 'no loss', `${rlText(c.rl, c.cr)} yr`, `rl-${c.course}`));
      if (c.fillProd != null && d) {
        out.push(metric
          ? step('Max fill', 'S E t / (4.9 D G) + 0.3 + course bottom', `${r3(d.SdMPa, 1)} × ${d.Ej} × ${tw(c.act)} / (4.9 × ${r3(Dm)} × ${B.G}) + 0.3 + ${r3(c.z0 / 1000)}`, big(c.fillProd), `fill-${c.course}`)
          : step('Max fill', 'S E t / (2.6 D G) + 1 + course bottom', `${Math.round(d.Sd)} × ${d.Ej} × ${tw(c.act)} / (2.6 × ${r3(Dft)} × ${B.G}) + 1 + ${r3(c.z0 / 304.8)}`, big(c.fillProd), `fill-${c.course}`));
      }
      if (c.fillHydro != null && d) {
        out.push(metric
          ? step('Hydrotest', 'St E t / (4.9 D) + 0.3 + course bottom', `${r3(d.StMPa, 1)} × ${d.Ej} × ${tw(c.act)} / (4.9 × ${r3(Dm)}) + 0.3 + ${r3(c.z0 / 1000)}`, big(c.fillHydro), `hydro-${c.course}`)
          : step('Hydrotest', 'St E t / (2.6 D) + 1 + course bottom', `${Math.round(d.St)} × ${d.Ej} × ${tw(c.act)} / (2.6 × ${r3(Dft)}) + 1 + ${r3(c.z0 / 304.8)}`, big(c.fillHydro), `hydro-${c.course}`));
      }
      return out.join('');
    }).join('') + R.lines.map((x, i) => (x.cr == null ? '' : `<p class="calc-sub"><b>${h(x.label)}</b></p>${step('CR', '(T-prev − T-act) / years', `(${tw(x.base)} − ${tw(x.act)}) / ${yr(x.years)}`, fmtRate(x.cr, job), `lcr-${i + 1}`)}${x.rl != null ? step('RL', '(T-act − t-min) / CR', x.cr > 0 && x.rca > 0 ? `(${tw(x.act)} − ${tw(x.tMin)}) / ${fmtRate(x.cr, job, false)}` : x.rca <= 0 ? 'T-act at or below t-min' : 'no loss', `${rlText(x.rl, x.cr)} yr`, `lrl-${i + 1}`) : ''}`)).join('')
      + (R.gov ? `<p class="calc-sub"><b>Intervals</b> (course ${R.gov.course}, RCA = T-act − t-min = ${tw(R.gov.rca)} ${U.t})</p>${step('UT thickness', R.gov.cr ? 'lesser of 15 years and RCA / 2N' : 'rate not known', R.gov.cr ? `RCA / (2 × ${fmtRate(R.gov.cr, job, false)})` : '', `${yr(R.intervals.ut.years)} yr`, 'iv-ut')}${step('External', R.gov.cr ? 'lesser of 5 years and RCA / 4N' : 'rate not known', R.gov.cr ? `RCA / (4 × ${fmtRate(R.gov.cr, job, false)})` : '', `${yr(R.intervals.ext.years)} yr`, 'iv-ext')}` : '');
    const results = [
      ...R.courses.filter((c) => c.act != null).map((c) => [`Shell course ${c.course}`, `${t(c.act)} ${U.t}; RL ${rl(c)} yr`, c.tMin != null ? `t-min ${t(c.tMin)} ${U.t}` : '—', stTxt(c.status), `res-${c.course}`]),
      ...R.lines.filter((x) => x.act != null).map((x, i) => [h(x.label), `${t(x.act)} ${U.t}; RL ${rl(x)} yr`, x.tMin != null ? `t-min ${t(x.tMin)} ${U.t}` : '—', stTxt(x.status), `lres-${i + 1}`]),
    ];
    return `<section>${block(N, { name: 't-min and remaining life', inputs, assumptions, refs, working, results, assess: undefined })}</section>${FC.on ? floorCalcHTML() : ''}`;
  };

  /* ---- floor: the §4.4.5 working, scenario by scenario ---- */
  const floorCalcHTML = () => {
    const A = FC.areas, years = FC.svc.years;
    const inputs = [['Bottom nominal t', `${t(A.bottom.nom)} ${U.t}`, 'S', 'Entered'], ...(A.annular ? [['Annular nominal t', `${t(A.annular.nom)} ${U.t}`, 'S', 'Entered']] : []),
      ['Years in service (rate basis)', years == null ? '—' : yr(years), FC.svc.src === 'entered' ? 'S' : 'C', h(FC.svc.src)], ['Target interval Oᵣ', `${FC.scenarios[0]?.Or ?? '—'} yr`, 'S', 'Entered'],
      ...Object.values(A).map((a) => [`${a.label} limit`, `${t(a.limit)} ${U.t}`, a.src === 'entered' ? 'S' : 'T', h(a.src)]),
      ['MFL threshold', job.tmin.floor.mfl ? `${job.calc?.mflThresholdPct ?? 20} % of nominal` : 'not scanned', 'S', '§4.4.5.1 Note 1'],
      ...FC.locs.map((l) => [`Location ${h(l.label || '?')} (${h(A[l.area]?.label || l.area)}, ${l.side.toUpperCase()})`, `${t(l.rem)} ${U.t}`, 'M', 'UT / VT prove-up'])];
    const assumptions = ['Locations are as typed; the floor elsewhere is at its nominal thickness.', 'Repairs are welded patches (§4.4.5.5): a repaired location leaves RT. Soil-side corrosion under a patch keeps its rate in UPᵣ unless CP or the cause removed is ticked.', 'A lining sets StPᵣ = 0 and is assumed to last at least Oᵣ.', 'A critical-zone location also counts in the RT of its plate area.'];
    const refs = ['API 653 §4.4.5 and §4.4.5.1 Note 1', '§4.4.5.4 (critical zone)', '§4.4.5.5 (welded repairs)', '§4.4.6 / Table 4.5 (annular plates)', 'Table 4.4 (bottom minimum)', '§6.4.2.2.1 (maximum interval)'];
    const working = () => FC.scenarios.map((r, i) => {
      const o = [`<p class="calc-sub"><b>${h(r.name || `Scenario ${i + 1}`)}</b> — ${h(ruleTxt(r))}</p>`];
      if (r.noBasis) { o.push('<p class="note">Not evaluated: no years in service for the rates.</p>'); return o.join(''); }
      r.rounds.forEach((x, k) => o.push(step(`Repair round ${k + 1}`, 'worst location below its limit at Oᵣ', `${h(x.label || '?')}: ${t(x.rem)} − ${r.Or} × ${rate(x.K)} = ${t(x.projected)} < ${t(x.limit)}`, 'repair', `fsc-${i + 1}-r${k + 1}`)));
      if (r.pruned.length) o.push(`<p class="note">Not needed once the others are repaired, so dropped: ${h(r.pruned.map((id) => FC.locs.find((l) => l.id === id)?.label || '?').join(', '))}.</p>`);
      const st = r.stFrom && typeof r.stFrom === 'object', up = r.upFrom && typeof r.upFrom === 'object';
      o.push(step('StPᵣ', r.lining ? 'lining: 0' : 'largest product-side loss / years (unrepaired)', st ? `${t(r.stFrom.loss)} / ${yr(years)} (${h(r.stFrom.label || '?')})` : '', `${rate(r.StPr)} ${U.rate}`, `fsc-${i + 1}-st`));
      o.push(step('UPᵣ', r.cp ? 'CP / cause removed: 0' : 'largest soil-side loss / years, not less than the MFL threshold rate', up ? `${t(r.upFrom.loss)} / ${yr(years)} (${h(r.upFrom.label || '?')})` : r.upFrom === 'threshold' ? `nominal × ${job.calc?.mflThresholdPct ?? 20} % / ${yr(years)}` : '', `${rate(r.UPr)} ${U.rate}`, `fsc-${i + 1}-up`));
      for (const a of r.areas) {
        o.push(step(`${a.label}: MRT`, 'RT − Oᵣ × (StPᵣ + UPᵣ)', `${t(a.RT)} − ${r.Or} × ${rate(r.K)}${a.from ? ` (RT at ${h(a.from.label || '?')})` : ' (RT = nominal)'}`, `${t(a.MRT)} ${U.t} vs ${t(a.limit)}`, `fsc-${i + 1}-${a.k}`));
        o.push(step(`${a.label}: largest Oᵣ`, '(RT − limit) / (StPᵣ + UPᵣ)', r.K > 0 ? `(${t(a.RT)} − ${t(a.limit)}) / ${rate(r.K)}` : 'no corrosion rate', a.OrMax === Infinity ? 'no limit' : `${yr(a.OrMax)} yr`, `fsc-${i + 1}-${a.k}-or`));
      }
      return o.join('');
    }).join('');
    const results = FC.scenarios.map((r, i) => [h(r.name || `Scenario ${i + 1}`), `${lifeTxt(r)} yr; next internal ${r.interval == null ? '—' : yr(r.interval) + ' yr'}`, `Oᵣ ${r.Or} yr`, r.noBasis ? 'Not evaluated' : r.ok ? '<span class="sm-ok">OK</span>' : '<b class="sm-bad">Below limit</b>', `fres-${i + 1}`]);
    return `<section>${N.sub('Floor — API 653 §4.4.5')}${block(N, { name: 'Floor', inputs, assumptions, refs, working, results, assess: undefined })}</section>`;
  };

  const base = layoutOf(opts);
  const LY = { ...base, front: base.front.map((f) => ({ ...f, on: false })), chapters: [{ id: 'results', title: 'Results', on: true }, { id: 'calc', title: 'Calculation', on: true }], appendices: opts.tankRecOther === true ? [{ id: 'tankrec', title: 'Tank data record', on: true }] : [] }; // T4: off by default in quick reports
  return assembleReport({ job, company, opts, layout: LY, N, chapterBody: { results: resultsCh, calc: calcCh }, appendixBody: { tankrec: () => `<section>${tankRecordApp({ job, N, calc: null })}</section>` }, extraCSS: SMALL_CSS + TMIN_CSS + TANKREC_CSS, cls: 'rp-small rp-tmin', tocLists: false,
    cover: { title: TMIN_TITLE, sub: 'API 653 §4.3.3 and §6.3' },
    footer: `<footer class="rp-foot">${job.rev ? `${h(I.tankId || '')} Rev ${job.rev} (${h(new Date(job.savedAt).toLocaleDateString())}). ` : ''}${h(company.footer || '')} t-min and remaining life calculation (quick job). API 653 §4.3.3 shell t-min, §6.3 intervals; corrections ${h(CORRECTIONS)}.</footer>` });
}

const TMIN_CSS = `
.rp2.rp-tmin .rp-chap:first-of-type{break-before:auto}
.rp2 table.tm-r td,.rp2 table.tm-r th{white-space:nowrap}
.rp2 .tm-warn{font-size:10px;color:#a16207;margin:4px 0 8px 16px}
.rp2 table.tm-sign{margin-top:10px}.rp2 table.tm-sign td{height:22px}
.rp2 .calc-sub{margin:8px 0 2px;font-size:10px}`;
