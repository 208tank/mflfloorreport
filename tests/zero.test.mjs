// v3.51: where 0° sits on the floor drawing (job.info.zeroAt). Plates and indications stay put; anything located
// by a tank angle (degree ring, nozzles, shell seams, critical zone and lower shell scans) turns with 0°.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLayout, itemFloor, northAt, polar, tankAngle, zeroAt } from '../js/geometry.js';
import { api653 } from '../js/calc.js';
import { migrate } from '../js/model.js';
import { renderMapSVG } from '../js/map.js';
import { czScanFloor } from '../js/floorut.js';
import { indicationsCSV } from '../js/export.js';

const load = (f) => migrate(JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8')));
const near = (a, b, tol = 0.11) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test('zeroAt: missing or bad is 0; any angle is brought into 0–360', () => {
  assert.equal(zeroAt({ info: {} }), 0);
  assert.equal(zeroAt({ info: { zeroAt: 'x' } }), 0);
  assert.equal(zeroAt({ info: { zeroAt: 30 } }), 30);
  assert.equal(zeroAt({ info: { zeroAt: -30 } }), 330);
  assert.equal(zeroAt({ info: { zeroAt: 390 } }), 30);
});

test('tankAngle: a floor point is measured clockwise from the turned 0°', () => {
  const j = { info: { zeroAt: 90 } };
  const [x, y] = polar(1000, 90); // drawn at the right of the drawing = where 0° now is
  near(tankAngle(j, x, y), 0);
  const [x2, y2] = polar(1000, 180);
  near(tankAngle(j, x2, y2), 90);
  const [x3, y3] = polar(1000, 45);
  near(tankAngle(j, x3, y3), 315);
});

test('turning 0° leaves plates, indications and the API 653 results alone', () => {
  const a = load('demo.json'), b = structuredClone(a); b.info.zeroAt = 37.5;
  const La = buildLayout(a), Lb = buildLayout(b), ca = api653(a, La), cb = api653(b, Lb);
  assert.deepEqual(Lb.plates.map((p) => [p.key, p.label, Math.round(p.area)]), La.plates.map((p) => [p.key, p.label, Math.round(p.area)]));
  for (const i of a.indications) { const p = itemFloor(La, i), q = itemFloor(Lb, i); if (p) { near(q.x, p.x); near(q.y, p.y); } }
  assert.equal(cb.repairs.length, ca.repairs.length);
  assert.deepEqual(cb.regions.map((r) => r.MRT), ca.regions.map((r) => r.MRT));
});

test('the map: the 0° label, nozzles and the 0° pointer turn; plate labels do not', () => {
  const a = load('demo.json'), b = structuredClone(a); b.info.zeroAt = 90;
  const La = buildLayout(a), sa = renderMapSVG(a, La, { calc: api653(a, La) }), sb = renderMapSVG(b, La, { calc: api653(b, La) });
  const lab = (svg) => { const m = svg.match(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*class="zero">/); return [+m[1], +m[2]]; };
  const [ax, ay] = lab(sa), [bx, by] = lab(sb);
  near(ax, 0, 1); assert.ok(ay < 0, '0° at the top before');
  assert.ok(bx > 0, '0° at the right after'); near(by, 0, 1);
  assert.ok(!sa.includes('zero-mark'), 'no pointer when 0° is at the top');
  assert.ok(sb.includes('zero-mark'), 'a pointer marks the turned 0°');
  const plab = (svg) => svg.match(/<g class="plabels">[\s\S]*?<\/g>/)[0];
  assert.equal(plab(sb), plab(sa));
  // MH1 is at 0°: its label sits right of the shell, not above it
  const mh = (svg) => { const m = svg.match(/data-nozzle="[^"]+"><path[^>]*\/><path[^>]*\/><text x="([-\d.]+)" y="([-\d.]+)"[^>]*>MH1</); return [+m[1], +m[2]]; };
  const [mx, my] = mh(sb); assert.ok(mx > La.R, 'MH1 right of the shell'); near(my, 0, 1);
});

test('critical zone scans are placed from the turned 0°; indication angles in the CSV are tank angles', () => {
  const j = load('demo.json'), L = buildLayout(j);
  const p0 = czScanFloor(j, L, 0); j.info.zeroAt = 90; const p1 = czScanFloor(j, L, 0);
  assert.ok(p0.y > 0 && Math.abs(p0.x) < 1); assert.ok(p1.x > 0 && Math.abs(p1.y) < 1);
  const k = structuredClone(j); delete k.info.zeroAt;
  const col = (job) => { const rows = indicationsCSV(job, L, api653(job, L)).split(/\r?\n/); const h = rows[0].split(','); const i = h.findIndex((x) => /θ|angle/i.test(x)); return { i, rows: rows.slice(1).filter(Boolean).map((r) => r.split(',')) }; };
  const A = col(k), B = col(j);
  assert.ok(A.i >= 0, 'angle column');
  const r = A.rows.findIndex((x) => x[A.i] !== '');
  near(((+A.rows[r][A.i] - 90) % 360 + 360) % 360, +B.rows[r][B.i], 0.11);
});

test('north arrow: none by default; follows 0°; or its own angle from 0° — drawn at north + zeroAt', () => {
  assert.equal(northAt({ info: {} }), null);
  assert.equal(northAt({ info: { northMode: 'follow', northAt: 40 } }), 0);
  assert.equal(northAt({ info: { northMode: 'set', northAt: -45 } }), 315);
  const j = load('demo.json'), L = buildLayout(j);
  assert.ok(!renderMapSVG(j, L, {}).includes('class="north"'), 'no arrow unless asked for');
  const dir = (job) => { const svg = renderMapSVG(job, L, {}); const g = svg.match(/<g class="north">[\s\S]*?<\/g>/)[0];
    const c = g.match(/<circle cx="([-\d.]+)" cy="([-\d.]+)"/), t = g.match(/<line x1="[-\d.]+" y1="[-\d.]+" x2="([-\d.]+)" y2="([-\d.]+)"/);
    const dx = +t[1] - +c[1], dy = -(+t[2] - +c[2]); return ((Math.atan2(dx, dy) * 180 / Math.PI) + 360) % 360; };
  j.info.zeroAt = 30; j.info.northMode = 'follow'; near(dir(j), 30, 1.5);
  j.info.northMode = 'set'; j.info.northAt = 90; near(dir(j), 120, 1.5);
  j.info.zeroAt = 0; near(dir(j), 90, 1.5);
});
