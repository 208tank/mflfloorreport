// t-min hand check, step 1: export the t-min fixtures' raw inputs and the app's results to JSON, for the independent
// recalculation in tmin_handcheck.py. The allowable stresses and joint efficiency of each course are taken from the app
// (Table 4.1 / 4.2 lookups, checked in the R5 hand check); everything else is recalculated.
// Run: node tests/handcheck/tmin-export.mjs && python3 tests/handcheck/tmin_handcheck.py
import { readFileSync, writeFileSync } from 'node:fs';
import { migrate } from '../../js/model.js';
import { tminCalc } from '../../js/tmin.js';
import { courseSummary } from '../../js/shell.js';

const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => (k === 'd' ? undefined : v === Infinity ? 'inf' : v)));
const out = {};
for (const f of ['imperial', 'metric']) {
  const job = migrate(JSON.parse(readFileSync(new URL(`../tmin/tmin-${f}.json`, import.meta.url), 'utf8')));
  const r = tminCalc(job);
  out[f] = {
    units: job.units, inspDate: job.info.inspDate, tank: job.tank, tmin: job.tmin,
    courses: job.shell.courses.map((c, i) => ({ ...c, Sd: r.courses[i].d.Sd, St: r.courses[i].d.St, SdMPa: r.courses[i].d.SdMPa, StMPa: r.courses[i].d.StMPa, E: r.courses[i].d.Ej })),
    // every Shell UT grid reading with its elevation, so the course minimum is found independently
    grid: Object.values(job.shell.rd).flatMap((m) => Object.entries(m).map(([z, v]) => [+z, v])),
    app: strip(r), appGrid: courseSummary(job).map((c) => c.min)
  };
}
writeFileSync(new URL('./tmin-inputs.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('exported');
