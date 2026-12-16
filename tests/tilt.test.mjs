// Tilt and settlement quick start (v3.45.0). The planar rules are hand-checked in S2 (small_handcheck.py) and Annex B
// in R5 (handcheck.py); these tests check the quick job, worked values and that the sheet prints what they return.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeQuickJob, quickMissing } from '../js/quick.js';
import { migrate } from '../js/model.js';
import { buildLayout } from '../js/geometry.js';
import { api653 } from '../js/calc.js';
import { buildReport } from '../js/report.js';
import { edgeEvalSmall, tiltEval } from '../js/smallcalc.js';
import { settleCalc } from '../js/settle.js';

const IN = 25.4, FT = 304.8;
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
const report = (job) => { const L = buildLayout(job); return buildReport(job, L, api653(job, L), { name: 'Test Co' }, [], {}); };
const at = (s, loc) => s.tilt.find((x) => x.loc === loc);

function planarJob() {
  const j = makeQuickJob('tilt', { tankId: 'TL-1', diameter: '30', height: '24', inspDate: '2026-12-10', inspector: 'J. Smith' });
  const el = { N: 0, E: 0.5, S: 1.0, W: 0.3 };
  for (const [k, v] of Object.entries(el)) at(j.small, k).elev = v * IN;
  j.small.edge[0].max = 0.5 * IN; j.small.edge[0].bo = 24 * IN; j.small.lim.edge = 1 * IN;
  j.small.lim.twist = 0.25 * IN;
  j.summary.narrative = 'Survey with the tank empty.';
  return migrate(j);
}

test('tilt: the quick start needs a diameter and makes a settlement-only job with the planar method', () => {
  assert.deepEqual(quickMissing('tilt', { tankId: 'A' }), ['Enter the tank diameter.']);
  const j = makeQuickJob('tilt', { tankId: 'A', diameter: '30', height: '24' });
  assert.equal(j.quick, 'tilt'); assert.deepEqual(j.scope, ['settle']); assert.equal(j.small.basis.settle, 'small');
  near(j.settle.H, 24 * FT); assert.equal(j.template, '');
});

test('tilt: planar method — worked values and the §10.5.2.1 limit', () => {
  const j = planarJob(), X = tiltEval(j), P = X.planar, D = 30 * FT, H = 24 * FT;
  const sx = ((0.5 - 0.3) * IN) / D, sy = ((0 - 1.0) * IN) / D;
  near(P.sx, sx); near(P.sy, sy);
  near(P.diff, Math.hypot(sx, sy) * D);
  near(P.twist, ((0 + 1.0) - (0.5 + 0.3)) / 4 * IN);
  near(P.plumbElev, Math.hypot(sx, sy) * H);
  near(P.freeboard, (Math.hypot(sx, sy) * D) / 2);
  near(P.lowDeg, ((Math.atan2(-sx, -sy) * 180) / Math.PI + 360) % 360); near(P.lowDeg, 360 - Math.atan(0.2) * 180 / Math.PI); // S highest: the low side near N, a little west
  near(X.plumbLim, Math.min(H / 100, 5 * IN)); assert.equal(X.limSrc, 'API 653 §10.5.2.1');
  assert.equal(X.status, 'Acceptable'); assert.equal(X.twistOk, true);
  assert.equal(edgeEvalSmall(j).rows[0].status, 'Acceptable');
});

test('tilt sheet: the planar sheet prints the readings and the values tiltEval returns', () => {
  const j = planarJob(), X = tiltEval(j), html = report(j);
  assert.match(html, /Tilt and Settlement Evaluation/);
  assert.doesNotMatch(html, /class="rp-cover/);
  assert.match(html, /1 Inputs[^]*4 Working[^]*5 Result/);
  const v = (k) => html.match(new RegExp(`<tr data-k="${k}">[^]*?data-c="v">([^<]*(?:<b>[^<]*</b>)?)`))[1];
  assert.match(v('diff'), new RegExp(`^${(X.planar.diff / IN).toFixed(2)} in`));
  assert.match(v('plumb'), new RegExp(`${(X.plumb / IN).toFixed(2)} in`));
  assert.match(html, /low side at \d+° from N/);
  assert.match(html, /Survey with the tank empty/); assert.match(html, /Prepared by<\/th><td>J\. Smith/);
  assert.match(html, /Edge settlement stations/);
});

test('tilt sheet: Annex B — the survey results, figure and per-station working from settleCalc', () => {
  const demo = migrate(JSON.parse(readFileSync(new URL('./fixtures/demo.json', import.meta.url), 'utf8')));
  const j = makeQuickJob('tilt', { tankId: 'TL-2', diameter: '120', height: '48' });
  j.tank.diameter = demo.tank.diameter; j.shell = demo.shell; j.settle = demo.settle; j.small.basis.settle = '653';
  const job = migrate(j), c = settleCalc(job), X = tiltEval(job);
  assert.equal(X.basis, '653'); assert.equal(X.annexB.fit.R2, c.fit.R2);
  const html = report(job);
  assert.match(html, /Shell settlement — API 653 Annex B/);
  assert.match(html, new RegExp(`data-k="R2"[^]*?data-c="v">${c.fit.R2.toFixed(3)}<`));
  assert.match(html, /class="setplan|<svg[^>]*setplan/);
  assert.match(html, /Cosine fit, U and S by station/);
  assert.equal((html.match(/<tr class="[^"]*"><td>\d+<\/td><td class="n">[\d.]+°/g) || []).length, c.pts.length);
});

test('tilt sheet: no readings yet prints without errors', () => {
  const j = migrate(makeQuickJob('tilt', { tankId: 'TL-3', diameter: '20' }));
  assert.match(report(j), /No tilt readings/);
});
