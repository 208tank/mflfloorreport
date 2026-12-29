// Tank data workbook (T5): values go out in the tank's units and come back as the same stored values; cells that
// can't be read are reported, not guessed; the workbook is built for a registry tank and a job.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrate } from '../js/model.js';
import { FIELD, TANK_FIELDS, isTankField, kindOf } from '../js/tankdata.js';
import { exportVal, parseVal, buildTankXlsx } from '../js/tankxlsx.js';
import { tankFromJob } from '../js/registry.js';

const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const close = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

test('T5: every kind of value round-trips through the sheet in imperial and metric units', () => {
  const samples = { big: 12192, small: 152.4, t: 6.35, rate: 0.127, temp: 93.3, pg: 2.5, stress: 137.9, psi: 30000, vol: 1590, flow: 120, force: 4448, load: 1.2, area: 81.07, modulus: 2.5e6, speed: 45, num: 12.5, int: 3, deg: 45, yr: 1971, yn: true, text: 'Spot RT, top course', date: '2019-05-02' };
  for (const units of ['imperial', 'metric']) {
    const job = { units }, seen = new Set();
    for (const f of TANK_FIELDS.filter(isTankField)) {
      const k = kindOf(f); if (seen.has(k) || !(k in samples)) continue; seen.add(k);
      const v = samples[k], cell = exportVal(v, f, job), back = parseVal(cell, f, job);
      assert.ok(!back.bad, `${units} ${k} (${f.id}): ${JSON.stringify(back)}`);
      if (typeof v === 'number') assert.ok(close(back.v, v), `${units} ${k} ${f.id}: ${v} → ${cell} → ${back.v}`); else assert.deepEqual(back.v, v, `${units} ${k}`);
    }
    assert.ok(seen.size >= 10, [...seen].join(' '));
  }
});

test('T5: cells that cannot be read are reported, blanks are skipped, Excel dates and Yes / No are understood', () => {
  const job = { units: 'imperial' }, D = FIELD.get('GEO-01'), YN = FIELD.get('FDN-09'), M = FIELD.get('COD-03');
  assert.ok(parseVal('about 120', D, job).bad); assert.ok(parseVal('', D, job).skip);
  assert.ok(close(parseVal('120', D, job).v, 36576)); assert.ok(close(parseVal(120, D, job).v, 36576));
  assert.equal(parseVal('y', YN, job).v, true); assert.equal(parseVal('No', YN, job).v, false); assert.ok(parseVal('maybe', YN, job).bad);
  assert.deepEqual(parseVal('A; C', M, job).v, ['A', 'C']); assert.ok(parseVal('A; Z9', M, job).bad);
  const date = TANK_FIELDS.find((f) => isTankField(f) && kindOf(f) === 'date');
  if (date) assert.equal(parseVal(43587, date, job).v, '2019-05-02');
});

test('T5: the workbook is made for a job and for its registry tank', async () => {
  const j = migrate(fixture('demo')); j.tank.dd.drawing_nos = 'D-101'; j.tank.hist.hydro = [{ id: 'h', date: '2019-05-02' }];
  for (const t of [j, tankFromJob(j)]) {
    const blob = await buildTankXlsx(t), buf = new Uint8Array(await blob.arrayBuffer());
    assert.equal(String.fromCharCode(buf[0], buf[1]), 'PK');
    assert.ok(buf.length > 4000);
  }
});
