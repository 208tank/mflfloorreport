// Quick start (v3.43.0): the four quick start tiles on the Dashboard, the short start dialog that makes a quick job,
// and the Quick job card on Tank setup with "Convert to full job".
import { S, todayISO } from '../app/state.js';
import { onAction } from '../app/actions.js';
import { commit } from '../app/persist.js';
import { renderAll } from '../app/nav.js';
import { auditSource } from '../app/auditlog.js';
import { QUICK, QUICK_OF, convertToFull, makeQuickJob, quickMissing, quickLabel } from '../quick.js';
import { TITLES } from '../small.js';
import { $, askConfirm, toast } from '../ui.js';
import { esc as h } from '../util.js';
import { createJob } from './jobs.js';

const icon = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

/** The quick start strip at the top of the Dashboard. */
export function quickStripHTML() {
  return `<section class="qstart" aria-label="Quick start"><div class="qs-head"><b>Quick start</b><span class="muted small">Small tanks and one-off jobs: only the tank details the tool needs. Quick jobs are not locked when Complete.</span></div>
    <div class="qs-tiles">${QUICK.map((q, i) => `<button type="button" class="qtile${q.ready ? '' : ' soon'}" data-act="quick-start" data-k="${q.k}" ${q.ready ? '' : 'disabled aria-disabled="true"'}>
      <span class="qt-ic">${icon(q.icon)}</span><span class="qt-tx"><b><em>${i + 1}</em> ${h(q.label)}</b><small>${h(q.desc)}</small>${q.ready ? '' : '<small class="qt-soon">Coming in a later release</small>'}</span></button>`).join('')}</div></section>`;
}

let lastUnits = 'imperial'; // the units picked last time, for the next quick job

/** The start dialog for quick start `k`. */
function startDlg(k) {
  const q = QUICK_OF.get(k); if (!q?.ready) return;
  const dlg = $('#dlg');
  const fld = (label, name, extra = '') => `<label class="fld"><span class="lbl">${label}</span><span class="ctl">${extra || `<input name="${name}" autocomplete="off">`}</span></label>`;
  const len = (u) => (u === 'metric' ? 'm' : 'ft'), sml = (u) => (u === 'metric' ? 'mm' : 'in');
  $('#dlgBody').innerHTML = `<form class="ni-dlg qs-dlg" method="dialog">
    <div class="ed-head"><h2>Quick start — ${h(q.label)}</h2><button aria-label="Close" type="button" class="btn sm ghost" data-qs="close">✕</button></div>
    <p class="muted small">${h(q.desc)} Only the tank ID${k === 'small' || k === 'tilt' ? ' and diameter are' : ' is'} needed now; everything else can be added later.</p>
    <h3>Tank</h3><div class="fgrid">
      ${fld('Units', 'units', `<select name="units"><option value="imperial" ${lastUnits === 'imperial' ? 'selected' : ''}>ft-in (in)</option><option value="metric" ${lastUnits === 'metric' ? 'selected' : ''}>metric (mm)</option></select>`)}
      ${fld('Tank ID *', 'tankId')}
      ${fld(`Diameter (<span data-u>${len(lastUnits)}</span>)${k === 'small' || k === 'tilt' ? ' *' : ''}`, 'diameter', '<input name="diameter" inputmode="decimal" autocomplete="off">')}
      ${fld(`Shell height (<span data-u>${len(lastUnits)}</span>)`, 'height', '<input name="height" inputmode="decimal" autocomplete="off">')}
    </div>
    ${k === 'floor' ? `<h3>Floor</h3><div class="fgrid">
      ${fld(`Plate width (<span data-u>${len(lastUnits)}</span>)`, 'plateW', `<input name="plateW" inputmode="decimal" autocomplete="off" placeholder="${lastUnits === 'metric' ? '2.4' : '8'}">`)}
      ${fld(`Plate length (<span data-u>${len(lastUnits)}</span>)`, 'plateL', `<input name="plateL" inputmode="decimal" autocomplete="off" placeholder="${lastUnits === 'metric' ? '9' : '30'}">`)}
      ${fld(`Bottom nominal t (<span data-us>${sml(lastUnits)}</span>)`, 'tBottom', `<input name="tBottom" inputmode="decimal" autocomplete="off" placeholder="${lastUnits === 'metric' ? '6.35' : '0.25'}">`)}
      ${fld('Annular ring', 'annular', '<select name="annular"><option value="">No</option><option value="yes">Yes</option></select>')}
      ${fld(`Annular width inside shell (<span data-us>${sml(lastUnits)}</span>)`, 'annW', '<input name="annW" inputmode="decimal" autocomplete="off">')}
      ${fld(`Annular nominal t (<span data-us>${sml(lastUnits)}</span>)`, 'tAnnular', '<input name="tAnnular" inputmode="decimal" autocomplete="off">')}
    </div><p class="muted small">Blank plate sizes use the standard 8 × 30 ft (2.4 × 9 m) plates. Adjust the layout later in Tank setup or on the Floor map.</p>` : ''}
    <h3>Job</h3><div class="fgrid">
      ${fld('Client', 'client')}${fld('Facility / site / LSD', 'site')}
      ${fld('Inspection date', 'inspDate', `<input type="date" name="inspDate" value="${todayISO()}">`)}
      ${fld('API 653 inspector', 'inspector')}
      ${k === 'small' ? fld('Report title', 'title', `<select name="title">${TITLES.map(([v, l]) => `<option value="${v}">${h(l)}</option>`).join('')}</select>`) : ''}
    </div>
    <p class="ni-err bad small" hidden></p>
    <div class="acts end"><button type="button" class="btn" data-qs="close">Cancel</button><button type="submit" class="btn primary" data-qs="go">Start</button></div>
  </form>`;
  const form = $('.qs-dlg', dlg), err = $('.ni-err', form);
  form.units.onchange = () => { for (const s of form.querySelectorAll('[data-u]')) s.textContent = len(form.units.value); for (const s of form.querySelectorAll('[data-us]')) s.textContent = sml(form.units.value); };
  const go = async () => {
    const f = Object.fromEntries(new FormData(form));
    const miss = quickMissing(k, f);
    if (miss.length) { err.textContent = miss.join(' '); err.hidden = false; return; }
    lastUnits = f.units;
    const j = makeQuickJob(k, f);
    dlg.close();
    await createJob(j, { small: 'small', tmin: 'tmin', tilt: 'tilt', floor: 'map' }[k] || 'setup');
    toast(`Quick job started: ${j.info.tankId} — ${q.label}`);
  };
  form.onsubmit = (e) => { e.preventDefault(); go(); };
  form.onclick = (e) => { const b = e.target.closest('[data-qs]'); if (b?.dataset.qs === 'close') dlg.close(); };
  dlg.showModal();
  form.tankId.focus();
}

/** Tank setup: the card a quick job shows, with "Convert to full job". */
export function quickCardHTML(j) {
  if (!j?.quick) return '';
  return `<section class="card qk-card"><h2>Quick job — ${h(quickLabel(j))}</h2>
    <p class="small">Started from a quick start, so only the details this tool needs were asked for. Fill in more here whenever you like. A quick job is <b>not locked</b> when it is marked Complete: its report is still kept as an issued revision.</p>
    ${j.quick === 'floor' ? `<label class="chk"><input type="checkbox" data-bind="calc.dwgMrt" data-kind="bool" ${j.calc?.dwgMrt ? 'checked' : ''}><span>Include the <b>API 653 floor evaluation</b> on the drawing sheet report (set the tank age, Oᵣ and limits on Floor → Analysis).</span></label>` : ''}
    <div class="acts"><button class="btn sm" data-act="quick-convert">Convert to full job</button><span class="muted small">Keeps everything entered; the job then locks when Complete, like any full job.</span></div></section>`;
}

onAction({
  'quick-start': async (el) => startDlg(el.dataset.k),
  'quick-convert': async () => {
    const j = S.job; if (!j?.quick) return;
    if (!(await askConfirm(`Convert ${j.info.tankId || 'this job'} to a full job?\n\nEverything entered is kept. From now on the job is locked when it is marked Complete, and it needs Reopen (with a reason) to change it.`, { ok: 'Convert to full job' }))) return;
    auditSource('edit', 'Converted from a quick job to a full job');
    convertToFull(j); commit(); renderAll();
    toast('Converted to a full job');
  }
});
