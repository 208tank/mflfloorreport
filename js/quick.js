// Quick start jobs (v3.43.0, schema 9): small tanks and one-off work without the full tank set-up. A quick job is
// an ordinary job with `quick` set to the tool it was started from, a short start dialog asking only what that
// tool needs, and no Complete lock (its report is still kept as an issued revision when it is marked Complete).
// "Convert to full job" clears the flag and keeps everything entered. No browser APIs.
import { newJob } from './model.js';
import { newPerson } from './personnel.js';

/** The quick start tools, in Dashboard order. `ready` false: shown, but not started yet (a later release). */
export const QUICK = [
  { k: 'floor', label: 'Floor map DWG', desc: 'Plate layout, MFL indications and prove-ups, printed as a drawing sheet.', ready: true,
    icon: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18' },
  { k: 'tilt', label: 'Tilt / settlement', desc: 'Shell elevations around the tank: planar tilt, out of plumb, the low side and edge settlement.', ready: true,
    icon: 'M3 18l18-6M4 21h16M12 3v9' },
  { k: 'small', label: 'Small tank inspection', desc: 'The small tank checklist and report, starting from a few tank details.', ready: true,
    icon: 'M6 4h12v16H6zM9 8h6M9 12h6M9 16h3' },
  { k: 'tmin', label: 't-min and remaining life', desc: 'Shell t-min (API 653 §4.3.3), corrosion rate and remaining life from your readings, and any other part.', ready: true,
    icon: 'M4 20h16M7 20V9M12 20V4M17 20v-7' }
];
export const QUICK_OF = new Map(QUICK.map((q) => [q.k, q]));
/** The page each quick job opens on. */
export const QUICK_VIEW = { floor: 'map', tilt: 'tilt', small: 'small', tmin: 'tmin' };
export const QUICK_KEYS = QUICK.map((q) => q.k);

/** The quick start tool a job was started from, or '' for a full job. */
export const quickOf = (job) => (QUICK_OF.has(job?.quick) ? job.quick : '');
export const isQuick = (job) => !!quickOf(job);
export const quickLabel = (job) => QUICK_OF.get(quickOf(job))?.label || '';

const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').trim()); return Number.isFinite(n) && n > 0 ? n : null; };

/**
 * A new quick job for tool `k` from the start dialog's values. Lengths are in the job's display units: feet
 * (imperial) or metres (metric) for the diameter and shell height; they are stored in mm like every job.
 * f: { units, tankId, client, site, inspDate, inspector, diameter, height, title; floor: plateW, plateL (ft / m), tBottom (in / mm),
 *      annular ('yes'), annW (in / mm), tAnnular (in / mm) }
 */
export function makeQuickJob(k, f = {}) {
  if (!QUICK_OF.has(k)) throw new Error('Unknown quick start: ' + k);
  const units = f.units === 'metric' ? 'metric' : 'imperial', toMM = units === 'metric' ? 1000 : 304.8;
  const j = newJob(units);
  j.quick = k;
  Object.assign(j.info, {
    tankId: String(f.tankId || '').trim(), client: String(f.client || '').trim(), site: String(f.site || '').trim(),
    inspDate: f.inspDate || j.info.inspDate
  });
  const D = num(f.diameter), H = num(f.height);
  j.tank.diameter = D ? Math.round(D * toMM * 10) / 10 : null;
  j.tank.height = H ? Math.round(H * toMM * 10) / 10 : null;
  if (String(f.inspector || '').trim()) j.personnel = [newPerson('insp653', { name: String(f.inspector).trim() })];
  // the job is being done now, so it starts as an inspection in progress
  j.status.stage = 'inspection'; j.status.history = [{ stage: 'inspection', at: j.created }];
  if (k === 'tmin') j.scope = ['shell']; // the menu shows the shell only; the tool has its own page
  if (k === 'floor') { // the floor only: the plate layout from the form; the API 653 evaluation is off until ticked
    j.scope = ['floor']; j.calc.dwgMrt = false;
    const tS = units === 'metric' ? 1 : 25.4, W = num(f.plateW), L = num(f.plateL), tb = num(f.tBottom);
    if (W) j.layout.plateW = Math.round(W * toMM * 10) / 10;
    if (L) j.layout.plateL = Math.round(L * toMM * 10) / 10;
    if (tb) j.tank.tBottom = Math.round(tb * tS * 1e6) / 1e6;
    if (f.annular === 'yes') {
      j.layout.annular = true;
      const aw = num(f.annW), at = num(f.tAnnular);
      if (aw) j.layout.annW = Math.round(aw * (units === 'metric' ? 1 : 25.4) * 10) / 10;
      if (at) j.tank.tAnnular = Math.round(at * tS * 1e6) / 1e6;
    }
  }
  if (k === 'tilt') { // the menu shows the settlement section (the Annex B survey) beside the tool's own page
    j.scope = ['settle']; j.small.basis.settle = 'small';
    if (j.tank.height) j.settle.H = j.tank.height;
  }
  if (k === 'small') {
    j.template = 'small';
    j.small.title = f.title === 'ins' ? 'ins' : 'oos';
  }
  return j;
}

/** What the start dialog must have before the job can be made: a list of messages, empty when it is complete. */
export function quickMissing(k, f = {}) {
  const out = [];
  if (!String(f.tankId || '').trim()) out.push('Enter a tank ID.');
  if ((k === 'small' || k === 'tilt' || k === 'floor') && !num(f.diameter)) out.push('Enter the tank diameter.');
  return out;
}

/** Turn a quick job into a full job: everything entered is kept; the Complete lock applies from now on. */
export function convertToFull(job) {
  job.quick = '';
  return job;
}
