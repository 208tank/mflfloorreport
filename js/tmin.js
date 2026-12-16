// t-min and remaining life (quick start tool, v3.44.0, schema 10). No browser APIs: the tests and the hand check run
// it in Node.
//
//  Shell courses (API 653 §4.3.3.1 a): t-min = 2.6 (H − 1) D G / (S E), not less than 0.100 in; SI form for metric
//    jobs, t-min = 4.9 D (H − 0.3) G / (S E), not less than 2.5 mm (design.js courseDesigns). An entered t-min is used
//    instead. The minimum reading is the one typed for the course, else the lowest reading on the Shell UT grid. Its
//    location in the course is not known, so it is compared with the t-min at the bottom of the course (conservative):
//    below 60 % of t-min fails §4.3.2.1; below t-min is to be evaluated as a corroded area per §4.3.2.
//    Maximum product fill and hydrostatic test heights from the minimum reading (§4.3.3.1, §4.3.3.2; design.js).
//  Any component, t-min typed in: a line with nominal, previous, actual and t-min thickness.
//  Corrosion rate CR = (T-previous − T-actual) / years. With no previous reading T-previous is the nominal thickness
//    and the years are the years in service (entered, else the inspection year less the year built); a previous
//    reading needs the years since it was taken. CR below 0 is 0.
//  Remaining life RL = (T-actual − t-min) / CR; 0 when T-actual is at or below t-min; "30 +" when there is no loss
//    or it is over 30 years (smallcalc rlText).
//  Intervals from the course with the shortest remaining life: UT thickness §6.3.3.2 and external §6.3.2.1
//    (smallcalc shellIntervals653).
// Clause numbers only: no standards text is reproduced.
import { coursesWithElev, courseSummary } from './shell.js';
import { designBasis, fillFromT, defaultJoint } from './design.js';
import { jointE, jointLabel } from './tables.js';
import { shellIntervals653, addYears } from './smallcalc.js';
import { annularLimit, czLimitParts, defaultCalc, minT } from './calc.js';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const pos = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };
let seq = 0;
const lid = () => 'tm' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);

/** Floor (v3.48, schema 11): the bottom evaluated by API 653 §4.4.5 from typed locations, under repair scenarios. */
export const FLOOR_AREAS = [['bottom', 'Bottom plate'], ['annular', 'Annular plate'], ['critical', 'Critical zone']];
export const FLOOR_SIDES = [['ps', 'Product side (top)'], ['ss', 'Soil side (bottom)'], ['gen', 'UT, side not known']];
export const FLOOR_RULES = [['none', 'No repairs'], ['target', 'Repair what fails at Oᵣ'], ['below', 'Repair all below a thickness']];
export const newLoc = (o = {}) => ({ id: lid(), label: '', area: 'bottom', side: 'ss', rem: null, ...o });
export const newScenario = (o = {}) => ({ id: lid(), name: '', rule: 'target', below: null, lining: false, cp: false, ...o });
export const defaultFloor = () => ({ on: false, annular: false, mfl: true, locs: [], sc: [
  // fixed ids, so a job is the same every time it is loaded (revisions and the audit trail compare by id)
  newScenario({ id: 'sc-asfound', name: 'As found', rule: 'none' }), newScenario({ id: 'sc-target', name: 'Repair for the target interval', rule: 'target' }), newScenario({ id: 'sc-lined', name: 'Repair and line the floor', rule: 'target', lining: true })] });

/** job.tmin: years in service (blank: from the year built), per-course readings by course id, other lines, notes, floor. */
export const defaultTmin = () => ({ yrs: null, shell: {}, lines: [], notes: '', floor: defaultFloor() });
export const newLine = (o = {}) => ({ id: lid(), comp: '', loc: '', tNom: null, prev: null, act: null, tMin: null, yrs: null, note: '', ...o });

export function migrateTmin(t) {
  const d = defaultTmin();
  if (!t || typeof t !== 'object' || Array.isArray(t)) return d;
  return {
    ...d, ...t,
    shell: t.shell && typeof t.shell === 'object' && !Array.isArray(t.shell) ? t.shell : {},
    lines: Array.isArray(t.lines) ? t.lines.filter((x) => x && typeof x === 'object') : [],
    notes: typeof t.notes === 'string' ? t.notes : '', floor: migrateFloor(t.floor)
  };
}

function migrateFloor(f) {
  const d = defaultFloor();
  if (!f || typeof f !== 'object' || Array.isArray(f)) return d;
  const keep = (a, ok) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object' && x.id && ok(x)) : null);
  return { ...d, ...f, on: !!f.on, annular: !!f.annular, mfl: f.mfl !== false,
    locs: keep(f.locs, (x) => FLOOR_AREAS.some(([k]) => k === x.area) && FLOOR_SIDES.some(([k]) => k === x.side)) ?? [],
    sc: keep(f.sc, (x) => FLOOR_RULES.some(([k]) => k === x.rule)) ?? d.sc };
}

/** Years in service for the corrosion rate: entered, else the inspection year less a four-digit year built. */
export function serviceYears(job) {
  const e = pos(job.tmin?.yrs);
  if (e !== null) return { years: e, src: 'entered' };
  const built = String(job.tank?.yearBuilt ?? '').match(/\b(1[89]\d\d|2\d\d\d)\b/), insp = String(job.info?.inspDate || '').slice(0, 4);
  if (built && /^\d{4}$/.test(insp) && +insp > +built[1]) return { years: +insp - +built[1], src: `inspection year ${insp} less year built ${built[1]}` };
  return { years: null, src: 'not known: enter the years in service or the year built' };
}

/**
 * Corrosion rate and remaining life for one thickness line (all thicknesses in mm).
 * x: { tNom, prev, act, tMin, yrs }; svc: serviceYears(job).
 */
export function lineLife(x, svc) {
  const tNom = pos(x.tNom), prev = pos(x.prev), act = num(x.act), tMin = pos(x.tMin), yIn = pos(x.yrs);
  const base = prev ?? tNom, baseSrc = prev !== null ? 'previous reading' : tNom !== null ? 'nominal' : '';
  const years = prev !== null ? yIn : yIn ?? svc.years;
  const yearsSrc = yIn !== null ? 'entered' : prev !== null ? '' : svc.years !== null ? 'years in service' : '';
  const need = [];
  if (act === null) need.push('the minimum reading');
  if (base === null) need.push('the nominal thickness');
  if (years === null) need.push(prev !== null ? 'the years since the previous reading' : 'the years in service');
  if (tMin === null) need.push('t-min');
  const cr = base !== null && act !== null && years !== null ? Math.max(0, (base - act) / years) : null;
  const rca = act !== null && tMin !== null ? act - tMin : null;
  const rl = rca === null || cr === null ? null : rca <= 0 ? 0 : cr === 0 ? Infinity : rca / cr;
  return { tNom, prev, base, baseSrc, act, tMin, years, yearsSrc, cr, rca, rl, need };
}

export const STATUS = { ok: 'OK', below: 'Below t-min — evaluate per §4.3.2', fail: 'Below 60 % of t-min (§4.3.2.1)', low: 'Below t-min' };

/** Everything the t-min tool shows and prints. */
export function tminCalc(job) {
  const T = job.tmin || defaultTmin(), svc = serviceYears(job), B = designBasis(job);
  const grid = new Map(courseSummary(job).map((c) => [c.id, c.min]));
  const courses = coursesWithElev(job).map((c) => {
    const e = T.shell?.[c.id] || {}, typed = num(e.act), gmin = grid.get(c.id) ?? null;
    const act = typed ?? gmin, actSrc = typed !== null ? 'entered' : gmin !== null ? 'Shell UT readings' : '';
    const r = lineLife({ tNom: c.tNom, prev: e.prev, act, tMin: c.tMin, yrs: e.yrs }, svc);
    const status = act === null || !(c.tMin > 0) ? '' : act < 0.6 * c.tMin - 1e-9 ? 'fail' : act < c.tMin - 1e-9 ? 'below' : 'ok';
    const f = act !== null && act > 0 && c.d ? fillFromT(job, c.d, act) : { prod: null, hydro: null };
    return { id: c.id, course: c.no, label: `Shell course ${c.no}`, h: +c.h || 0, z0: c.z0, d: c.d, tMinCalc: c.tMinCalc, tMinSet: c.tMinSet,
      tMinSrc: c.tMinSet ? 'entered' : c.tMinCalc ? 'API 653 §4.3.3.1' : '', actSrc, gridMin: gmin, ...r, status, fillProd: f.prod, fillHydro: f.hydro };
  });
  const rated = courses.filter((c) => c.act !== null);
  const gov = rated.length ? rated.reduce((m, c) => ((c.rl ?? Infinity) < (m.rl ?? Infinity) ? c : m)) : null;
  const iv = shellIntervals653(gov, job.info?.inspDate || '');
  const minOf = (k) => courses.filter((c) => c[k] !== null).reduce((m, c) => (m === null || c[k] < m.v ? { v: c[k], course: c.course } : m), null);
  const lines = (T.lines || []).map((x) => {
    const r = lineLife(x, svc);
    return { id: x.id, label: [x.comp, x.loc].filter(Boolean).join(' — ') || 'Component', comp: x.comp || '', loc: x.loc || '', note: x.note || '', ...r,
      status: r.act === null || r.tMin === null ? '' : r.act < r.tMin - 1e-9 ? 'low' : 'ok' };
  });
  const warnings = [];
  if (job.shell?.courses?.length) {
    if (!(B.D > 0)) warnings.push('Enter the tank diameter to calculate the shell t-min.');
    if (!(B.G > 0)) warnings.push('Enter the product specific gravity to calculate the shell t-min.');
    if (!(B.fill > 0)) warnings.push('Enter the course heights (or the maximum fill height) to calculate the shell t-min.');
  }
  if (job.shell?.courses?.length && !job.shell.joint && !job.tank?.edition && !job.shell.courses.some((c) => c.joint)) {
    const dj = defaultJoint(job);
    warnings.push(`Code edition not set: the joint efficiency is the default for ${job.tank?.code || 'an unknown code'}, E = ${jointE(dj)} (${jointLabel(dj)}). Pick the code edition or the joint if it is known.`);
  }
  if ([...courses, ...lines].some((c) => c.act !== null && c.prev === null && c.years === null)) warnings.push('Enter the years in service (or the year built) for the corrosion rates.');
  return { svc, B, courses, gov, intervals: iv, fillProd: minOf('fillProd'), fillHydro: minOf('fillHydro'), lines, warnings };
}

/* ---------------------------------------------------------------------------------- floor --- */
//
// API 653 §4.4.5, the same rules as the full evaluation (calc.js api653) applied to typed locations instead of mapped
// indications:
//   MRT = min(RTbc, RTip) − Oᵣ × (StPᵣ + UPᵣ), per area (bottom, annular, critical zone), against the area's limit.
//   RT of an area: the least remaining thickness of its unrepaired locations (any side), else its nominal.
//   StPᵣ: largest product-side loss / years of the unrepaired locations; 0 with a lining (expected life ≥ Oᵣ).
//   UPᵣ: largest soil-side loss / years, repaired locations included (a patch does not stop soil-side corrosion,
//     §4.4.5.1 Note 1), and not less than the MFL threshold rate (nominal × threshold % / years) when the floor was
//     MFL-scanned; 0 with effective CP / the cause of soil-side corrosion removed.
//   Repairs (welded, §4.4.5.5) take a location out of RT. "Repair what fails at Oᵣ" repeats: repair the location
//   furthest below its limit at Oᵣ, re-derive the rates; then drops any repair not needed (calc.js does the same).
//   Remaining life = the largest Oᵣ every area allows, (RT − limit) / (StPᵣ + UPᵣ); next internal inspection = the
//   lesser of that and 20 years (30 with a release prevention barrier), §6.4.2.2.1.
// Years: the years in service of the t-min page (serviceYears). Limits: the job's API 653 settings (job.calc), the
// annular limit by §4.4.6 and the critical zone limit by §4.4.5.4 (course 1 t-min from the shell courses).

/** Nominal thickness, limit and label of each floor area. */
export function floorAreas(job) {
  const C = { ...defaultCalc(), ...job.calc }, F = job.tmin?.floor || defaultFloor();
  const tB = pos(job.tank?.tBottom), tA = pos(job.tank?.tAnnular) ?? tB;
  const mBot = pos(C.mrtBottom) ?? minT(job), ann = annularLimit(job), cz = czLimitParts(job), czLim = pos(C.czLimit) ?? cz.value;
  const out = { bottom: { k: 'bottom', label: 'Bottom plates', nom: tB, limit: mBot, src: pos(C.mrtBottom) ? 'API 653 page / entered' : 'Table 4.4 minimum' } };
  if (F.annular) out.annular = { k: 'annular', label: 'Annular plates', nom: tA, limit: ann.t, src: ann.src === 'entered' ? 'entered' : `§4.4.6 (${ann.src})` };
  const base = F.annular ? out.annular : out.bottom;
  out.critical = { k: 'critical', label: 'Critical zone', nom: base.nom, limit: Math.max(czLim, base.limit), src: pos(C.czLimit) ? 'entered' : `§4.4.5.4 (${cz.stSrc})` };
  return out;
}

/** One location's area (annular falls back to bottom without an annular ring), loss and its rate basis. */
function locOf(x, A) {
  const area = A[x.area] ? x.area : 'bottom', nom = A[area].nom, rem = num(x.rem);
  const loss = nom !== null && rem !== null ? Math.max(0, nom - rem) : null;
  return { id: x.id, label: x.label || '', area, side: x.side, rem, nom, loss, top: x.side === 'ps' ? loss ?? 0 : 0, bot: x.side === 'ss' ? loss ?? 0 : 0, limit: A[area].limit };
}

/** Evaluate one repair scenario. */
export function floorScenario(job, sc, svc = serviceYears(job)) {
  const C = { ...defaultCalc(), ...job.calc }, F = job.tmin?.floor || defaultFloor(), A = floorAreas(job);
  const years = svc.years, Or = num(C.Or) ?? 0, thr = num(C.mflThresholdPct);
  const locs = (F.locs || []).map((x) => locOf(x, A)).filter((l) => l.rem !== null);
  const noBasis = !(years > 0) && !(sc.lining && sc.cp);
  const thrRate = F.mfl && !sc.cp && thr > 0 && years > 0 ? Math.max(0, ...Object.values(A).filter((a) => a.k !== 'critical').map((a) => (a.nom ?? 0) * thr / 100 / years)) : 0;
  const rates = (rep) => {
    let st = 0, up = 0, stFrom = null, upFrom = null;
    if (years > 0) for (const l of locs) {
      if (!rep.has(l.id) && l.top / years > st) { st = l.top / years; stFrom = l; }
      if (l.bot / years > up) { up = l.bot / years; upFrom = l; }
    }
    if (thrRate > up) { up = thrRate; upFrom = 'threshold'; }
    if (sc.lining) { st = 0; stFrom = 'lining'; }
    if (sc.cp) { up = 0; upFrom = 'cp'; }
    return { StPr: st, UPr: up, stFrom, upFrom };
  };
  const rep = new Set(), rounds = [], pruned = [];
  if (sc.rule === 'below') { const b = pos(sc.below); if (b !== null) for (const l of locs) if (l.rem < b - 1e-9) rep.add(l.id); }
  if (sc.rule === 'target' && !noBasis) {
    const auto = new Set();
    for (let g = 0; g <= locs.length; g++) {
      const r = rates(rep), k = r.StPr + r.UPr;
      let worst = null, wm = 0;
      for (const l of locs) { if (rep.has(l.id)) continue; const m = l.rem - Or * k - l.limit; if (m < -1e-9 && (!worst || m < wm)) { worst = l; wm = m; } }
      if (!worst) break;
      rounds.push({ id: worst.id, label: worst.label, rem: worst.rem, K: k, projected: worst.rem - Or * k, limit: worst.limit });
      rep.add(worst.id); auto.add(worst.id);
    }
    const allPass = (set) => { const r = rates(set), k = r.StPr + r.UPr; return locs.every((l) => set.has(l.id) || l.rem - Or * k - l.limit >= -1e-9); };
    for (const id of [...auto].sort((a, b) => locs.find((l) => l.id === b).rem - locs.find((l) => l.id === a).rem)) {
      rep.delete(id); if (allPass(rep)) pruned.push(id); else rep.add(id);
    }
  }
  const R = rates(rep), K = R.StPr + R.UPr;
  const areas = Object.values(A).filter((a) => a.k !== 'critical' || locs.some((l) => l.area === 'critical')).map((a) => {
    // a critical-zone location is also on its plate area (annular, else bottom), as in calc.js api653
    const un = locs.filter((l) => !rep.has(l.id) && (l.area === a.k || (l.area === 'critical' && a.k === (A.annular ? 'annular' : 'bottom'))));
    const RT = un.length ? Math.min(a.nom ?? Infinity, ...un.map((l) => l.rem)) : a.nom;
    const from = un.length ? un.reduce((m, l) => (l.rem < m.rem ? l : m)) : null;
    const MRT = RT === null || noBasis ? null : RT - Or * K;
    const OrMax = RT === null || noBasis ? null : K > 0 ? Math.max(0, (RT - a.limit) / K) : RT >= a.limit - 1e-9 ? Infinity : 0;
    return { ...a, RT, from, MRT, OrMax, ok: MRT === null ? null : MRT >= a.limit - 1e-9 };
  });
  const lifeArea = areas.filter((a) => a.OrMax !== null).reduce((m, a) => (!m || a.OrMax < m.OrMax ? a : m), null);
  const life = lifeArea ? lifeArea.OrMax : null, cap = job.tank?.rpb ? 30 : 20;
  const interval = life === null ? null : Math.min(cap, life);
  return { id: sc.id, name: sc.name || '', rule: sc.rule, below: pos(sc.below), lining: !!sc.lining, cp: !!sc.cp, noBasis, years, Or, thrRate,
    repaired: locs.filter((l) => rep.has(l.id)), rounds, pruned, StPr: R.StPr, UPr: R.UPr, stFrom: R.stFrom, upFrom: R.upFrom, K, areas,
    ok: areas.every((a) => a.ok !== false) && !noBasis, life, lifeArea: lifeArea?.k || '', cap, interval, due: interval === null ? '' : addYears(job.info?.inspDate || '', interval) };
}

/** The floor part of the t-min tool: areas, locations and every scenario. */
export function floorCalc(job) {
  const F = job.tmin?.floor || defaultFloor(), svc = serviceYears(job), A = floorAreas(job);
  const locs = (F.locs || []).map((x) => locOf(x, A));
  const warnings = [];
  if (!(A.bottom.nom > 0)) warnings.push('Enter the bottom nominal thickness.');
  if (!(svc.years > 0)) warnings.push('Enter the years in service (or the year built) for the floor corrosion rates.');
  if (F.annular && !(num(job.calc?.mrtAnnular) > 0) && annularLimit(job).unset) warnings.push('Annular limit: the Table 4.5 value needs the shell courses, product SG and fill height; the bottom minimum is used until then (or enter the limit).');
  return { on: !!F.on, areas: A, locs, svc, scenarios: (F.sc || []).map((sc) => floorScenario(job, sc, svc)), warnings };
}
