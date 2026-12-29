// Shell design basis review (T6a): what the tank data record says about the shell's original design, set beside the
// API 653 §4.3.3 evaluation. Flags only — the app never changes a joint, a stress or a method by itself:
//   - design or operating temperature above 93 °C [200 °F]: the allowable product stress needs a reduction; the
//     engineer enters the factor and its reference (tank.sdFactor, tank.sdFactorRef); it multiplies Sd in t-min and
//     the product fill height (design.js), never St;
//   - current specific gravity above the original design value: a re-rate item;
//   - shell design method other than the one-foot method, or D over 61 m [200 ft]: the app's t-min is the one-foot form;
//   - no joint recorded on a course: a suggestion from the original radiography extent (API 650 Annex A tanks only);
//   - per course: nominal, current t-min, original required thickness, design stress and corrosion allowance.
// No standards text: clause and table numbers only.
import { courseDesigns, designBasis, sdFactor } from './design.js';
import { jeGroup, jointOptions } from './tables.js';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
export const HOT_C = 93.3; // 200 °F
const toC = (v, job) => (v === null ? null : job.units === 'metric' ? v : ((v - 32) * 5) / 9);

export { sdFactor };

export function designReview(job) {
  const T = job.tank || {}, dd = T.dd || {}, B = designBasis(job), ds = (() => { try { return courseDesigns(job); } catch { return []; } })();
  const designC = num(dd.temp_max_design), opC = toC(num(T.opTemp), job);
  const hotAt = Math.max(designC ?? -Infinity, opC ?? -Infinity);
  const temp = { designC, opC, hot: hotAt > HOT_C, factor: num(T.sdFactor), ref: T.sdFactorRef || '' };
  temp.missing = temp.hot && !(temp.factor > 0 && temp.factor <= 1);
  const sgD = num(dd.sg_design), sgC = num(T.sg);
  const sg = { design: sgD, current: sgC, over: sgD !== null && sgC !== null && sgC > sgD + 1e-9 };
  const m = String(dd.shell_method || ''), Dft = (+T.diameter || 0) / 304.8;
  const method = { recorded: m, flag: (!!m && !/^1-foot/i.test(m)) || Dft > 200, big: Dft > 200 };
  // joint suggestion from the original radiography extent: API 650 7th edition on, Annex A applied
  const annexes = Array.isArray(dd.constr_annex) ? dd.constr_annex : [], rt = String(dd.rt_extent || '');
  const g = jeGroup(T.code, T.edition), sh = job.shell || {};
  let suggest = null;
  if (g === '650-7' && (annexes.includes('A') || /Annex A/.test(T.code || '')) && /^(spot|none)$/i.test(rt)) {
    const key = `w:650-7:${/^spot/i.test(rt) ? 1 : 2}`, o = jointOptions(T.code, T.edition).options.find((x) => x[0] === key);
    if (o) suggest = { key, label: o[1], E: o[2], rt };
  }
  const noJoint = (sh.courses || []).filter((c) => !c.joint && !sh.joint).map((c, i) => i + 1);
  const joint = { suggest: suggest && noJoint.length ? suggest : null, courses: noJoint, rt };
  const courses = (sh.courses || []).map((c, i) => {
    const d = ds[i] || {}, x = c.dd || {}, tNom = num(c.tNom), tmin = num(c.tMin) ?? d.tmin ?? null;
    return { no: i + 1, id: c.id, tNom, tmin, tminSet: num(c.tMin) !== null, tReq: num(x.t_req), sdOrig: num(x.sd_orig), sdNow: d.Sd ?? null, ca: num(x.ca_shell), excess: tNom !== null && tmin !== null ? tNom - tmin : null };
  });
  const recorded = courses.some((c) => c.tReq !== null || c.sdOrig !== null || c.ca !== null);
  return { temp, sg, method, joint, courses, recorded, any: temp.hot || sg.over || method.flag || !!joint.suggest || recorded || temp.factor !== null, B };
}
