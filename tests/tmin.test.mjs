// t-min and remaining life (quick start tool, v3.44.0, schema 10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultTmin, floorCalc, floorScenario, lineLife, migrateTmin, newLine, newLoc, newScenario, serviceYears, tminCalc } from '../js/tmin.js';
import { makeQuickJob, QUICK } from '../js/quick.js';
import { migrate, newJob } from '../js/model.js';
import { buildLayout } from '../js/geometry.js';
import { api653 } from '../js/calc.js';
import { buildReport } from '../js/report.js';
import { rlText } from '../js/smallcalc.js';
import { fmt, fmtRate } from '../js/units.js';

const IN = 25.4, FT = 304.8;
const load = (f) => migrate(JSON.parse(readFileSync(new URL(`./tmin/tmin-${f}.json`, import.meta.url), 'utf8')));
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
const report = (job) => { const L = buildLayout(job); return buildReport(job, L, api653(job, L), { name: 'Test Co' }, [], {}); };

test('t-min: the quick start is ready and makes a shell-only job that opens on the tool', () => {
  assert.equal(QUICK.find((q) => q.k === 'tmin').ready, true);
  const j = makeQuickJob('tmin', { tankId: 'A' });
  assert.equal(j.quick, 'tmin'); assert.deepEqual(j.scope, ['shell']); assert.equal(j.template, '');
  const noIds = (t) => JSON.parse(JSON.stringify(t, (k, v) => (k === 'id' ? undefined : v)));
  assert.deepEqual(noIds(j.tmin), noIds(defaultTmin()));
  assert.deepEqual(noIds(newJob().tmin), noIds(defaultTmin()));
  assert.deepEqual(defaultTmin().floor.sc.map((x) => [x.rule, x.lining]), [['none', false], ['target', false], ['target', true]]);
});

test('t-min: job.tmin survives migration; damaged parts become empty', () => {
  const noIds = (t) => JSON.parse(JSON.stringify(t, (k, v) => (k === 'id' ? undefined : v)));
  assert.deepEqual(noIds(migrateTmin(null)), noIds(defaultTmin()));
  assert.deepEqual(noIds(migrateTmin({ shell: [], lines: 'x', notes: 5 })), noIds(defaultTmin()));
  const fl = migrateTmin({ floor: { on: true, locs: [{ id: 'a', area: 'bottom', side: 'ss', rem: 3 }, { id: 'b', area: 'roof', side: 'ss' }], sc: 'x' } }).floor;
  assert.equal(fl.on, true); assert.deepEqual(fl.locs.map((x) => x.id), ['a'], 'unknown areas dropped'); assert.equal(fl.sc.length, 3, 'scenarios back to the defaults');
  const t = { yrs: 12, shell: { c1: { act: 5 } }, lines: [newLine({ comp: 'Roof' }), null], notes: 'n' };
  const m = migrateTmin(t);
  assert.equal(m.yrs, 12); assert.deepEqual(m.shell, { c1: { act: 5 } }); assert.equal(m.lines.length, 1); assert.equal(m.notes, 'n');
  assert.equal(load('imperial').tmin.lines.length, 3);
});

test('t-min: years in service — entered, else the inspection year less a four-digit year built', () => {
  const j = newJob(); j.info.inspDate = '2026-12-01';
  assert.equal(serviceYears(j).years, null);
  j.tank.yearBuilt = 'built 1996 (nameplate)'; assert.equal(serviceYears(j).years, 30);
  j.tmin.yrs = 18; assert.deepEqual(serviceYears(j), { years: 18, src: 'entered' });
  j.tmin.yrs = 0; j.tank.yearBuilt = '2030'; assert.equal(serviceYears(j).years, null, 'a year built after the inspection is ignored');
});

test('t-min: corrosion rate and remaining life for one line', () => {
  const svc = { years: 20 };
  let r = lineLife({ tNom: 10, act: 8, tMin: 5 }, svc); // nominal over the years in service
  assert.equal(r.baseSrc, 'nominal'); assert.equal(r.years, 20); near(r.cr, 0.1); near(r.rl, 30); assert.deepEqual(r.need, []);
  r = lineLife({ tNom: 10, prev: 9, act: 8, tMin: 5 }, svc); // a previous reading needs its own years
  assert.equal(r.cr, null); assert.ok(r.need.includes('the years since the previous reading'));
  r = lineLife({ tNom: 10, prev: 9, act: 8, tMin: 5, yrs: 4 }, svc); near(r.cr, 0.25); near(r.rl, 12);
  r = lineLife({ tNom: 10, act: 10.4, tMin: 5 }, svc); assert.equal(r.cr, 0); assert.equal(r.rl, Infinity); assert.equal(rlText(r.rl, r.cr), '30 +');
  r = lineLife({ tNom: 10, act: 4, tMin: 5 }, svc); assert.equal(r.rl, 0, 'at or below t-min: no remaining life');
  r = lineLife({ act: 8 }, { years: null }); assert.deepEqual(r.need, ['the nominal thickness', 'the years in service', 't-min']);
});

test('t-min: imperial fixture — §4.3.3.1 t-min, grid minimum, entered t-min, intervals (worked values)', () => {
  const R = tminCalc(load('imperial'));
  const [c1, c2, c3, c4] = R.courses;
  near(c1.tMinCalc, ((2.6 * 31 * 40 * 0.85) / (25600 * 0.7)) * IN); // H = 32 ft fill less the course bottom
  near(c2.tMinCalc, ((2.6 * 23 * 40 * 0.85) / (25600 * 0.7)) * IN);
  near(c3.tMinCalc, 0.1 * IN); // the 0.100 in floor applies
  assert.equal(c4.tMinSet, 0.1 * IN); assert.equal(c4.tMinSrc, 'entered');
  assert.equal(c2.actSrc, 'Shell UT readings'); near(c2.act, 0.231 * IN);
  near(c1.cr, ((0.3125 - 0.28) / 30) * IN); // nominal over 30 years in service
  near(c3.cr, ((0.24 - 0.18) / 10) * IN); assert.equal(c3.baseSrc, 'previous reading');
  near(c3.rl, (0.18 - 0.1) / 0.006);
  assert.equal(R.gov.course, 3);
  near(R.intervals.ut.years, 0.08 / (2 * 0.006)); near(R.intervals.ext.years, 0.08 / (4 * 0.006));
  near(c1.fillProd, ((25600 * 0.7 * 0.28) / (2.6 * 40 * 0.85) + 1) * FT);
  near(c1.fillHydro, ((c1.d.St * 0.7 * 0.28) / (2.6 * 40) + 1) * FT);
  const [roof, neck, patch] = R.lines;
  near(roof.rl, (0.12 - 0.09) / ((0.1875 - 0.12) / 30)); assert.equal(roof.status, 'ok');
  assert.equal(neck.status, 'low'); assert.equal(neck.rl, 0);
  assert.equal(patch.cr, 0); assert.equal(patch.rl, Infinity);
  assert.equal(R.warnings.length, 1); assert.match(R.warnings[0], /Code edition not set: the joint efficiency is the default for API 650, E = 0.7/);
});

test('t-min: metric fixture — SI t-min, a reading below t-min, years entered', () => {
  const R = tminCalc(load('metric'));
  const [c1, c2] = R.courses;
  near(c1.tMinCalc, Math.max((4.9 * 12 * (9 - 0.3) * 1.0) / (c1.d.SdMPa * 0.7), 2.5));
  assert.equal(c2.tMinCalc, 2.5);
  assert.equal(R.svc.years, 22); near(c1.cr, (8 - 7.1) / 22);
  assert.equal(c2.status, 'below'); assert.equal(c2.rl, 0); assert.equal(R.gov.course, 2);
  assert.equal(R.intervals.ut.years, 0); assert.equal(R.intervals.ext.years, 0);
});

test('t-min: missing design data and years are reported, not guessed', () => {
  const j = makeQuickJob('tmin', { tankId: 'A' });
  j.shell.courses = [{ id: 'c1', h: 8 * FT, tNom: 0.25 * IN }];
  j.tmin.shell.c1 = { act: 0.2 * IN };
  const R = tminCalc(j);
  assert.equal(R.courses[0].tMinCalc, null); assert.equal(R.courses[0].tMin, null); assert.equal(R.courses[0].cr, null);
  assert.ok(R.warnings.some((w) => /diameter/.test(w)) && R.warnings.some((w) => /specific gravity/.test(w)) && R.warnings.some((w) => /years in service/.test(w)));
  assert.equal(R.intervals.ut.years, 5, 'rate not known: 5 years (§6.3.3.2)');
});

test('t-min report: the calculation sheet prints the calculated values, the working and the intervals', () => {
  for (const f of ['imperial', 'metric']) {
    const job = load(f), R = tminCalc(job), html = report(job);
    assert.match(html, /t-min and Remaining Life Calculation/);
    assert.doesNotMatch(html, /class="rp-cover/, 'no cover page');
    assert.match(html, /1 Inputs[^]*2 Assumptions[^]*3 References[^]*4 Working[^]*5 Result/);
    for (const c of R.courses) {
      const row = html.match(new RegExp(`<tr data-k="course-${c.course}">([^]*?)</tr>`))[1];
      assert.match(row, new RegExp(`data-c="act">${fmt(c.act, 't', job, false)}<`));
      assert.match(row, new RegExp(`data-c="cr">${fmtRate(c.cr, job, false)}<`));
      assert.match(row, new RegExp(`data-c="rl"><b>${rlText(c.rl, c.cr).replace('+', '\\+')}</b>`));
      if (c.tMinCalc != null && !c.tMinSet) assert.match(html, new RegExp(`data-k="tmin-${c.course}"[^]*?data-c="v">= ${fmt(c.tMinCalc, 't', job, false)}`));
    }
    const iv = html.match(/<tr data-k="iv-ut">([^]*?)<\/tr>/)[1];
    assert.match(iv, new RegExp(`data-c="v">${String(Math.round(R.intervals.ut.years * 10) / 10)}<`));
    assert.match(iv, new RegExp(R.intervals.ut.date));
  }
  const imp = report(load('imperial'));
  assert.match(imp, /Nozzle N2 neck/); assert.match(imp, /Below t-min/);
  assert.match(imp, /owner&#39;s piping specification|owner's piping specification/);
  assert.match(imp, /Prepared by<\/th><td>J\. Smith/);
  assert.match(report(load('metric')), /Below t-min — evaluate per §4\.3\.2/);
});

test('t-min report: other jobs print as before', () => {
  const job = migrate(JSON.parse(readFileSync(new URL('./fixtures/demo.json', import.meta.url), 'utf8')));
  assert.doesNotMatch(report(job), /t-min and Remaining Life Calculation/);
});

/* ------------------------------------------------------------------------------ floor (v3.48) --- */

function floorJob() {
  const j = makeQuickJob('tmin', { units: 'imperial', tankId: 'F', inspDate: '2026-12-01' });
  j.tank.tBottom = 0.25 * IN; j.tmin.yrs = 20; j.calc.Or = 10; j.calc.mrtBottom = 0.1 * IN; j.calc.mflThresholdPct = 20;
  j.tmin.floor.on = true;
  j.tmin.floor.locs = [newLoc({ id: 'p1', label: 'P1', side: 'ps', rem: 0.19 * IN }), newLoc({ id: 's1', label: 'S1', side: 'ss', rem: 0.13 * IN }), newLoc({ id: 's2', label: 'S2', side: 'ss', rem: 0.2 * IN })];
  return j;
}

test('t-min floor: as found, repaired for Oᵣ, and lined — worked values (§4.4.5)', () => {
  const j = floorJob(), FC = floorCalc(j), [asf, rep, lined] = FC.scenarios;
  // as found: StPr = 0.06 / 20 = 0.003; UPr = max(0.12 / 20, threshold 0.25 × 20 % / 20 = 0.0025) = 0.006 in/yr
  near(asf.StPr, 0.003 * IN); near(asf.UPr, 0.006 * IN); assert.equal(asf.upFrom.id, 's1');
  const b = asf.areas.find((a) => a.k === 'bottom');
  near(b.RT, 0.13 * IN); near(b.MRT, (0.13 - 10 * 0.009) * IN); assert.equal(b.ok, false);
  near(asf.life, (0.13 - 0.1) / 0.009); assert.equal(asf.repaired.length, 0);
  // repair what fails at Oᵣ = 10: S1 (0.13 − 0.09 = 0.04 < 0.10) is repaired; its soil-side rate stays in UPr
  assert.deepEqual(rep.repaired.map((l) => l.id), ['s1']);
  near(rep.UPr, 0.006 * IN, 1e-9); near(rep.StPr, 0.003 * IN);
  const rb = rep.areas.find((a) => a.k === 'bottom');
  near(rb.RT, 0.19 * IN); near(rb.MRT, (0.19 - 0.09) * IN); assert.equal(rep.ok, true);
  near(rep.life, (0.19 - 0.1) / 0.009); near(rep.interval, 10); assert.equal(rep.due, '2036-12-01');
  // repaired and lined: StPr = 0 → life (0.19 − 0.10) / 0.006 = 15 years
  assert.equal(lined.StPr, 0); near(lined.life, 15);
  // repair all below 0.20 in: P1 and S1
  const below = floorScenario(j, newScenario({ rule: 'below', below: 0.2 * IN }));
  assert.deepEqual(below.repaired.map((l) => l.id).sort(), ['p1', 's1']);
  // CP and lining: no rates, no loss → life unlimited, interval capped at 20 (30 with an RPB)
  const both = floorScenario(j, newScenario({ rule: 'below', below: 0.2 * IN, lining: true, cp: true }));
  assert.equal(both.K, 0); assert.equal(both.life, Infinity); assert.equal(both.interval, 20);
  j.tank.rpb = true; assert.equal(floorScenario(j, newScenario({ rule: 'below', below: 0.2 * IN, lining: true, cp: true })).interval, 30);
});

test('t-min floor: "repair what fails at Oᵣ" gives the same repairs, rates and MRT as the app’s API 653 evaluation', () => {
  const demo = migrate(JSON.parse(readFileSync(new URL('./fixtures/demo.json', import.meta.url), 'utf8')));
  demo.indications = demo.indications.filter((i) => i.result !== 'both'); demo.floorUT = undefined; demo.plates = {};
  const j = migrate(demo), L = buildLayout(j), c = api653(j, L);
  const locs = j.indications.map((i) => { const a = c.per.get(i.id); return a.counts && a.rem != null ? newLoc({ id: i.id, label: i.no, area: a.critical ? 'critical' : a.region, side: a.top > 0 ? 'ps' : a.bot > 0 ? 'ss' : 'gen', rem: a.rem }) : null; }).filter(Boolean);
  j.tmin.floor = { on: true, annular: L.Ri < L.R, mfl: true, locs, sc: [] };
  const r = floorScenario(j, newScenario({ rule: 'target' }), { years: j.calc.years });
  near(r.StPr, c.StPr); near(r.UPr, c.UPr);
  assert.deepEqual(r.repaired.map((l) => l.id).sort(), c.repairs.map((x) => x.id ?? x).sort());
  for (const g of c.regions) { const a = r.areas.find((x) => x.k === g.name); near(a.RT, g.RT); near(a.MRT, g.MRT); near(a.limit, g.limit); near(a.OrMax, Math.max(0, g.OrMax)); }
});

test('t-min floor: missing years are reported and the scenarios are not evaluated', () => {
  const j = floorJob(); j.tmin.yrs = null;
  const FC = floorCalc(j);
  assert.ok(FC.warnings.some((w) => /years in service/.test(w)));
  assert.ok(FC.scenarios.every((r) => r.noBasis && r.life === null));
});

test('t-min report: the floor scenarios print what floorCalc returns, with the working', () => {
  const j = floorJob(), FC = floorCalc(j), html = report(migrate(j));
  assert.match(html, /Floor — API 653 §4\.4\.5/); assert.match(html, /Floor repair scenarios at the target interval/);
  FC.scenarios.forEach((r, i) => {
    const row = html.match(new RegExp(`<tr data-k="sc-${i + 1}">([^]*?)</tr>`))[1];
    assert.match(row, new RegExp(`data-c="up">${fmtRate(r.UPr, j, false)}<`));
    assert.match(row, new RegExp(`data-c="life"><b>${Math.round(r.life * 10) / 10}</b>`));
  });
  assert.match(html, /Repair round 1/); assert.match(html, /Repair and line the floor/);
});
