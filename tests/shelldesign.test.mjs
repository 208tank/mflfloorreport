// T6a: the shell's original design beside the evaluation — the temperature factor reduces S (not St), the flags
// follow the record, the joint is only suggested, and the report prints the block only when there is something to say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migrate } from '../js/model.js';
import { courseDesigns, fillFromT } from '../js/design.js';
import { designReview } from '../js/shelldesign.js';
import { shellDesignBlock } from '../js/report/shelldesign.js';
import { numbering } from '../js/report/frame.js';

const demo = () => migrate(JSON.parse(readFileSync(new URL('./fixtures/demo.json', import.meta.url), 'utf8')));

test('T6a: an entered temperature factor multiplies S in t-min and the product fill height, never St', () => {
  const j = demo(), a = courseDesigns(j);
  j.tank.sdFactor = 0.9; const b = courseDesigns(j);
  a.forEach((d, i) => {
    assert.ok(Math.abs(b[i].Sd - 0.9 * d.Sd) < 1e-9); assert.equal(b[i].St, d.St);
    if (d.tmin > (j.units === 'metric' ? 2.5 : 2.54) + 1e-9) assert.ok(Math.abs(b[i].tmin - d.tmin / 0.9) < 1e-6 * d.tmin, `course ${i + 1}`);
    const fa = fillFromT(j, d, 6), fb = fillFromT(j, b[i], 6);
    assert.ok(fb.prod < fa.prod); assert.ok(Math.abs(fb.hydro - fa.hydro) < 1e-9);
  });
  for (const bad of [0, 1.2, -1, 'x', '']) { j.tank.sdFactor = bad; assert.deepEqual(courseDesigns(j).map((d) => d.Sd), a.map((d) => d.Sd), String(bad)); }
});

test('T6a: flags — temperature, specific gravity, design method; a joint is suggested, never set', () => {
  const j = demo();
  let R = designReview(j); assert.equal(R.any, false, 'nothing recorded, nothing flagged');
  j.tank.dd.temp_max_design = 120; R = designReview(j); assert.ok(R.temp.hot && R.temp.missing);
  j.tank.sdFactor = 0.92; R = designReview(j); assert.ok(R.temp.hot && !R.temp.missing);
  j.tank.dd.temp_max_design = 60; j.tank.opTemp = j.units === 'metric' ? 95 : 205; assert.ok(designReview(j).temp.hot, 'operating temperature in job units');
  j.tank.opTemp = j.units === 'metric' ? 90 : 190; assert.ok(!designReview(j).temp.hot);
  j.tank.sg = 1.1; j.tank.dd.sg_design = 1.0; assert.ok(designReview(j).sg.over); j.tank.dd.sg_design = 1.2; assert.ok(!designReview(j).sg.over);
  j.tank.dd.shell_method = 'Variable point'; assert.ok(designReview(j).method.flag); j.tank.dd.shell_method = '1-foot'; assert.ok(!designReview(j).method.flag);
  j.tank.code = 'API 650'; j.tank.edition = 'Ninth, July 1993'; j.tank.dd.constr_annex = ['A']; j.tank.dd.rt_extent = 'Spot';
  j.shell.joint = ''; j.shell.courses.forEach((c) => { c.joint = ''; });
  R = designReview(j); assert.equal(R.joint.suggest.E, 0.85); assert.equal(R.joint.suggest.key, 'w:650-7:1');
  assert.equal(j.shell.joint, '', 'only suggested');
  j.tank.dd.rt_extent = 'None'; assert.equal(designReview(j).joint.suggest.E, 0.7);
  j.tank.dd.constr_annex = []; assert.equal(designReview(j).joint.suggest, null, 'not an Annex A tank');
  j.tank.dd.constr_annex = ['A']; j.shell.joint = 'w:650-7:0'; assert.equal(designReview(j).joint.suggest, null, 'a joint is recorded');
});

test('T6a: the comparison per course and the report block', () => {
  const j = demo(), N = numbering();
  assert.equal(shellDesignBlock({ job: j, N }), '');
  const c1 = j.shell.courses[0]; c1.dd = { t_req: 10, sd_orig: 160, ca_shell: 1.6 };
  const R = designReview(j), r1 = R.courses[0], d1 = courseDesigns(j)[0];
  assert.equal(r1.tReq, 10); assert.ok(Math.abs(r1.excess - (c1.tNom - (c1.tMin || d1.tmin))) < 1e-9);
  j.tank.dd.temp_max_design = 120;
  const html = shellDesignBlock({ job: j, N });
  assert.match(html, /Original design/); assert.match(html, /No allowable stress reduction was entered/); assert.match(html, /original design and today/);
});
