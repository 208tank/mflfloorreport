// Tank data record, stage T1 (js/tankfields.js, js/tankdata.js, js/quantities.js): the catalogue matches the user's
// workbook, every field has a home, every condition has a rule, values, status and completeness, and job step 13.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrate, newJob, SCHEMA } from '../js/model.js';
import { TANK_FIELDS, FIELD_CATEGORIES, FIELD, isTankField, homeOf, kindOf, optionsOf, ruleOf, CONDITIONS, FACTS, applies, statusOf, valueOf, completeness, LISTS, LIST_OF, migrateTankData, QUANTITY, qShow, qStore, qFmt, tankCalc, recordDiff, takeRecord } from '../js/tankdata.js';
import { buildLayout } from '../js/geometry.js';
import { api653 } from '../js/calc.js';
import { jobFromTank, diffFromTank } from '../js/registry.js';
import { tankFromJob, applyTank, staticFrom } from '../js/registry.js';
import { validateJobFile } from '../js/validate.js';
import { diffJobs } from '../js/revdiff.js';

const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);

test('T1: the catalogue is the workbook’s Field Table — 333 fields, 23 categories, the same counts', () => {
  assert.equal(TANK_FIELDS.length, 333); assert.equal(FIELD_CATEGORIES.length, 23);
  assert.equal(new Set(TANK_FIELDS.map((f) => f.id)).size, 333, 'ids unique');
  assert.equal(new Set(TANK_FIELDS.map((f) => f.key)).size, 333, 'program field names unique');
  const n = (cat, req) => TANK_FIELDS.filter((f) => f.cat === cat && f.req === req).length;
  // the workbook's Summary sheet
  assert.deepEqual([n('Identification & nameplate', 'Required'), n('Identification & nameplate', 'Conditional'), n('Identification & nameplate', 'Recommended')], [7, 3, 3]);
  assert.deepEqual([n('Shell courses', 'Required'), n('Shell courses', 'Conditional'), n('Shell courses', 'Recommended')], [13, 7, 3]);
  assert.deepEqual([n('Inspector & report record', 'Required'), n('Inspector & report record', 'Conditional'), n('Inspector & report record', 'Recommended')], [14, 2, 3]);
  const cls = {}; for (const f of TANK_FIELDS) cls[f.cls] = (cls[f.cls] || 0) + 1;
  assert.deepEqual(cls, { 'Design data': 167, 'Service data': 24, 'Field-measured': 62, History: 40, 'Report record': 40 });
  assert.equal(TANK_FIELDS.filter(isTankField).length, 231);
  for (const f of TANK_FIELDS) assert.ok(['Required', 'Conditional', 'Recommended'].includes(f.req), f.id);
});

test('T1: every tank field has a home; existing homes are real places in a job', () => {
  const j = newJob();
  for (const f of TANK_FIELDS.filter(isTankField)) {
    const h = homeOf(f);
    assert.ok(h.at || h.course || h.nozzle || h.list || h.calc || h.derived, `${f.id} has no home`);
    if (h.at && !h.at.startsWith('tank.dd.')) assert.notEqual(getP(j, h.at.split('.').slice(0, -1).join('.')), undefined, `${f.id}: ${h.at}`);
    if (h.list) assert.ok(LISTS[h.list].fields.includes(f.id));
  }
  // the places the app already used keep their values
  assert.equal(homeOf(FIELD.get('GEO-01')).at, 'tank.diameter');
  assert.equal(homeOf(FIELD.get('SHL-03')).course, 't'); assert.equal(homeOf(FIELD.get('NOZ-04')).nozzle, 'tNom');
  assert.equal(homeOf(FIELD.get('LOD-01')).at, 'tank.dd.wind_v', 'new fields go to tank.dd');
  assert.deepEqual(homeOf(FIELD.get('SHL-15')), { course: 'ca_shell', dd: true });
  assert.deepEqual(homeOf(FIELD.get('RAH-04')), { list: 'hydro', key: 'hydro_date' });
  assert.equal(LIST_OF.size, 17);
  // job fields are left to the job
  assert.deepEqual(homeOf(FIELD.get('THK-02')), { job: true });
});

test('T1: every condition of a tank field has a rule; facts exist; kinds are known', () => {
  const asks = new Set();
  for (const f of TANK_FIELDS.filter((x) => isTankField(x) && x.req === 'Conditional')) {
    const r = ruleOf(f);
    assert.ok(r.fact || r.any || r.all || r.ask, `${f.id}: ${f.cond}`);
    for (const k of [r.fact, ...(r.any || []), ...(r.all || [])].filter(Boolean)) assert.ok(FACTS[k], `${f.id}: fact ${k}`);
    if (r.ask && !r.fact && !r.any && !r.all) asks.add(f.cond);
  }
  assert.ok(asks.has('If fitted') && asks.has('If available'));
  for (const c of Object.keys(CONDITIONS)) if (c) assert.ok(TANK_FIELDS.some((f) => f.cond === c), `unused condition ${c}`);
  const LEN = ['big', 'small', 't', 'rate', 'tempJob'];
  for (const f of TANK_FIELDS.filter(isTankField)) {
    const k = kindOf(f);
    assert.ok(['text', 'date', 'yn', 'file', 'list', ...LEN, ...Object.keys(QUANTITY)].includes(k), `${f.id}: ${k}`);
    if (k === 'list') assert.ok(optionsOf(f).length >= 2, `${f.id} options`);
  }
});

test('T1: quantities are stored in SI and shown in the job’s units', () => {
  const us = { units: 'imperial' }, si = { units: 'metric' };
  assert.equal(qShow(100, 'temp', us), 212); assert.equal(qStore(212, 'temp', us), 100);
  assert.ok(Math.abs(qShow(1, 'pg', us) - 4.014631) < 1e-9);
  assert.ok(Math.abs(qStore(1000, 'vol', us) - 158.987) < 0.01, 'bbl → m³');
  assert.equal(qShow(5, 'vol', si), 5);
  assert.equal(qShow(36000, 'psi', us), 36000); assert.ok(Math.abs(qShow(36000, 'psi', si) - 248.21) < 0.01, 'psi stored, MPa shown');
  assert.equal(qFmt(100, 'temp', si), '100 °C'); assert.equal(qFmt(null, 'temp', us), '—');
  for (const k of Object.keys(QUANTITY)) { const v = qStore(qShow(37.5, k, us), k, us); assert.ok(Math.abs(v - 37.5) < 1e-9, k); }
});

test('T1: conditional fields follow the tank — roof type, lining, CP, and the per-field answers', () => {
  const j = migrate(fixture('demo')), F = (id) => FIELD.get(id);
  const roof = j.roof.type;
  j.roof.type = 'fixed';
  assert.equal(applies(j, F('FLR-02')), false); assert.equal(statusOf(j, F('FLR-02')), 'hidden');
  assert.equal(applies(j, F('ROF-03')), true);
  j.roof.type = 'efr';
  assert.equal(applies(j, F('FLR-02')), true); assert.equal(applies(j, F('FLR-06')), true); assert.equal(applies(j, F('APP-04')), false);
  assert.equal(applies(j, F('ROF-03')), false);
  j.roof.type = roof;
  // a lining shows the lining fields
  j.tank.coating = 'None'; assert.equal(applies(j, F('CTG-02')), false);
  j.tank.coating = 'Thin film'; assert.equal(applies(j, F('CTG-02')), true);
  // "if fitted": asked for the field itself
  assert.equal(applies(j, F('APP-07')), undefined); assert.equal(statusOf(j, F('APP-07')), 'ask');
  j.tank.ddm['APP-07'] = { applies: false }; assert.equal(statusOf(j, F('APP-07')), 'hidden');
  j.tank.ddm['APP-07'] = { applies: true }; assert.equal(statusOf(j, F('APP-07')), 'missing');
  // seismic is a fact to answer once
  assert.equal(applies(j, F('LOD-05')), undefined);
  j.tank.facts.seismic = false; assert.equal(applies(j, F('LOD-05')), false);
  j.tank.facts.seismic = true; assert.equal(applies(j, F('LOD-05')), true);
  // marked not available / not applicable
  j.tank.ddm['IDN-11'] = { st: 'nav', why: 'No drawings on file' };
  assert.equal(statusOf(j, F('IDN-11')), 'nav');
});

test('T1: values from the places the app already uses; per-course and per-nozzle fields', () => {
  const j = migrate(fixture('demo')), F = (id) => FIELD.get(id);
  assert.equal(valueOf(j, F('GEO-01')), j.tank.diameter);
  assert.deepEqual(valueOf(j, F('SHL-03')), j.shell.courses.map((c) => c.tNom));
  assert.ok(valueOf(j, F('SHL-04')).every((m) => m === j.shell.matl), 'course material falls back to the shell material');
  assert.equal(statusOf(j, F('SHL-03')), 'ok');
  assert.equal(statusOf(j, F('SHL-15')), 'missing', 'new per-course field, empty');
  j.shell.courses[0].dd = { ca_shell: 1.6 };
  assert.equal(statusOf(j, F('SHL-15')), 'part');
  assert.deepEqual(valueOf(j, F('NOZ-01')), j.nozzles.map((n) => n.mark));
  assert.equal(statusOf(j, F('LOD-01')), 'missing'); j.tank.dd.wind_v = 160; assert.equal(statusOf(j, F('LOD-01')), 'ok');
  // history lists
  assert.equal(statusOf(j, F('RAH-04')), 'missing');
  j.tank.hist.hydro = [{ id: 'h1', date: '1998-05-01', hydro_date: '1998-05-01', hydro_lvl: 12000 }];
  assert.equal(statusOf(j, F('RAH-04')), 'ok');
});

test('T1: completeness by category for a tank record', () => {
  const j = migrate(fixture('demo')), c = completeness(j);
  assert.equal(c.cats.length, 20, 'three categories hold only job fields (thickness readings, distortion, report record)');
  assert.ok(!c.cats.some((x) => ['Measured thickness & condition', 'Distortion & tolerances', 'Inspector & report record'].includes(x.cat)));
  assert.equal(c.total.fields, 231);
  assert.equal(c.cats.reduce((a, x) => a + x.fields, 0), 231);
  assert.ok(c.total.req > 60 && c.total.reqDone > 10 && c.total.reqDone < c.total.req, JSON.stringify([c.total.req, c.total.reqDone]));
  assert.ok(c.total.missing.includes('IDN-11') && !c.total.missing.includes('GEO-01'));
  // filling a required field moves it to done
  j.tank.dd.drawing_nos = 'D-101 Rev 2';
  const c2 = completeness(j); assert.equal(c2.total.reqDone, c.total.reqDone + 1);
});

test('T1: step 13 — blocks added, sources copied, safe to repeat; the registry keeps the record', () => {
  const raw = { ...fixture('demo'), schema: 12 }; raw.tank = { ...raw.tank, src: { diameter: 'nameplate', yearBuilt: 'drawing' } };
  const log = [], j = migrate(raw, { log });
  assert.deepEqual(log.map((l) => l.to), [13]); assert.equal(j.schema, SCHEMA);
  assert.deepEqual(j.tank.ddm['GEO-01'], { src: 'nameplate' }); assert.deepEqual(j.tank.ddm['IDN-07'], { src: 'drawing' });
  assert.deepEqual([j.tank.dd, j.tank.hist, j.tank.facts], [{}, {}, {}]);
  assert.deepEqual(migrate(j), j, 'repeat changes nothing');
  assert.deepEqual(migrateTankData({ hist: { hydro: [{ id: 'a' }], bogus: [1], repairs: 'x' } }).hist, { hydro: [{ id: 'a' }] });
  // the registry keeps the tank data and the owner; a new job from the tank gets them
  j.info.owner = 'Owner Co'; j.tank.dd.wind_v = 160; j.tank.hist.hydro = [{ id: 'h1', date: '1998-05-01' }]; j.tank.facts.seismic = false;
  const t = tankFromJob(j);
  assert.equal(t.info.owner, 'Owner Co'); assert.equal(t.tank.dd.wind_v, 160); assert.equal(t.tank.hist.hydro.length, 1);
  const k = migrate(applyTank(newJob(), t));
  assert.equal(k.tank.dd.wind_v, 160); assert.equal(k.tank.facts.seismic, false); assert.equal(k.info.owner, 'Owner Co');
  assert.deepEqual(staticFrom(k).tank.dd, { wind_v: 160 });
});

test('T1: validation and the revision compare cover the tank data record', async () => {
  const j = migrate(fixture('demo'));
  const bad = await validateJobFile({ format: 'tank-floor-inspector', version: 1, job: { ...j, tank: { ...j.tank, dd: [] } } }, { schema: SCHEMA, fileVersion: 2 });
  assert.ok(bad.errors.some((e) => /tank data record’s dd part/.test(e)));
  const b = structuredClone(j); b.tank.dd.wind_v = 160; b.tank.hist.hydro = [{ id: 'h1', date: '1998-05-01' }];
  const rows = diffJobs(j, b);
  assert.ok(rows.some((r) => /Tank data/.test(r.item + r.field + r.area)), JSON.stringify(rows));
});

test('T2: calculated values, and fields worked out from the inspection', () => {
  const j = migrate(fixture('demo')), F = (id) => FIELD.get(id), C = tankCalc(j);
  assert.ok(Math.abs(C.floorArea - Math.PI * (j.tank.diameter / 1000) ** 2 / 4) < 1e-9);
  assert.equal(C.nCourses, j.shell.courses.length);
  assert.equal(C.Sd.length, j.shell.courses.length); assert.ok(C.Sd.every((x) => x > 0));
  assert.equal(statusOf(j, F('GEO-09'), C), 'ok'); assert.equal(statusOf(j, F('SHL-07'), C), 'ok');
  // per-course Y / T and joint fall back to the material and the code's joint
  assert.ok(valueOf(j, F('SHL-05'), C).every((y) => y > 0)); assert.ok(valueOf(j, F('SHL-11'), C).every((k) => !!k));
  // rates need the job's floor evaluation: none for a registry tank, the calculation's for a job
  assert.equal(statusOf(j, F('INS-07'), C), 'later');
  const a = api653(j, buildLayout(j)), C2 = tankCalc(j, a);
  assert.equal(valueOf(j, F('INS-08'), C2), a.UPr); assert.equal(valueOf(j, F('INS-07'), C2), a.StPr); assert.equal(statusOf(j, F('INS-07'), C2), 'ok');
  // 'later' fields are not counted as missing
  assert.ok(!completeness(j, C).total.missing.includes('INS-07'));
});

test('T2: the registry keeps the shell material and joint and the tank’s current service values', () => {
  const j = migrate(fixture('demo'));
  j.shell.matl = 'CSA G40.21 260W'; j.shell.joint = 'dbw'; j.tank.sg = 0.92; j.tank.fillH = 11000; j.info.product = 'Diesel';
  const t = tankFromJob(j);
  assert.equal(t.shell.matl, 'CSA G40.21 260W'); assert.equal(t.shell.joint, 'dbw');
  assert.equal(t.tank.sg, 0.92); assert.equal(t.info.product, 'Diesel');
  // a new job takes the tank's current values; a job's own value wins
  const k = jobFromTank(t, { scope: ['floor'] });
  assert.equal(k.tank.sg, 0.92); assert.equal(k.tank.fillH, 11000); assert.equal(k.info.product, 'Diesel'); assert.equal(k.shell.matl, 'CSA G40.21 260W');
  const last = structuredClone(k); last.tank.sg = 1.1; last.info.product = 'Crude';
  const k2 = jobFromTank(t, { scope: ['floor'], last });
  assert.equal(k2.tank.sg, 0.92, 'the tank record first'); assert.equal(k2.info.product, 'Diesel');
});

test('T3: a job and its registry tank — the record compared and taken, per-inspection values kept', () => {
  const t = tankFromJob(migrate(fixture('demo'))); t.updated = 1000;
  const j = jobFromTank(t, { scope: ['floor', 'shell'] });
  assert.equal(j.tankSync, 1000);
  assert.deepEqual(recordDiff(j, t), []); assert.deepEqual(diffFromTank(j, t), []);
  // the registry changes: a dd field, a per-course value, a history row, a fact, a status and a field kept in tank.*
  const c0 = t.shell.courses[0].id, n0 = t.nozzles[0].id;
  t.tank.dd.drawing_nos = 'D-101 rev 3'; t.shell.courses[0].dd = { ...(t.shell.courses[0].dd || {}), sd_orig: 'Spot' };
  t.nozzles[0].dd = { ...(t.nozzles[0].dd || {}), noz_repad: '150#' };
  t.tank.hist.hydro = [{ id: 'h1', date: '2019-05-02' }]; t.tank.facts.seismic = true;
  t.tank.ddm['COD-05'] = { st: 'nav', why: 'Owner to confirm' }; t.tank.yearBuilt = 1971; t.updated = 2000;
  // the job's own per-inspection values
  j.tank.sg = 0.85; j.info.product = 'Jet A'; j.tank.ddm['SVC-03'] = { src: 'measured' };
  const d = recordDiff(j, t);
  for (const x of ['Drawing numbers and revisions', 'Hydrostatic tests', 'Tank characteristics', 'Year built / date erected']) assert.ok(d.includes(x), x + ' in ' + d.join(', '));
  assert.ok(d.length >= 7, d.join(', '));
  assert.deepEqual(diffFromTank(j, t).filter((x) => x === 'Tank data record'), ['Tank data record']);
  j.indications = migrate(fixture('demo')).indications; const inds = JSON.stringify(j.indications);
  takeRecord(j, t);
  assert.deepEqual(recordDiff(j, t), []);
  assert.equal(j.tank.dd.drawing_nos, 'D-101 rev 3'); assert.equal(j.shell.courses.find((c) => c.id === c0).dd.sd_orig, 'Spot');
  assert.equal(j.nozzles.find((n) => n.id === n0).dd.noz_repad, '150#'); assert.equal(j.tank.hist.hydro[0].date, '2019-05-02');
  assert.equal(j.tank.facts.seismic, true); assert.equal(j.tank.yearBuilt, 1971); assert.deepEqual(j.tank.ddm['COD-05'], { st: 'nav', why: 'Owner to confirm' });
  assert.equal(j.tank.sg, 0.85); assert.equal(j.info.product, 'Jet A'); assert.deepEqual(j.tank.ddm['SVC-03'], { src: 'measured' });
  assert.equal(j.tankSync, 2000);
  assert.ok(j.indications.length > 0); assert.equal(JSON.stringify(j.indications), inds, 'indications are not touched');
  // a light job (no shell) skips the per-course values
  const { shell: _s, ...lite } = j; t.shell.courses[0].dd.sd_orig = 'Full';
  assert.deepEqual(recordDiff(lite, t), []); assert.ok(recordDiff(j, t).length === 1);
});
