// Shell chapter: the original design beside the API 653 evaluation (T6a) — the flags of js/shelldesign.js and, when
// recorded, the per-course comparison. Printed only when there is something to say.
import { designReview } from '../shelldesign.js';
import { qFmt } from '../quantities.js';
import { fmt, fmtRate, u } from '../units.js';
import { shellRates } from '../shellrates.js';
import { shellIntervals653 } from '../smallcalc.js';
import { vm } from './front.js';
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

/** T6b: shell corrosion rates per course, remaining life and the shell intervals (printed when there are readings). */
export function shellRatesBlock({ job, N }) {
  const R = shellRates(job); if (!R.courses.some((c) => c.min !== null)) return '';
  const U = u(job), t = (v) => (v === null ? '—' : fmt(v, 't', job, false)), r = (v) => fmtRate(v, job, false);
  const rl = (v) => (v === null ? '—' : v === Infinity ? 'no loss' : v >= 100 ? '100 +' : v.toFixed(1));
  const iv = shellIntervals653(R.gov, job.info?.inspDate || '');
  const basis = { lt: 'long-term', st: 'short-term', max: 'the higher of the long-term and short-term rates' }[R.basis];
  return `${N.sub('Corrosion rates and remaining life')}${N.table('Shell corrosion rates and remaining life by course')}<table class="grid small wrap"><thead><tr><th>Course</th><th class="n">Nominal</th><th class="n">Previous min${vm('M')}</th><th class="n">Current min${vm('M')}</th><th class="n">t-min</th><th class="n">Long-term (${U.rateUnit})${vm('C')}</th><th class="n">Short-term (${U.rateUnit})${vm('C')}</th><th class="n">Rate used${vm('C')}</th><th class="n">RCA${vm('C')}</th><th class="n">Remaining life (yr)${vm('C')}</th></tr></thead><tbody>
    ${R.courses.slice().reverse().map((c) => `<tr><td><b>${c.no}</b></td><td class="n">${t(c.tNom)}</td><td class="n">${t(c.prev)}</td><td class="n">${t(c.min)}</td><td class="n">${t(c.tmin)}</td><td class="n">${r(c.lt)}</td><td class="n">${r(c.st)}</td><td class="n"><b>${r(c.cr)}</b></td><td class="n">${t(c.rca)}</td><td class="n">${rl(c.rl)}</td></tr>`).join('')}</tbody></table>
    <p class="note">Rate used: ${h(basis)}. Long-term = (nominal − current minimum) / ${R.svc.years === null ? 'years in service (not known)' : `${R.svc.years.toFixed(1)} years in service (${h(R.svc.src)})`}; short-term = (previous minimum − current minimum) / ${R.prev.years ? `${R.prev.years.toFixed(1)} years since the inspection of ${h(R.prev.date)}${R.prev.report ? ` (${h(R.prev.report)})` : ''}` : 'years since the previous inspection (none recorded)'}. RCA = current minimum − t-min; remaining life = RCA / rate. Thickness in ${U.small}.${R.gov ? ` Governing course ${R.gov.course}: UT thickness interval ${iv.ut.years === null ? '—' : iv.ut.years.toFixed(1) + ' years'} (${h(iv.ut.src)}); external ${iv.ext.years === null ? '—' : iv.ext.years.toFixed(1) + ' years'} (${h(iv.ext.src)}).` : ''}</p>`;
}
