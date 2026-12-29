// Shell chapter: the original design beside the API 653 evaluation (T6a) — the flags of js/shelldesign.js and, when
// recorded, the per-course comparison. Printed only when there is something to say.
import { designReview } from '../shelldesign.js';
import { qFmt } from '../quantities.js';
import { fmt, u } from '../units.js';
import { escText as h } from '../util.js';

export function shellDesignBlock({ job, N }) {
  const R = designReview(job); if (!R.any) return '';
  const met = job.units === 'metric', t = (v) => (v === null ? '—' : fmt(v, 't', job, false)), U = u(job);
  const temp = (c) => (c === null ? '' : met ? `${c.toFixed(0)} °C` : `${((c * 9) / 5 + 32).toFixed(0)} °F`);
  const notes = [];
  if (R.temp.hot) notes.push(R.temp.missing
    ? `<b>Elevated temperature:</b> the ${R.temp.designC !== null && R.temp.designC > 93.3 ? `design temperature (${temp(R.temp.designC)})` : `operating temperature (${temp(R.temp.opC)})`} is above ${met ? '93 °C' : '200 °F'}. No allowable stress reduction was entered: the t-min and fill heights above use the ambient allowable stress and are not conservative for this temperature (API 653 §4.3.3.1, API 650 Annex M).`
    : `<b>Elevated temperature:</b> the allowable product stress S is multiplied by ${R.temp.factor}${R.temp.ref ? ` (${h(R.temp.ref)})` : ''} for the ${R.temp.designC !== null && R.temp.designC > 93.3 ? `design temperature (${temp(R.temp.designC)})` : `operating temperature (${temp(R.temp.opC)})`}.`);
  else if (R.temp.factor !== null && R.temp.factor < 1) notes.push(`<b>Allowable stress factor:</b> S is multiplied by ${R.temp.factor}${R.temp.ref ? ` (${h(R.temp.ref)})` : ''}.`);
  if (R.sg.over) notes.push(`<b>Specific gravity:</b> the product SG ${R.sg.current} is above the original design SG ${R.sg.design}; t-min uses the current SG. A re-rate item.`);
  if (R.method.flag) notes.push(`<b>Shell design method:</b> ${R.method.recorded ? `designed by the ${h(R.method.recorded)} method` : 'diameter over 61 m [200 ft]'}; the t-min above is the one-foot form of API 653 §4.3.3.1.`);
  if (R.joint.suggest) notes.push(`<b>Joint efficiency:</b> no joint recorded for course ${R.joint.courses.join(', ')}; with ${h(R.joint.rt)} radiography on an API 650 Annex A tank, API 653 Table 4.2 gives ${h(R.joint.suggest.label)}. The evaluation above uses the default joint.`);
  const table = R.recorded ? `${N.table('Shell courses — original design and today\'s t-min')}<table class="grid small wrap"><thead><tr><th>Course</th><th class="n">Nominal (${U.small})</th><th class="n">t-min now</th><th class="n">Nominal − t-min</th><th class="n">Original required t</th><th class="n">Original design stress</th><th class="n">Original CA</th></tr></thead><tbody>${R.courses.slice().reverse().map((c) => `<tr><td><b>${c.no}</b></td><td class="n">${t(c.tNom)}</td><td class="n">${t(c.tmin)}</td><td class="n">${c.excess === null ? '—' : t(c.excess)}</td><td class="n">${t(c.tReq)}</td><td class="n">${c.sdOrig === null ? '—' : h(qFmt(c.sdOrig, 'stress', job))}</td><td class="n">${t(c.ca)}</td></tr>`).join('')}</tbody></table>
    <p class="note">Original values from the tank data record. Nominal − t-min: metal above today's minimum required thickness.</p>` : '';
  return `${N.sub('Original design')}${notes.map((n) => `<p class="note">${n}</p>`).join('')}${table}`;
}
