// Free floor layout editing (v3.49.0): the Floor map's "Edit layout" mode — select, drag (snapping to other plates'
// edges and corners and the centre lines), resize by an edge, rotate, add plates and bands, number them row/plate,
// delete, undo — the side panel for it, and the Tank setup card. Geometry rules are in js/freelayout.js.
import { S } from '../app/state.js';
import { go, redraw, renderView } from '../app/nav.js';
import { onAction, onChange } from '../app/actions.js';
import { commit } from '../app/persist.js';
import { field, readInput } from '../app/fields.js';
import { lockedNow } from '../app/lock.js';
import { adjacent, band, checkFree, cleanPlate, edges, fid, freeFromLayout, numberByPosition, orientOf, plateLabel, resizeEdge, rotate, snapMove } from '../freelayout.js';
import { buildLayout, plateAt, toFloor, toLocal } from '../geometry.js';
import { recompute } from '../app/persist.js';
import { fmt, inVal, u } from '../units.js';
import { $, askConfirm, toast } from '../ui.js';
import { esc as h } from '../util.js';

/* ------------------------------------------------------------------------------- state --- */

const F = () => S.job.layout.free || (S.job.layout.free = []);
export const isFree = () => S.job?.layout?.mode === 'free';
const sel = () => (S.freeSel instanceof Set ? S.freeSel : (S.freeSel = new Set()));
const byId = (id) => F().find((p) => p.id === id);
const UNDO_MAX = 50;
const snapshot = () => JSON.stringify({ free: F(), inds: S.job.indications.map((i) => [i.id, i.plate, i.x, i.y]), fts: S.job.features.map((x) => [x.id, x.plate, x.x, x.y]) });
function pushUndo(snap = snapshot()) { (S.freeUndo = S.freeUndo || []).push(snap); if (S.freeUndo.length > UNDO_MAX) S.freeUndo.shift(); }
function undo() {
  const snap = (S.freeUndo || []).pop(); if (!snap) { toast('Nothing to undo.'); return; }
  const o = JSON.parse(snap);
  S.job.layout.free = o.free;
  const put = (list, rows) => { const m = new Map(rows.map((r) => [r[0], r])); for (const it of list) { const r = m.get(it.id); if (r) { it.plate = r[1]; it.x = r[2]; it.y = r[3]; } } };
  put(S.job.indications, o.inds); put(S.job.features, o.fts);
  for (const id of [...sel()]) if (!byId(id)) sel().delete(id);
  commit(); redraw.map(); redraw.side();
}

/** The free-edit drawing options for renderMapSVG. */
export function freeEditOpts() {
  if (!isFree() || S.mode !== 'layout') return null;
  const Ri = S.layout?.Ri || 0;
  if (S.freeCheckOn !== false && !S.freeDragging) S.freeCheck = checkFree(F(), Ri);
  return { plates: F().map(cleanPlate).filter(Boolean), sel: sel(), check: S.freeCheckOn === false ? null : S.freeCheck, snap: S.freeSnap };
}

/* ---------------------------------------------------------------------- dragging on the map --- */

const tolMM = () => 10 * (S.mapCtl?.mmPerPx() || 1);
const contains = (p, fp) => { const e = edges(p); return fp.x >= e.x0 && fp.x <= e.x1 && fp.y >= e.y0 && fp.y <= e.y1; };
// a selected plate wins where plates overlap (so an overlapping plate can be picked up again), else the one drawn last
const plateUnder = (fp) => { const ps = F(); for (const id of sel()) { const p = byId(id); if (p && contains(p, fp)) return p; } for (let i = ps.length - 1; i >= 0; i--) if (contains(ps[i], fp)) return ps[i]; return null; };
function edgeUnder(fp) {
  if (sel().size !== 1) return null;
  const p = byId([...sel()][0]); if (!p) return null;
  const e = edges(p), t = tolMM() * 0.8;
  const inY = fp.y >= e.y0 - t && fp.y <= e.y1 + t, inX = fp.x >= e.x0 - t && fp.x <= e.x1 + t;
  for (const [k, d] of [['x0', Math.abs(fp.x - e.x0)], ['x1', Math.abs(fp.x - e.x1)]]) if (d <= t && inY) return { p, edge: k };
  for (const [k, d] of [['y0', Math.abs(fp.y - e.y0)], ['y1', Math.abs(fp.y - e.y1)]]) if (d <= t && inX) return { p, edge: k };
  return null;
}

let D = null; // the drag in progress
export function dragStart(fp, e) {
  if (!isFree() || S.mode !== 'layout' || lockedNow()) return false;
  const ed = edgeUnder(fp);
  if (ed) { D = { kind: 'edge', id: ed.p.id, edge: ed.edge, orig: { ...ed.p }, snap: snapshot() }; return true; }
  const p = plateUnder(fp);
  if (!p) { if (!e.shiftKey && sel().size) { sel().clear(); redraw.map(); redraw.side(); } return false; } // empty floor: pan
  if (e.shiftKey) { if (sel().has(p.id)) sel().delete(p.id); else sel().add(p.id); D = { kind: 'click' }; redraw.map(); redraw.side(); return true; }
  if (!sel().has(p.id)) { sel().clear(); sel().add(p.id); redraw.side(); }
  D = { kind: 'move', start: fp, orig: F().filter((q) => sel().has(q.id)).map((q) => ({ ...q })), snap: snapshot() };
  redraw.map();
  return true;
}

export function dragMove(fp) {
  if (!D || !fp) return;
  S.freeDragging = true;
  const others = F().filter((q) => !sel().has(q.id) && (D.kind !== 'edge' || q.id !== D.id));
  if (D.kind === 'move') {
    const r = snapMove(D.orig, others, fp.x - D.start.x, fp.y - D.start.y, tolMM());
    for (const o of D.orig) { const q = byId(o.id); q.x0 = Math.round((o.x0 + r.dx) * 10) / 10; q.y0 = Math.round((o.y0 + r.dy) * 10) / 10; }
    S.freeSnap = { sx: r.sx, sy: r.sy };
  } else if (D.kind === 'edge') {
    const pos = D.edge[0] === 'x' ? fp.x : fp.y, r = resizeEdge(D.orig, D.edge, pos, others, tolMM());
    Object.assign(byId(D.id), { x0: Math.round(r.plate.x0 * 10) / 10, y0: Math.round(r.plate.y0 * 10) / 10, w: Math.round(r.plate.w * 10) / 10, h: Math.round(r.plate.h * 10) / 10 });
    S.freeSnap = D.edge[0] === 'x' ? { sx: r.snapped, sy: null } : { sx: null, sy: r.snapped };
  } else return;
  requestFrame();
}

let frame = 0;
function requestFrame() {
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; S.layout = buildLayout(S.job); redraw.map(); });
}

export function dragEnd(fp, e, moved, cancelled) {
  const d = D; D = null; S.freeDragging = false; S.freeSnap = null;
  if (!d) return;
  if (cancelled && (d.kind === 'move' || d.kind === 'edge')) { const o = JSON.parse(d.snap); S.job.layout.free = o.free; S.layout = buildLayout(S.job); redraw.map(); return; }
  if (!moved || d.kind === 'click') { redraw.map(); redraw.side(); return; }
  pushUndo(d.snap);
  const before = buildLayout({ ...S.job, layout: { ...S.job.layout, free: JSON.parse(d.snap).free } });
  afterGeometryChange(before, d.kind === 'move' ? d.orig.map((o) => o.id) : [d.id]);
}

/** After plates move, resize or go: indications and features follow their plate (default), or stay on the floor. */
function afterGeometryChange(before, touched) {
  const after = buildLayout(S.job), t = new Set(touched), lost = [];
  for (const list of [S.job.indications, S.job.features]) for (const it of list) {
    const gone = !after.byKey.get(it.plate), keep = S.freeKeepInds && t.has(it.plate);
    if (!gone && !keep) continue;
    const old = before.byKey.get(it.plate); if (!old || it.x == null || it.y == null) continue;
    const pt = toFloor(before, old, it.x, it.y), np = pt && plateAt(after, pt.x, pt.y);
    if (!np) { lost.push(it.no || it.type || 'item'); continue; }
    const l = toLocal(after, np, pt.x, pt.y);
    it.plate = np.key; it.x = Math.round(Math.max(0, l.X) * 10) / 10; it.y = Math.round(Math.max(0, l.Y) * 10) / 10;
  }
  if (lost.length) toast(`${lost.length} item${lost.length > 1 ? 's are' : ' is'} no longer on a plate (${lost.slice(0, 4).join(', ')}${lost.length > 4 ? ' …' : ''}). Put a plate under ${lost.length > 1 ? 'them' : 'it'} or move ${lost.length > 1 ? 'them' : 'it'}.`);
  commit(); redraw.map(); redraw.side();
}

/** Change plates (fn mutates the free list), with undo and the follow-up for items on the plates touched. */
function change(fn, touched = [...sel()]) {
  const snap = snapshot(), before = S.layout;
  fn();
  pushUndo(snap);
  afterGeometryChange(before, touched);
}

/** Pointer hover in layout mode: the cursor says move or resize. */
export function freeHover(fp) {
  const box = $('#mapbox'); if (!box || !isFree() || S.mode !== 'layout' || !fp) return;
  const ed = edgeUnder(fp);
  box.classList.toggle('on-edge-x', !!ed && ed.edge[0] === 'x');
  box.classList.toggle('on-edge-y', !!ed && ed.edge[0] === 'y');
  box.classList.toggle('on-plate', !ed && !!plateUnder(fp));
}

/* ------------------------------------------------------------------------- the side panel --- */

const viewCentre = () => { const vb = S.mapCtl?.curVB?.(); return vb ? { x: vb[0] + vb[2] / 2, y: -(vb[1] + vb[3] / 2) } : { x: 0, y: 0 }; };

export function freeSideHTML() {
  const job = S.job, U = u(job), L = job.layout, ck = S.freeCheck || checkFree(F(), S.layout?.Ri || 0), s = sel();
  const big = (v) => fmt(v, 'big', job);
  const check = `<div class="fl-check">
      <span>Floor covered</span><b class="${ck.gaps.length ? 'bad' : 'ok'}">${(ck.coverage * 100).toFixed(1)} %</b>
      <span>Gaps</span><b class="${ck.gaps.length ? 'bad' : 'ok'}">${ck.gaps.length ? `${(ck.gapArea / (job.units === 'metric' ? 1e6 : 92903)).toFixed(1)} ${job.units === 'metric' ? 'm²' : 'ft²'}` : 'none'}</b>
      <span>Overlaps</span><b class="${ck.overlaps.length ? 'bad' : 'ok'}">${ck.overlaps.length || 'none'}</b>
      <span title="Plate edges that face each other across a small gap — usually a plate that missed its snap">Near misses (&lt; 60 mm)</span><b class="${ck.nearMiss.length ? 'bad' : 'ok'}">${ck.nearMiss.length || 'none'}</b>
      ${ck.outside.length ? `<span>Plates off the floor</span><b class="bad">${ck.outside.length}</b>` : ''}
    </div>
    <label class="chk sm"><input type="checkbox" data-act="fl-check" ${S.freeCheckOn !== false ? 'checked' : ''}><span>Show gaps (orange) and overlaps (red) on the map</span></label>
    <label class="chk sm"><input type="checkbox" data-act="fl-keep" ${S.freeKeepInds ? 'checked' : ''}><span>Indications stay where they are on the floor when a plate moves (default: they move with their plate)</span></label>`;
  let body;
  if (!s.size) {
    body = `<h3>Add</h3>
      <div class="fgrid">
        <label class="fld"><span class="lbl">Band of</span><span class="ctl"><select id="flDir"><option value="v">vertical plates side by side</option><option value="h">horizontal plates stacked</option></select></span></label>
        <label class="fld"><span class="lbl">Plates</span><span class="ctl"><input id="flN" inputmode="numeric" value="${S.flN || 6}"></span></label>
        <label class="fld"><span class="lbl">Plate width</span><span class="ctl"><input id="flW" inputmode="decimal" value="${h(inVal(L.plateW, 'big', job))}"><i class="unit">${U.big}</i></span></label>
        <label class="fld"><span class="lbl">Plate length</span><span class="ctl"><input id="flL" inputmode="decimal" value="${h(inVal(L.plateL, 'big', job))}"><i class="unit">${U.big}</i></span></label>
        <label class="fld"><span class="lbl">Row no.</span><span class="ctl"><input id="flRow" inputmode="numeric" placeholder="optional"></span></label>
        <label class="fld"><span class="lbl">First plate no.</span><span class="ctl"><input id="flFirst" inputmode="numeric" value="1"></span></label>
      </div>
      <div class="acts"><button class="btn sm primary" data-act="fl-band">+ Band</button><button class="btn sm" data-act="fl-plate">+ One plate</button></div>
      <p class="muted small">New plates go in the middle of the view, selected, ready to drag into place. Drag a plate to move it — it snaps to the edges and corners of the plates around it. Drag an edge of a selected plate to change its length. Shift-click to select several and move them together. Plates past the shell are cut to it.</p>
      <p class="muted small">Keys: arrows nudge (Shift: farther) · R rotates · Delete removes · Ctrl+Z undoes · Esc clears the selection.</p>`;
  } else if (s.size === 1) {
    const p = byId([...s][0]), i = F().indexOf(p), inds = job.indications.filter((x) => x.plate === p.id).length;
    const num = (k, label, kind = 'big', extra = '') => `<label class="fld"><span class="lbl">${label}</span><span class="ctl"><input data-flf="${k}" data-kind="${kind}" inputmode="decimal" value="${h(kind === 'num' ? p[k] ?? '' : inVal(p[k], kind, job))}" ${extra}>${kind === 'big' ? `<i class="unit">${U.big}</i>` : ''}</span></label>`;
    body = `<h3>Plate ${h(plateLabel(p, i))}</h3>
      <p class="muted small">${orientOf(p) === 'v' ? 'Vertical' : 'Horizontal'} · ${big(Math.max(p.w, p.h))} × ${big(Math.min(p.w, p.h))}${inds ? ` · ${inds} indication${inds > 1 ? 's' : ''}` : ''}</p>
      <div class="fgrid">${num('row', 'Row no.', 'num')}${num('no', 'Plate no.', 'num')}
        <label class="fld span2"><span class="lbl">Label when there is no row / plate no.</span><span class="ctl"><input data-flf="label" data-kind="text" value="${h(p.label)}"></span></label>
        ${num('x0', 'Left edge (from centre)')}${num('y0', 'Bottom edge (from centre)')}${num('w', 'Width (left – right)')}${num('h', 'Height (top – bottom)')}</div>
      <div class="acts"><button class="btn sm" data-act="fl-rot" title="Quarter turn about the bottom-left corner (R)">Rotate 90°</button><button class="btn sm ghost danger" data-act="fl-del">Delete</button></div>
      <h3>Add the same plate</h3>
      <div class="fl-adj"><button class="btn sm c" data-act="fl-adj" data-side="up">↑ above</button><button class="btn sm" data-act="fl-adj" data-side="left">← left</button><span></span><button class="btn sm" data-act="fl-adj" data-side="right">right →</button><button class="btn sm c" data-act="fl-adj" data-side="down">↓ below</button></div>`;
  } else {
    body = `<h3>${s.size} plates selected</h3>
      <div class="fgrid"><label class="fld"><span class="lbl">Row no.</span><span class="ctl"><input id="flNumRow" inputmode="numeric" placeholder="keep"></span></label>
        <label class="fld"><span class="lbl">First plate no.</span><span class="ctl"><input id="flNumFirst" inputmode="numeric" value="1"></span></label></div>
      <div class="acts"><button class="btn sm" data-act="fl-number" title="Numbers them in reading order: top to bottom, left to right">Number them</button><button class="btn sm ghost danger" data-act="fl-del">Delete ${s.size} plates</button></div>
      <p class="muted small">Drag any selected plate to move them all. Shift-click a plate to add it to or take it out of the selection.</p>`;
  }
  return `<div class="side-pad fl-side"><div class="sp-head"><h2>Edit layout</h2><span class="acts"><button class="btn sm" data-act="fl-undo" ${(S.freeUndo || []).length ? '' : 'disabled'} title="Ctrl+Z">Undo</button><button class="btn sm primary" data-act="fl-done">Done</button></span></div>
    <p class="muted small">${F().length} plates in the free layout.</p>${check}${body}</div>`;
}

/* ----------------------------------------------------------------------- Tank setup card --- */

export function freeCardHTML() {
  const job = S.job, n = F().length, ck = checkFree(F(), S.layout?.Ri || (job.tank?.diameter || 0) / 2);
  return `<div class="sp-head"><h2>Free layout</h2><span class="muted small">${n} plates · ${(ck.coverage * 100).toFixed(1)} % of the floor covered${ck.overlaps.length ? ` · <b class="bad">${ck.overlaps.length} overlap${ck.overlaps.length > 1 ? 's' : ''}</b>` : ''}${ck.nearMiss.length ? ` · <b class="bad">${ck.nearMiss.length} near miss${ck.nearMiss.length > 1 ? 'es' : ''}</b>` : ''}</span></div>
    <p class="small">Every plate is its own rectangle: place, drag and size them on the Floor map with <b>Edit layout</b>. Use it for floors the row builders can't describe — bands of vertical plates with horizontal sketch plates stacked beside them, ragged band ends, replaced sections. Label plates by row and plate number (e.g. 9/14) to match the scanner's plates.</p>
    <div class="acts"><button class="btn sm primary" data-act="fl-open">Edit on the floor map →</button><button class="btn sm ghost" data-act="fl-restart" title="Replace the free plates with the automatic grid">Start again from the automatic grid</button></div>
    <p class="muted small">The free layout started as a copy of the layout you had, with the same plate keys, so indications kept their places. Choosing another layout method keeps the free plates for later.</p>`;
}

/* ---------------------------------------------------------------------------- actions --- */

const readBig = (id) => { const v = parseFloat($(id)?.value); return Number.isFinite(v) && v > 0 ? v * u(S.job).bigMm : null; };
const readInt = (id) => { const v = parseInt($(id)?.value, 10); return Number.isFinite(v) ? v : null; };

onAction({
  // v3.50: the Floor map's "Edit floor layout" button — on a floor built any other way it first switches to the free
  // layout (a copy of the plates as drawn, same keys, so indications stay put), then opens Edit layout
  'fl-edit': async () => {
    if (S.mode === 'layout') { sel().clear(); redraw.mapMode('select'); redraw.side(); return; }
    if (!isFree()) {
      const how = { grid: 'with the automatic grid', custom: 'row by row', measured: 'plate by plate' }[S.job.layout.mode] || 'with the automatic grid';
      if (!(await askConfirm(`Edit this floor's plates on the map?\n\nThe floor is built ${how}. Editing it switches it to the free layout: every plate is kept where it is, with its label, and indications stay on their plates. Tank setup → Layout method switches back (the free plates are kept for later).`, { ok: 'Switch and edit' }))) return;
      if (!(S.job.layout.free || []).length) S.job.layout.free = freeFromLayout(S.layout);
      S.job.layout.mode = 'free';
      commit(); recompute();
    }
    redraw.mapMode('layout'); redraw.side();
  },
  'fl-open': async () => { go('map'); redraw.mapMode('layout'); redraw.side(); },
  'fl-done': async () => { sel().clear(); redraw.mapMode('select'); redraw.side(); },
  'fl-undo': async () => undo(),
  'fl-check': async (el) => { S.freeCheckOn = el.checked; redraw.map(); },
  'fl-keep': async (el) => { S.freeKeepInds = el.checked; },
  'fl-restart': async () => {
    if (!(await askConfirm('Replace every free plate with the automatic grid? Indications move to whichever plate is under them.', { ok: 'Replace', danger: true }))) return;
    const L0 = S.job.layout, before = S.layout;
    const grid = buildLayout({ ...S.job, layout: { ...L0, mode: 'grid', free: [] } });
    change(() => { S.job.layout.free = freeFromLayout(grid); sel().clear(); }, before.plates.map((p) => p.key));
    renderView();
  },
  'fl-band': async () => {
    const width = readBig('#flW'), length = readBig('#flL'), n = readInt('#flN'), row = readInt('#flRow'), first = readInt('#flFirst') ?? 1, dir = $('#flDir')?.value || 'v';
    if (!width || !length || !(n > 0)) { toast('Enter the number of plates, their width and their length.'); return; }
    S.flN = n;
    const c = viewCentre(), ps = band({ n, dir, width, length, cx: c.x, cy: c.y, row, first });
    change(() => { F().push(...ps); sel().clear(); ps.forEach((p) => sel().add(p.id)); }, []);
  },
  'fl-plate': async () => {
    const L = S.job.layout, c = viewCentre(), p = { id: fid(), x0: Math.round(c.x - L.plateL / 2), y0: Math.round(c.y - L.plateW / 2), w: L.plateL, h: L.plateW, row: null, no: null, label: '' };
    change(() => { F().push(p); sel().clear(); sel().add(p.id); }, []);
  },
  'fl-rot': async () => { const id = [...sel()][0]; change(() => { const i = F().findIndex((p) => p.id === id); if (i >= 0) F()[i] = rotate(F()[i]); }); },
  'fl-adj': async (el) => {
    const p = byId([...sel()][0]); if (!p) return;
    const q = adjacent(p, el.dataset.side);
    change(() => { F().push(q); sel().clear(); sel().add(q.id); }, []);
  },
  'fl-del': async () => {
    const ids = [...sel()], n = S.job.indications.filter((i) => ids.includes(i.plate)).length;
    if (n && !(await askConfirm(`Delete ${ids.length > 1 ? `${ids.length} plates` : 'this plate'}? ${n} indication${n > 1 ? 's go' : ' goes'} to whichever plate is under ${n > 1 ? 'them' : 'it'}.`, { ok: 'Delete', danger: true }))) return;
    change(() => { S.job.layout.free = F().filter((p) => !ids.includes(p.id)); sel().clear(); }, ids);
  },
  'fl-number': async () => {
    const row = readInt('#flNumRow'), first = readInt('#flNumFirst') ?? 1;
    const ids = sel(), done = new Map(numberByPosition(F().filter((p) => ids.has(p.id)), row, first).map((p) => [p.id, p]));
    change(() => { S.job.layout.free = F().map((p) => done.get(p.id) || p); }, []);
  }
});

onChange([
  { order: 163, when: (el) => el.matches('[data-flf]'), run: async (el) => {
    const p = byId([...sel()][0]); if (!p) return;
    const k = el.dataset.flf, v = readInput(el);
    if ((k === 'w' || k === 'h') && !(v > 0)) { toast('Enter a size above 0.'); redraw.side(); return; }
    if ((k === 'x0' || k === 'y0') && v === null) { redraw.side(); return; }
    change(() => { p[k] = k === 'label' ? String(v || '') : v; }, ['x0', 'y0', 'w', 'h'].includes(k) ? [p.id] : []);
  } }
]);

/* Keys in layout mode: nudge, rotate, delete, undo, clear. */
document.addEventListener('keydown', (e) => {
  if (S.view !== 'map' || S.mode !== 'layout' || !isFree()) return;
  if (e.target.matches('input, textarea, select') || $('#dlg').open || $('#confirmDlg').open) return;
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const ids = [...sel()]; if (!ids.length) return;
  const step = (e.shiftKey ? 12 : 1) * u(S.job).smallMm * (S.job.units === 'metric' ? 25 : 1); // 1 in / 1 ft; 25 / 300 mm
  const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
  if (mv) { e.preventDefault(); change(() => { for (const id of ids) { const p = byId(id); p.x0 = Math.round((p.x0 + mv[0]) * 10) / 10; p.y0 = Math.round((p.y0 + mv[1]) * 10) / 10; } }); return; }
  if (e.key === 'r' || e.key === 'R') { e.preventDefault(); change(() => { S.job.layout.free = F().map((p) => (ids.includes(p.id) ? rotate(p) : p)); }); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); $('[data-act="fl-del"]')?.click(); }
});
