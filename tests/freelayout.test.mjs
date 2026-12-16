// Free floor layout (v3.49.0, schema 12).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adjacent, band, checkFree, cleanPlate, freeFromLayout, numberByPosition, plateLabel, resizeEdge, rotate, snapMove } from '../js/freelayout.js';
import { buildLayout, itemFloor } from '../js/geometry.js';
import { api653 } from '../js/calc.js';
import { migrate, newJob } from '../js/model.js';

const FT = 304.8, IN = 25.4;
const load = (f) => migrate(JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8')));
const near = (a, b, tol = 0.11) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

for (const f of ['demo.json', 'demo-rows.json', 'demo-measured.json', 'demo-metric-noannular.json']) {
  test(`free layout: converting ${f} keeps every plate, label, datum, indication position and the API 653 results`, () => {
    const job = load(f), L0 = buildLayout(job), c0 = api653(job, L0);
    const free = freeFromLayout(L0);
    const j1 = structuredClone(job); j1.layout = { ...j1.layout, mode: 'free', free };
    const L1 = buildLayout(j1), c1 = api653(j1, L1);
    const floor0 = L0.plates.filter((p) => p.kind === 'floor'), floor1 = L1.plates.filter((p) => p.kind === 'floor');
    assert.equal(floor1.length, floor0.length);
    for (const p of floor0) {
      const q = L1.byKey.get(p.key); assert.ok(q, `plate ${p.key} kept`);
      assert.equal(q.label, p.label); near(q.area, p.area, p.area * 1e-3 + 1);
      near(q.datum.x, p.datum.x); near(q.datum.y, p.datum.y);
    }
    for (const i of job.indications) {
      const a = itemFloor(L0, i), b = itemFloor(L1, i);
      if (!a) continue;
      near(b.x, a.x); near(b.y, a.y);
    }
    assert.deepEqual(c1.repairs.map((x) => x.id ?? x).sort(), c0.repairs.map((x) => x.id ?? x).sort());
    for (const g of c0.regions) { const h = c1.regions.find((x) => x.name === g.name); near(h.RT, g.RT, 1e-6); near(h.MRT, g.MRT, 1e-6); }
    assert.equal(L1.plates.filter((p) => p.kind === 'annular').length, L0.plates.filter((p) => p.kind === 'annular').length);
  });
}

test('free layout: a grid converted covers the floor with no gaps, overlaps or near misses', () => {
  const job = load('demo.json'), L = buildLayout({ ...job, layout: { ...job.layout, mode: 'grid' } });
  const ck = checkFree(freeFromLayout(L), L.Ri);
  assert.equal(ck.overlaps.length, 0); assert.equal(ck.gaps.length, 0); assert.equal(ck.nearMiss.length, 0); assert.equal(ck.outside.length, 0);
  assert.ok(ck.coverage > 0.999); assert.equal(ck.ok, true);
});

test('free layout: the check finds a missing plate, an overlap, a near miss and a plate off the floor', () => {
  const job = load('demo.json'), L = buildLayout({ ...job, layout: { ...job.layout, mode: 'grid' } }), free = freeFromLayout(L);
  const mid = free.findIndex((p) => Math.abs(p.x0 + p.w / 2) < p.w && Math.abs(p.y0 + p.h / 2) < p.h);
  const gone = free.filter((_, i) => i !== mid);
  const ckGap = checkFree(gone, L.Ri);
  assert.ok(ckGap.gaps.length > 0 && ckGap.coverage < 1);
  near(ckGap.gapArea, free[mid].w * free[mid].h, free[mid].w * free[mid].h * 0.15);
  const moved = free.map((p, i) => (i === mid ? { ...p, x0: p.x0 + 300 } : p));
  const ck2 = checkFree(moved, L.Ri);
  assert.ok(ck2.overlaps.some((o) => o.a === free[mid].id || o.b === free[mid].id));
  const nudged = free.map((p, i) => (i === mid ? { ...p, x0: p.x0 - 30, w: p.w } : p));
  assert.ok(checkFree(nudged, L.Ri).nearMiss.some((m) => (m.a === free[mid].id || m.b === free[mid].id) && Math.abs(m.gap - 30) < 0.5));
  assert.deepEqual(checkFree([...free, { id: 'far', x0: L.R * 2, y0: 0, w: 1000, h: 1000 }], L.Ri).outside, ['far']);
});

test('free layout: snapping a move, resizing an edge, rotating and adding beside', () => {
  const a = { id: 'a', x0: 0, y0: 0, w: 2400, h: 9000 }, b = { id: 'b', x0: 2450, y0: 40, w: 2400, h: 9000 };
  const r = snapMove([b], [a], -30, -30, 40); // b's left edge snaps to a's right edge (2400), its bottom to 0
  assert.equal(r.dx, -50); assert.equal(r.dy, -40); assert.equal(r.sx, 2400); assert.equal(r.sy, 0);
  assert.deepEqual(snapMove([b], [a], 500, 500, 40), { dx: 500, dy: 500, sx: null, sy: null }, 'nothing within reach: no snap');
  const t = resizeEdge(b, 'y1', 8990, [a], 40); // the top edge snaps to a's top (9000)
  assert.equal(t.plate.h, 9000 - 40); assert.equal(t.snapped, 9000);
  assert.equal(resizeEdge(b, 'x0', 99999, [], 10).plate.w, 25, 'never smaller than the minimum');
  assert.deepEqual(rotate(a), { ...a, w: 9000, h: 2400 });
  const right = adjacent({ ...a, row: 5, no: 3 }, 'right', 'n');
  assert.deepEqual([right.x0, right.y0, right.w, right.h, right.row, right.no], [2400, 0, 2400, 9000, 5, 4]);
  const up = adjacent({ ...a, row: 5, no: 3 }, 'up', 'u'); assert.deepEqual([up.y0, up.no], [9000, null]);
});

test('free layout: a band of vertical plates numbered row/plate, side stacks of horizontal plates, numbering by position', () => {
  const v = band({ n: 12, dir: 'v', width: 2400, length: 9000, cx: 0, cy: 0, row: 5, first: 2 });
  assert.equal(v.length, 12); assert.equal(v[0].x0, -14400); assert.equal(v[11].x0 + v[11].w, 14400);
  assert.deepEqual(v.map((p, i) => plateLabel(p, i)).slice(0, 3), ['5/2', '5/3', '5/4']);
  const hs = band({ n: 4, dir: 'h', width: 2250, length: 6000, cx: -17400, cy: 0, row: 2, first: 1 });
  assert.deepEqual(hs.map((p) => [p.w, p.h, p.row, p.no]), [[6000, 2250, 2, 1], [6000, 2250, 3, 1], [6000, 2250, 4, 1], [6000, 2250, 5, 1]]);
  assert.ok(hs[0].y0 > hs[3].y0, 'stacked top to bottom');
  const n = numberByPosition([v[2], v[0], v[1]], 9, 1);
  assert.deepEqual(n.map((p) => [p.id, p.no, p.row]), [[v[0].id, 1, 9], [v[1].id, 2, 9], [v[2].id, 3, 9]]);
  // the Silverwing-like floor: a band with its side stacks builds, and labels read row/plate
  const j = newJob('metric'); j.tank.diameter = 40000; j.layout.mode = 'free'; j.layout.free = [...v, ...hs];
  const L = buildLayout(j);
  assert.ok(L.byKey.get(v[0].id)); assert.equal(L.byKey.get(v[0].id).label, '5/2'); assert.equal(L.byKey.get(hs[3].id).label, '5/1');
  assert.ok(L.byKey.get(hs[0].id).cut || L.byKey.get(hs[0].id).area > 0);
});

test('free layout: stored plates are cleaned; a new job has an empty free layout; schema 12', () => {
  assert.equal(cleanPlate({ id: 'x', x0: 0, y0: 0, w: 0, h: 5 }), null);
  assert.equal(cleanPlate({ x0: 0, y0: 0, w: 1, h: 1 }), null);
  assert.deepEqual(cleanPlate({ id: 'x', x0: '1', y0: 2, w: 3, h: 4, row: '', no: 7 }), { id: 'x', x0: 1, y0: 2, w: 3, h: 4, row: null, no: 7, label: '' });
  const j = newJob(); assert.deepEqual(j.layout.free, []); assert.equal(j.schema, 12);
  // per-plate size overrides do not apply to free plates (a free plate is its own size)
  const k = newJob(); k.tank.diameter = 30 * FT; k.layout.mode = 'free'; k.layout.free = [{ id: 'p', x0: -1000, y0: -1000, w: 2000, h: 1000 }];
  k.plates = { p: { len: 9000, orient: 'v' } };
  const pl = buildLayout(k).byKey.get('p'); near(pl.bb.x1 - pl.bb.x0, 2000); near(pl.bb.y1 - pl.bb.y0, 1000); void IN;
});
