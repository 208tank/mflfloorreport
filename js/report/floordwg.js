// Floor map DWG sheet (quick start tool, v3.46.0): a short report in the report frame — a page header instead of a
// cover, 1 Floor inspection (job and tank, the MFL scan in numbers, the indication table, the floor UT survey when there
// is one, notes and sign-off, then the floor drawing sheet with the indication list in its side panel) and — only when the
// inspector ticks "Include the API 653 floor evaluation" (job.calc.dwgMrt) — 2 API 653 floor evaluation (results by area,
// repairs, the §4.4.5 calculation in the five-part layout, then the sign-off). Without the tick nothing in it is an
// evaluation: no repairs are listed, drawn or in the legend. Values come from calc.js api653 (hand-checked in R5).
// Clause numbers only.
import { tankRecordApp, TANKREC_CSS } from './tankrec.js';
import { assembleReport, layoutOf, numbering, sheetHTML } from './frame.js';
import { governingIds, indTableHTML, IND_CSS, listOnSheet, sheetNote, sideListHTML } from './indlist.js';
import { calcFloor } from './calcapp.js';
import { floorParts } from './floor.js';
import { SMALL_CSS } from './small.js';
import { patchList, patchOf } from '../patches.js';
import { hasFloorUT } from '../floorut.js';
import { personName } from '../personnel.js';
import { CORRECTIONS } from '../calc.js';
import { fmt, unitLabel } from '../units.js';
import { esc as h } from '../util.js';

export const FLOOR_DWG_TITLE = 'Floor Inspection — MFL Indications and UT Prove-up';
export const dwgMrt = (job) => job.calc?.dwgMrt === true;
const SIDE = (i) => ({ ps: 'TS', ss: 'BS', both: 'TS + BS' })[i.result] || (i.result === 'nri' ? 'NRI' : i.result === 'pending' || !i.result ? 'Pending' : 'Other');

export function buildFloorDwgReport(job, layout, calc, company, photos, opts = {}, X = {}) {
  const I = job.info || {}, T = job.tank || {}, N = numbering(), mrt = dwgMrt(job);
  const t = (v) => (v == null ? '—' : fmt(v, 't', job, false)), big = (v) => (v == null ? '—' : fmt(v, 'big', job));
  const U = { t: unitLabel('small', job) };
  const c4 = (pairs) => `<tr>${pairs.map(([k, v]) => `<th>${k}</th><td>${v === '' || v == null ? '—' : v}</td>`).join('')}</tr>`;
  const insp = personName(job, 'insp653') || job.status?.inspector || '';
  const inds = (job.indications || []).slice().sort((a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true }));
  const per = calc.per, patches = mrt ? patchList(job, layout, calc) : [];
  const proven = inds.filter((i) => ['ps', 'ss', 'both'].includes(i.result)).length, pending = inds.filter((i) => !i.result || i.result === 'pending').length;
  const plates = layout.plates.length, cov = (k) => layout.plates.filter((p) => (job.plates?.[p.key]?.scan || 'scanned') === k).length;
  const SI = { company, client: I.client, site: I.site, tankId: I.tankId, reportNo: I.reportNo, rev: job.rev ? 'Rev ' + job.rev : 'Draft', revDate: job.savedAt ? new Date(job.savedAt).toISOString().slice(0, 10) : '', status: job.status?.stage === 'complete' ? 'ISSUED' : 'DRAFT', drawnBy: insp, checkedBy: job.status?.reviewer };
  const footText = () => `${job.rev ? `${h(I.tankId || '')} Rev ${job.rev} (${h(new Date(job.savedAt).toLocaleDateString())}). ` : ''}${h(company.footer || '')} Floor map DWG (quick job).${mrt ? ` API 653 §4.4.5 with corrections ${h(CORRECTIONS)}.` : ' No API 653 evaluation included.'}`;
  const base = layoutOf(opts), drawCls = (base.drawOrient === 'portrait' ? 'port' : 'land') + (base.drawPaper === 'tabloid' ? ' lg' : '');

  /* ---- 1 Floor plan ---- */
  const planCh = () => {
    const head = `<table class="sm-head"><tbody>
      <tr class="cap"><th colspan="4">Job and tank</th></tr>
      ${c4([['Client', h(I.client)], ['Inspection date', h(I.inspDate)]])}${c4([['Facility / LSD', h(I.site)], ['Report number', h(I.reportNo)]])}
      ${c4([['Tank', h(I.tankId)], ['API 653 inspector', h(insp)]])}${c4([['Diameter', big(T.diameter)], ['Bottom nominal t', `${t(T.tBottom)} ${U.t}`]])}
      ${c4([['Plates', `${plates}${layout.Ri < layout.R ? ` (annular ring ${t(T.tAnnular)} ${U.t})` : ''}`], ['MFL coverage', `${cov('scanned')} scanned, ${cov('partial')} partial, ${cov('not')} not scanned`]])}
      ${c4([['MFL indications', `${inds.length} — ${proven} proven up as corrosion, ${inds.length - proven - pending} not corrosion / other, ${pending} pending`], ['Evaluation', mrt ? 'API 653 §4.4.5 (section 2)' : 'Not included: indications and prove-up only']])}</tbody></table>`;
    const utPart = hasFloorUT(job) ? floorParts({ job, layout, calc, N, patches }).ut() : '';
    const body = utPart ? N.sub('Floor UT survey') + utPart : ''; // v3.52: the indication table follows the drawing sheet
    const onSheet = listOnSheet(inds, opts);
    const sheet = X.floorMap ? sheetHTML(N, SI, { cls: drawCls, section: 'Floor plan', figure: 'Floor plan — MFL indications and UT prove-up', view: 'Floor plan — viewed from above', scale: 'As shown by the scale bar',
      drawing: X.floorMap(mrt ? { govIds: new Set(governingIds(calc)) } : { showPatches: false, showRepairs: false }), wrap: 'map-wrap',
      data: [['Diameter', big(T.diameter)], ['Bottom nominal t', `${t(T.tBottom)} ${U.t}`], ['Plates', String(plates)], ['MFL indications', String(inds.length)], ...(mrt ? [['Patch plates', String(patches.length)]] : [])],
      blocks: onSheet ? [['Indications', sideListHTML({ job, calc, inds, mrt })]] : [],
      legend: X.legendHTML ? X.legendHTML({ repairs: mrt, gov: mrt }) : '',
      notes: [`X / Y in ${U.t} from each plate's datum corner. TS = top side (product side); BS = bottom side (soil side). T-act = remaining thickness from the prove-up.`, `0° ${h(I.zeroRef || '')}; angles clockwise.`, ...sheetNote(inds, opts, mrt)] }) : '';
    const tbl = inds.length ? indTableHTML({ job, calc, inds, N, mrt, rows: mrt && opts.indRows === 'key' ? 'key' : 'all', patchOf: (id) => patchOf(patches, id), U, head: N.sub('MFL indications') })
      : `<section>${N.sub('MFL indications')}<p class="sm-n">No MFL indications recorded.</p></section>`;
    const tail = mrt ? '' : `<section>${signHTML()}<footer class="rp-foot">${footText()}</footer></section>`;
    return `<section>${head}${body}</section>${sheet}${tbl}${tail}`;
  };


  /* ---- 3 API 653 floor evaluation (only when ticked) ---- */
  const evalCh = () => {
    if (!mrt) return '';
    const st = (r) => (r.notEvaluated ? '<span class="sm-warn">Not evaluated</span>' : r.ok === true ? '<span class="sm-ok">OK</span>' : r.ok === false ? '<b class="sm-bad">Below limit</b>' : '—');
    const areas = `${N.sub('Results by area')}${N.table('API 653 §4.4.5 results by area')}<table class="grid small"><thead><tr><th>Area</th><th class="n">RT (${U.t})</th><th class="n">MRT at Oᵣ (${U.t})</th><th class="n">Limit (${U.t})</th><th class="n">Largest Oᵣ (yr)</th><th>Result</th></tr></thead><tbody>
      ${calc.regions.map((r) => `<tr data-k="area-${r.name}"><td>${h(r.label)}</td><td class="n">${t(r.RT)}</td><td class="n" data-c="mrt">${t(r.MRT)}</td><td class="n">${t(r.limit)}</td><td class="n">${r.OrMax == null ? '—' : r.OrMax === Infinity ? 'no loss' : Math.max(0, Math.round(r.OrMax * 10) / 10)}</td><td>${st(r)}</td></tr>`).join('')}</tbody></table>
      <p class="sm-n">Oᵣ = ${calc.C?.Or ?? job.calc?.Or} years to the next internal inspection. Locations below the limit are repaired until every area meets it (the repairs below).</p>`;
    const rep = patches.length ? `${N.sub('Repairs')}${N.table('Patch plates')}<table class="grid small"><thead><tr><th>Patch</th><th>Indications</th><th class="n">Size (${U.t})</th><th class="n">Thickness (${U.t})</th></tr></thead><tbody>${patches.map((p) => `<tr><td>${h(p.id || p.label || '')}</td><td>${h((p.inds || []).map((x) => x.no ?? x).join(', '))}</td><td class="n">${fmt(p.L, 'small', job, false)} × ${fmt(p.W, 'small', job, false)}</td><td class="n">${t(p.t)}</td></tr>`).join('')}</tbody></table>` : `${N.sub('Repairs')}<p class="sm-n">No repairs needed at Oᵣ = ${calc.C?.Or ?? job.calc?.Or} years.</p>`;
    const reg = opts.indRows === 'key' && inds.length ? indTableHTML({ job, calc, inds, N, mrt, rows: 'all', title: 'Indication register — all MFL indications', patchOf: (id) => patchOf(patches, id), U, head: N.sub('Indication register') }) : '';
    return `<section>${areas}${rep}${N.sub('Calculation — API 653 §4.4.5')}${calcFloor({ job, layout, calc, N })}${signHTML()}</section>${reg}`;
  };

  const signHTML = () => {
    const notes = String(job.summary?.narrative || '').trim();
    return `${N.sub('Notes and sign-off')}${notes ? notes.split(/\n{2,}/).map((p) => `<p>${h(p).replace(/\n/g, '<br>')}</p>`).join('') : '<p class="sm-n">No notes.</p>'}
      <table class="sm-head tm-sign"><tbody>${c4([['Prepared by', h(insp)], ['Signature and date', '']])}${c4([['Checked by', h(job.status?.reviewer || '')], ['Signature and date', '']])}</tbody></table>`;
  };

  const chapters = [{ id: 'plan', title: 'Floor inspection', on: true }, ...(mrt ? [{ id: 'eval', title: 'API 653 floor evaluation', on: true }] : [])];
  const LY = { ...base, front: base.front.map((f) => ({ ...f, on: false })), chapters, appendices: opts.tankRecOther === true ? [{ id: 'tankrec', title: 'Tank data record', on: true }] : [] }; // T4: off by default in quick reports
  return assembleReport({ job, company, opts, layout: LY, N, chapterBody: { plan: planCh, eval: evalCh }, appendixBody: { tankrec: () => `<section>${tankRecordApp({ job, N, calc })}</section>` }, extraCSS: SMALL_CSS + DWG_CSS + IND_CSS + TANKREC_CSS, cls: 'rp-small rp-tmin', tocLists: false,
    cover: { title: FLOOR_DWG_TITLE, sub: mrt ? 'MFL scan, UT / VT prove-up and API 653 §4.4.5 evaluation' : 'MFL scan and UT / VT prove-up' },
footer: mrt ? `<footer class="rp-foot">${footText()}</footer>` : '' });
}

const DWG_CSS = `
.rp2.rp-tmin .rp-chap:first-of-type{break-before:auto}
.rp2 table.tm-sign{margin-top:10px}.rp2 table.tm-sign td{height:22px}`;
