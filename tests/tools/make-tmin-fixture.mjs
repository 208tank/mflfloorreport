// Builds tests/tmin/tmin-imperial.json and tests/tmin/tmin-metric.json: t-min quick jobs (v3.44) used by the t-min
// tests, the report tests and the hand check. Run: node tests/tools/make-tmin-fixture.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { migrate } from '../../js/model.js';
import { makeQuickJob } from '../../js/quick.js';
import { utLocations, readingElevations, zKey, coursesWithElev } from '../../js/shell.js';

const IN = 25.4, FT = 304.8, T0 = 1797000000000;
let seq = 0; const id = (p) => `${p}${String(++seq).padStart(4, '0')}`;
mkdirSync(new URL('../tmin/', import.meta.url), { recursive: true });

/* ---- imperial: 40 ft x 32 ft, four courses, every kind of line ---- */
{
  const j = makeQuickJob('tmin', { units: 'imperial', tankId: 'TK-40', client: 'Prairie Midstream Ltd.', site: '04-12-045-23 W4M', inspDate: '2026-12-01', inspector: 'J. Smith', diameter: '40', height: '32' });
  j.id = 'tmin-imperial'; j.created = j.updated = T0; j.status.history = [{ stage: 'inspection', at: T0 }]; j.personnel[0].id = 'pe-1';
  Object.assign(j.info, { reportNo: 'TM-2026-01' });
  Object.assign(j.tank, { sg: 0.85, yearBuilt: '1996', code: 'API 650' });
  j.shell.matl = 'ASTM A516 Gr. 60';
  j.shell.courses = [[0.3125], [0.25], [0.25], [0.1875]].map(([t]) => ({ id: id('c'), h: 8 * FT, tNom: t * IN, tMin: null }));
  j.shell.courses[3].tMin = 0.1 * IN; // course 4: t-min entered
  const [c1, c2, c3, c4] = j.shell.courses;
  j.tmin.shell = {
    [c1.id]: { act: 0.28 * IN },                              // nominal over the years in service (2026 - 1996 = 30)
    [c3.id]: { act: 0.18 * IN, prev: 0.24 * IN, yrs: 10 },     // a previous reading 10 years before
    [c4.id]: { act: 0.186 * IN }                               // entered t-min
  };
  // course 2: no typed minimum: the lowest reading on its Shell UT grid (0.231 in)
  const locs = utLocations(j), zs = readingElevations(j), cw = coursesWithElev(j);
  const zc = zs.filter((z) => z >= cw[1].z0 && z < cw[1].z1);
  for (const l of locs) j.shell.rd[l.key] = {};
  locs.forEach((l, li) => { j.shell.rd[l.key][zKey(zc[0])] = 0.244 * IN; j.shell.rd[l.key][zKey(zc[2])] = (li === 1 ? 0.231 : 0.240) * IN; });
  j.tmin.lines = [
    { id: id('l'), comp: 'Fixed roof plate', loc: 'near the vent', tNom: 0.1875 * IN, prev: null, act: 0.12 * IN, tMin: 0.09 * IN, yrs: null, note: '' },
    { id: id('l'), comp: 'Nozzle N2 neck', loc: '6 o\'clock', tNom: 0.28 * IN, prev: null, act: 0.1 * IN, tMin: 0.12 * IN, yrs: null, note: '' },
    { id: id('l'), comp: 'Patch P-1', loc: 'course 1 at 90°', tNom: 0.3125 * IN, prev: 0.3 * IN, act: 0.3 * IN, tMin: 0.2 * IN, yrs: 5, note: '' }
  ];
  j.tmin.notes = 'Nozzle neck t-min from the owner\'s piping specification.';
  // floor (v3.48): bottom 0.25 in with an annular ring 0.3125 in; pits on both sides and in the critical zone
  Object.assign(j.tank, { tBottom: 0.25 * IN, tAnnular: 0.3125 * IN });
  Object.assign(j.calc, { Or: 10, mrtBottom: 0.1 * IN, mrtAnnular: 0.17 * IN, mflThresholdPct: 20 });
  j.tmin.floor = { on: true, annular: true, mfl: true, locs: [
    ['F1', 'bottom', 'ps', 0.17], ['F2', 'bottom', 'ss', 0.12], ['F3', 'bottom', 'ss', 0.16], ['F4', 'bottom', 'ps', 0.21],
    ['F5', 'annular', 'ss', 0.24], ['F6', 'critical', 'ps', 0.26], ['F7', 'bottom', 'gen', 0.2]].map(([label, area, side, t]) => ({ id: id('f'), label, area, side, rem: t * IN })),
  sc: [{ id: id('s'), name: 'As found', rule: 'none', below: null, lining: false, cp: false }, { id: id('s'), name: 'Repair for Or', rule: 'target', below: null, lining: false, cp: false },
    { id: id('s'), name: 'Repair and line', rule: 'target', below: null, lining: true, cp: false }, { id: id('s'), name: 'All below 0.18 in, CP', rule: 'below', below: 0.18 * IN, lining: false, cp: true }] };
  writeFileSync(new URL('../tmin/tmin-imperial.json', import.meta.url), JSON.stringify(migrate(j), null, 1));
}

/* ---- metric: 12 m x 9.6 m, three courses, years in service entered, SI t-min ---- */
{
  const j = makeQuickJob('tmin', { units: 'metric', tankId: 'V-12', client: 'Northern Water', site: 'Plant 2', inspDate: '2026-11-20', diameter: '12', height: '9.6' });
  j.id = 'tmin-metric'; j.created = j.updated = T0; j.status.history = [{ stage: 'inspection', at: T0 }];
  Object.assign(j.tank, { sg: 1.0, fillH: 9000, code: 'API 650' });
  j.tmin.yrs = 22;
  j.shell.matl = 'ASTM A516 Gr. 70';
  j.shell.courses = [[8], [6], [6]].map(([t]) => ({ id: id('c'), h: 3200, tNom: t, tMin: null }));
  const [c1, c2, c3] = j.shell.courses;
  j.tmin.shell = { [c1.id]: { act: 7.1 }, [c2.id]: { act: 2.2 }, [c3.id]: { act: 6.0 } };
  writeFileSync(new URL('../tmin/tmin-metric.json', import.meta.url), JSON.stringify(migrate(j), null, 1));
}
console.log('written');
