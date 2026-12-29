// Tank data record appendix (T4): the tank's design data, service data and history as recorded for this inspection,
// by the categories of the tank data requirements. Required and applicable conditional fields with no value print as
// "Not available"; recommended fields print only when recorded; conditional fields that don't apply are left out.
// Labels and clause numbers come from the generated catalogue; no standards text is printed.
import {
  TANK_FIELDS, FIELD_CATEGORIES, FACTS, LISTS, isTankField, homeOf, kindOf, applies, statusOf, valueOf, completeness, tankCalc, QUANTITY, qFmt
} from '../tankdata.js';
import { SRC_LABEL } from '../sources.js';
import { fmt } from '../units.js';
import { escText as h } from '../util.js';
import { vm } from './front.js';

const LEN = new Set(['big', 'small', 't']);
const blank = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const NA = '<i class="muted">Not available</i>';
// The appendix is listed in the contents by its title only: its category sections and tables would fill a page there.
const NOTOC = { toc: false };
const REQ = { Required: 'R', Conditional: 'C', Recommended: 'Rec' };

/** One value as printed, in the job's units. */
export function valText(v, k, job) {
  if (blank(v)) return '';
  if (Array.isArray(v)) return v.map((x) => valText(x, k, job)).filter(Boolean).join(', ');
  if (LEN.has(k)) return fmt(v, k, job);
  if (k === 'rate') return `${fmt(v, 't', job, false)} ${job.units === 'metric' ? 'mm' : 'in'}/yr`;
  if (QUANTITY[k]) return h(qFmt(v, k, job));
  if (k === 'yn' || v === true || v === false) return v === true ? 'Yes' : v === false ? 'No' : h(v);
  return h(v);
}
const srcText = (m) => (m?.src ? h(SRC_LABEL[m.src] || m.src) : '');
const why = (m) => (m?.why ? ` — ${h(m.why)}` : '');

/** The appendix body. `calc` is the job's API 653 result (rates), when there is one. */
export function tankRecordApp({ job, N, calc = null }) {
  const C = tankCalc(job, calc), comp = completeness(job, C), T = comp.total, ddm = job.tank?.ddm || {};
  const nav = TANK_FIELDS.filter((f) => isTankField(f) && statusOf(job, f, C) === 'nav').length;
  const na = TANK_FIELDS.filter((f) => isTankField(f) && statusOf(job, f, C) === 'na').length;
  const facts = Object.entries(FACTS).map(([k, F]) => {
    const d = F.from ? F.from(job) : undefined, a = job.tank?.facts?.[k];
    return d ? [F.label, 'Yes (from the tank data)'] : F.ask ? [F.label, a === true ? 'Yes' : a === false ? 'No' : '<i class="muted">Not recorded</i>'] : null;
  }).filter(Boolean);

  const parts = [`<p>The tank's design data, service data and history as recorded for this inspection${job.tankRef ? ', taken from the tank registry' : ''}, by the categories of the tank data requirements.
    <b>${T.reqDone} of ${T.req}</b> required fields are recorded${nav ? `, ${nav} marked not available` : ''}${na ? `, ${na} not applicable` : ''}${T.missing.length || T.ask.length ? `. Printed as <i>Not available</i>: ${[T.missing.length ? `<b>${T.missing.length}</b> required field${T.missing.length === 1 ? '' : 's'} with no value` : '', T.ask.length ? `<b>${T.ask.length}</b> conditional field${T.ask.length === 1 ? '' : 's'} whose condition is not recorded` : ''].filter(Boolean).join(' and ')}` : ''}.</p>
    <p class="note">Required (R) and applicable conditional (C) fields with no value print as <i>Not available</i>; recommended (Rec) fields print only when recorded. Conditional fields that do not apply to this tank are left out. Source: where the value came from, as recorded. Values marked C are calculated by the app.</p>`];
  parts.push(`${N.sub('Tank characteristics', NOTOC)}${N.table('Tank characteristics that decide which conditional fields apply', NOTOC)}<table class="grid small wrap tdr-facts"><tbody>${facts.map(([l, v]) => `<tr><th>${h(l)}</th><td>${v}</td></tr>`).join('')}</tbody></table>`);

  for (const cat of FIELD_CATEGORIES) {
    const fs = TANK_FIELDS.filter((f) => f.cat === cat && isTankField(f));
    if (!fs.length) continue;
    const rows = [], items = { course: [], nozzle: [] }, lists = new Set();
    for (const f of fs) {
      const s = statusOf(job, f, C), hm = homeOf(f);
      if (s === 'hidden') continue;
      if (hm.list) { lists.add(hm.list); continue; }
      if (hm.course || hm.nozzle) { items[hm.course ? 'course' : 'nozzle'].push([f, s]); continue; }
      const m = ddm[f.id] || {}, v = valueOf(job, f, C), calcd = hm.calc || hm.derived;
      let val, st;
      if (s === 'ok') { val = valText(v, kindOf(f), job) + (calcd ? vm('C') : ''); st = calcd ? 'Calculated' : srcText(m); }
      else if (s === 'nav') { val = NA; st = `Not available${why(m)}`; }
      else if (s === 'na') { val = 'N/A'; st = `Not applicable${why(m)}`; }
      else if (s === 'later') { val = '<i class="muted">Not evaluated</i>'; st = 'From the inspection'; }
      else if (f.req === 'Recommended') continue;
      else { val = NA; st = s === 'ask' ? 'Whether it applies is not recorded' : ''; }
      rows.push(`<tr><td class="tdr-r">${REQ[f.req]}</td><td>${h(f.label)}</td><td>${val}</td><td class="small">${st}</td></tr>`);
    }
    const tables = [];
    for (const kind of ['course', 'nozzle']) {
      const its = kind === 'course' ? job.shell?.courses || [] : job.nozzles || [];
      const fl = items[kind].filter(([f, s]) => !(f.req === 'Recommended' && ['missing', 'ask'].includes(s)));
      if (!fl.length) continue;
      if (!its.length) { tables.push(`<p class="note">No ${kind === 'course' ? 'shell courses' : 'nozzles'} recorded: ${h(fl.map(([f]) => f.label).join(', '))} not available.</p>`); continue; }
      for (let i = 0; i < its.length; i += 8) {
        const part = its.slice(i, i + 8);
        const head = part.map((it, k) => `<th>${kind === 'course' ? `Course ${i + k + 1}` : h(it.mark || `Nozzle ${i + k + 1}`)}</th>`).join('');
        const body = fl.map(([f, s]) => {
          const m = ddm[f.id] || {}, vals = valueOf(job, f, C);
          const cells = part.map((it, k) => { const v = vals[i + k]; return `<td>${s === 'nav' ? NA : s === 'na' ? 'N/A' : blank(v) ? (f.req === 'Recommended' ? '—' : NA) : valText(v, kindOf(f), job)}</td>`; }).join('');
          return `<tr><td class="tdr-r">${REQ[f.req]}</td><td>${h(f.label)}${s === 'nav' || s === 'na' ? `<br><small class="muted">${s === 'nav' ? 'Not available' : 'Not applicable'}${why(m)}</small>` : srcText(m) ? `<br><small class="muted">${srcText(m)}</small>` : ''}</td>${cells}</tr>`;
        }).join('');
        tables.push(`${N.table(`${cat} — per ${kind}${its.length > 8 ? ` (${i + 1}–${i + part.length})` : ''}`, NOTOC)}<table class="grid small wrap tdr-items"><thead><tr><th></th><th>Field</th>${head}</tr></thead><tbody>${body}</tbody></table>`);
      }
    }
    for (const k of lists) {
      const L = LISTS[k], lf = L.fields.map((id) => TANK_FIELDS.find((f) => f.id === id)).filter((f) => applies(job, f) !== false);
      const rs = (job.tank?.hist?.[k] || []).filter((r) => r.date || lf.some((f) => !blank(r[f.key])));
      const m = lf.map((f) => ddm[f.id]).find((x) => x?.st);
      if (!rs.length) {
        if (lf.every((f) => f.req === 'Recommended') && !m) continue;
        tables.push(`<p class="tdr-none"><b>${h(L.label)}:</b> ${m ? `${m.st === 'na' ? 'not applicable' : 'not available'}${why(m)}` : 'none recorded'}.</p>`);
        continue;
      }
      const cols = lf.filter((f) => rs.some((r) => !blank(r[f.key])));
      tables.push(`${N.table(L.label, NOTOC)}<table class="grid small wrap tdr-hist"><thead><tr><th>Date</th>${L.to ? '<th>To</th>' : ''}${cols.map((f) => `<th>${h(f.label)}</th>`).join('')}</tr></thead><tbody>${rs.map((r) => `<tr><td>${h(r.date || '—')}</td>${L.to ? `<td>${h(r.to || '—')}</td>` : ''}${cols.map((f) => `<td>${valText(r[f.key], kindOf(f), job) || '—'}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    }
    if (!rows.length && !tables.length) continue;
    const c = comp.cats.find((x) => x.cat === cat);
    parts.push(`${N.sub(cat, NOTOC)}${rows.length ? `<table class="grid small wrap tdr"><thead><tr><th></th><th>Field</th><th>Value</th><th>Source / status</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : ''}${tables.join('')}${c?.req ? `<p class="note">Required fields recorded: ${c.reqDone} of ${c.req}.</p>` : ''}`);
  }
  return parts.join('');
}

export const TANKREC_CSS = `
.report .tdr td.tdr-r, .report .tdr-items td.tdr-r { width: 26px; font-size: 8px; font-weight: 700; color: #4a5562; }
.report .tdr td:nth-child(2) { width: 38%; }
.report .tdr td:nth-child(4) { width: 24%; }
.report .tdr-facts th { width: 45%; text-align: left; font-weight: 400; text-transform: none; letter-spacing: 0; font-size: inherit; }
.report .tdr-none { margin: 4px 0 8px; font-size: 10px; }
`;
