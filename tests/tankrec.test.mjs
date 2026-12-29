// Tank data record appendix (T4): every applicable required field is printed with its value or "Not available",
// recommended fields only when recorded, conditions that don't apply are left out, and the values are the record's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrate } from '../js/model.js';
import { TANK_FIELDS, isTankField, homeOf, statusOf, tankCalc, valueOf, kindOf } from '../js/tankdata.js';
import { tankRecordApp, valText } from '../js/report/tankrec.js';
import { numbering } from '../js/report/frame.js';
import { buildReport } from '../js/report.js';
import { buildLayout } from '../js/geometry.js';
import { api653 } from '../js/calc.js';

const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function job() {
  const j = migrate(fixture('demo'));
  j.tank.dd.drawing_nos = 'D-101 rev 3 <draft>'; j.tank.ddm['IDN-11'] = { src: 'drawing' };
  j.tank.ddm['COD-05'] = { st: 'nav', why: 'Owner to confirm' };
  j.tank.facts.seismic = false; j.tank.hist.hydro = [{ id: 'h1', date: '2019-05-02' }];
  return j;
}

test('T4: the appendix prints each applicable tank field once, with the record\'s value or Not available', () => {
  const j = job(), calc = api653(j, buildLayout(j)), C = tankCalc(j, calc);
  const html = tankRecordApp({ job: j, N: numbering(), calc }), t = text(html);
  for (const f of TANK_FIELDS.filter(isTankField)) {
    const s = statusOf(j, f, C), hm = homeOf(f), lab = esc(f.label);
    if (hm.list) continue;
    const has = html.includes(`<td>${lab}`) || html.includes(`<td>${lab}<br>`);
    if (s === 'hidden') { assert.ok(!html.includes(`<td>${lab}</td>`), `${f.id} does not apply but is printed`); continue; }
    if (f.req === 'Recommended' && ['missing', 'ask'].includes(s)) { assert.ok(!html.includes(`<td>${lab}</td>`), `${f.id} recommended and empty but printed`); continue; }
    if (hm.course && !(j.shell?.courses || []).length) continue;
    assert.ok(has, `${f.id} ${f.label} (${s}) missing from the appendix`);
    if (s === 'ok' && !hm.course && !hm.nozzle) {
      const v = valText(valueOf(j, f, C), kindOf(f), j);
      const row = html.split('<tr>').find((r) => r.includes(`<td>${lab}</td>`));
      assert.ok(row.includes(v), `${f.id}: ${v} not in ${row}`);
    }
  }
  assert.match(t, /Drawing numbers and revisions D-101 rev 3 <draft> Drawing/);
  assert.ok(html.includes('D-101 rev 3 &lt;draft&gt;'), 'escaped');
  assert.match(t, /Not available Not available — Owner to confirm/);
  assert.match(t, /Seismic design applies No/);
  assert.match(t, /Hydrostatic tests .*2019-05-02/);
  assert.match(t, /\d+ of \d+ required fields are recorded, 1 marked not available\. Printed as Not available ?: \d+ required fields with no value and \d+ conditional fields whose condition is not recorded/);
  // the rates come from the floor evaluation and are marked calculated
  assert.ok(html.includes('Calculated'));
});

test('T4: the full report has the appendix (on by default, can be switched off) and chapter 2 points to it', () => {
  const j = job(), L = buildLayout(j), c = api653(j, L);
  const on = buildReport(j, L, c, { name: 'Co' }, [], {});
  assert.match(on, /Tank data record/); assert.match(on, /in the appendix "Tank data record": \d+ of \d+ required fields recorded/);
  const off = buildReport(j, L, c, { name: 'Co' }, [], { layout: { off: ['plates', 'tankrec'] } });
  assert.doesNotMatch(off, /rp-ch[^>]*>[^<]*<[^>]*>[^<]*Tank data record/); assert.doesNotMatch(off, /appendix "Tank data record"/);
});

test('T4: the small tank and quick-start reports print the appendix only when it is switched on', async () => {
  const { buildSmallReport } = await import('../js/report/small.js');
  const { buildTiltReport } = await import('../js/report/tilt.js');
  const { buildTminReport } = await import('../js/report/tmin.js');
  const { buildFloorDwgReport } = await import('../js/report/floordwg.js');
  const sm = migrate(JSON.parse(readFileSync(new URL('./small/small-tank.json', import.meta.url), 'utf8')));
  sm.tank.dd.drawing_nos = 'SM-7';
  const L = buildLayout(sm), c = api653(sm, L);
  const builds = {
    small: (o) => buildSmallReport(sm, L, c, { name: 'Co' }, [], o),
    tilt: (o) => buildTiltReport(sm, { name: 'Co' }, o),
    tmin: (o) => buildTminReport(sm, { name: 'Co' }, o),
    floor: (o) => buildFloorDwgReport(sm, L, c, { name: 'Co' }, [], o),
  };
  for (const [k, b] of Object.entries(builds)) {
    assert.ok(!b({}).includes('id="app-tankrec"'), `${k}: off by default`);
    const on = b({ tankRecOther: true });
    assert.ok(on.includes('id="app-tankrec"'), `${k}: printed when switched on`);
    assert.match(on, /SM-7/, k);
  }
});
