// Floor map DWG quick start (v3.46.0): the quick job, and the drawing sheet report with and without the API 653 floor
// evaluation. The evaluation itself is api653 (golden tests, R5 hand check); these tests check what the sheet prints.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeQuickJob, quickMissing } from '../js/quick.js';
import { migrate } from '../js/model.js';
import { buildLayout } from '../js/geometry.js';
import { api653 } from '../js/calc.js';
import { buildReport } from '../js/report.js';
import { fmt } from '../js/units.js';

const IN = 25.4, FT = 304.8;
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
const run = (job) => { const L = buildLayout(job), c = api653(job, L); return { L, c, html: buildReport(job, L, c, { name: 'Test Co' }, [], {}) }; };

function demoFloor(mrt) {
  const demo = migrate(JSON.parse(readFileSync(new URL('./fixtures/demo.json', import.meta.url), 'utf8')));
  const j = makeQuickJob('floor', { tankId: 'FL-1', diameter: '120', inspector: 'J. Smith' });
  for (const k of ['layout', 'plates', 'indications', 'features', 'nozzles', 'calc']) j[k] = structuredClone(demo[k]);
  Object.assign(j.tank, { diameter: demo.tank.diameter, tBottom: demo.tank.tBottom, tAnnular: demo.tank.tAnnular, height: demo.tank.height });
  j.shell = structuredClone(demo.shell);
  j.calc.dwgMrt = mrt;
  return migrate(j);
}

test('floor DWG: the quick start needs a diameter and builds the layout from the form', () => {
  assert.deepEqual(quickMissing('floor', { tankId: 'A' }), ['Enter the tank diameter.']);
  const j = makeQuickJob('floor', { units: 'imperial', tankId: 'A', diameter: '60', plateW: '6', plateL: '20', tBottom: '0.3125', annular: 'yes', annW: '24', tAnnular: '0.375' });
  assert.equal(j.quick, 'floor'); assert.deepEqual(j.scope, ['floor']); assert.equal(j.calc.dwgMrt, false);
  near(j.layout.plateW, 6 * FT); near(j.layout.plateL, 20 * FT); near(j.tank.tBottom, 0.3125 * IN);
  assert.equal(j.layout.annular, true); near(j.layout.annW, 24 * IN); near(j.tank.tAnnular, 0.375 * IN);
  const m = makeQuickJob('floor', { units: 'metric', tankId: 'B', diameter: '18', tBottom: '8' });
  assert.equal(m.layout.plateW, 2400, 'blank plate sizes keep the metric standard'); assert.equal(m.tank.tBottom, 8); assert.equal(m.layout.annular, false);
  assert.ok(buildLayout(migrate(j)).plates.length > 10);
});

test('floor DWG sheet: drawing and indications only — no evaluation, no repairs, no patches drawn', () => {
  const job = demoFloor(false), { L, c, html } = run(job);
  assert.match(html, /Floor Inspection — MFL Indications and UT Prove-up/);
  assert.doesNotMatch(html, /class="rp-cover/);
  assert.match(html, /class="dwg-tb"/, 'the drawing sheet with its title block');
  assert.match(html, /Not included: indications and prove-up only/);
  assert.doesNotMatch(html, /API 653 floor evaluation<\/h2>|Results by area|<th>Repair<\/th>|Patch plates<\/th>/);
  assert.doesNotMatch(html, /<g class="patches">|class="patchp/, 'no repair patch plates on the drawing (existing patches are floor features)');
  // every indication row prints the remaining thickness the calculation used
  for (const i of job.indications) {
    const a = c.per.get(i.id);
    const row = html.match(new RegExp(`<tr data-k="ind-${i.no}"[^>]*>([^]*?)</tr>`))?.[1];
    assert.ok(row, `indication ${i.no} listed`);
    assert.match(row, new RegExp(`data-c="rem">${a.rem == null ? '—' : fmt(a.rem, 't', job, false)}<`));
  }
  assert.doesNotMatch(html, /Patch plate<\/span>|>Repair<\/span>|class="rep( bad)?"/, 'no repair marks or legend items');
  assert.ok(L.plates.length > 0);
});

test('floor DWG sheet: with the evaluation ticked — results by area, repairs and the §4.4.5 calculation', () => {
  const job = demoFloor(true), { c, html } = run(job);
  assert.match(html, /API 653 floor evaluation/); assert.match(html, /Results by area/);
  for (const r of c.regions) assert.match(html, new RegExp(`data-k="area-${r.name}"[^]*?data-c="mrt">${r.MRT == null ? '—' : fmt(r.MRT, 't', job, false)}<`));
  assert.match(html, /<th>Repair<\/th>/);
  assert.match(html, /1 Inputs[^]*4 Working[^]*5 Result/);
  assert.match(html, /P-1/, 'the patch plates are listed');
  assert.match(html, /class="patchp/, 'and drawn');
  assert.match(html, /class="rep( bad)?"/, 'repair rings drawn'); assert.match(html, />Repair<\/span>/, 'and in the legend');
});

test('floor DWG sheet: an empty floor prints without errors', () => {
  const j = migrate(makeQuickJob('floor', { tankId: 'E', diameter: '30' }));
  assert.match(run(j).html, /No MFL indications recorded/);
});
