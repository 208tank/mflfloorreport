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
import { shellIntervals653 } from './smallcalc.js';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const pos = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };
let seq = 0;
const lid = () => 'tm' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);

/** job.tmin: years in service (blank: from the year built), per-course readings by course id, other lines, notes. */
export const defaultTmin = () => ({ yrs: null, shell: {}, lines: [], notes: '' });
export const newLine = (o = {}) => ({ id: lid(), comp: '', loc: '', tNom: null, prev: null, act: null, tMin: null, yrs: null, note: '', ...o });

export function migrateTmin(t) {
  const d = defaultTmin();
  if (!t || typeof t !== 'object' || Array.isArray(t)) return d;
  return {
    ...d, ...t,
    shell: t.shell && typeof t.shell === 'object' && !Array.isArray(t.shell) ? t.shell : {},
    lines: Array.isArray(t.lines) ? t.lines.filter((x) => x && typeof x === 'object') : [],
    notes: typeof t.notes === 'string' ? t.notes : ''
  };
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
