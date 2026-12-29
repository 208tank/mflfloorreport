// Corrosion rates and inspection intervals from the tank's history (T6b).
// Shell, per course (thicknesses in mm, years):
//   long-term  LT = (nominal − current minimum) / years in service        (the default: user's choice, v3.59)
//   short-term ST = (previous minimum − current minimum) / years between the two inspections
//   the rate used is LT, ST or the higher of the two (job.calc.shellRate: 'lt' | 'st' | 'max'); when the chosen one
//   can't be worked out the other is used and the note says so.
//   RCA = current minimum − t-min; remaining life RL = RCA / rate (no loss: not limited).
// Next inspections (API 653 §6.3.2.1, §6.3.3.2, §6.4.2): last date (this job when the component is in its scope,
// else the tank data record), the interval and its basis, and the due date. No standards text: clause numbers only.
import { courseSummary } from './shell.js';
import { shellIntervals653 } from './smallcalc.js';
import { r12IntOf } from './small.js';

const inScope = (job, key) => !Array.isArray(job?.scope) || job.scope.includes(key); // as registry.js (no import: registry uses this module)
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const DAY = 86400000, YEAR = 365.25 * DAY;
const dateOf = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
/** A date plus a number of years: whole years by the calendar (same day and month), the fraction as days. */
export const addYears = (iso, y) => {
  const d = dateOf(iso); if (d === null || y === null || !Number.isFinite(y)) return '';
  const whole = Math.trunc(y), x = new Date(d); x.setUTCFullYear(x.getUTCFullYear() + whole);
  return new Date(x.getTime() + Math.round((y - whole) * 365.25) * DAY).toISOString().slice(0, 10);
};
export const RATE_BASIS = [['lt', 'Long-term (nominal to now, over the years in service)'], ['st', 'Short-term (previous inspection to now)'], ['max', 'The higher of the two']];

/** Years in service at the inspection: years entered on the t-min page, else the inspection date less the year built. */
export function yearsInService(job) {
  const e = num(job.tmin?.yrs); if (e !== null && e > 0) return { years: e, src: 'entered' };
  const built = String(job.tank?.yearBuilt ?? '').match(/\b(1[89]\d\d|2\d\d\d)\b/), insp = dateOf(job.info?.inspDate);
  if (built && insp !== null) { const y = (insp - Date.UTC(+built[1], 6, 1)) / YEAR; if (y > 0) return { years: y, src: `year built ${built[1]} to the inspection date (mid-year assumed)` }; }
  return { years: null, src: 'not known: record the year built (Tank data) and the inspection date' };
}

/** Shell rates per course and the governing course. */
export function shellRates(job) {
  const basis = ['lt', 'st', 'max'].includes(job.calc?.shellRate) ? job.calc.shellRate : 'lt';
  const svc = yearsInService(job), P = job.prevShell || {}, insp = dateOf(job.info?.inspDate), pd = dateOf(P.date);
  const prevYears = insp !== null && pd !== null && insp > pd ? (insp - pd) / YEAR : null;
  const courses = courseSummary(job).map((c) => {
    const min = num(c.min), tNom = num(c.tNom), tmin = num(c.tMin), prev = num(P.courses?.[c.id]);
    const lt = min !== null && tNom !== null && svc.years ? Math.max(0, tNom - min) / svc.years : null;
    const st = min !== null && prev !== null && prevYears ? Math.max(0, prev - min) / prevYears : null;
    let cr = null, crSrc = '';
    if (basis === 'max') { cr = lt === null ? st : st === null ? lt : Math.max(lt, st); crSrc = lt !== null && st !== null ? (st > lt ? 'short-term (higher)' : 'long-term (higher)') : lt !== null ? 'long-term (no short-term rate)' : st !== null ? 'short-term (no long-term rate)' : ''; }
    else if (basis === 'st') { cr = st ?? lt; crSrc = st !== null ? 'short-term' : lt !== null ? 'long-term (no short-term rate)' : ''; }
    else { cr = lt ?? st; crSrc = lt !== null ? 'long-term' : st !== null ? 'short-term (no long-term rate)' : ''; }
    const rca = min !== null && tmin !== null ? min - tmin : null;
    const rl = rca === null || cr === null ? null : rca <= 0 ? 0 : cr > 0 ? rca / cr : Infinity;
    return { id: c.id, no: c.no, tNom, min, tmin, prev, lt, st, cr, crSrc, rca, rl };
  });
  const read = courses.filter((c) => c.min !== null && c.tmin !== null);
  let gov = null;
  for (const c of read) if (!gov || (c.rl ?? Infinity) < (gov.rl ?? Infinity) || ((c.rl ?? Infinity) === (gov.rl ?? Infinity) && c.rca < gov.rca)) gov = c;
  return { basis, svc, prev: { date: P.date || '', report: P.report || '', years: prevYears }, courses, gov: gov ? { course: gov.no, cr: gov.cr, rca: gov.rca, rl: gov.rl } : null };
}

/** The previous inspection's lowest reading per course, from an earlier job of the same tank (course ids match). */
export function prevShellFrom(last) {
  if (!last) return null;
  const courses = {}; for (const c of courseSummary(last)) if (num(c.min) !== null) courses[c.id] = c.min;
  return Object.keys(courses).length ? { date: last.info?.inspDate || '', report: last.info?.reportNo || '', courses } : null;
}

/**
 * Next inspections: external (§6.3.2.1), UT thickness (§6.3.3.2), internal (§6.4.2). Each row: { key, label, last,
 * lastSrc, years, basis, due, overdue }. calc = the job's API 653 floor result (for the internal interval).
 */
export function nextInspections(job, calc = null, today = new Date().toISOString().slice(0, 10)) {
  const insp = job.info?.inspDate || '', dd = job.tank?.dd || {}, R = shellRates(job);
  const shellIn = inScope(job, 'shell'), floorIn = inScope(job, 'floor');
  const shellRead = shellIn && R.courses.some((c) => c.min !== null); // readings count only when the shell is in this job's scope
  const iv = shellIntervals653(shellRead ? R.gov : null, insp);
  if (R.gov && R.gov.rca !== null && R.gov.rca <= 0) for (const k of ['ut', 'ext']) iv[k] = { ...iv[k], src: `${iv[k].src} — course ${R.gov.course} is at or below t-min: evaluate per §4.3.2 before setting the interval` };
  const rows = [];
  const row = (key, label, last, lastSrc, years, basis) => { const due = last && years !== null ? addYears(last, years) : ''; rows.push({ key, label, last, lastSrc, years, basis, due, overdue: !!due && due < today }); };
  const extLast = shellIn && insp ? insp : dd.prev_ext || '', utLast = shellIn && shellRead && insp ? insp : dd.prev_ut || '';
  row('ext', 'External (in service)', extLast, shellIn && insp ? 'this inspection' : dd.prev_ext ? 'tank data record' : 'not recorded', iv.ext.years, iv.ext.src);
  row('ut', 'UT thickness (shell)', utLast, shellIn && shellRead && insp ? 'this inspection' : dd.prev_ut ? 'tank data record' : 'not recorded', shellRead ? iv.ut.years : null, shellRead ? iv.ut.src : 'No shell UT readings in this job: the interval needs the shell corrosion rate');
  const rpb = !!job.tank?.rpb, cap = rpb ? 30 : 20, Or = num(job.calc?.Or), rbi = !!job.calc?.rbi;
  const intLast = floorIn && insp ? insp : job.tank?.lastInternal || '';
  let intYears = null, intBasis = '';
  if (floorIn && calc && !calc.noBasis && Or !== null && Or > 0) {
    intYears = rbi ? Or : Math.min(Or, cap);
    intBasis = rbi ? `RBI assessment (API 653 §6.4.2.2.2)${dd.rbi_ref ? ': ' + dd.rbi_ref : ''} — Oᵣ ${Or} years` : `API 653 §6.4.2: Oᵣ ${Or} years used in the bottom calculation (§4.4.5), not over ${cap} years (§6.4.2.2.1${rpb ? ', release prevention barrier' : ''})`;
  } else intBasis = floorIn ? 'The bottom calculation has no rate basis or no Oᵣ' : 'The floor is not in this job’s scope: due date from the last internal inspection needs the interval set then';
  row('int', 'Internal', intLast, floorIn && insp ? 'this inspection' : job.tank?.lastInternal ? 'tank data record' : 'not recorded', intYears, intBasis);
  if (job.small?.basis?.intervals === '12r1') { // T6c: API 12R1 maximums (this job, else the company settings), shortened to the remaining life
    const E = r12IntOf(job), shellRL = shellRead && R.gov ? R.gov.rl : null;
    const orMax = floorIn && calc ? (calc.regions || []).map((x) => x.OrMax).filter((v) => v !== null && v !== undefined && Number.isFinite(v)) : [];
    const floorRL = orMax.length ? Math.max(0, Math.min(...orMax)) : null;
    const lim = (key, rl, what) => {
      const m = num(E[key]), src = `API 12R1 maximum (${E.co?.[key] ? 'company settings' : 'this job'}${E.refs ? ', ' + E.refs : ''})`;
      if (m === null) return [null, 'API 12R1 maximum not entered — Jobs page (company) or this job'];
      return rl !== null && rl < m ? [rl, `${src}, shortened to the ${what} remaining life`] : [m, src];
    };
    const set = (key, [years, basis]) => { const r = rows.find((x) => x.key === key); r.years = years; r.basis = basis; r.due = r.last && years !== null ? addYears(r.last, years) : ''; r.overdue = !!r.due && r.due < today; };
    set('ext', lim('ext', shellRL, 'shell'));
    set('ut', shellRead ? lim('ut', shellRL, 'shell') : [null, 'No shell UT readings in this job: the interval needs the shell remaining life']);
    if (floorIn) set('int', lim('int', floorRL, 'floor')); else { const r = rows.find((x) => x.key === 'int'); r.years = null; r.due = ''; }
  }
  const def = (job.tank?.hist?.deferrals || []).filter((d) => d.date).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
  return { rows, rates: R, deferral: def };
}

/** The floor's age from the tank data record: the bottom installation date (BTM-08) when recorded — a replaced bottom
 *  is not as old as the tank — else the year built. For the UPᵣ basis on the API 653 page (offered, never set by itself). */
export function floorAge(job) {
  const insp = dateOf(job.info?.inspDate); if (insp === null) return null;
  const btm = String(job.tank?.dd?.btm_dates || ''), d = btm.match(/\b(1[89]\d\d|2\d\d\d)(?:-(\d{2})(?:-(\d{2}))?)?\b/g);
  if (d) { const last = d.sort().at(-1), m = last.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/), t = Date.UTC(+m[1], m[2] ? +m[2] - 1 : 6, m[3] ? +m[3] : 1); if (insp > t) return { years: Math.round(((insp - t) / YEAR) * 10) / 10, src: `bottom installed ${last}${m[2] ? '' : ' (mid-year assumed)'}` }; }
  const s = yearsInService(job);
  return s.years && s.src !== 'entered' ? { years: Math.round(s.years * 10) / 10, src: s.src.replace(' to the inspection date', '') } : null;
}
