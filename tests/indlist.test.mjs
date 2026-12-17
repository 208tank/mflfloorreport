// v3.52: the floor indication list — on the drawing sheet up to 22 indications, otherwise (or by option) a separate table
// after the sheet; the locations used in the MRT calculation are marked from calc.js api653's own result and trace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { migrate } from '../js/model.js';
import { buildLayout } from '../js/geometry.js';
import { api653 } from '../js/calc.js';
import { buildReport } from '../js/report.js';
import { governing, keyRows, SHEET_MAX } from '../js/report/indlist.js';

const load = (f) => migrate(JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8')));
const FIX = readdirSync(new URL('./fixtures/', import.meta.url)).filter((f) => f.endsWith('.json'));
const build = (job, opts = {}) => { const L = buildLayout(job), c = api653(job, L); return { html: buildReport(job, L, c, { name: 'T' }, [], opts), calc: c, L }; };
const floorSheet = (html) => { const a = html.indexOf('Floor plan — viewed from above'); const s = html.lastIndexOf('<section class="rp-draw dwg', a); return html.slice(s, html.indexOf('</aside>', a)); };

for (const f of FIX) {
  test(`indication markers — ${f}: each marked location is the one the calculation used`, () => {
    const job = load(f), L = buildLayout(job), calc = api653(job, L), g = governing(calc);
    const byNo = new Map(job.indications.map((i) => [i.id, i]));
    for (const [id, tags] of g.byId) {
      assert.ok(byNo.has(id), 'a marked id is an indication');
      for (const tag of tags) {
        if (tag === 'StPr') assert.equal(calc.stSrc?.id, id);
        else if (tag === 'UPr') assert.equal(calc.upSrc?.id, id);
        else {
          const r = calc.regions.find((x) => ({ RT: 'bottom', 'RT-A': 'annular', 'RT-CZ': 'critical' })[tag] === x.name);
          assert.ok(r, tag);
          assert.ok(Math.abs(calc.per.get(id).rem - r.RT) < 1e-9, `${tag}: the marked location's remaining thickness is the area's RT`);
          assert.equal(calc.per.get(id).repair, false, 'a repaired location never sets RT');
        }
      }
    }
    // every rate the calculation took from an indication is marked
    if (calc.stSrc && typeof calc.stSrc === 'object' && !calc.stSrc.ut) assert.ok(g.byId.get(calc.stSrc.id)?.includes('StPr'));
    if (calc.upSrc && typeof calc.upSrc === 'object' && !calc.upSrc.ut) assert.ok(g.byId.get(calc.upSrc.id)?.includes('UPr'));
    // every area's RT is accounted for: a marked indication or a note
    assert.ok(calc.regions.filter((r) => r.RT != null).length <= [...g.byId.values()].flat().filter((t) => t.startsWith('RT')).length + g.notes.filter((n) => /RT is/.test(n)).length);
  });
}

test('the full report: up to 22 indications are listed on the floor sheet, with the markers; no separate table', () => {
  const job = load('demo.json'); assert.ok(job.indications.length <= SHEET_MAX);
  const { html, calc } = build(job), sheet = floorSheet(html);
  assert.match(sheet, /<div class="dwg-bh">Indications<\/div><table class="dwg-kv sm-ind">/);
  const g = governing(calc), no = job.indications.find((i) => g.byId.has(i.id)).no;
  assert.ok(sheet.includes(`<td>${no} ◆</td>`), 'the governing indication is marked on the sheet list');
  assert.match(sheet, /class="govmark"/);
  assert.ok(!html.includes('class="grid small ind-tbl"'));
});

test('the separate table: chosen by option, or past 22 indications; after the sheet; rows marked from the calculation', () => {
  const job = load('demo.json');
  const { html, calc } = build(job, { indSep: true });
  assert.ok(!floorSheet(html).includes('sm-ind'), 'no list on the sheet');
  const at = html.indexOf('class="grid small ind-tbl"');
  assert.ok(at > html.indexOf('Floor plan — viewed from above'), 'the table follows the sheet');
  const tbl = html.slice(at, html.indexOf('</table>', at));
  for (const i of job.indications) {
    const row = tbl.match(new RegExp(`<tr data-k="ind-${i.no}"( class="([^"]*)")?>`));
    assert.ok(row, `row ${i.no}`);
    const cls = row[2] || '', a = calc.per.get(i.id);
    assert.equal(cls.includes('is-rep'), !!a.repair, `${i.no} shaded when repaired`);
    assert.equal(cls.includes('is-bad'), a.status === 'below MRT');
    assert.equal(cls.includes('gov'), governing(calc).byId.has(i.id));
  }
  // past 22 indications the table is used without the option
  const big = load('demo.json'); const base = big.indications[0];
  for (let k = 0; k < 300; k++) big.indications.push({ ...base, id: 'm' + k, no: String(500 + k), result: 'pending', utMin: null, vtDepth: null });
  const B = build(big);
  assert.ok(!floorSheet(B.html).includes('sm-ind'));
  assert.match(floorSheet(B.html), /The 314 indications are listed in the table after this drawing/);
  assert.equal((B.html.match(/<tr data-k="ind-/g) || []).length, 314);
  // proven-up and governing only: fewer rows, with a note; the register appendix still lists all of them
  const K = build(big, { indRows: 'key' });
  const kt = K.html.slice(K.html.indexOf('class="grid small ind-tbl"'), K.html.indexOf('</table>', K.html.indexOf('class="grid small ind-tbl"')));
  const n = (kt.match(/<tr data-k="ind-/g) || []).length;
  assert.equal(n, keyRows(big.indications, K.calc, governing(K.calc)).length);
  assert.ok(n < 314);
  assert.match(K.html, new RegExp(`${n} of 314 indications`));
  assert.ok(K.html.includes('Floor indication register'), 'the register appendix has the complete list');
});
