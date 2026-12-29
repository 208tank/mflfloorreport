// Quick start jobs (v3.43.0, schema 9).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUICK, convertToFull, isQuick, makeQuickJob, quickLabel, quickMissing, quickOf } from '../js/quick.js';
import { migrate, newJob, SCHEMA } from '../js/model.js';
import { jobCard } from '../js/cards.js';
import { isLocked } from '../js/app/revisions.js';
import { validateJobFile } from '../js/validate.js';

const FIX = new URL('./fixtures/', import.meta.url);

test('quick: four tools in Dashboard order, each with a label and description', () => {
  assert.deepEqual(QUICK.map((q) => q.k), ['floor', 'tilt', 'small', 'tmin']);
  for (const q of QUICK) { assert.ok(q.label && q.desc && q.icon); assert.equal(typeof q.ready, 'boolean'); }
  assert.ok(QUICK.find((q) => q.k === 'small').ready);
});

test('quick: a new job is a full job; schema 12 (13 since the tank data record)', () => {
  const j = newJob();
  assert.equal(j.quick, ''); assert.equal(isQuick(j), false); assert.equal(quickOf(j), '');
  assert.equal(SCHEMA, 13);
});

test('quick: small tank job from the start dialog — ft converted to mm, small template, in progress', () => {
  const j = makeQuickJob('small', { units: 'imperial', tankId: ' T-12 ', client: 'Acme', site: '01-02-003-04W5', inspDate: '2026-12-16', inspector: 'J. Smith', diameter: '12', height: '16.5', title: 'ins' });
  assert.equal(j.quick, 'small'); assert.ok(isQuick(j)); assert.equal(quickLabel(j), 'Small tank inspection');
  assert.equal(j.units, 'imperial');
  assert.equal(j.info.tankId, 'T-12'); assert.equal(j.info.client, 'Acme'); assert.equal(j.info.site, '01-02-003-04W5'); assert.equal(j.info.inspDate, '2026-12-16');
  assert.equal(j.tank.diameter, 3657.6); assert.equal(j.tank.height, 5029.2);
  assert.equal(j.template, 'small'); assert.equal(j.small.title, 'ins');
  assert.equal(j.status.stage, 'inspection'); assert.deepEqual(j.status.history.map((x) => x.stage), ['inspection']);
  assert.equal(j.personnel.length, 1); assert.equal(j.personnel[0].role, 'insp653'); assert.equal(j.personnel[0].name, 'J. Smith');
});

test('quick: metric job — m converted to mm; blank optional fields stay empty', () => {
  const j = makeQuickJob('small', { units: 'metric', tankId: 'V-1', diameter: '3.5', height: '' });
  assert.equal(j.units, 'metric'); assert.equal(j.tank.diameter, 3500); assert.equal(j.tank.height, null);
  assert.equal(j.personnel.length, 0); assert.equal(j.small.title, 'oos');
});

test('quick: the start dialog needs a tank ID, and a diameter for a small tank', () => {
  assert.deepEqual(quickMissing('small', {}), ['Enter a tank ID.', 'Enter the tank diameter.']);
  assert.deepEqual(quickMissing('small', { tankId: 'A', diameter: '0' }), ['Enter the tank diameter.']);
  assert.deepEqual(quickMissing('small', { tankId: 'A', diameter: '20' }), []);
  assert.deepEqual(quickMissing('tmin', { tankId: 'A' }), []);
  assert.throws(() => makeQuickJob('nope', { tankId: 'A' }));
});

test('quick: the flag survives migration and a job file round trip; unknown values become a full job', () => {
  const j = makeQuickJob('small', { tankId: 'T', diameter: '10' });
  assert.equal(migrate(structuredClone(j)).quick, 'small');
  assert.equal(migrate({ ...structuredClone(j), quick: 'banana' }).quick, '');
  assert.equal(migrate(JSON.parse(readFileSync(new URL('demo.json', FIX), 'utf8'))).quick, '');
});

test('quick: a Complete quick job is not locked; a Complete full job is', () => {
  const q = makeQuickJob('small', { tankId: 'T', diameter: '10' }), f = newJob();
  q.status.stage = 'complete'; f.status.stage = 'complete';
  assert.equal(isLocked(q), false); assert.equal(isLocked(f), true);
  convertToFull(q);
  assert.equal(q.quick, ''); assert.equal(isLocked(q), true);
});

test('quick: the Dashboard card carries the tool', () => {
  assert.equal(jobCard(makeQuickJob('small', { tankId: 'T', diameter: '10' })).quick, 'small');
  assert.equal(jobCard(newJob()).quick, '');
});

test('quick: a quick job file passes the job file checks with no problems', async () => {
  const j = makeQuickJob('small', { tankId: 'T', diameter: '10' });
  const r = await validateJobFile({ format: 'tank-floor-inspector', version: 1, saved: '2026-12-16T00:00:00.000Z', rev: 1, job: j, photos: [] }, { schema: SCHEMA, fileVersion: 2 });
  assert.deepEqual(r.errors, []); assert.deepEqual(r.warnings, []);
  assert.equal(r.job.quick, 'small');
});
