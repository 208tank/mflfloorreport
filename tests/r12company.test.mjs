// T6c: API 12R1 limits entered once as company settings; a job's own value overrides that one value; the source says
// which; full-report jobs can use API 12R1 intervals; tanks built to API 12A–12F get the 12R1 suggestion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrate } from '../js/model.js';
import { setCompany12R1, limOf, r12IntOf, suggest12R1 } from '../js/small.js';
import { tiltEval, edgeEvalSmall, smallCalc } from '../js/smallcalc.js';
import { nextInspections } from '../js/shellrates.js';
import { buildLayout } from '../js/geometry.js';
import { api653 } from '../js/calc.js';

const load = (p) => migrate(JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')));

test('T6c: company limits apply on the 12R1 basis; a job value overrides that value only', () => {
  const j = load('./small/small-tank.json');
  setCompany12R1({ plumb: 50, twist: 12, edge: 40, edgeDist: 300, refs: 'Co 12R1 5.x', edgeRefs: 'Co 12R1 6.y', ut: 5, ext: 1, int: 10, intRefs: 'Co 12R1 7.z' });
  j.small.basis.settle = '653'; assert.equal(limOf(j).plumb, j.small.lim.plumb, 'other bases: the job only');
  j.small.basis.settle = '12r1'; j.small.lim = { twist: null, plumb: null, edge: null, edgeDist: null, refs: '', edgeRefs: '' };
  let L = limOf(j); assert.equal(L.plumb, 50); assert.ok(L.co.plumb); assert.equal(L.refs, 'Co 12R1 5.x');
  let T = tiltEval(j); assert.equal(T.plumbLim, 50); assert.match(T.limSrc, /from the company settings \(Co 12R1 5\.x\)/);
  j.small.lim.plumb = 30; j.small.lim.refs = 'Job ref';
  L = limOf(j); assert.equal(L.plumb, 30); assert.ok(!L.co.plumb); assert.equal(L.twist, 12); assert.equal(L.refs, 'Job ref');
  T = tiltEval(j); assert.equal(T.plumbLim, 30); assert.match(T.limSrc, /entered \(Job ref\)/);
  const E = edgeEvalSmall(j); assert.equal(E.limit, 40); assert.equal(E.dist, 300); assert.match(E.src, /from the company settings \(Co 12R1 6\.y\)/);
  // intervals
  j.small.basis.intervals = '12r1'; j.small.r12int = { ut: null, ext: 3, int: null, refs: '' };
  const I = r12IntOf(j); assert.deepEqual([I.ut, I.ext, I.int], [5, 3, 10]); assert.ok(I.co.ut && !I.co.ext);
  const iv = smallCalc(j, buildLayout(j), api653(j, buildLayout(j))).intervals;
  assert.match(iv.ut.done.src, /company settings/); assert.match(iv.ext.done.src, /maximum entered/);
  setCompany12R1({}); assert.equal(r12IntOf(j).ut, null);
});

test('T6c: full-report jobs can take API 12R1 intervals; API 12 tanks get the suggestion', () => {
  const j = load('./fixtures/demo.json'), calc = api653(j, buildLayout(j));
  setCompany12R1({ ut: 5, ext: 1, int: 10, intRefs: 'Co ref' });
  j.small.basis.intervals = '12r1';
  const X = nextInspections(j, calc), by = (k) => X.rows.find((r) => r.key === k);
  assert.match(by('ext').basis, /API 12R1 maximum \(company settings, Co ref\)/);
  assert.ok(by('int').years <= 10); assert.match(by('int').basis, /API 12R1/);
  setCompany12R1({}); assert.match(nextInspections(j, calc).rows[0].basis, /not entered/);
  j.tank.code = 'API 12F'; assert.ok(suggest12R1(j)); j.tank.code = 'API 650'; assert.ok(!suggest12R1(j));
});
