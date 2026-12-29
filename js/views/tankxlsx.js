// Tank data workbook (T5): export the tank data record to Excel, and import a returned workbook through a preview —
// every change listed, ticked by default, nothing written until Apply; blank cells never erase. Imports go into an
// editable record: the registry editor, or a job that is not linked to a registry tank on this device.
import { S } from '../app/state.js';
import { onAction, onChange } from '../app/actions.js';
import { commit, flushSave } from '../app/persist.js';
import { renderAll } from '../app/nav.js';
import { addRevision, isLocked } from '../app/revisions.js';
import { auditSource } from '../app/auditlog.js';
import { db } from '../db.js';
import { download } from '../export.js';
import { buildTankXlsx, readTankXlsx, applyTankXlsx } from '../tankxlsx.js';
import { $, toast } from '../ui.js';
import { esc as h } from '../util.js';
import { regTankOf, refreshTankData } from './tankdata.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fileName = (t) => `${String(t.info?.tankId || 'tank').replace(/[^\w.-]+/g, '_')}_tank-data.xlsx`;
const show = (v) => (v === null || v === undefined || v === '' ? '<span class="muted">—</span>' : h(Array.isArray(v) ? v.join('; ') : v === true ? 'Yes' : v === false ? 'No' : String(v)));
/** Can the open record take an import? */
export const canImport = (j) => !!j && (j.regEdit || (!regTankOf(j) && !isLocked(j)));

export async function exportTankXlsx(t) {
  try { download(fileName(t), await buildTankXlsx(t), XLSX); toast('Tank data workbook saved — fill in the yellow cells, then Import from Excel on the Tank data page.'); }
  catch (e) { toast('Could not make the workbook: ' + e.message); }
}

async function importTankXlsx(file) {
  const j = S.job; if (!canImport(j)) return toast('This record can’t be changed here: edit the tank in the registry.');
  let res;
  try { res = await readTankXlsx(j, await file.arrayBuffer()); } catch (e) { toast('Could not read the workbook: ' + e.message); return; }
  const items = res.items, use = new Set(items.filter((it) => it.status === 'new' || it.status === 'changed').map((it) => it.id));
  const bad = items.filter((it) => it.status === 'unreadable' || it.status === 'unmatched');
  if (!use.size) { toast(`${file.name}: nothing new or changed${bad.length ? ` (${bad.length} cell${bad.length === 1 ? '' : 's'} not used)` : ''}.`); return; }
  const dlg = $('#dlg'), body = $('#dlgBody');
  const areas = [...new Set(items.filter((it) => use.has(it.id) || it.status === 'new' || it.status === 'changed').map((it) => it.area))];
  const draw = () => {
    body.innerHTML = `<div class="ed-head"><h2>Tank data workbook: ${h(file.name)}</h2><button aria-label="Close" type="button" class="btn sm ghost" data-tx="cancel">✕</button></div><div class="lp">
      ${res.tankMatch ? '' : `<p class="warn-txt">This workbook was made for ${h(res.info.tank || 'another tank')}. Check that it belongs to ${h(j.info.tankId || 'this tank')} before applying.</p>`}
      <p class="muted small">Nothing changes until you press Apply. Blank cells never erase anything. Untick what you don't want.</p>
      ${areas.map((a) => `<h3>${h(a)}</h3><table class="grid lp-t"><thead><tr><th class="c">Use</th><th>Field</th><th>Now</th><th>In the workbook</th><th>Status</th></tr></thead><tbody>${items.filter((it) => it.area === a && (it.status === 'new' || it.status === 'changed')).map((it) => `<tr class="st-${it.status}"><td class="c"><input type="checkbox" data-tx-use="${it.id}" ${use.has(it.id) ? 'checked' : ''} aria-label="Use ${h(it.where)}"></td><td>${h(it.where)}</td><td>${show(it.old)}</td><td>${show(it.value)}</td><td>${it.status === 'new' ? 'New' : 'Changed'}</td></tr>`).join('')}</tbody></table>`).join('')}
      ${bad.length ? `<h3>Not used</h3><ul class="lp-skip">${bad.map((it) => `<li>${it.status === 'unmatched' ? `<b>Not in this record</b> · ${h(it.area)}: ${h(it.where)}` : `<b>Unreadable</b> · ${h(it.message)}`}</li>`).join('')}</ul>` : ''}
      </div><div class="acts lp-acts"><button type="button" class="btn" data-tx="cancel">Cancel</button><button type="button" class="btn primary" data-tx="apply" ${use.size ? '' : 'disabled'}>Apply ${use.size} change${use.size === 1 ? '' : 's'}</button></div>`;
  };
  const ok = await new Promise((resolve) => {
    draw();
    const done = (v) => { dlg.onclick = null; dlg.onchange = null; dlg.onclose = null; if (dlg.open) dlg.close(); dlg.classList.remove('wide-dlg'); resolve(v); };
    dlg.onchange = (e) => { const id = e.target.dataset.txUse; if (id === undefined) return; if (e.target.checked) use.add(id); else use.delete(id); draw(); };
    dlg.onclick = (e) => { const b = e.target.closest('[data-tx]'); if (!b || b.disabled) return; done(b.dataset.tx === 'apply'); };
    dlg.onclose = () => done(false);
    dlg.classList.add('wide-dlg'); if (!dlg.open) dlg.showModal();
  });
  if (!ok) return;
  if (!j.regEdit) {
    if (!(await flushSave())) { toast('Nothing was updated: the latest changes could not be saved to this device first.'); return; }
    await addRevision(j, 'before-replace', `Before importing ${file.name}`).catch((e) => console.warn('Revision', e));
    auditSource('tankxlsx', file.name);
  }
  const n = applyTankXlsx(j, items, use);
  commit(); await flushSave(); renderAll(); refreshTankData();
  toast(`Updated ${n} value${n === 1 ? '' : 's'} from ${file.name}.`);
}

onAction({
  'td-xlsx-out': async () => { if (S.job) return exportTankXlsx(S.job); },
  'td-xlsx-in': async () => { if (canImport(S.job)) $('#tdxInput').click(); },
  'reg-xlsx': async (el) => { const t = await db.getTank(el.dataset.id); if (t) return exportTankXlsx(t); }
});
onChange([{ order: 176, when: (el, act) => act === 'tdx-file', run: async (el) => { const f = el.files[0]; el.value = ''; if (f) return importTankXlsx(f); } }]);
