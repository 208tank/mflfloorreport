// T6b: shell corrosion rates (long-term default, short-term, higher), remaining life, the next inspections and their
// last dates by scope, the floor age from the bottom installation date, and the previous minimums a new inspection takes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrate } from '../js/model.js';
import { courseSummary } from '../js/shell.js';
import { shellRates, nextInspections, floorAge, prevShellFrom, yearsInService, addYears } from '../js/shellrates.js';
import { jobFromTank, tankFromJob } from '../js/registry.js';
import { buildLayout } from '../js/geometry.js';
import { api653 } from '../js/calc.js';

const demo = () => migrate(JSON.parse(readFileSync(new URL('./fixtures/demo.json', import.meta.url), 'utf8')));
const close = (a, b, e = 1e-9) => Math.abs(a - b) < e;

test('T6b: long-term by default, short-term from the previous minimums, or the higher; RCA and remaining life', () => {
  const j = demo(), cs = courseSummary(j), svc = yearsInService(j).years;
  assert.ok(svc > 20 && svc < 30, String(svc));
  let R = shellRates(j);
  assert.equal(R.basis, 'lt');
  R.courses.forEach((c, i) => {
    const s = cs[i]; if (s.min === null) return;
    assert.ok(close(c.lt, Math.max(0, s.tNom - s.min) / svc)); assert.equal(c.st, null); assert.ok(close(c.cr, c.lt));
    assert.ok(close(c.rca, s.min - s.tMin));
    if (c.rca > 0 && c.cr > 0) assert.ok(close(c.rl, c.rca / c.cr));
  });
  // previous inspection 5 years earlier, 0.5 mm thicker on course 2
  const c2 = cs[1]; j.prevShell = { date: addYears(j.info.inspDate, -5), courses: { [c2.id]: c2.min + 0.5 } };
  R = shellRates(j); const r2 = R.courses[1];
  assert.ok(close(r2.st, 0.5 / R.prev.years, 1e-6)); assert.ok(close(R.prev.years, 5, 0.01));
  assert.ok(close(r2.cr, r2.lt), 'default stays long-term');
  j.calc.shellRate = 'st'; assert.ok(close(shellRates(j).courses[1].cr, r2.st));
  assert.match(shellRates(j).courses[0].crSrc, /long-term \(no short-term rate\)/);
  j.calc.shellRate = 'max'; assert.ok(close(shellRates(j).courses[1].cr, Math.max(r2.lt, r2.st)));
  // the governing course has the shortest remaining life
  const G = shellRates(j).gov, rls = shellRates(j).courses.filter((c) => c.rl !== null).map((c) => c.rl);
  assert.equal(G.rl, Math.min(...rls));
});

test('T6b: next inspections — last dates from this job for what is in scope, else the tank record', () => {
  const j = demo(), calc = api653(j, buildLayout(j));
  let X = nextInspections(j, calc, '2026-12-29');
  const by = (k) => X.rows.find((r) => r.key === k);
  assert.equal(by('int').last, j.info.inspDate); assert.equal(by('int').years, Math.min(j.calc.Or, 20));
  assert.equal(by('int').due, addYears(j.info.inspDate, by('int').years));
  assert.match(by('ut').basis, /below t-min: evaluate per §4\.3\.2/, 'demo course 1 is below t-min');
  // a floor-only job: external and UT from the tank data record; RBI and RPB for the internal interval
  j.scope = ['floor']; j.tank.dd.prev_ext = '2024-06-01'; j.tank.dd.prev_ut = '2022-06-01';
  X = nextInspections(j, calc, '2026-12-29');
  assert.equal(by('ext').last, '2024-06-01'); assert.equal(by('ext').lastSrc, 'tank data record'); assert.equal(by('ext').due, addYears('2024-06-01', 5));
  assert.equal(by('ut').years, null);
  j.calc.Or = 25; j.tank.rpb = false; assert.equal(nextInspections(j, calc).rows.find((r) => r.key === 'int').years, 20);
  j.tank.rpb = true; assert.equal(nextInspections(j, calc).rows.find((r) => r.key === 'int').years, 25);
  j.calc.rbi = true; j.calc.Or = 35; j.tank.dd.rbi_ref = 'RBI-77'; const r = nextInspections(j, calc).rows.find((x) => x.key === 'int');
  assert.equal(r.years, 35); assert.match(r.basis, /RBI-77/);
  j.tank.hist.deferrals = [{ id: 'd', date: '2025-01-10', defer: 'to 2027' }]; assert.equal(nextInspections(j, calc).deferral.defer, 'to 2027');
});

test('T6b: floor age from the bottom installation date; a new inspection takes the previous shell minimums', () => {
  const j = demo(); j.info.inspDate = '2026-06-01';
  j.tank.dd.btm_dates = 'Original 2001; replaced 2015-06-01'; assert.deepEqual(floorAge(j), { years: 11, src: 'bottom installed 2015-06-01' });
  j.tank.dd.btm_dates = ''; assert.match(floorAge(j).src, /year built/);
  const t = tankFromJob(j), k = jobFromTank(t, { scope: ['shell'], last: j });
  const p = prevShellFrom(j);
  assert.deepEqual(k.prevShell, p); assert.equal(k.prevShell.date, '2026-06-01');
  assert.ok(Object.keys(p.courses).length >= 1);
});
