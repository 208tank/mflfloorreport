// Tank data record as an Excel workbook (T5): export a tank's record to fill in or check away from the app, and read it
// back as a list of changes to preview. Blank cells never erase anything. Values are in the tank's units; the workbook
// records them and is refused if the tank's units have changed since. No standards text: labels, units and the
// condition wording from the user's own catalogue only.
import { writeXlsx, readXlsx, ST } from './xlsx.js';
import {
  TANK_FIELDS, FIELD_CATEGORIES, FACTS, LISTS, LIST_OPTIONS, isTankField, homeOf, kindOf, optionsOf, ruleOf, applies,
  EDITED_ELSEWHERE, QUANTITY, qShow, qStore, qUnit
} from './tankdata.js';
import { SRC_OPTS } from './sources.js';
import { fromMm, u } from './units.js';
import { uid } from './model.js';

export const TDX_VER = 'TDX1';
const LEN = new Set(['big', 'small', 't']);
const blank = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setP = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); let a = o; for (const k of ks) a = a[k] = a[k] && typeof a[k] === 'object' ? a[k] : {}; a[last] = v; };
const SRC_BY_LABEL = new Map(SRC_OPTS.filter(([k]) => k).map(([k, l]) => [l.toLowerCase(), k]));
const SRC_LABELS = SRC_OPTS.filter(([k]) => k).map(([, l]) => l);
const ST_LABEL = { nav: 'Not available', na: 'N/A' };
const REQ = { Required: 'R', Conditional: 'C', Recommended: 'Rec' };
const tankKey = (t) => t.regEdit || t.tankRef || t.id;
const askable = (f) => { const r = ruleOf(f); return !!(r.ask && !r.fact && !r.any && !r.all); };

/** The unit a value is typed in, for the column header. */
function unitOf(f, job) {
  const k = kindOf(f), U = u(job);
  if (k === 'big') return U.big; if (k === 'small') return U.small; if (k === 't') return U.small;
  if (k === 'rate') return `${U.small}/yr`;
  if (QUANTITY[k]) return qUnit(k, job);
  if (k === 'yn') return 'Yes / No';
  if (LIST_OPTIONS[f.id]?.multi) return 'one or more, separated by ;';
  const o = k === 'list' ? optionsOf(f) : []; return o.length ? o.join(' / ') : f.units === '—' ? '' : f.units;
}
/** A stored value as typed in the sheet. */
export function exportVal(v, f, job) {
  if (blank(v)) return null;
  const k = kindOf(f);
  if (Array.isArray(v)) return v.join('; ');
  if (LEN.has(k) || k === 'rate') { const x = fromMm(+v, k === 'rate' ? 't' : k, job); return x === null ? null : +x.toPrecision(10); }
  if (QUANTITY[k]) { const x = qShow(v, k, job); return x === null ? null : +x.toPrecision(10); }
  if (k === 'yn') return v === true ? 'Yes' : v === false ? 'No' : String(v);
  return typeof v === 'number' ? v : String(v);
}
/** A sheet cell → the stored value; { bad } when it can't be read. */
export function parseVal(cell, f, job) {
  const k = kindOf(f), s = String(cell).trim();
  if (s === '') return { skip: true };
  const num = typeof cell === 'number' ? cell : parseFloat(s.replace(/,/g, ''));
  const isNum = typeof cell === 'number' || /^-?[\d,]*\.?\d+(e-?\d+)?$/i.test(s.replace(/,/g, ''));
  if (LEN.has(k) || k === 'rate') { if (!isNum) return { bad: `a number in ${unitOf(f, job)}` }; const f2 = k === 'big' ? (job.units === 'metric' ? 1000 : 304.8) : job.units === 'metric' ? 1 : 25.4; return { v: num * f2 }; }
  if (QUANTITY[k]) { if (!isNum) return { bad: `a number in ${unitOf(f, job)}` }; return { v: qStore(num, k, job) }; }
  if (k === 'yn') { if (/^(y|yes|true|1)$/i.test(s)) return { v: true }; if (/^(n|no|false|0)$/i.test(s)) return { v: false }; return { bad: 'Yes or No' }; }
  if (k === 'list' && LIST_OPTIONS[f.id]?.multi) { const opts = optionsOf(f), vs = s.split(/[;,]/).map((x) => x.trim()).filter(Boolean); const bad = vs.filter((x) => !opts.includes(x)); return bad.length ? { bad: `one or more of ${opts.join(' ')}` } : { v: vs }; }
  if (k === 'date' && typeof cell === 'number' && cell > 20000 && cell < 80000) return { v: excelDate(cell) };
  if (['num', 'int', 'yr', 'deg'].includes(k)) return { v: isNum ? num : s };
  return { v: typeof cell === 'number' ? cell : s };
}
const excelDate = (n) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);
const dateCell = (c) => (typeof c === 'number' && c > 20000 && c < 80000 ? excelDate(c) : String(c ?? '').trim());
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a)));
/** Fields on the main sheet: kept once per tank, not calculated, not a history list or a per-course / per-nozzle value. */
const plainFields = () => TANK_FIELDS.filter((f) => { if (!isTankField(f)) return false; const h = homeOf(f); return !!h.at && !h.calc && !h.derived; });
const itemFields = (kind) => TANK_FIELDS.filter((f) => isTankField(f) && homeOf(f)[kind] && homeOf(f).dd);
const sheetName = (s) => { const c = s.replace(/[[\]:*?/\\]/g, ' '); if (c.length <= 31) return c; let x = c.slice(0, 31).replace(/\s+\S*$/, '').trim(); while (/\s(and|an|a|the|of|after|or|to|in)$/i.test(x)) x = x.replace(/\s+\S+$/, ''); return x; }; // whole words, within Excel's 31 characters
export const HIST_SHEET = (k) => sheetName('Hist — ' + LISTS[k].label);

/* ---------------------------------------------------------------------------------- export --- */
/** The workbook for a tank record (a registry tank, a job, or the registry editor's copy). Returns the .xlsx blob. */
export async function buildTankXlsx(t) {
  const name = t.info?.tankId || 'Tank', K = (v) => ({ v, s: ST.key }), L = (v) => ({ v, s: ST.lbl }), LB = (v) => ({ v, s: ST.lblB });
  const IN = (v) => ({ v: v ?? null, s: typeof v === 'number' ? ST.in : ST.inTxt }), RO = (v) => ({ v: v ?? null, s: ST.lbl });
  const sheets = [];
  sheets.push({ name: 'Info', cols: [{ w: 8, hidden: true }, { w: 24 }, { w: 70 }], rows: [
    [null, { v: 'Tank data record', s: ST.title }],
    [null, { v: 'Fill in or correct the yellow cells, save, and import the file on the tank’s Tank data page.', s: ST.note }],
    [],
    [K('kind'), LB('Workbook'), L(TDX_VER)],
    [K('tank'), LB('Tank'), L(name)], [K('tankKey'), LB('Tank record'), L(tankKey(t))],
    [K('client'), LB('Client / site'), L([t.info?.client, t.info?.site].filter(Boolean).join(' · '))],
    [K('units'), LB('Units'), L(t.units === 'metric' ? 'metric' : 'imperial')],
    [K('gen'), LB('Made'), L(new Date().toLocaleString())],
    [],
    [null, { v: 'Instructions', s: ST.sub }],
    [null, '1. Type values in the yellow cells, in the units in the Units / values column.'],
    [null, '2. Status: choose Not available or N/A when there is no value, and give the reason. Source: where the value came from.'],
    [null, '3. Applies: for fields that depend on a condition, Yes or No.'],
    [null, '4. Blank cells never erase anything in the app. Grey cells are edited elsewhere in the app and are not read back.'],
    [null, '5. History sheets: add new rows in the empty yellow rows; dates as YYYY-MM-DD.'],
    [null, '6. Do not rename the sheets, insert or delete columns, or unhide the hidden columns and rows.'],
  ] });

  /* the record, by category */
  const rows = [[null, { v: `Tank data — ${name}`, s: ST.title }], [null, { v: 'R required · C conditional (When) · Rec recommended. Units as shown.', s: ST.note }],
    ['id', 'Category', 'Field', 'Req', 'When', 'Units / values', 'Value', 'Applies', 'Status', 'Reason', 'Source'].map((v, i) => ({ v, s: i ? ST.hdr : ST.key }))];
  const yn = [], stv = [], srcv = [], lists = [];
  for (const cat of FIELD_CATEGORIES) for (const f of plainFields().filter((x) => x.cat === cat)) {
    if (applies(t, f) === false) continue;
    const m = t.tank?.ddm?.[f.id] || {}, ro = EDITED_ELSEWHERE.has(f.id), r = rows.length + 1;
    const v = exportVal(getP(t, homeOf(f).at), f, t);
    rows.push([K(f.id), L(cat), L(f.label), L(REQ[f.req]), L(f.req === 'Conditional' ? f.cond : ''), L(unitOf(f, t)), ro ? RO(v) : IN(v),
      askable(f) ? IN(m.applies === true ? 'Yes' : m.applies === false ? 'No' : null) : RO(null), IN(ST_LABEL[m.st] || null), IN(m.why || null), IN(SRC_OPTS.find(([k]) => k && k === m.src)?.[1] || null)]);
    if (!ro && kindOf(f) === 'yn') yn.push(`G${r}`);
    if (askable(f)) yn.push(`H${r}`);
    const o = optionsOf(f); if (!ro && kindOf(f) === 'list' && !LIST_OPTIONS[f.id]?.multi && o.length && o.join(',').length < 240 && !o.some((x) => x.includes(','))) lists.push({ sqref: `G${r}`, list: o });
    stv.push(`I${r}`); srcv.push(`K${r}`);
  }
  sheets.push({ name: 'Tank data', freeze: { r: 3, c: 3 }, cols: [{ w: 8, hidden: true }, { w: 26 }, { w: 44 }, { w: 5 }, { w: 30 }, { w: 22 }, { w: 26 }, { w: 9 }, { w: 14 }, { w: 26 }, { w: 22 }], rows,
    dv: [...(yn.length ? [{ sqref: yn.join(' '), list: ['Yes', 'No'] }] : []), { sqref: stv.join(' '), list: ['Not available', 'N/A'] }, { sqref: srcv.join(' '), list: SRC_LABELS }, ...lists] });

  /* the characteristics answered once */
  const fr = [[null, { v: 'Tank characteristics', s: ST.title }], [null, { v: 'These decide which conditional fields apply. Grey: worked out from the tank data.', s: ST.note }], [K('key'), { v: 'Characteristic', s: ST.hdr }, { v: 'Yes / No', s: ST.hdr }]];
  for (const [k, F] of Object.entries(FACTS)) {
    const d = F.from ? F.from(t) : undefined, a = t.tank?.facts?.[k];
    if (d) fr.push([K(k), L(F.label), RO('Yes')]); else if (F.ask) fr.push([K(k), L(F.label), IN(a === true ? 'Yes' : a === false ? 'No' : null)]);
  }
  sheets.push({ name: 'Characteristics', cols: [{ w: 8, hidden: true }, { w: 48 }, { w: 12 }], rows: fr, dv: [{ sqref: `C4:C${fr.length}`, list: ['Yes', 'No'] }] });

  /* per course, per nozzle */
  for (const [kind, label, items, idLabel] of [['course', 'Courses', t.shell?.courses || [], (c, i) => `Course ${i + 1}`], ['nozzle', 'Nozzles', t.nozzles || [], (n, i) => n.mark || `Nozzle ${i + 1}`]]) {
    const fs = itemFields(kind).filter((f) => applies(t, f) !== false);
    if (!fs.length) continue;
    const r = [[null, { v: `${label} — ${name}`, s: ST.title }], [null, { v: items.length ? 'One row per item. Units in the header.' : `No ${label.toLowerCase()} in this tank record yet: add them in the app first.`, s: ST.note }],
      { cells: [K('id'), K('label'), ...fs.map((f) => K(f.id))], hidden: true },
      [K('id'), { v: kind === 'course' ? 'Course' : 'Nozzle', s: ST.hdr }, ...fs.map((f) => ({ v: `${f.label}${unitOf(f, t) ? ` (${unitOf(f, t)})` : ''}`, s: ST.hdr }))]];
    items.forEach((it, i) => r.push([K(it.id), L(idLabel(it, i)), ...fs.map((f) => IN(exportVal(it.dd?.[homeOf(f)[kind]], f, t)))]));
    sheets.push({ name: label, freeze: { r: 4, c: 2 }, cols: [{ w: 8, hidden: true }, { w: 14 }, ...fs.map(() => ({ w: 22 }))], rows: r });
  }

  /* history lists */
  for (const [k, Lst] of Object.entries(LISTS)) {
    const fs = Lst.fields.map((id) => TANK_FIELDS.find((f) => f.id === id)).filter((f) => applies(t, f) !== false);
    if (!fs.length) continue;
    const keys = ['date', ...(Lst.to ? ['to'] : []), ...fs.map((f) => f.key)];
    const r = [[null, { v: `${Lst.label} — ${name}`, s: ST.title }], [null, { v: 'One row per entry; add new ones in the empty yellow rows. Dates as YYYY-MM-DD.', s: ST.note }],
      { cells: [K('id'), ...keys.map(K)], hidden: true },
      [K('id'), { v: 'Date', s: ST.hdr }, ...(Lst.to ? [{ v: 'To', s: ST.hdr }] : []), ...fs.map((f) => ({ v: `${f.label}${unitOf(f, t) ? ` (${unitOf(f, t)})` : ''}`, s: ST.hdr }))]];
    for (const row of t.tank?.hist?.[k] || []) r.push([K(row.id), IN(row.date || null), ...(Lst.to ? [IN(row.to || null)] : []), ...fs.map((f) => IN(exportVal(row[f.key], f, t)))]);
    for (let i = 0; i < 10; i++) r.push([null, IN(null), ...(Lst.to ? [IN(null)] : []), ...fs.map(() => IN(null))]);
    sheets.push({ name: HIST_SHEET(k), freeze: { r: 4, c: 1 }, cols: [{ w: 8, hidden: true }, { w: 12 }, ...(Lst.to ? [{ w: 12 }] : []), ...fs.map(() => ({ w: 26 }))], rows: r });
  }
  return writeXlsx(sheets, { tFmt: 'General', title: `Tank data record — ${name}` });
}

/* ------------------------------------------------------------------------------------ read --- */
/**
 * Read a returned workbook against a tank record. Returns { info, items }: each item has area, where, old, value,
 * status (new | changed | same | unreadable) and apply(t) which writes it. Nothing is changed here.
 */
export async function readTankXlsx(t, buf) {
  const book = await readXlsx(buf), sh = (n) => book.find((s) => s.name === n);
  const infoS = sh('Info'); if (!infoS) throw new Error('This is not a tank data workbook (no Info sheet).');
  const info = {}; for (const [, row] of infoS.rows) { const k = row.get(0); if (k) info[k] = row.get(2); }
  if (info.kind !== TDX_VER) throw new Error('This is not a tank data workbook made by this app.');
  if ((info.units || 'imperial') !== (t.units === 'metric' ? 'metric' : 'imperial')) throw new Error(`The workbook's values are in ${info.units} units, but this tank is now in ${t.units === 'metric' ? 'metric' : 'imperial'} units. Export a new workbook.`);
  const items = [];
  // shown: how a value reads in the preview (the job's units, labels rather than codes)
  const add = (area, where, old, value, apply, shown = (v) => v) => items.push({ id: `${items.length}`, area, where, old: shown(old), value: shown(value), status: blank(value) ? 'same' : same(old, value) ? 'same' : blank(old) ? 'new' : 'changed', apply });
  const asTyped = (f) => (v) => (blank(v) ? null : exportVal(v, f, t));
  const stShown = (v) => ST_LABEL[v] || v, srcShown = (v) => SRC_OPTS.find(([k]) => k && k === v)?.[1] || v;
  const bad = (area, where, msg) => items.push({ id: `${items.length}`, area, where, status: 'unreadable', message: `${where}: expected ${msg}` });
  const F = new Map(TANK_FIELDS.map((f) => [f.id, f]));

  const main = sh('Tank data');
  if (main) for (const [, row] of main.rows) {
    const f = F.get(row.get(0)); if (!f || !isTankField(f)) continue;
    const h = homeOf(f), area = `Tank data — ${f.cat}`, m = t.tank?.ddm?.[f.id] || {}, ddm = (tt) => { tt.tank.ddm = tt.tank.ddm || {}; return (tt.tank.ddm[f.id] = tt.tank.ddm[f.id] || {}); };
    if (h.at && !h.calc && !h.derived && !EDITED_ELSEWHERE.has(f.id) && row.has(6)) {
      const p = parseVal(row.get(6), f, t);
      if (p.bad) bad(area, f.label, p.bad);
      else if (!p.skip) add(area, f.label, getP(t, h.at), p.v, (tt) => { setP(tt, h.at, p.v); if (h.at === 'tank.dd.cp_present') tt.tank.cp = !/^none/i.test(String(p.v)); }, asTyped(f));
    }
    if (askable(f) && row.has(7)) { const s = String(row.get(7)).trim(); const v = /^y/i.test(s) ? true : /^n/i.test(s) ? false : null; if (v === null) bad(area, `${f.label} — applies`, 'Yes or No'); else add(area, `${f.label} — applies`, m.applies, v, (tt) => { ddm(tt).applies = v; }); }
    if (row.has(8)) { const s = String(row.get(8)).trim().toLowerCase(), v = s === 'not available' ? 'nav' : s === 'n/a' || s === 'na' ? 'na' : null; if (!v) bad(area, `${f.label} — status`, 'Not available or N/A'); else add(area, `${f.label} — status`, m.st, v, (tt) => { ddm(tt).st = v; }, stShown); }
    if (row.has(9)) { const v = String(row.get(9)).trim(); add(area, `${f.label} — reason`, m.why, v, (tt) => { ddm(tt).why = v; }); }
    if (row.has(10)) { const v = SRC_BY_LABEL.get(String(row.get(10)).trim().toLowerCase()); if (!v) bad(area, `${f.label} — source`, SRC_LABELS.join(', ')); else add(area, `${f.label} — source`, m.src, v, (tt) => { ddm(tt).src = v; }, srcShown); }
  }

  const fs = sh('Characteristics');
  if (fs) for (const [, row] of fs.rows) {
    const k = row.get(0), Fc = FACTS[k]; if (!Fc?.ask || (Fc.from && Fc.from(t)) || !row.has(2)) continue;
    const s = String(row.get(2)).trim(), v = /^y/i.test(s) ? true : /^n/i.test(s) ? false : null;
    if (v === null) bad('Tank characteristics', Fc.label, 'Yes or No'); else add('Tank characteristics', Fc.label, t.tank?.facts?.[k], v, (tt) => { tt.tank.facts = { ...(tt.tank.facts || {}), [k]: v }; });
  }

  for (const [kind, label, list] of [['course', 'Courses', t.shell?.courses || []], ['nozzle', 'Nozzles', t.nozzles || []]]) {
    const s = sh(label); if (!s) continue;
    const ids = s.rows.get(2); if (!ids) continue;
    for (const [r, row] of s.rows) {
      if (r < 4) continue;
      const it = list.find((x) => x.id === row.get(0)), lab = row.get(1) || label;
      if (!it) { if ([...row.keys()].some((c) => c > 1)) items.push({ id: `${items.length}`, area: label, where: String(lab), status: 'unmatched' }); continue; }
      for (const [c, fid] of ids) {
        const f = F.get(fid); if (!f || c < 2 || !row.has(c)) continue;
        const key = homeOf(f)[kind], p = parseVal(row.get(c), f, t);
        if (p.bad) bad(label, `${lab} — ${f.label}`, p.bad);
        else if (!p.skip) add(label, `${lab} — ${f.label}`, it.dd?.[key], p.v, (tt) => { const x = (kind === 'course' ? tt.shell?.courses : tt.nozzles)?.find((y) => y.id === it.id); if (x) x.dd = { ...(x.dd || {}), [key]: p.v }; }, asTyped(f));
      }
    }
  }

  for (const [k, Lst] of Object.entries(LISTS)) {
    const s = sh(HIST_SHEET(k)); if (!s) continue;
    const keys = s.rows.get(2); if (!keys) continue;
    const area = Lst.label, cur = t.tank?.hist?.[k] || [];
    for (const [r, row] of s.rows) {
      if (r < 4 || ![...row.keys()].some((c) => c > 0)) continue;
      const vals = {}, problems = [];
      for (const [c, key] of keys) {
        if (c === 0 || !row.has(c)) continue;
        if (key === 'date' || key === 'to') { vals[key] = dateCell(row.get(c)); continue; }
        const f = Lst.fields.map((id) => F.get(id)).find((x) => x.key === key); if (!f) continue;
        const p = parseVal(row.get(c), f, t); if (p.bad) problems.push(`${f.label}: expected ${p.bad}`); else if (!p.skip) vals[key] = p.v;
      }
      const ex = row.get(0) ? cur.find((x) => x.id === row.get(0)) : null, where = `${vals.date || ex?.date || 'undated'}`;
      if (problems.length) { items.push({ id: `${items.length}`, area, where, status: 'unreadable', message: `${area}, ${where} — ${problems.join('; ')}` }); continue; }
      if (ex) { for (const [key, v] of Object.entries(vals)) add(area, `${where} — ${key === 'date' ? 'Date' : key === 'to' ? 'To' : Lst.fields.map((id) => F.get(id)).find((x) => x.key === key).label}`, ex[key], v, (tt) => { const x = tt.tank.hist?.[k]?.find((y) => y.id === ex.id); if (x) x[key] = v; }, key === 'date' || key === 'to' ? undefined : asTyped(Lst.fields.map((id) => F.get(id)).find((x) => x.key === key))); }
      else if (row.get(0)) items.push({ id: `${items.length}`, area, where, status: 'unmatched' });
      else { const nid = uid(); items.push({ id: `${items.length}`, area, where: `${where} — new entry`, old: null, value: Object.values(vals).filter((v) => !blank(v)).join(' · '), status: 'new', apply: (tt) => { tt.tank.hist = tt.tank.hist || {}; (tt.tank.hist[k] = tt.tank.hist[k] || []).push({ id: nid, date: '', ...vals }); } }); }
    }
  }
  return { info, tankMatch: info.tankKey === tankKey(t), items };
}

/** Write the chosen items (ids) into the tank record; returns how many. */
export function applyTankXlsx(t, items, chosen) {
  let n = 0;
  for (const it of items) if (it.apply && (it.status === 'new' || it.status === 'changed') && chosen.has(it.id)) { it.apply(t); n++; }
  return n;
}
