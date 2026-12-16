// Free floor layout (v3.49.0, schema 12): every bottom plate is its own rectangle, placed by hand — for floors the
// row builders can't describe (vertical plates in bands with horizontal sketch plates stacked beside them, ragged band
// ends, replaced sections). layout.mode = 'free', layout.free = [{ id, x0, y0, w, h, row, no, label }] in floor
// millimetres (origin at the tank centre, +x right, +y up toward 0°; w along x, h along y). A plate's id is its key, so
// converting a layout keeps every indication, feature and plate setting on its plate. No browser APIs.
//
// Labels: "row/plate" (Silverwing style, e.g. 9/14) when the plate has a row and a plate number, else its stored label
// (kept from the layout it was converted from), else P1, P2 … in list order.

let seq = 0;
export const fid = () => 'fp' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
const r1 = (v) => Math.round(v * 10) / 10;

/** A clean copy of a stored free plate (or null when it is not usable). */
export function cleanPlate(p) {
  if (!p || typeof p !== 'object' || !p.id) return null;
  const w = num(p.w), h = num(p.h), x0 = num(p.x0), y0 = num(p.y0);
  if (!(w > 0) || !(h > 0) || x0 === null || y0 === null) return null;
  return { id: String(p.id), x0, y0, w, h, row: num(p.row), no: num(p.no), label: typeof p.label === 'string' ? p.label : '' };
}

export const plateLabel = (p, i) => (p.row != null && p.no != null ? `${p.row}/${p.no}` : p.label || `P${i + 1}`);
export const orientOf = (p) => (p.h > p.w ? 'v' : 'h');

/** Free plates from a built layout (the floor plates, as drawn): same keys, rectangles and labels. */
export function freeFromLayout(layout) {
  return layout.plates.filter((p) => p.kind === 'floor' && p.rect).map((p) => ({
    id: p.key, x0: r1(p.rect.x0), y0: r1(p.rect.y0), w: r1(p.rect.x1 - p.rect.x0), h: r1(p.rect.y1 - p.rect.y0),
    row: null, no: null, label: p.autoLabel || ''
  }));
}

/** The plate's four edges as numbers. */
export const edges = (p) => ({ x0: p.x0, x1: p.x0 + p.w, y0: p.y0, y1: p.y0 + p.h });

/**
 * Snap a move. moving: the plates being dragged (their positions before the drag); others: every other plate;
 * dx, dy: the raw move (mm); tol: snap distance (mm). An edge of the moving group snaps to an edge of another plate
 * (and to the tank centre lines) when within tol; x and y snap separately, so corners meet corners.
 * Returns { dx, dy, sx, sy } — the snapped move and the lines snapped to (null when none).
 */
export function snapMove(moving, others, dx, dy, tol) {
  // every edge of every moving plate can snap, not just the group's outline
  const mx = [...new Set(moving.flatMap((p) => [p.x0, p.x0 + p.w]))], my = [...new Set(moving.flatMap((p) => [p.y0, p.y0 + p.h]))];
  const tx = [0, ...others.flatMap((p) => [p.x0, p.x0 + p.w])], ty = [0, ...others.flatMap((p) => [p.y0, p.y0 + p.h])];
  const best = (mine, targets, d) => {
    let out = null;
    for (const m of mine) for (const t of targets) {
      const s = t - (m + d);
      if (Math.abs(s) <= tol && (!out || Math.abs(s) < Math.abs(out.s))) out = { s, line: t };
    }
    return out;
  };
  const bx = best(mx, tx, dx), by = best(my, ty, dy);
  return { dx: dx + (bx ? bx.s : 0), dy: dy + (by ? by.s : 0), sx: bx ? bx.line : null, sy: by ? by.line : null };
}

/**
 * Move one edge of a plate to a new position (mm), snapping it to other plates' edges and the centre lines within tol.
 * edge: 'x0' | 'x1' | 'y0' | 'y1'. The plate keeps at least `min` (mm) in that direction. Returns the new plate.
 */
export function resizeEdge(p, edge, pos, others, tol, min = 25) {
  const vertical = edge[0] === 'x';
  const targets = [0, ...others.flatMap((o) => (vertical ? [o.x0, o.x0 + o.w] : [o.y0, o.y0 + o.h]))];
  let best = null;
  for (const t of targets) if (Math.abs(t - pos) <= tol && (best === null || Math.abs(t - pos) < Math.abs(best - pos))) best = t;
  const v = best ?? pos, e = edges(p), out = { ...p };
  if (edge === 'x0') { const x0 = Math.min(v, e.x1 - min); out.x0 = x0; out.w = e.x1 - x0; }
  if (edge === 'x1') { out.w = Math.max(min, v - e.x0); }
  if (edge === 'y0') { const y0 = Math.min(v, e.y1 - min); out.y0 = y0; out.h = e.y1 - y0; }
  if (edge === 'y1') { out.h = Math.max(min, v - e.y0); }
  return { plate: out, snapped: best !== null ? best : null };
}

/** Turn a plate a quarter turn about its bottom-left corner (horizontal ↔ vertical). */
export const rotate = (p) => ({ ...p, w: p.h, h: p.w });

/** A plate of the same size against one side of p: 'left' | 'right' | 'up' | 'down'. */
export function adjacent(p, side, id = fid()) {
  const q = { ...p, id, no: p.no != null && (side === 'left' || side === 'right') ? p.no + (side === 'right' ? 1 : -1) : null, label: '' };
  if (side === 'right') q.x0 = p.x0 + p.w;
  if (side === 'left') q.x0 = p.x0 - p.w;
  if (side === 'up') { q.y0 = p.y0 + p.h; q.row = p.row; }
  if (side === 'down') { q.y0 = p.y0 - p.h; q.row = p.row; }
  return q;
}

/**
 * A band: n plates side by side. dir 'v' — vertical plates (w = plate width across, h = length), left to right;
 * dir 'h' — horizontal plates (w = length, h = plate width) stacked top to bottom. Centred on (cx, cy).
 * Numbered row / first, first + 1 … when a row is given.
 */
export function band({ n, dir = 'v', width, length, cx = 0, cy = 0, row = null, first = 1 }) {
  n = Math.max(1, Math.round(+n || 1));
  const out = [];
  if (dir === 'v') {
    const x0 = cx - (n * width) / 2, y0 = cy - length / 2;
    for (let i = 0; i < n; i++) out.push({ id: fid(), x0: r1(x0 + i * width), y0: r1(y0), w: width, h: length, row, no: row != null ? first + i : null, label: '' });
  } else {
    const y1 = cy + (n * width) / 2, x0 = cx - length / 2;
    for (let i = 0; i < n; i++) out.push({ id: fid(), x0: r1(x0), y0: r1(y1 - (i + 1) * width), w: length, h: width, row: row != null ? row + i : null, no: row != null ? first : null, label: '' });
  }
  return out;
}

/** Number the given plates in reading order: by row of position (top to bottom), then left to right. */
export function numberByPosition(plates, row, first = 1) {
  return plates.slice().sort((a, b) => (Math.abs((b.y0 + b.h / 2) - (a.y0 + a.h / 2)) > Math.min(a.h, b.h) / 2 ? (b.y0 + b.h / 2) - (a.y0 + a.h / 2) : a.x0 - b.x0))
    .map((p, i) => ({ ...p, row: row ?? p.row, no: first + i }));
}

/* ----------------------------------------------------------------------------- the check --- */

const inside = (p, x, y) => x >= p.x0 && x <= p.x0 + p.w && y >= p.y0 && y <= p.y0 + p.h;

/**
 * Gaps and overlaps of a free layout inside radius Ri (the bottom, inside any annular ring).
 *  - overlaps: pairs of plates whose rectangles overlap inside the floor by more than `tol` both ways, with the area.
 *  - gaps: floor not covered by any plate, found on a grid of `n` × `n` cells (cells fully inside the floor only);
 *    returned as runs of cells [{ x0, x1, y0, y1 }] for drawing, with the uncovered area.
 *  - nearMiss: plate edges that face each other across a gap of less than `near` (mm) — usually a plate that missed
 *    its snap.
 *  - outside: plates entirely outside the floor.
 * Coverage = 1 − gap area / floor area.
 */
export function checkFree(plates, Ri, { n = 160, tol = 5, near = 60 } = {}) {
  const ps = plates.map(cleanPlate).filter(Boolean);
  const overlaps = [], nearMiss = [];
  const clipAreaRect = (x0, y0, x1, y1) => { // area of the rectangle inside the circle, by sampling (good to ~1 %)
    const k = 24; let c = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / k, y = y0 + ((j + 0.5) * (y1 - y0)) / k; if (x * x + y * y <= Ri * Ri) c++; }
    return ((x1 - x0) * (y1 - y0) * c) / (k * k);
  };
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = edges(ps[i]), b = edges(ps[j]);
    const x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1), y0 = Math.max(a.y0, b.y0), y1 = Math.min(a.y1, b.y1);
    if (x1 - x0 > tol && y1 - y0 > tol) {
      const area = clipAreaRect(x0, y0, x1, y1);
      if (area > tol * tol) overlaps.push({ a: ps[i].id, b: ps[j].id, x0, y0, x1, y1, area });
    }
    // facing edges across a small gap, with some shared length
    const sharedY = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), sharedX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    for (const gap of sharedY > tol ? [b.x0 - a.x1, a.x0 - b.x1] : []) if (gap > 1 && gap < near) nearMiss.push({ a: ps[i].id, b: ps[j].id, gap, dir: 'x' });
    for (const gap of sharedX > tol ? [b.y0 - a.y1, a.y0 - b.y1] : []) if (gap > 1 && gap < near) nearMiss.push({ a: ps[i].id, b: ps[j].id, gap, dir: 'y' });
  }
  // the point of a rectangle nearest the centre: outside the floor when that is at or beyond Ri
  const nearest = (e) => Math.hypot(e.x0 > 0 ? e.x0 : e.x1 < 0 ? e.x1 : 0, e.y0 > 0 ? e.y0 : e.y1 < 0 ? e.y1 : 0);
  const outside = ps.filter((p) => nearest(edges(p)) >= Ri).map((p) => p.id);
  // gaps on a grid: a cell counts when it lies wholly inside the floor and its centre is on no plate
  const cell = (2 * Ri) / n, gaps = [];
  let gapCells = 0;
  for (let j = 0; j < n; j++) {
    const yc = -Ri + (j + 0.5) * cell;
    let run = null;
    for (let i = 0; i < n; i++) {
      const xc = -Ri + (i + 0.5) * cell;
      const inFloor = Math.hypot(Math.abs(xc) + cell / 2, Math.abs(yc) + cell / 2) <= Ri;
      const hole = inFloor && !ps.some((p) => inside(p, xc, yc));
      if (hole) { gapCells++; if (run) run.x1 = xc + cell / 2; else run = { x0: xc - cell / 2, x1: xc + cell / 2, y0: yc - cell / 2, y1: yc + cell / 2 }; }
      else if (run) { gaps.push(run); run = null; }
    }
    if (run) gaps.push(run);
  }
  const floorArea = Math.PI * Ri * Ri, gapArea = gapCells * cell * cell;
  return { overlaps, gaps, gapArea, nearMiss, outside, coverage: floorArea > 0 ? Math.max(0, 1 - gapArea / floorArea) : 0, cell, ok: !overlaps.length && !gaps.length && !nearMiss.length && !outside.length };
}
