// Tank data (stage T1): where each field of the tank data catalogue (js/tankfields.js, generated from the
// "API 653 Tank Data Requirements" workbook) is kept, when a conditional field applies, and how complete a tank
// record is. No browser APIs: the tests run it in Node.
//
//  - Design data, service data and history belong to the TANK (the registry record, copied into each job).
//    Field-measured data and report records belong to the JOB.
//  - A field the app already holds keeps its place (diameter, courses, nozzles, roof, …) so no calculation
//    changes; every other tank field is kept in tank.dd[key], per course in course.dd[key], per nozzle in
//    nozzle.dd[key], and history in dated lists tank.hist[list].
//  - tank.ddm[id] holds the status of a field: { st: '' | 'nav' (not available) | 'na' (not applicable),
//    why, src (where the value came from), applies (answer to an "if fitted / if evaluated" condition) }.
// Clause numbers only: no standards text.
import { TANK_FIELDS, FIELD_CATEGORIES } from './tankfields.js';
import { isRiveted } from './tables.js';
import { QUANTITY, qFmt, qShow, qStore, qUnit } from './quantities.js';
import { courseDesigns } from './design.js';
import { jointOptions } from './tables.js';

const jointLabel = (t, k) => (k ? jointOptions(t.tank?.code, t.tank?.edition).options.find((o) => o[0] === k)?.[1] || k : null);

export { TANK_FIELDS, FIELD_CATEGORIES, QUANTITY, qFmt, qShow, qStore, qUnit };
export const FIELD = new Map(TANK_FIELDS.map((f) => [f.id, f]));
export const TANK_CLASSES = ['Design data', 'Service data', 'History'];
export const isTankField = (f) => TANK_CLASSES.includes(f.cls);

const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const blank = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && !Number.isFinite(v));

/* ------------------------------------------------------------------------------------- homes --- */
// at: a path in the tank record / job; course / nozzle: a key on each course / nozzle; list: a history list;
// calc: worked out by the app (read-only); derived: from the registry's inspections; job: a path in the job.
// kind: how a value is entered and shown (see QUANTITY in js/quantities.js; 'big' / 'small' / 't' are lengths in mm).
export const HOMES = {
  'IDN-01': { at: 'info.tankId' }, 'IDN-02': { at: 'info.owner' }, 'IDN-03': { at: 'info.site' },
  'IDN-04': { at: 'tank.maker' }, 'IDN-05': { at: 'tank.serialNo' }, 'IDN-07': { at: 'tank.yearBuilt' },
  'COD-01': { at: 'tank.code' }, 'COD-02': { at: 'tank.edition' },
  'GEO-01': { at: 'tank.diameter', kind: 'big' }, 'GEO-02': { at: 'tank.height', kind: 'big' }, 'GEO-03': { at: 'tank.fillH', kind: 'big' },
  'GEO-07': { at: 'tank.capacity', kind: 'text' }, 'GEO-09': { calc: 'floorArea', kind: 'area' }, 'GEO-10': { at: 'info.zeroRef', kind: 'text' },
  'SVC-01': { at: 'info.product' }, 'SVC-03': { at: 'tank.sg', kind: 'num' }, 'SVC-07': { at: 'tank.opTemp', kind: 'tempJob' },
  'SHL-01': { calc: 'nCourses', kind: 'int' }, 'SHL-02': { course: 'h', kind: 'big' }, 'SHL-03': { course: 't', key: 'tNom', kind: 't' },
  'SHL-04': { course: 'matl', fallback: 'shell.matl', kind: 'text' }, 'SHL-05': { course: 'Y', calcFallback: 'Y', kind: 'psi' }, 'SHL-06': { course: 'T', calcFallback: 'T', kind: 'psi' },
  'SHL-07': { calc: 'Sd', kind: 'psi' }, 'SHL-08': { calc: 'St', kind: 'psi' }, 'SHL-10': { course: 'E', calcFallback: 'Ej', kind: 'num' },
  'SHL-11': { course: 'joint', fallback: 'shell.joint', calcFallback: 'joint', kind: 'text' }, 'SHL-16': { calc: 'caFuture', kind: 't' },
  'BTM-01': { at: 'tank.tBottom', kind: 't' }, 'BTM-02': { at: 'tank.matFloor' }, 'BTM-04': { calc: 'layoutSet', kind: 'text' },
  'BTM-05': { at: 'tank.bottomType' }, 'BTM-10': { at: 'tank.projW', kind: 'small' }, 'BTM-11': { at: 'layout.annular', kind: 'yn' },
  'BTM-12': { at: 'tank.tAnnular', kind: 't' }, 'BTM-13': { at: 'layout.annW', kind: 'small' },
  'FDN-06': { at: 'tank.rpb', kind: 'yn' }, 'FDN-10': { at: 'tank.dd.cp_present', sync: 'cp' },
  'CTG-01': { at: 'tank.coating' },
  'ROF-01': { at: 'roof.fixed.kind', also: 'roof.type' }, 'ROF-02': { at: 'roof.fixed.tNom', kind: 't' }, 'ROF-03': { at: 'tank.matRoof' }, 'ROF-04': { at: 'roof.fixed.slope', kind: 'text' },
  'FLR-01': { at: 'roof.floating.kind', also: 'roof.type' }, 'FLR-03': { at: 'roof.floating.deckNom', kind: 't' },
  'FLR-08': { at: 'roof.seal.primary.type' }, 'FLR-09': { at: 'roof.seal.secondary.type' }, 'FLR-11': { at: 'roof.floating.rimGap', kind: 'small' },
  'NOZ-01': { nozzle: 'mark', kind: 'text' }, 'NOZ-02': { nozzle: 'size', kind: 'small' }, 'NOZ-03': { nozzle: 'elev', kind: 'small' }, 'NOZ-04': { nozzle: 'tNom', kind: 't' },
  'SET-10': { at: 'settle.E', kind: 'psi' }, 'INS-03': { at: 'tank.lastInternal', kind: 'date' },
  'INS-04': { derived: 'prevReadings' }, 'INS-05': { derived: 'prevRecs' },
  'INS-06': { calc: 'rateShell', kind: 'rate' }, 'INS-07': { calc: 'rateTop', kind: 'rate' }, 'INS-08': { calc: 'rateUnder', kind: 'rate' }, 'INS-13': { at: 'calc.Or', kind: 'yr' }
};

/** History lists (fields recorded per event): each row is { id, date, ...field keys }. */
export const LISTS = {
  products: { label: 'Product history', fields: ['SVC-02'], to: true },
  changes: { label: 'Changes in service', fields: ['SVC-15'] },
  upsets: { label: 'Abnormal operation and temperature excursions', fields: ['SVC-17'] },
  cold: { label: 'Full-level cold exposure', fields: ['BRF-07'] },
  repairs: { label: 'Repairs and alterations', fields: ['RAH-01', 'RAH-02', 'RAH-11'] },
  hydro: { label: 'Hydrostatic tests', fields: ['RAH-04', 'RAH-05', 'RAH-06', 'RAH-07', 'RAH-08', 'RAH-09'] },
  evals: { label: 'Engineering evaluations and certification', fields: ['RAH-10', 'RAH-12'] },
  deferrals: { label: 'Interval deferrals', fields: ['INS-14'] },
  events: { label: 'Inspections after an event', fields: ['INS-16'] }
};
export const LIST_OF = new Map(Object.entries(LISTS).flatMap(([k, l]) => l.fields.map((id) => [id, k])));

/** Where a field is kept: an explicit home, a history list, a per-course / per-nozzle key, or tank.dd. */
export function homeOf(f) {
  if (HOMES[f.id]) return HOMES[f.id];
  if (LIST_OF.has(f.id)) return { list: LIST_OF.get(f.id), key: f.key };
  if (!isTankField(f)) return { job: true };
  if (f.per === 'Course') return { course: f.key, dd: true };
  if (f.per === 'Nozzle') return { nozzle: f.key, dd: true };
  return { at: `tank.dd.${f.key}` };
}

/* ------------------------------------------------------------------------------- value kinds --- */
// Number fields with a single quantity are entered in the job's units; compound ones (several numbers, or a number
// with a note) are entered as text.
const KIND_BY_UNITS = [
  [/^m \[ft\]/, 'big'], [/^mm \[(in\.|ft-in\.)\]/, 'small'], [/^°C \[°F\]/, 'temp'], [/^kPa\(g\) \[in\. H2O\]/, 'pg'], [/^MPa \[psi\]/, 'stress'],
  [/^m³ \[bbl\]/, 'vol'], [/^m³\/h \[bbl\/h\]/, 'flow'], [/^kN \[lb\]/, 'force'], [/^kPa \[psf\]/, 'load'], [/^m² \[ft²\]/, 'area'],
  [/^cm³ \[in\.³\]/, 'modulus'], [/^mm\/yr/, 'rate'], [/^km\/h/, 'speed'], [/^yr$/, 'yr'], [/^(dimensionless|g|0\.35–1\.00)/, 'num'], [/^h;/, 'num'],
  [/^deg/, 'deg'], [/^integer/, 'int']
];
export function kindOf(f) {
  const h = homeOf(f);
  if (h.kind) return h.kind;
  if (f.type === 'Date') return 'date';
  if (f.type === 'Yes/No') return 'yn';
  if (f.type === 'File') return 'file';
  if (f.type === 'List') return LIST_OPTIONS[f.id]?.suggest ? 'text' : 'list'; // a grade typed, with suggestions
  if (f.type === 'Integer') return 'int';
  if (f.type === 'Number' || f.type === 'Number (calc.)') {
    for (const [re, k] of KIND_BY_UNITS) if (re.test(f.units)) return /thickness|corrosion allowance|metal loss/i.test(f.label) && k === 'small' ? 't' : k;
    return 'text'; // compound: several values or a value with a note
  }
  return 'text';
}

/** List fields whose options are not a plain "A / B / C" in the units column. multi: several may be chosen;
 *  suggest: free text with these suggestions (a grade, a description). */
export const LIST_OPTIONS = {
  'COD-03': { options: 'ABCDEFGHIJKLMNOPQRSTUVWX'.split(''), multi: true },
  'LOD-06': { options: ['A', 'B', 'C', 'D', 'E', 'F'] },
  'LOD-07': { options: ['SUG I', 'SUG II', 'SUG III'] },
  'BRF-05': { options: ['I', 'II', 'IIA', 'III', 'IIIA', 'IV', 'IVA', 'V', 'VI', 'VIA', 'Unknown'] },
  'FDN-22': { options: ['Old bottom', 'Liner', 'Nonconductive pad'], multi: true },
  'SHL-04': { suggest: ['Unknown'] }, 'BTM-02': { suggest: ['Unknown'] }, 'BTM-14': { suggest: ['Unknown'] },
  'ROF-03': { suggest: ['Aluminium', 'Unknown'] }, 'WGS-04': { suggest: ['Unknown'] }
};
/** Options for a list field: from LIST_OPTIONS, else the units column ("A / B / C"). */
export function optionsOf(f) {
  if (LIST_OPTIONS[f.id]) return LIST_OPTIONS[f.id].options || LIST_OPTIONS[f.id].suggest;
  const u = f.units.replace(/\(multi-select\)/, '').trim();
  if (!u.includes('/')) return [];
  const parts = u.split(/\s*\/\s*/).map((x) => x.replace(/;.*$/, '').trim()).filter(Boolean);
  return parts.length >= 2 ? parts : [];
}

/* -------------------------------------------------------------------------------- conditions --- */
// Facts about a tank that conditions depend on. Most come from the tank's own data; the rest are asked once
// (tank.facts[key] = true / false).
const yes = (v) => v === true || /^(y|yes|true)$/i.test(String(v ?? ''));
const notNone = (v) => !blank(v) && !/^(none|no|n|n\/a|not fitted)\b/i.test(String(v));
export const FACTS = {
  floating: { label: 'Floating roof', from: (t) => ['efr', 'fixed-ifr'].includes(t.roof?.type) },
  efr: { label: 'External floating roof', from: (t) => t.roof?.type === 'efr' },
  ifr: { label: 'Internal floating roof', from: (t) => t.roof?.type === 'fixed-ifr' },
  fixed: { label: 'Fixed roof', from: (t) => ['fixed', 'fixed-ifr'].includes(t.roof?.type) },
  fixedSteel: { label: 'Fixed steel roof', from: (t) => ['fixed', 'fixed-ifr'].includes(t.roof?.type) && !/alumin/i.test(t.roof?.fixed?.kind || '') },
  alDome: { label: 'Aluminium dome', from: (t) => ['fixed', 'fixed-ifr'].includes(t.roof?.type) && /alumin/i.test(t.roof?.fixed?.kind || '') },
  supported: { label: 'Supported roof', from: (t) => ['fixed', 'fixed-ifr'].includes(t.roof?.type) && /column|rafter/i.test(t.roof?.fixed?.support || '') },
  columns: { label: 'Roof columns', from: (t) => ['fixed', 'fixed-ifr'].includes(t.roof?.type) && /column/i.test(t.roof?.fixed?.support || '') },
  pontoon: { label: 'Pontoon or double-deck floating roof', from: (t) => ['efr', 'fixed-ifr'].includes(t.roof?.type) && /pontoon|double/i.test(t.roof?.floating?.kind || '') },
  annular: { label: 'Annular plate', from: (t) => !!t.layout?.annular },
  riveted: { label: 'Riveted shell', from: (t) => (t.shell?.courses || []).some((c) => isRiveted(c.joint || t.shell?.joint || '')) },
  lined: { label: 'Bottom lining', from: (t) => notNone(t.tank?.coating) && !/unknown/i.test(t.tank?.coating || '') },
  cp: { label: 'Cathodic protection', from: (t) => notNone(t.tank?.dd?.cp_present) || !!t.tank?.cp },
  impressed: { label: 'Impressed-current CP', from: (t) => /impressed/i.test(t.tank?.dd?.cp_present || '') },
  rpb: { label: 'Release prevention barrier', from: (t) => !!t.tank?.rpb },
  leakDet: { label: 'Leak detection', from: (t) => notNone(t.tank?.dd?.leak_det) },
  anchored: { label: 'Anchored', from: (t) => notNone(t.tank?.dd?.anch_present) },
  concrete: { label: 'Concrete foundation', from: (t) => /ringwall|slab|concrete/i.test(t.tank?.dd?.fdn_type || '') },
  insulated: { label: 'Insulated', from: (t) => notNone(t.tank?.dd?.insul) },
  reconstructed: { label: 'Reconstructed', from: (t) => /reconstruct/i.test(t.tank?.dd?.nameplate_type || '') || yes(t.tank?.facts?.reconstructed), ask: true },
  pressure: { label: 'Internal or external design pressure', from: (t) => [t.tank?.dd?.p_int, t.tank?.dd?.p_ext].some((v) => +v > 0) },
  seismic: { label: 'Seismic design applies', ask: true },
  overflow: { label: 'Overflow fitted', ask: true },
  secondBottom: { label: 'Second (double) bottom', from: (t) => /double/i.test(t.tank?.dd?.btm_double || ''), ask: true },
  sump: { label: 'Sump fitted', from: (t) => (t.features || []).some((x) => /sump/i.test(x.type || '')), ask: true },
  stressRelief: { label: 'Nameplate shows stress relief', ask: true },
  pv: { label: 'Pressure-vacuum or emergency vents', from: (t) => /pv|pressure|emergency/i.test(t.tank?.dd?.vent_type || '') },
  heated: { label: 'Heated', from: (t) => notNone(t.tank?.dd?.heater) },
  nonWater: { label: 'Hydrotest liquid other than water', ask: true },
  fire: { label: 'Exposed to fire', ask: true },
  scc: { label: 'Ethanol, caustic or amine ever stored', ask: true }
};
/** A fact's value for a tank record: derived when possible, else the answer given (undefined = not answered). */
export function fact(t, k) {
  const F = FACTS[k], a = t.tank?.facts?.[k];
  if (F.from && F.from(t)) return true;
  if (a === true || a === false) return a;
  return F.from && !F.ask ? false : undefined;
}

// Each condition of the workbook → a rule. fact: depends on a tank fact. ask: answered per field (fitted, evaluated,
// available …), kept in ddm[id].applies. job: depends on the inspection (evaluated with the job, not the tank).
export const CONDITIONS = {
  'All tanks': { always: true }, '': { always: true },
  'If floating roof': { fact: 'floating' }, 'If external floating roof': { fact: 'efr' }, 'If internal floating roof': { fact: 'ifr' },
  'If fixed roof': { fact: 'fixed' }, 'If fixed steel roof': { fact: 'fixedSteel' }, 'If aluminium dome': { fact: 'alDome' },
  'If supported roof': { fact: 'supported' }, 'If columns fitted': { fact: 'columns' }, 'If pontoon or double deck': { fact: 'pontoon' },
  'If fixed or external floating roof': { any: ['fixed', 'efr'] },
  'If annular fitted': { fact: 'annular' }, 'If riveted': { fact: 'riveted' }, 'If lined': { fact: 'lined' }, 'If lined and heated': { all: ['lined', 'heated'] },
  'If CP fitted': { fact: 'cp' }, 'If impressed-current CP': { fact: 'impressed' }, 'If RPB fitted': { fact: 'rpb' }, 'If leak detection fitted': { fact: 'leakDet' },
  'If anchored': { fact: 'anchored' }, 'If concrete foundation': { fact: 'concrete' }, 'If insulated': { fact: 'insulated' },
  'If reconstructed': { fact: 'reconstructed' }, 'If seismic applies': { fact: 'seismic' }, 'If overflow is fitted': { fact: 'overflow' },
  'If second bottom is fitted': { fact: 'secondBottom' }, 'If sump fitted': { fact: 'sump' }, 'If nameplate shows stress relief': { fact: 'stressRelief' },
  'If tank has internal or external pressure': { fact: 'pressure' }, 'If PV or emergency vents fitted': { fact: 'pv' },
  'If test liquid is not water': { fact: 'nonWater' }, 'If exposed to fire': { fact: 'fire' }, 'If ever stored': { fact: 'scc' },
  'If CP with liner, double bottom or bound pad': { all: ['cp'], any: ['rpb', 'secondBottom'] },
  'If SUG II or III, or specified': { fact: 'seismic', ask: true }, 'If anchored and evaluated': { fact: 'anchored', ask: true },
  'If reconstructed or rerated to 650': { fact: 'reconstructed', ask: true }, 'If reconstructed or new foundation': { fact: 'reconstructed', ask: true }
};
/** Conditions not listed above: answered per field (fitted? evaluated? available?) or, for job fields, by the job. */
export function ruleOf(f) {
  if (f.req !== 'Conditional') return { always: true };
  const c = CONDITIONS[f.cond];
  if (c) return c;
  return isTankField(f) ? { ask: true } : { job: true };
}

/**
 * Does the field apply to this tank? true / false, or undefined when it depends on an answer not yet given
 * (a fact to answer, or "fitted / evaluated?" for the field itself).
 */
export function applies(t, f) {
  if (f.req !== 'Conditional') return true;
  const r = ruleOf(f), ans = t.tank?.ddm?.[f.id]?.applies;
  if (r.always) return true;
  if (r.job) return true; // decided with the inspection
  const vals = [];
  if (r.fact) vals.push(fact(t, r.fact));
  if (r.all) vals.push(r.all.every((k) => fact(t, k)) ? true : r.all.some((k) => fact(t, k) === false) ? false : undefined);
  if (r.any) vals.push(r.any.some((k) => fact(t, k)) ? true : r.any.every((k) => fact(t, k) === false) ? false : undefined);
  let v = vals.length ? (vals.includes(false) ? false : vals.includes(undefined) ? undefined : true) : undefined;
  if (r.ask && v !== false) v = ans === true ? true : ans === false ? false : r.fact || r.all || r.any ? v : undefined;
  return v;
}

/* ------------------------------------------------------------------------------- values -------- */
/** The value a tank record holds for a tank field (for per-course / per-nozzle fields, one value per item). */
export function valueOf(t, f, calc = {}) {
  const h = homeOf(f);
  if (h.calc) return calc[h.calc] ?? null;
  if (h.derived) return calc[h.derived] ?? null;
  if (h.list) return (t.tank?.hist?.[h.list] || []).filter((r) => !blank(r[f.key]) || !blank(r.date));
  if (h.course) return (t.shell?.courses || []).map((c) => (h.dd ? c.dd?.[h.course] : c[h.key || h.course]) ?? (h.fallback ? getP(t, h.fallback) || null : null) ?? (h.calcFallback ? calc.courses?.find((x) => x.id === c.id)?.[h.calcFallback] : null) ?? null);
  if (h.nozzle) return (t.nozzles || []).map((n) => (h.dd ? n.dd?.[h.nozzle] : n[h.nozzle]) ?? null);
  if (h.at) return getP(t, h.at) ?? null;
  return null;
}

/**
 * Values the app works out for calc homes. a653: the job's API 653 floor result (S.calc), when there is one.
 * Rates and previous inspections come from inspections, so a registry tank has none ('later').
 */
export function tankCalc(t, a653 = null) {
  const D = +t.tank?.diameter, cd = (() => { try { return courseDesigns(t); } catch { return []; } })();
  return {
    floorArea: D > 0 ? (Math.PI * (D / 1000) ** 2) / 4 : null,
    nCourses: (t.shell?.courses || []).length || null,
    Sd: cd.length ? cd.map((c) => c.Sd) : null, St: cd.length ? cd.map((c) => c.St) : null,
    courses: cd.map((c) => ({ id: c.id, Ej: c.Ej, Y: c.known || c.Y !== 30000 ? c.Y : null, T: c.known || c.T !== 55000 ? c.T : null, joint: jointLabel(t, c.jKey) })),
    layoutSet: D > 0 ? 'Floor layout set (Tank setup / Floor map)' : null,
    rateTop: a653 && !a653.noBasis ? a653.StPr ?? null : null, rateUnder: a653 && !a653.noBasis ? a653.UPr ?? null : null,
    rateShell: null, caFuture: null, prevReadings: null, prevRecs: null
  };
}

/**
 * Status of a tank field for a record: 'hidden' (condition does not apply), 'ask' (a fact or "applies?" to answer),
 * 'na', 'nav' (marked not applicable / not available), 'ok' (has a value; for per-item fields, every item),
 * 'part' (some items), 'missing', 'later' (worked out by the app once there are readings or earlier inspections).
 */
export function statusOf(t, f, calc = {}) {
  const a = applies(t, f);
  if (a === false) return 'hidden';
  const m = t.tank?.ddm?.[f.id] || {};
  if (m.st === 'na' || m.st === 'nav') return m.st;
  const v = valueOf(t, f, calc), h = homeOf(f);
  if ((h.calc || h.derived) && blank(v)) return 'later'; // worked out once there are readings / inspections
  if (h.course || h.nozzle) {
    if (!v.length) return a === undefined ? 'ask' : 'missing';
    const n = v.filter((x) => !blank(x)).length;
    return n === v.length ? 'ok' : n ? 'part' : a === undefined ? 'ask' : 'missing';
  }
  if (h.at && f.type === 'Yes/No' && (v === true || v === false)) return 'ok';
  if (!blank(v)) return 'ok';
  return a === undefined ? 'ask' : 'missing';
}

/** Completeness of a tank record by category and requirement (tank fields only). */
export function completeness(t, calc = {}) {
  const cats = new Map(FIELD_CATEGORIES.map((c) => [c, { cat: c, fields: 0, shown: 0, done: 0, req: 0, reqDone: 0, missing: [], ask: [] }]));
  const total = { fields: 0, shown: 0, done: 0, req: 0, reqDone: 0, missing: [], ask: [] };
  for (const f of TANK_FIELDS) {
    if (!isTankField(f)) continue;
    const s = statusOf(t, f, calc), c = cats.get(f.cat);
    for (const x of [c, total]) {
      x.fields++;
      if (s === 'hidden' || s === 'later') continue;
      x.shown++;
      const done = ['ok', 'na', 'nav'].includes(s);
      if (done) x.done++;
      const required = f.req === 'Required' || (f.req === 'Conditional' && s !== 'ask');
      if (required) { x.req++; if (done) x.reqDone++; else if (s === 'missing' || s === 'part') x.missing.push(f.id); }
      if (s === 'ask') x.ask.push(f.id);
    }
  }
  return { total, cats: [...cats.values()].filter((c) => c.fields) };
}

/* ------------------------------------------------------------------------------- defaults ------ */
export const defaultTankData = () => ({ dd: {}, ddm: {}, hist: {}, facts: {} });
/** Fill in the tank data blocks of a tank (safe to repeat). */
export function migrateTankData(tank) {
  const o = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const hist = {};
  for (const [k, v] of Object.entries(o(tank?.hist))) if (LISTS[k] && Array.isArray(v)) hist[k] = v;
  return { dd: o(tank?.dd), ddm: o(tank?.ddm), hist, facts: o(tank?.facts) };
}

/* ------------------------------------------------------------ job ↔ registry: the record (T3) --- */
/** Catalogue fields that are edited on another page (Tank data shows them read-only with a link there). */
export const EDITED_ELSEWHERE = new Set(['COD-01', 'COD-02', 'BTM-05', 'BTM-11', 'BTM-13', 'CTG-01', 'SVC-07', 'ROF-01', 'ROF-04', 'FLR-01', 'FLR-11', 'FLR-08', 'FLR-09', 'SET-10']);
/** Tank fields whose value belongs to one inspection (product, SG, fill height, operating temperature, last internal). */
export const PER_INSPECTION = new Set(['SVC-01', 'SVC-03', 'GEO-03', 'SVC-07', 'INS-03']);
const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const setP = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); let a = o; for (const k of ks) a = a[k] = a[k] && typeof a[k] === 'object' ? a[k] : {}; a[last] = v; };
/** The record fields the Tank data page edits in place: the ones a job takes from the registry. */
const recordFields = () => TANK_FIELDS.filter((f) => { if (!isTankField(f) || PER_INSPECTION.has(f.id) || EDITED_ELSEWHERE.has(f.id)) return false; const h = homeOf(f); return !h.calc && !h.derived && (h.at || h.list || h.dd); });
const itemDd = (list, id) => list?.find((x) => x.id === id)?.dd;

/**
 * Where a job's tank data record differs from its registry tank: the labels of the fields (and "Tank
 * characteristics" for the facts). Per-course / per-nozzle values are compared for the items both have; a light job
 * (no shell) skips the courses. Per-inspection fields and fields edited on other pages are not part of the record.
 */
export function recordDiff(job, t) {
  if (!job || !t) return [];
  const out = new Set(), lists = new Set(), J = job.tank || {}, T = t.tank || {};
  for (const f of recordFields()) {
    const h = homeOf(f);
    let d = false;
    if (h.at) d = !same(getP(job, h.at), getP(t, h.at));
    else if (h.list) { if (lists.has(h.list)) continue; lists.add(h.list); d = !same(J.hist?.[h.list] || [], T.hist?.[h.list] || []); if (d) out.add(LISTS[h.list].label); continue; }
    else if (h.course) { if (!job.shell) continue; d = (job.shell.courses || []).some((c) => (t.shell?.courses || []).some((x) => x.id === c.id) && !same(c.dd?.[h.course], itemDd(t.shell.courses, c.id)?.[h.course])); }
    else if (h.nozzle) d = (job.nozzles || []).some((n) => (t.nozzles || []).some((x) => x.id === n.id) && !same(n.dd?.[h.nozzle], itemDd(t.nozzles, n.id)?.[h.nozzle]));
    if (!d) d = !same(J.ddm?.[f.id], T.ddm?.[f.id]);
    if (d) out.add(f.label);
  }
  if (!same(J.facts || {}, T.facts || {})) out.add('Tank characteristics');
  return [...out];
}

/** Take the registry tank's record into a job (its per-inspection values and readings are left alone). */
export function takeRecord(job, t) {
  const J = (job.tank = job.tank || {}), T = t.tank || {};
  for (const f of recordFields()) { const h = homeOf(f); if (h.at && !h.at.startsWith('tank.dd.')) setP(job, h.at, clone(getP(t, h.at)) ?? null); }
  J.dd = clone(T.dd || {}); J.hist = clone(T.hist || {}); J.facts = clone(T.facts || {});
  const keep = Object.fromEntries(Object.entries(J.ddm || {}).filter(([id]) => PER_INSPECTION.has(id) || EDITED_ELSEWHERE.has(id)));
  J.ddm = { ...Object.fromEntries(Object.entries(clone(T.ddm || {})).filter(([id]) => !keep[id] && !PER_INSPECTION.has(id) && !EDITED_ELSEWHERE.has(id))), ...keep };
  if (J.dd.cp_present != null && J.dd.cp_present !== '') J.cp = !/^none/i.test(String(J.dd.cp_present));
  for (const c of job.shell?.courses || []) { const d = itemDd(t.shell?.courses, c.id); if (d) c.dd = clone(d); }
  for (const n of job.nozzles || []) { const d = itemDd(t.nozzles, n.id); if (d) n.dd = clone(d); }
  job.tankSync = t.updated || Date.now();
  return job;
}
