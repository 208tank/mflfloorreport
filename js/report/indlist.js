// v3.52: one indication list for the floor drawing sheet of every report (full, small tank, Floor map DWG).
//  - Up to SHEET_MAX indications are listed in the drawing sheet's side panel, unless the report option
//    "Separate indication table" (opts.indSep) moves the list off the sheet.
//  - The separate table prints straight after the drawing sheet: No., plate, X, Y, angle from 0°, MFL %, side,
//    UT, VT pit, T-act and its basis, repair. Option "indRows": 'all' (default) or 'key' (proven up, governing,
//    repaired or below MRT); with 'key' the complete list is printed elsewhere (the register appendix).
//  - When the report includes the API 653 evaluation, the locations the calculation used are marked: the one that
//    sets RT in each area, the ones that set StPᵣ and UPᵣ; repaired rows are shaded and rows left below MRT flagged.
//    Every marker is read from calc.js api653 (its result and its non-enumerable trace), never worked out here.
import { tankAngle } from '../geometry.js';
import { fmt } from '../units.js';
import { esc as h } from '../util.js';

export const SHEET_MAX = 22;
const AREA_TAG = { bottom: 'RT', annular: 'RT-A', critical: 'RT-CZ' };
export const MARK_TEXT = { RT: 'sets RT for the bottom plates', 'RT-A': 'sets RT for the annular plates', 'RT-CZ': 'sets RT for the critical zone', StPr: 'sets the product side rate StPᵣ', UPr: 'sets the soil side rate UPᵣ' };
const MARK_SHORT = { RT: 'RT', 'RT-A': 'RT-A', 'RT-CZ': 'RT-CZ', StPr: 'StPᵣ', UPr: 'UPᵣ' };
const SIDE = (i) => ({ ps: 'TS', ss: 'BS', both: 'TS + BS' })[i.result] || (i.result === 'nri' ? 'NRI' : i.result === 'pending' || !i.result ? 'Pending' : 'Other');
const near = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-9;

/** Which indications the API 653 calculation used to set RT and the rates: { byId: Map(id → [tags]), notes: [text] }.
 *  `notes` say where a value came from when it isn't an indication (a floor UT reading, the plate nominal, the MFL
 *  threshold, an entered rate). */
export function governing(calc) {
  const byId = new Map(), notes = [];
  if (!calc) return { byId, notes };
  const add = (id, tag) => { if (!byId.has(id)) byId.set(id, []); if (!byId.get(id).includes(tag)) byId.get(id).push(tag); };
  const tr = calc.trace?.regions || {};
  for (const r of calc.regions || []) {
    const g = tr[r.name] || {}, tag = AREA_TAG[r.name];
    if (r.RT == null) continue;
    let src = null;
    if (g.utFrom && near(r.RTut, r.RT)) src = { ...g.utFrom, ut: true };
    else if (g.ipFrom && near(r.RTip, r.RT)) src = g.ipFrom;
    else if (g.bcFrom && near(r.RTbc, r.RT)) src = g.bcFrom;
    if (src && !src.ut) add(src.id, tag);
    else if (src) notes.push(`${r.label}: RT is set by floor UT reading ${src.no}.`);
    else notes.push(`${r.label}: RT is the plate thickness (no corrosion location in this area governs).`);
  }
  const rate = (s, tag, name) => {
    if (s && typeof s === 'object' && !s.ut) add(s.id, tag);
    else if (s && typeof s === 'object') notes.push(`${name} is set by floor UT reading ${s.no}.`);
    else if (s === 'threshold') notes.push(`${name} is set by the MFL threshold (§4.4.5.1 Note 1), not by an indication.`);
    else if (s === 'override') notes.push(`${name} is an entered value.`);
  };
  rate(calc.stSrc, 'StPr', 'StPᵣ');
  rate(calc.upSrc, 'UPr', 'UPᵣ');
  return { byId, notes };
}

/** The rows a table lists: every indication, or ('key') those proven up, used by the calculation, repaired or below MRT. */
export function keyRows(inds, calc, gov) {
  const per = calc?.per;
  return inds.filter((i) => {
    const a = per?.get(i.id) || {};
    return ['ps', 'ss', 'both'].includes(i.result) || gov.byId.has(i.id) || a.repair || a.status === 'below MRT';
  });
}

const markHTML = (tags) => (tags?.length ? `<span class="gov-m">${tags.map((k) => MARK_SHORT[k]).join(' · ')}</span>` : '');
const sortNo = (a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true });

/** The compact list for the drawing sheet's side panel (No., X, Y, TS/BS, T-act), with the markers. */
export function sideListHTML({ job, calc, inds, mrt }) {
  const per = calc?.per, gov = mrt ? governing(calc) : { byId: new Map() };
  const t = (v) => (v == null ? '—' : fmt(v, 't', job, false));
  const rows = inds.slice().sort(sortNo).map((i) => {
    const a = per?.get(i.id) || {}, g = gov.byId.get(i.id);
    const cls = [g ? 'gov' : '', mrt && a.repair ? 'is-rep' : '', mrt && a.status === 'below MRT' ? 'is-bad' : ''].filter(Boolean).join(' ');
    return `<tr${cls ? ` class="${cls}"` : ''}><td>${h(i.no)}${g ? ' ◆' : ''}</td><td>${fmt(i.x, 'small', job, false)}</td><td>${fmt(i.y, 'small', job, false)}</td><td>${SIDE(i)}</td><td>${t(a.rem)}</td></tr>`;
  }).join('');
  return `<table class="dwg-kv sm-ind"><tr><th>No.</th><th>X</th><th>Y</th><th>TS/BS</th><th>T-act</th></tr>${rows}</table>`;
}

/** Does the list go in the side panel? (Up to SHEET_MAX indications, unless the separate table is chosen.) */
export const listOnSheet = (inds, opts = {}) => inds.length > 0 && inds.length <= SHEET_MAX && !opts.indSep;

/** The separate indication table. rows 'all' | 'key'; remMark(a) adds a value mark (full report); patchOf(id) → patch. */
export function indTableHTML({ job, calc, inds, N, mrt, rows = 'all', title = 'MFL indications — locations and prove-up', remMark = () => '', patchOf = () => null, U, head = '' }) {
  const per = calc?.per, gov = mrt ? governing(calc) : { byId: new Map(), notes: [] };
  const list = (rows === 'key' ? keyRows(inds, calc, gov) : inds).slice().sort(sortNo);
  const t = (v) => (v == null ? '—' : fmt(v, 't', job, false));
  const basis = (a) => (a.src === 'UT' ? 'UT' : a.src === 'VT pit depth' ? 'VT' : a.src === 'MFL estimate' ? 'MFL est.' : a.rem == null ? '—' : 'Nominal');
  const body = list.map((i) => {
    const a = per?.get(i.id) || {}, g = gov.byId.get(i.id), fl = a.floor;
    const cls = [g ? 'gov' : '', mrt && a.repair ? 'is-rep' : '', mrt && a.status === 'below MRT' ? 'is-bad' : ''].filter(Boolean).join(' ');
    const pp = mrt && a.repair ? patchOf(i.id) : null;
    const rep = !mrt ? '' : a.repair ? (pp ? `<b>${h(pp.id)}</b>` : 'Yes') : a.status === 'below MRT' ? '<b>Below MRT</b>' : '';
    return `<tr data-k="ind-${h(i.no)}"${cls ? ` class="${cls}"` : ''}><td>${h(i.no)}</td><td>${h(a.plate?.label ?? i.plate ?? '?')}</td><td class="n">${fmt(i.x, 'small', job, false)}</td><td class="n">${fmt(i.y, 'small', job, false)}</td>` +
      `<td class="n">${fl ? tankAngle(job, fl.x, fl.y).toFixed(0) + '°' : '—'}</td><td class="n">${i.mflPct ?? '—'}</td><td>${SIDE(i)}${a.critical ? ' CZ' : ''}</td><td class="n">${t(i.utMin)}</td><td class="n">${t(i.vtDepth)}</td>` +
      `<td class="n" data-c="rem">${t(a.rem)}${remMark(a)}</td><td>${basis(a)}</td>${mrt ? `<td>${rep}</td><td>${markHTML(g)}</td>` : ''}</tr>`;
  }).join('');
  const used = mrt ? [...new Set([...gov.byId.values()].flat())] : [];
  const key = mrt ? `<p class="note">${used.length ? `<b>Used in the MRT calculation</b> (bold rows): ${used.map((k) => `<b>${MARK_SHORT[k]}</b> ${MARK_TEXT[k]}`).join('; ')}. ` : ''}Shaded rows are repaired in the calculation; <b>Below MRT</b> marks a location left in service below its limit at the next inspection.${gov.notes.length ? ' ' + gov.notes.join(' ') : ''}</p>` : '';
  const more = rows === 'key' && list.length < inds.length ? `<p class="note">${list.length} of ${inds.length} indications: those proven up as corrosion, used in the calculation, repaired or below MRT. The complete list is in the indication register.</p>` : '';
  const u = U?.t || '';
  return `<section class="ind-sep">${head}${N.table(title)}<table class="grid small ind-tbl"><thead><tr><th>No.</th><th>Plate</th><th class="n">X</th><th class="n">Y</th><th class="n">Angle</th><th class="n">MFL %</th><th>Side</th><th class="n">UT min</th><th class="n">VT pit</th><th class="n">T-act</th><th>Basis</th>${mrt ? '<th>Repair</th><th>Used in MRT</th>' : ''}</tr></thead><tbody>${body}</tbody></table>` +
    `<p class="note">X / Y${u ? ` in ${u}` : ''} from each plate's datum corner; angle clockwise from 0°. Side: TS top side (product side), BS bottom side (soil side), CZ critical zone. T-act: remaining thickness used, from the basis shown.</p>${key}${more}</section>`;
}

/** Markers for the drawing: the indication ids the calculation used (heavier outline on the map). */
export const governingIds = (calc) => [...governing(calc).byId.keys()];

/** Note for the sheet's side panel. */
export function sheetNote(inds, opts, mrt) {
  if (!inds.length) return [];
  if (listOnSheet(inds, opts)) return mrt ? ['◆ marks an indication used in the MRT calculation (it sets RT or a corrosion rate); see the indication table.'] : [];
  return [`The ${inds.length} indications are listed in the table after this drawing.`];
}

export const IND_CSS = `
.report .ind-tbl tr.gov td{font-weight:700}
.report .ind-tbl tr.is-rep td{background:#eef1f4}
.report .ind-tbl tr.is-bad td{background:#fdecea}
.report .ind-tbl .gov-m{font-size:.92em;color:#1d3a5f;white-space:nowrap}
.report .sm-ind tr.gov td{font-weight:700}
.report .sm-ind tr.is-rep td{background:#eef1f4}
`;
