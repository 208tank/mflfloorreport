// Migration management (data integrity upgrade, stage 11).
//
// Two kinds of migration, each an ordered list of numbered steps:
//  - Database steps (DB_STEPS) change the IndexedDB store layout. They run inside the browser's upgrade
//    transaction, so if any step throws the whole upgrade is rolled back and the old database is left as
//    it was. Each step only adds stores / indexes; none rewrites an existing record.
//  - Job steps (JOB_STEPS) change the contents of one job, from its `schema` to the next. They run on a
//    copy, so a step that throws leaves the stored job untouched.
// Every completed step is logged (meta key 'migrations') with the version, time and app version.
import { buildLayout, toFloor, toLocal } from './geometry.js';
import { LEGACY, personnelFromLegacy } from './personnel.js';

/* ------------------------------------------------------------------------------ database --- */

/** Store layout by database version. step(db, tx) runs in the upgrade transaction. */
export const DB_STEPS = [
  { v: 1, name: 'Jobs, photos and settings', step(db) {
    if (!db.objectStoreNames.contains('jobs')) db.createObjectStore('jobs', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' }).createIndex('jobId', 'jobId');
    if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
  } },
  { v: 2, name: 'Tank registry', step(db) {
    if (!db.objectStoreNames.contains('tanks')) db.createObjectStore('tanks', { keyPath: 'id' });
  } },
  { v: 3, name: 'Light job list (cards)', step(db, tx, { lite }) {
    if (db.objectStoreNames.contains('cards')) return;
    const cards = db.createObjectStore('cards', { keyPath: 'id' });
    tx.objectStore('jobs').openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { cards.put(lite(c.value)); c.continue(); } };
  } },
  { v: 4, name: 'History: revisions, audit trail and imports', step(db) {
    if (!db.objectStoreNames.contains('revisions')) {
      const s = db.createObjectStore('revisions', { keyPath: 'id' });
      s.createIndex('jobId', 'jobId'); s.createIndex('jobN', ['jobId', 'n'], { unique: true });
    }
    if (!db.objectStoreNames.contains('audit')) {
      const s = db.createObjectStore('audit', { keyPath: 'seq', autoIncrement: true });
      s.createIndex('jobId', 'jobId'); s.createIndex('jobAt', ['jobId', 'at']);
    }
    if (!db.objectStoreNames.contains('imports')) {
      const s = db.createObjectStore('imports', { keyPath: 'seq', autoIncrement: true });
      s.createIndex('jobId', 'jobId'); s.createIndex('hash', 'hash');
    }
  } }
];
export const DB_VERSION = DB_STEPS.at(-1).v;

/**
 * Run the database steps from oldVersion + 1 up to DB_VERSION inside an upgrade transaction, and record
 * them in the migration log. `ctx` passes helpers a step needs (lite) and `fail` (tests only: the version
 * whose step should throw, to prove the upgrade rolls back).
 */
export function upgradeDb(db, tx, oldVersion, ctx = {}) {
  const done = [];
  for (const s of DB_STEPS) {
    if (s.v <= oldVersion) continue;
    if (ctx.fail === s.v) throw new Error(`Test failure in database step ${s.v}`);
    s.step(db, tx, ctx);
    done.push({ kind: 'db', from: oldVersion, to: s.v, name: s.name, at: Date.now(), app: ctx.appVersion || '' });
  }
  // the meta store exists by now (step 1); append to the log in the same transaction
  if (done.length) {
    const meta = tx.objectStore('meta'), r = meta.get('migrations');
    r.onsuccess = () => meta.put({ key: 'migrations', value: [...(r.result?.value || []), ...done].slice(-500) });
  }
  return done;
}

/* ----------------------------------------------------------------------------------- jobs --- */

/**
 * Job content steps. run(out, src): `out` is the normalised copy being built, `src` the job as stored.
 * notes(src) returns the plain-words notes shown to the user once (empty when nothing visible changes).
 */
export const JOB_STEPS = [
  { to: 2, name: 'X / Y on shell-cut plates measured from the plate edges',
    notes: (src) => ((src.indications || []).length ? ['Indication X / Y on plates cut by the shell are now measured from the plate edges; positions on the floor are unchanged.'] : []),
    run(out) {
      // Convert older jobs so their indications stay where they were on the floor.
      try {
        const oldL = buildLayout(out, { legacySnap: true }), newL = buildLayout(out);
        for (const it of [...out.indications, ...out.features]) {
          const po = oldL.byKey.get(it.plate), pn = newL.byKey.get(it.plate);
          if (!po || !pn || !po.datum?.snapped || it.x == null || it.y == null) continue;
          const f = toFloor(oldL, po, it.x, it.y), l = toLocal(newL, pn, f.x, f.y);
          it.x = Math.round(Math.max(0, l.X) * 10) / 10; it.y = Math.round(Math.max(0, l.Y) * 10) / 10;
        }
      } catch { /* leave as is */ }
    } },
  { to: 3, name: 'Calculation review: annular limit from Table 4.5 / 5.1, MFL threshold, repair rules',
    notes(src) {
      const out = [], c = src.calc || {};
      if (c.mrtAnnular === 2.54) out.push('Annular plate limit: the old 0.10 in default is replaced by the API 653 Table 4.5 / API 650 Table 5.1 value where it can be calculated (§4.4.6). Enter a limit to override.');
      if (c.mflThresholdPct === undefined && (src.indications || []).length) out.push('UPr now includes the MFL threshold (default 20 % of nominal, API 653 §4.4.5.1 Note 1). Change it on the API 653 page.');
      if ((src.indications || []).some((i) => i.repair === 'yes' || i.repairMethod)) out.push('Repaired soil-side locations now keep their corrosion rate in UPr unless "cause of corrosion removed" is ticked, and only welded repairs remove a location from RT (API 653 §4.4.5.1 Note 1, §4.4.5.5–6).');
      out.push('Calculations follow the approved corrections (critical-zone limit per §4.4.5.4, rate basis, coating / CP checks). Results may differ from the last report.');
      return out;
    },
    run(out, src) { if (src.calc?.mrtAnnular === 2.54) out.calc.mrtAnnular = null; } },
  { to: 4, name: 'Data integrity upgrade: revision history, audit trail and locking',
    notes: () => [],
    run() { /* new fields (lock, issued, hash, tankVer) are optional: a job without them is valid */ } },
  { to: 5, name: 'Report improvements R2: personnel, calibration, design sources, scope, engineering assessment, document control',
    notes: (src) => (LEGACY.some(([f]) => String(src.info?.[f] ?? '').trim()) ? ['The MFL operator, UT technician and API 653 inspector are now entries in the Personnel list (Tank setup), where certifications can be added.'] : []),
    run(out, src) {
      // the three name fields become personnel entries; everything else new is optional and starts blank
      if (!Array.isArray(src.personnel) || !src.personnel.length) out.personnel = personnelFromLegacy(src.info);
      for (const [f] of LEGACY) delete out.info[f];
    } },
  { to: 6, name: 'Small tank report template: report template choice, small-tank checklist, code-required recommendations',
    notes: () => [],
    // jobs made before the small template keep the full report; the checklist starts blank
    run(out, src) { if (!src.template) out.template = 'full'; } },
  { to: 7, name: 'Floor UT thickness survey: selected areas, critical zone and lower shell scans, five readings per plate',
    notes: () => [],
    run() { /* job.floorUT starts empty (normalise fills it in); nothing existing changes */ } },
  // v3.40.0 added inspector / admin roles with an Admin review stage; v3.41.0 took them out again. The step stays so
  // job files saved by v3.40 still open; a job left in Admin review is put back in Peer review (model.js normalise).
  { to: 8, name: 'Admin review stage (v3.40, removed in v3.41: such jobs return to Peer review)',
    notes: () => [],
    run() { /* nothing to change */ } },
  { to: 9, name: 'Quick start jobs: floor map, tilt, small tank, t-min (no Complete lock)',
    notes: () => [],
    run() { /* job.quick starts as '' (a full job); nothing existing changes */ } },
  { to: 10, name: 't-min and remaining life tool: minimum readings per course, other components, years in service',
    notes: () => [],
    run() { /* job.tmin starts empty (normalise fills it in); nothing existing changes */ } },
  { to: 11, name: 't-min tool: the floor by API 653 §4.4.5 with repair scenarios',
    notes: () => [],
    run() { /* job.tmin.floor starts empty (normalise fills it in); nothing existing changes */ } },
  { to: 12, name: 'Free floor layout: plates placed one by one (layout.free)',
    notes: () => [],
    run() { /* layout.free starts empty (defaultLayout); existing layouts are unchanged */ } },
  { to: 13, name: 'Tank data record: design, service and history fields of the tank data catalogue',
    notes: () => [],
    // tank.dd / ddm / hist / facts start empty (normalise fills them in); the sources already recorded for design
    // values (tank.src, schema 5) are copied to the matching catalogue fields
    run(out) {
      const map = { code: 'COD-01', yearBuilt: 'IDN-07', diameter: 'GEO-01', height: 'GEO-02', tBottom: 'BTM-01', tAnnular: 'BTM-12', bottomType: 'BTM-05', sg: 'SVC-03', fillH: 'GEO-03', opTemp: 'SVC-07' };
      const t = out.tank || (out.tank = {}), src = t.src || {};
      t.ddm = t.ddm && typeof t.ddm === 'object' ? t.ddm : {};
      for (const [k, id] of Object.entries(map)) if (src[k] && !t.ddm[id]?.src) t.ddm[id] = { ...(t.ddm[id] || {}), src: src[k] };
    } }
];
export const JOB_SCHEMA = JOB_STEPS.at(-1).to;

/** Steps a stored job still needs. */
export const pendingSteps = (job, steps = JOB_STEPS) => steps.filter((s) => (job?.schema || 1) < s.to);

/** Run the pending steps on `out` (already a copy). Returns the log entries. Throws if a step throws. */
export function runJobSteps(out, src, steps = JOB_STEPS, appVersion = '') {
  const from = src.schema || 1, log = [];
  for (const s of steps) {
    if (from >= s.to) continue;
    s.run(out, src);
    log.push({ kind: 'job', jobId: src.id, from: Math.max(from, s.to - 1), to: s.to, name: s.name, at: Date.now(), app: appVersion });
  }
  return log;
}

/** Plain-words notes for the steps a job still needs. */
export const stepNotes = (job, steps = JOB_STEPS) => pendingSteps(job, steps).flatMap((s) => s.notes(job));
