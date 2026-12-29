// Browser checks run by tests/browser/run.mjs. Each takes { browser, url, serve, appPage }.
import assert from 'node:assert/strict';

const VIEWS = ['dash', 'reg', 'jobs', 'guide', 'equip', 'setup', 'summary', 'small', 'defs', 'map', 'inds', 'plates', 'flut', 'api', 'shell', 'roofF', 'roofL', 'seal', 'nozzles', 'settle', 'ref', 'report'];
const SECS = ['floor', 'shell', 'froof', 'flroof', 'nozzles', 'found', 'settle'];
const CHILD = ['nde', 'obs', 'photos', 'recs'];

export const XSS = `"'><img src=x onerror="window.__xss=(window.__xss||0)+1">`;

/** Put the XSS payload into every free-text field a user (or an edited job file) controls. */
export function poison(XSS) {
  const j = window.tfi.job(), add = (o, ...keys) => { for (const k of keys) if (o) o[k] = (o[k] || '') + XSS; };
  add(j.info, 'client', 'site', 'tankId', 'product', 'reportNo', 'workOrder', 'inspector', 'notes', 'location', 'tankNotes', 'mflTech', 'utTech');
  add(j.summary, 'scope', 'narrative', 'condition');
  add(j.status, 'notes', 'inspector', 'reviewer');
  for (const i of j.indications) add(i, 'no', 'comments', 'repairId');
  for (const f of j.features) add(f, 'label');
  for (const n of j.nozzles) add(n, 'mark', 'service');
  for (const e of j.equipment || []) add(e, 'make', 'model', 'serial');
  for (const p of Object.values(j.plates || {})) add(p, 'label');
  for (const sec of Object.values(j.secs)) {
    sec.obs.push({ id: 'x' + Math.random(), item: 'Item' + XSS, loc: 'Loc' + XSS, cond: 'poor', text: 'Text' + XSS });
    sec.recs.push({ id: 'r' + Math.random(), finding: 'F' + XSS, loc: 'L' + XSS, action: 'A' + XSS, priority: 'P1', due: '', def: true, status: 'Open', client: 'C' + XSS, ref: 'R' + XSS });
    for (const n of sec.nde) add(n, 'extent', 'proc', 'tech', 'notes');
  }
  if (j.roof?.seal) { j.roof.seal.std = { ...(j.roof.seal.std || {}), custom: true }; j.roof.seal.custom = { ...(j.roof.seal.custom || {}), label: 'Permit' + XSS }; }
  window.tfi.commit();
}

/* ---- backup and restore (data integrity stage 5) ---- */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAEUlEQVR4nGM4YWODFTEMpAQAr9U8AVonTcEAAAAASUVORK5CYII=';
/** Every record in the stores a backup covers, in a stable order (audit without its auto-numbered key). */
async function storeSnapshot(page) {
  return page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('tank-floor-inspector'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const all = (s) => new Promise((res, rej) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const by = (a) => a.sort((x, y) => String(x.id ?? JSON.stringify(x)).localeCompare(String(y.id ?? JSON.stringify(y))));
    const out = {};
    for (const s of ['jobs', 'photos', 'cards', 'revisions', 'tanks']) out[s] = JSON.stringify(by(await all(s)));
    out.audit = JSON.stringify(by((await all('audit')).map(({ seq, ...a }) => a)));
    out.company = JSON.stringify((await all('meta')).find((m) => m.key === 'company')?.value || null);
    db.close();
    return out;
  });
}
/** Make a backup the way a user does (download fallback, as in browsers without the file picker). */
async function takeBackup(page) {
  await page.evaluate(() => { delete Window.prototype.showSaveFilePicker; delete window.showSaveFilePicker; window.tfi.go('jobs'); });
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="backup-make"]')]);
  const { readFile } = await import('node:fs/promises');
  return { name: d.suggestedFilename(), buffer: await readFile(await d.path()) };
}
/** Restore a backup through the preview; choices = { jobId: 'keep' | 'replace' | 'both' }. Returns the toast text. */
async function restoreBackup(page, file, choices = {}, { expectPreview = true } = {}) {
  await page.evaluate(() => window.tfi.go('jobs'));
  await page.evaluate(() => { const t = document.querySelector('#toast'); t.innerHTML = ''; t.hidden = true; });
  await page.setInputFiles('input[data-act="backup-restore"]', { name: file.name, mimeType: 'application/json', buffer: file.buffer });
  if (!expectPreview) { await page.waitForFunction(() => /can.t be restored/.test(document.querySelector('#toast').textContent)); return page.evaluate(() => document.querySelector('#toast').textContent); }
  await page.waitForSelector('#dlg[open] .rs-dlg');
  for (const [id, v] of Object.entries(choices)) await page.selectOption(`#dlg select[data-rj="${id}"]`, v);
  await page.click('#dlg [data-rs="go"]');
  await page.waitForFunction(() => /Restored|Nothing needed restoring/.test(document.querySelector('#toast').textContent));
  return page.evaluate(() => document.querySelector('#toast').textContent);
}
/** A device with two jobs, a registry tank, a section photo, settings, a revision and an audit entry. */
async function richDevice(page) {
  await page.evaluate(() => window.tfi.go('photos:floor'));
  await page.setInputFiles('input[data-act="ph-add"]', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await page.waitForFunction(() => window.__app.photos.length === 1);
  await page.evaluate(() => window.tfi.go('jobs'));
  await page.fill('input[data-cb="name"]', 'Backup Test Co'); await page.press('input[data-cb="name"]', 'Tab');
  await page.click('[data-act="job-demo"]');
  await page.waitForFunction(() => window.__app.jobs.length === 2 && window.__app.view === 'map' && document.querySelector('#mapbox svg'));
  await page.evaluate(() => window.tfi.go('reg'));
  await page.click('[data-act="reg-build"]');
  await page.waitForFunction(() => window.__app.tanks.length >= 1);
  await page.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('tank-floor-inspector'); r.onsuccess = () => res(r.result); });
    const id = window.__app.jobs[0].id;
    await new Promise((res, rej) => { const t = db.transaction(['revisions', 'audit'], 'readwrite');
      t.objectStore('revisions').put({ id: id + ':1', jobId: id, n: 1, rev: 0, at: 1, by: { name: '', id: 'dev-x', method: 'device' }, reason: 'manual', note: 'test', appVersion: 'x', schema: 4, hash: 'h', job: { id }, photoIds: [] });
      t.objectStore('audit').add({ jobId: id, at: 2, action: 'test-edit', by: 'dev-x' });
      t.oncomplete = res; t.onerror = () => rej(t.error); });
    db.close();
  });
  await page.waitForTimeout(800); // let the open job's save settle
}

/* ---- job file validation (data integrity stage 6) ---- */
/** The open demo job as a job file, changed by fn. */
async function demoFile(page, fn) {
  const data = await page.evaluate(() => ({ format: 'tank-floor-inspector', version: 1, saved: new Date().toISOString(), rev: 1, job: structuredClone(window.tfi.job()), photos: [] }));
  data.job.id = 'imported-job'; data.job.info.tankId = 'TK-IMPORT';
  fn?.(data);
  return { name: 'tk-import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}
const jobIds = (page) => page.evaluate(() => window.__app.jobs.map((j) => j.id).sort());
const importRecords = (page) => page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('tank-floor-inspector'); r.onsuccess = () => res(r.result); });
  const all = await new Promise((res) => { const r = db.transaction('imports').objectStore('imports').getAll(); r.onsuccess = () => res(r.result); });
  db.close(); return all.filter((x) => x.kind === 'job-file').map((x) => [x.result, x.counts.errors, x.counts.warnings]);
});

export default {
  async 'security: user text from a job file never runs as script on any page'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(poison, XSS);
    // the small tank checklist (schema 6): shown only for the small template
    await page.evaluate((X) => {
      const j = window.tfi.job(); j.template = 'small';
      Object.assign(j.tank, { maker: 'M' + X, serialNo: 'S' + X, capacity: 'C' + X, matShell: 'A' + X });
      Object.assign(j.info, { jobNo: 'J' + X, poNo: 'P' + X });
      j.small.items['x-lot'] = { rating: 'good', text: 'T' + X };
      j.small.opp.push({ id: 'd1', dev: 'D' + X, serial: 'S' + X, press: 'P' + X, vac: 'V' + X, svc: 'X' + X });
      Object.assign(j.small, { followup: 'F' + X, fitNote: 'N' + X }); j.small.lim.refs = 'R' + X;
      window.tfi.commit();
    }, XSS);
    const views = [...VIEWS, ...SECS.flatMap((s) => [...CHILD, 'an'].map((c) => (c === 'an' ? null : `${c}:${s}`))).filter(Boolean), 'an:shell', 'an:settle', 'an:froof', 'an:flroof', 'an:nozzles', 'an:found', 'defrep'];
    const hits = [];
    for (const v of views) {
      await page.evaluate((x) => window.tfi.go(x), v);
      await page.waitForTimeout(30);
      const n = await page.evaluate(() => window.__xss || 0);
      if (n) { hits.push(v); await page.evaluate(() => { window.__xss = 0; }); }
    }
    // panels and dialogs: indication editor, and the map side panel for each kind of selection
    await page.evaluate(() => window.tfi.go('inds'));
    await page.click('tr[data-act="open-ind"]');
    await page.waitForTimeout(50);
    if (await page.evaluate(() => window.__xss || 0)) hits.push('indication dialog');
    await page.keyboard.press('Escape');
    for (const kind of ['sel', 'selPlate', 'selFeature', 'selNozzle']) {
      await page.evaluate((k) => {
        const S = window.__app, j = S.job;
        S.sel = S.selPlate = S.selFeature = S.selNozzle = null;
        S[k] = k === 'sel' ? j.indications[0].id : k === 'selPlate' ? j.indications[0].plate : k === 'selFeature' ? j.features[0].id : j.nozzles[0].id;
        window.tfi.go('map');
      }, kind);
      await page.waitForTimeout(50);
      if (await page.evaluate(() => window.__xss || 0)) { hits.push('map panel ' + kind); await page.evaluate(() => { window.__xss = 0; }); }
    }
    assert.deepEqual(hits, [], 'script ran on: ' + hits.join(', '));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'smoke: every page renders without errors'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const views = [...VIEWS, ...SECS.flatMap((s) => CHILD.map((c) => `${c}:${s}`)), 'an:shell', 'an:settle'];
    for (const v of views) {
      await page.evaluate((x) => window.tfi.go(x), v);
      const n = await page.evaluate(() => document.querySelector('#main').innerHTML.length);
      assert.ok(n > 200, `${v} rendered almost nothing`);
    }
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'security: the Content-Security-Policy blocks inline event handlers'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    await page.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<img src="x" onerror="window.__csp=1">'); });
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__csp), undefined);
    await page.context().close();
  },

  async 'exports: every Export menu item still produces a file'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('map'));
    const acts = ['utl-down', 'exp-ind', 'exp-plates', 'exp-noz', 'exp-shell', 'exp-roof', 'exp-settle', 'exp-svg', 'exp-png', 'exp-shell-svg'];
    for (const act of acts) {
      await page.evaluate(() => { document.querySelector('#exportMenu').open = true; });
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(`[data-act="${act}"]`)]);
      const path = await dl.path();
      const { statSync } = await import('node:fs');
      assert.ok(statSync(path).size > 100, `${act} produced an empty file`);
    }
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'storage: replacing a job is all-or-nothing (a failed photo write keeps the original)'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const r = await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const job = window.tfi.job(), id = job.id;
      await db.replaceJob(job, [1, 2, 3].map((n) => ({ id: 'p' + n, jobId: id, n, dataUrl: 'data:,' + n })));
      const before = (await db.jobPhotos(id)).length;
      const put = IDBObjectStore.prototype.put; let calls = 0;
      IDBObjectStore.prototype.put = function (v, ...a) { if (v && v.dataUrl && ++calls === 3) throw new DOMException('Simulated quota', 'QuotaExceededError'); return put.call(this, v, ...a); };
      let err = null;
      try { await db.replaceJob({ ...job, info: { ...job.info, tankId: 'REPLACED' } }, [4, 5, 6].map((n) => ({ id: 'q' + n, jobId: id, n, dataUrl: 'data:,' + n })), id); } catch (e) { err = e.name; }
      IDBObjectStore.prototype.put = put;
      const after = await db.getJob(id), photos = await db.jobPhotos(id);
      return { before, err, tankId: after.info.tankId, photos: photos.map((p) => p.id).sort() };
    });
    assert.equal(r.before, 3);
    assert.equal(r.err, 'QuotaExceededError');
    assert.equal(r.tankId, 'TK-101');
    assert.deepEqual(r.photos, ['p1', 'p2', 'p3']);
    await page.context().close();
  },

  async 'storage: deleting a job is all-or-nothing'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const r = await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const job = window.tfi.job(), id = job.id;
      await db.replaceJob(job, [1, 2].map((n) => ({ id: 'd' + n, jobId: id, n, dataUrl: 'data:,' + n })));
      const del = IDBObjectStore.prototype.delete;
      IDBObjectStore.prototype.delete = function (k) { if (k === id) throw new DOMException('Simulated failure', 'UnknownError'); return del.call(this, k); };
      let err = null; try { await db.deleteJob(id); } catch (e) { err = e.name; }
      IDBObjectStore.prototype.delete = del;
      return { err, job: !!(await db.getJob(id)), photos: (await db.jobPhotos(id)).length };
    });
    assert.deepEqual(r, { err: 'UnknownError', job: true, photos: 2 });
    await page.context().close();
  },

  async 'job files: "Keep both" copy keeps its linked photos; "Replace" keeps photo links'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const text = await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const job = window.tfi.job(), id = job.id;
      job.secs.floor.recs.push({ id: 'rec1', finding: 'Linked', loc: '', action: '', priority: 'P3', due: '', def: true, status: 'Open', client: '', photo: 'ph1' });
      await db.replaceJob(job, [{ id: 'ph1', jobId: id, sec: 'floor', n: 1, dataUrl: 'data:image/png;base64,iVBORw0KGgo=', caption: 'c' }]);
      // a different version of the job (identical content would be "already on this device", stage 7)
      return JSON.stringify({ format: 'tank-floor-inspector', version: 1, rev: 1, job: { ...job, info: { ...job.info, notes: 'Saved on another computer' } }, photos: await db.jobPhotos(id) });
    });
    const upload = async (choice) => {
      await page.evaluate(() => window.tfi.go('jobs'));
      await page.setInputFiles('#openFileInput', { name: 'job.json', mimeType: 'application/json', buffer: Buffer.from(text) });
      await page.click(`#confirmDlg [data-cf="${choice}"]`);
      await page.waitForTimeout(400);
    };
    await upload('no'); // keep both
    const copy = await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const all = await db.allJobs(), c = all.find((j) => / \(copy\)$/.test(j.info.tankId));
      const rec = c.secs.floor.recs.find((r) => r.id === 'rec1'), p = await db.getPhoto(rec.photo);
      return { photoId: rec.photo, owner: p?.jobId === c.id, origStill: (await db.getPhoto('ph1'))?.jobId !== c.id };
    });
    assert.notEqual(copy.photoId, 'ph1');
    assert.ok(copy.owner, 'the copy\'s recommendation should link to the copy\'s own photo');
    assert.ok(copy.origStill);
    await upload('yes'); // replace the original
    const orig = await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const all = await db.allJobs(), o = all.find((j) => j.info.tankId === 'TK-101');
      return { photos: (await db.jobPhotos(o.id)).map((p) => p.id), count: all.length };
    });
    assert.deepEqual(orig, { photos: ['ph1'], count: 2 });
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'storage: a value typed but not yet committed is saved when the app is hidden'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.fill('[data-bind="info.client"]', 'Typed then app switched');
    const saved = await page.evaluate(async () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      const { db } = await import('./js/db.js');
      let v;
      for (let i = 0; i < 40; i++) { v = (await db.getJob(window.tfi.job().id)).info.client; if (v === 'Typed then app switched') break; await new Promise((r) => setTimeout(r, 50)); }
      return v;
    });
    assert.equal(saved, 'Typed then app switched');
    await page.context().close();
  },

  async 'saving: a device write that fails is shown, retried, and the change still reaches the device'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('setup'));
    // the next two writes of the jobs store fail, as on a full or busy device
    await page.evaluate(() => { const put = IDBObjectStore.prototype.put; let fails = 2; window.__restorePut = () => { IDBObjectStore.prototype.put = put; }; IDBObjectStore.prototype.put = function (...a) { if (this.name === 'jobs' && fails > 0) { fails--; throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); } return put.apply(this, a); }; });
    await page.fill('[data-bind="info.client"]', 'Written after a retry');
    await page.press('[data-bind="info.client"]', 'Tab');
    await page.waitForFunction(() => document.querySelector('#saveState')?.textContent === 'Not saved — retrying');
    assert.match(await page.textContent('#toasts, body'), /out of storage space/);
    await page.waitForFunction(() => document.querySelector('#saveState')?.textContent === 'Saved locally', null, { timeout: 15000 });
    const stored = await page.evaluate(async () => (await (await import('./js/db.js')).db.getJob(window.tfi.job().id)).info.client);
    assert.equal(stored, 'Written after a retry');
    // job writes ask the browser for 'strict' durability (on disk before "Saved")
    const dur = await page.evaluate(async () => { const t = IDBDatabase.prototype.transaction; let seen = null; IDBDatabase.prototype.transaction = function (st, mode, o) { if ([].concat(st).includes('jobs') && mode === 'readwrite') seen = o?.durability || 'default'; return t.call(this, st, mode, o); }; window.tfi.job().info.site = 'x'; window.tfi.commit(); for (let i = 0; i < 30 && !seen; i++) await new Promise((r) => setTimeout(r, 100)); IDBDatabase.prototype.transaction = t; return seen; });
    assert.equal(dur, 'strict');
    assert.deepEqual(page.errors.filter((e) => !/quota/i.test(e)), []);
    await page.context().close();
  },

  async 'saving: while a change cannot be saved, switching job and writing a job file are refused'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const first = await page.evaluate(() => window.tfi.job().id);
    // a second job to switch to
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.click('[data-act="job-demo"]');
    await page.waitForFunction((id) => window.tfi.job()?.id !== id, first);
    const second = await page.evaluate(() => window.tfi.job().id);
    await page.waitForFunction(() => window.__app.view === 'map');
    // every jobs-store write now fails
    await page.evaluate(() => { const put = IDBObjectStore.prototype.put; window.__restorePut = () => { IDBObjectStore.prototype.put = put; }; IDBObjectStore.prototype.put = function (...a) { if (this.name === 'jobs') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return put.apply(this, a); }; });
    await page.evaluate(() => { window.tfi.job().info.client = 'Unsaved change'; window.tfi.commit(); });
    await page.waitForFunction(() => /^Not saved/.test(document.querySelector('#saveState')?.textContent || ''));
    // switching job is refused and the change stays on screen
    await page.evaluate((id) => { window.tfi.go('jobs'); document.querySelector(`[data-act="job-open"][data-id="${id}"]`).click(); }, first);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.tfi.job().id), second);
    assert.equal(await page.evaluate(() => window.tfi.job().info.client), 'Unsaved change');
    // saving a job file is refused (nothing downloaded)
    let downloads = 0; page.on('download', () => downloads++);
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(800);
    assert.equal(downloads, 0);
    assert.match(await page.textContent('body'), /job file was not written/);
    // once the device can write again, the change is saved and switching works
    await page.evaluate(() => window.__restorePut());
    assert.equal(await page.evaluate(async () => { window.tfi.commit(); for (let i = 0; i < 40; i++) { if (document.querySelector('#saveState').textContent === 'Saved locally') return true; await new Promise((r) => setTimeout(r, 100)); } return false; }), true);
    assert.equal(await page.evaluate(async (id) => (await (await import('./js/db.js')).db.getJob(id)).info.client, second), 'Unsaved change');
    await page.evaluate((id) => { window.tfi.go('jobs'); document.querySelector(`[data-act="job-open"][data-id="${id}"]`).click(); }, first);
    await page.waitForFunction((id) => window.tfi.job()?.id === id, first);
    assert.deepEqual(page.errors.filter((e) => !/quota/i.test(e)), []);
    await page.context().close();
  },

  async 'unsaved: changes are counted by area until saved to a file, including changes made during the save'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(linkTestFile);
    const fs = () => page.evaluate(() => ({ text: document.querySelector('#fileState').textContent, title: document.querySelector('#fileState').title, state: document.querySelector('#fileState').dataset.state }));
    const base = (await fs()).text;
    assert.match(base, /^Not saved to a file/);
    const n0 = await page.evaluate(() => window.tfi.job().edits || 0);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.fill('[data-bind="info.client"]', 'Counted'); await page.keyboard.press('Tab');
    await page.evaluate(() => { window.tfi.go('shell'); window.tfi.job().shell.notes = 'a'; window.tfi.commit(); });
    let f = await fs();
    assert.equal(f.text, `Not saved to a file · ${n0 + 2} changes`);
    assert.match(f.title, /Tank setup, Shell|Shell, Tank setup|Tank setup.*Shell/);
    // save: Rev 1, nothing left over
    await page.evaluate(() => window.tfi.go('setup')); await page.keyboard.press('Control+s');
    await page.waitForFunction(() => /^Rev 1 · saved/.test(document.querySelector('#fileState').textContent));
    f = await fs(); assert.equal(f.state, 'clean');
    // one more change: counted against Rev 1, and shown on the Jobs list
    await page.fill('[data-bind="info.site"]', 'After rev 1'); await page.keyboard.press('Tab');
    assert.equal((await fs()).text, 'Rev 1 · 1 change not in the file');
    await page.evaluate(() => window.tfi.go('jobs'));
    assert.match(await page.textContent('#main'), /1 change not in the file/);
    // a change made while the file is being written is not in the file, so it stays counted
    await page.evaluate(async () => {
      // the save reads the job, then (slowly) its photos; an edit lands in between
      const { db } = await import('./js/db.js'), keys = db.jobPhotoKeys.bind(db), get = db.getJob.bind(db);
      db.getJob = async (id) => { const v = await get(id); if (window.__slow) { window.__slow = false; window.__read = true; await new Promise((r) => setTimeout(r, 600)); } return v; };
      window.__slow = true; window.__read = false;
      window.tfi.go('setup');
    });
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => window.__read);
    await page.evaluate(() => { window.tfi.job().info.notes = 'typed during the save'; window.tfi.commit(); });
    await page.waitForFunction(() => /^Rev 2/.test(document.querySelector('#fileState').textContent));
    await page.waitForTimeout(300);
    assert.equal((await fs()).text, 'Rev 2 · 1 change not in the file');
    const file = await page.evaluate(() => window.__file());
    assert.equal(file.job.info.site, 'After rev 1');
    assert.notEqual(file.job.info.notes, 'typed during the save');
    assert.equal(file.job.edits, 0);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'unsaved: closing the app asks first only while a change is not yet on the device'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const fire = () => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    await page.waitForFunction(() => document.querySelector('#saveState').textContent !== 'Saving…');
    assert.equal(await fire(), false, 'nothing pending: close without asking');
    await page.evaluate(() => { const put = IDBObjectStore.prototype.put; window.__restorePut = () => { IDBObjectStore.prototype.put = put; }; IDBObjectStore.prototype.put = function (...a) { if (this.name === 'jobs') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return put.apply(this, a); }; });
    await page.evaluate(() => { window.tfi.job().info.client = 'Pending'; window.tfi.commit(); });
    await page.waitForFunction(() => /^Not saved/.test(document.querySelector('#saveState').textContent));
    assert.equal(await fire(), true, 'a change not on the device: ask first');
    await page.evaluate(() => window.__restorePut());
    await page.evaluate(() => window.tfi.commit());
    await page.waitForFunction(() => document.querySelector('#saveState').textContent === 'Saved locally');
    assert.equal(await fire(), false);
    await page.context().close();
  },

  async 'recovery: changes that never reached the device are offered back after the tab is killed'({ browser, url, appPage }) {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    await ctx.addInitScript(() => { window.__tfiAliveMs = 600; });
    const a = await appPage(browser, url, { ctx });
    const id = await a.evaluate(() => window.tfi.job().id);
    await a.waitForFunction(() => document.querySelector('#saveState').textContent === 'Saved locally', null, { timeout: 10000 }).catch(() => {});
    await a.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; });
    await a.evaluate(() => { window.tfi.job().info.client = 'Recovered client'; window.tfi.go('shell'); window.tfi.commit(); });
    await a.waitForFunction(() => /^Not saved/.test(document.querySelector('#saveState').textContent));
    await a.close({ runBeforeUnload: false }); // the tab dies with the change only in memory and the journal
    await new Promise((r) => setTimeout(r, 900));
    const b = await ctx.newPage(); b.errors = []; b.on('pageerror', (e) => b.errors.push(String(e)));
    await b.goto(url);
    await b.waitForSelector('#confirmDlg[open] [data-cf="restore"]', { timeout: 10000 });
    const msg = await b.textContent('#confirmDlg');
    assert.match(msg, /closed before some changes reached this device/);
    assert.match(msg, /TK-101/); assert.match(msg, /Shell/);
    await b.click('#confirmDlg [data-cf="restore"]');
    await b.waitForFunction(() => window.tfi?.job());
    const r = await b.evaluate(async (jid) => { const { db } = await import('./js/db.js'); const revs = await db.jobRevisions(jid); return { client: (await db.getJob(jid)).info.client, open: window.tfi.job().info.client, rev: revs.at(-2)?.reason, last: revs.at(-1)?.reason, prevClient: revs.at(-2)?.job.info.client, journal: Object.keys(localStorage).filter((k) => k.startsWith('tfi-journal:')) }; }, id);
    assert.equal(r.client, 'Recovered client');
    assert.equal(r.open, 'Recovered client');
    assert.equal(r.rev, 'before-replace', 'the device copy before recovery is kept as a revision');
    assert.equal(r.last, 'restore', 'the recovered job is kept as a revision too');
    assert.notEqual(r.prevClient, 'Recovered client');
    assert.deepEqual(r.journal, []);
    // not offered again
    await b.reload(); await b.waitForFunction(() => window.tfi?.job()); await b.waitForTimeout(500);
    assert.equal(await b.isVisible('#confirmDlg[open]'), false);
    assert.deepEqual(b.errors, []);
    await ctx.close();
  },

  async 'recovery: discarding keeps the device copy; an open tab and a clean close leave nothing to recover'({ browser, url, appPage }) {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    await ctx.addInitScript(() => { window.__tfiAliveMs = 600; });
    const a = await appPage(browser, url, { ctx });
    const id = await a.evaluate(() => window.tfi.job().id);
    const before = await a.evaluate(async (jid) => { for (let i = 0; i < 40 && document.querySelector('#saveState').textContent !== 'Saved locally'; i++) await new Promise((r) => setTimeout(r, 100)); return (await (await import('./js/db.js')).db.getJob(jid)).info.client; }, id);
    // a clean change: saved, so nothing is left in the journal
    await a.evaluate(() => { window.tfi.job().info.site = 'Clean'; window.tfi.commit(); });
    await a.waitForFunction(() => document.querySelector('#saveState').textContent === 'Saved locally');
    assert.deepEqual(await a.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('tfi-journal:'))), []);
    // a pending change in a tab that stays open is not treated as a crash by a second tab
    await a.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); }; window.tfi.job().info.client = 'Pending in A'; window.tfi.commit(); });
    await a.waitForFunction(() => /^Not saved/.test(document.querySelector('#saveState').textContent));
    const b = await ctx.newPage(); await b.goto(url); await b.waitForFunction(() => window.tfi && document.querySelector('#main').children.length);
    await b.waitForTimeout(1200);
    assert.equal(await b.isVisible('#confirmDlg[open]'), false, 'tab A is still running');
    await b.close();
    // now tab A dies; the next start offers the change, and Discard keeps the device copy
    await a.close({ runBeforeUnload: false });
    await new Promise((r) => setTimeout(r, 900));
    const c = await ctx.newPage(); await c.goto(url);
    await c.waitForSelector('#confirmDlg[open] [data-cf="discard"]', { timeout: 10000 });
    await c.click('#confirmDlg [data-cf="discard"]');
    await c.waitForFunction(() => window.tfi?.job());
    assert.equal(await c.evaluate(async (jid) => (await (await import('./js/db.js')).db.getJob(jid)).info.client, id), before);
    assert.deepEqual(await c.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('tfi-journal:'))), []);
    await ctx.close();
  },

  async 'integrity: a damaged database is reported without changes; safe repairs fix it; photos are deleted only on request'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const id = await page.evaluate(() => window.tfi.job().id);
    await page.waitForFunction(() => document.querySelector('#saveState').textContent === 'Saved locally', null, { timeout: 10000 }).catch(() => {});
    // damage: a job missing from the list, a list entry with no job, an orphan photo, a file link to a deleted job, a tampered revision
    await page.evaluate(async (jid) => {
      const { db } = await import('./js/db.js'), { sha256 } = await import('./js/util.js');
      const raw = await new Promise((res) => { const q = indexedDB.open('tank-floor-inspector'); q.onsuccess = () => res(q.result); });
      const put = (store, v) => new Promise((res, rej) => { const t = raw.transaction(store, 'readwrite'); t.objectStore(store).put(v); t.oncomplete = res; t.onerror = () => rej(t.error); });
      await db.deleteCard(jid);
      await put('cards', { id: 'ghost', info: { tankId: 'Ghost tank' } });
      await put('photos', { id: 'orphan-photo', jobId: 'deleted-job', dataUrl: 'data:image/png;base64,AA==' });
      await db.setMeta('fh:deleted-job', { name: 'old.json' });
      const job = await db.getJob(jid);
      await put('revisions', { id: jid + ':99', jobId: jid, n: 99, rev: 0, at: Date.now(), reason: 'checkpoint', hash: await sha256(job), job: { ...job, info: { ...job.info, client: 'Tampered later' } }, photoIds: [] });
    }, id);
    const dump = () => page.evaluate(async () => { const raw = await new Promise((res) => { const q = indexedDB.open('tank-floor-inspector'); q.onsuccess = () => res(q.result); }); const all = (n) => new Promise((res) => { const r = raw.transaction(n).objectStore(n).getAll(); r.onsuccess = () => res(JSON.stringify(r.result)); }); return { jobs: await all('jobs'), cards: await all('cards'), photos: await all('photos'), revisions: await all('revisions') }; });
    const before = await dump();
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.click('[data-act="integrity-run"]');
    await page.waitForSelector('.integrity-list');
    const text = await page.textContent('#integrityRes');
    assert.match(text, /missing from the job list/);
    assert.match(text, /Ghost tank/);
    assert.match(text, /photo belongs to a job that is no longer on this device/);
    assert.match(text, /remembered file link/);
    assert.match(text, /does not match its checksum/);
    assert.deepEqual(await dump(), before, 'checking changes nothing');
    // safe repairs: the list entries and the file link; the photo and the revision are left alone
    await page.click('[data-act="integrity-fix-safe"]');
    await page.waitForFunction(() => { const t = document.querySelector('#integrityRes').textContent; return !/Checking/.test(t) && !/missing from the job list/.test(t); });
    const t2 = await page.textContent('#integrityRes');
    assert.doesNotMatch(t2, /Ghost tank|remembered file link/);
    assert.match(t2, /does not match its checksum/);
    assert.match(t2, /photo belongs to a job/);
    assert.equal(await page.evaluate(async (jid) => !!(await (await import('./js/db.js')).db.allCards()).find((c) => c.id === jid), id), true);
    // the orphan photo goes only after an explicit confirmation
    await page.click('#integrityRes [data-act="integrity-fix"]:has-text("Delete photo")');
    await page.click('#confirmDlg [data-cf="no"]');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(async () => !!(await (await import('./js/db.js')).db.getPhoto('orphan-photo'))), true);
    await page.click('#integrityRes [data-act="integrity-fix"]:has-text("Delete photo")');
    await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForFunction(() => { const t = document.querySelector('#integrityRes').textContent; return !/Checking/.test(t) && !/photo belongs to a job/.test(t); });
    assert.equal(await page.evaluate(async () => !!(await (await import('./js/db.js')).db.getPhoto('orphan-photo'))), false);
    // the tampered revision is still reported; it is never changed
    assert.match(await page.textContent('#integrityRes'), /does not match its checksum/);
    assert.equal(await page.evaluate(async (jid) => (await (await import('./js/db.js')).db.getRevision(jid + ':99')).job.info.client, id), 'Tampered later');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'integrity: a clean device reports no problems'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.click('[data-act="integrity-run"]');
    await page.waitForFunction(() => /No problems found/.test(document.querySelector('#integrityRes').textContent));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'offline: an update never caches stale files from the browser HTTP cache'({ browser, serve }) {
    const { readFile } = await import('node:fs/promises');
    const root = new URL('../../', import.meta.url);
    const over = new Map();
    const { srv, url } = await serve(over, { 'Cache-Control': 'max-age=600' });
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    // release B: new cache name and a changed app.js
    const sw = await readFile(new URL('sw.js', root), 'utf8');
    over.set('/sw.js', sw.replace(/const CACHE = '[^']+'/, "const CACHE = 'tank-floor-test-B'"));
    over.set('/js/app.js', (await readFile(new URL('js/app.js', root), 'utf8')) + '\n// release B\n');
    const ok = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg.update();
      for (let i = 0; i < 100 && !(await caches.keys()).includes('tank-floor-test-B'); i++) await new Promise((r) => setTimeout(r, 100));
      for (let i = 0; i < 100 && reg.installing; i++) await new Promise((r) => setTimeout(r, 100));
      await new Promise((r) => setTimeout(r, 300));
      const c = await caches.open('tank-floor-test-B');
      const res = await c.match('./js/app.js');
      return res ? (await res.text()).includes('// release B') : 'missing';
    });
    assert.equal(ok, true, 'the new cache holds the previous release of app.js');
    await ctx.close(); srv.close();
  },

  async 'job files: saving over a file someone else saved asks first; Dashboard stage changes merge'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    // a real file handle (Origin Private File System), remembered as this job's file
    await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const dir = await navigator.storage.getDirectory();
      const hnd = await dir.getFileHandle('job.json', { create: true });
      // Keep file handles in memory: reading a handle back from IndexedDB crashes headless Chrome.
      const handles = new Map(), get = db.getMeta.bind(db), set = db.setMeta.bind(db);
      db.getMeta = async (k) => (k.startsWith('fh:') ? handles.get(k) : get(k));
      db.setMeta = async (k, v) => (k.startsWith('fh:') ? handles.set(k, v) : set(k, v));
      await db.setMeta('fh:' + window.tfi.job().id, hnd);
      window.__file = async (fn) => { const d = JSON.parse(await (await hnd.getFile()).text()); if (!fn) return d; fn(d); const w = await hnd.createWritable(); await w.write(JSON.stringify(d)); await w.close(); return d; };
    });
    const save = async () => { await page.evaluate(() => window.tfi.go('setup')); await page.keyboard.press('Control+s'); await page.waitForTimeout(500); };
    await save();
    assert.equal((await page.evaluate(() => window.__file())).rev, 1);

    // someone else saves Rev 2
    await page.evaluate(() => window.__file((d) => { d.rev = 2; d.job.rev = 2; d.job.savedAt = Date.now() + 1000; d.job.info.client = 'Theirs'; }));
    await page.fill('[data-bind="info.client"]', 'Mine'); await page.keyboard.press('Tab');
    await save();
    assert.ok(await page.isVisible('#confirmDlg [data-cf="copy"]'), 'conflict prompt should appear');
    await page.click('#confirmDlg [data-cf="cancel"]');
    await page.waitForTimeout(200);
    let f = await page.evaluate(() => window.__file());
    assert.equal(f.job.info.client, 'Theirs', 'cancel must leave their file alone');
    await save();
    await page.click('#confirmDlg [data-cf="ok"]');
    await page.waitForTimeout(500);
    f = await page.evaluate(() => window.__file());
    assert.equal(f.job.info.client, 'Mine');

    // no conflict prompt when nothing changed since our own save
    await save();
    assert.equal(await page.isVisible('#confirmDlg[open]'), false);

    // a teammate moves the card on their Dashboard (same rev): our next save keeps their stage
    await page.evaluate(() => window.__file((d) => { d.job.status.stage = 'review'; d.job.status.history.push({ stage: 'review', at: Date.now() + 5000 }); }));
    await save();
    assert.equal(await page.isVisible('#confirmDlg[open]'), false);
    f = await page.evaluate(() => window.__file());
    assert.equal(f.job.status.stage, 'review');
    assert.equal(await page.evaluate(() => window.tfi.job().status.stage), 'review');

    // changing the stage here adds to the file's history instead of replacing it
    const n = f.job.status.history.length;
    await page.selectOption('[data-bind="status.stage"]', 'complete');
    await page.waitForTimeout(400);
    f = await page.evaluate(() => window.__file());
    assert.equal(f.job.status.stage, 'complete');
    assert.equal(f.job.status.history.length, n + 1);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'job files: a file from a newer app version is refused, not re-saved'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    const job = await page.evaluate(async () => { const { newJob } = await import('./js/model.js'); const j = newJob(); j.schema = 99; j.info.tankId = 'FUTURE'; return j; });
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.setInputFiles('#openFileInput', { name: 'future.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'tank-floor-inspector', version: 1, job, photos: [], appVersion: '9.0.0' })) });
    await page.waitForTimeout(300);
    assert.match(await page.textContent('#toast'), /newer version of the app \(v9\.0\.0\)/);
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.allJobs()).length), 0);
    await page.context().close();
  },

  async 'storage: warns when the device is nearly full'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    await page.evaluate(() => { navigator.storage.estimate = async () => ({ usage: 850, quota: 1000 }); });
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.click('[data-act="job-demo"]');
    await page.waitForTimeout(300);
    assert.match(await page.textContent('#toast'), /85 % full/);
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.waitForTimeout(200);
    assert.match(await page.textContent('#storageInfo'), /Nearly full/);
    await page.context().close();
  },

  async 'performance: cached floor results always equal a fresh calculation'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const bad = await page.evaluate(async () => {
      const { buildLayout } = await import('./js/geometry.js');
      const { api653 } = await import('./js/calc.js');
      const ser = (v) => JSON.stringify(v, (k, x) => (x instanceof Map ? [...x] : x instanceof Set ? [...x] : x));
      const S = window.__app, j = () => S.job, out = [];
      const edits = [
        ['indication UT', () => { j().indications[2].utMin = 1.5; }],
        ['indication repair', () => { j().indications[0].repair = 'no'; }],
        ['new indication', () => { j().indications.push({ ...j().indications[1], id: 'new1', no: '099', utMin: 2 }); }],
        ['Or', () => { j().calc.Or = 15; }],
        ['coated', () => { j().calc.coated = true; }],
        ['shell course t-min', () => { j().shell.courses[0].tMin = 9; }],
        ['shell UT reading only', () => { const k = Object.keys(j().shell.rd)[0]; const z = Object.keys(j().shell.rd[k])[0]; j().shell.rd[k][z] = 7.5; }],
        ['tank bottom t', () => { j().tank.tBottom = 7; }],
        ['plate thickness', () => { const p = S.layout.plates[5].key; j().plates[p] = { ...(j().plates[p] || {}), t: 5 }; }],
        ['annular off', () => { j().layout.annular = false; }],
        ['diameter', () => { j().tank.diameter = 30000; }],
        ['delete indication', () => { j().indications.splice(0, 1); }]
      ];
      for (const [name, fn] of edits) {
        fn(); window.tfi.commit();
        if (ser(S.calc) !== ser(api653(j(), buildLayout(j())))) out.push(name);
      }
      return out;
    });
    assert.deepEqual(bad, []);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'performance: a shell UT edit on a 1,000-indication floor is fast'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const ms = await page.evaluate(async () => {
      const j = window.tfi.job(), base = j.indications;
      for (let i = 0; i < 1000; i++) { const b = base[i % base.length]; j.indications.push({ ...b, id: 'bulk' + i, no: String(100 + i), utMin: (b.utMin || 4) * (0.8 + (i % 20) / 50) }); }
      window.tfi.commit();
      window.tfi.go('shell');
      const inp = document.querySelector('input[data-rd], .readings input');
      const times = [];
      for (let k = 0; k < 5; k++) {
        inp.value = String(0.3 + k / 100);
        const t0 = performance.now();
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        times.push(performance.now() - t0);
      }
      return times.sort((a, b) => a - b)[2];
    });
    console.log(`      median shell UT edit with 1,014 indications: ${ms.toFixed(1)} ms`);
    assert.ok(ms < 20, `took ${ms.toFixed(0)} ms`);
    await page.context().close();
  },

  async 'storage: upgrading from v3.4.2 keeps every job and builds the light job list'({ browser, url, appPage }) {
    const { readFileSync } = await import('node:fs');
    const demo = JSON.parse(readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'));
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const pre = await ctx.newPage();
    await pre.goto(url + 'icons/icon.svg');
    await pre.evaluate(async (job) => {
      // the v3.4.2 database: version 2, no cards store
      const db = await new Promise((res) => { const q = indexedDB.open('tank-floor-inspector', 2); q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('jobs', { keyPath: 'id' }); d.createObjectStore('photos', { keyPath: 'id' }).createIndex('jobId', 'jobId'); d.createObjectStore('meta', { keyPath: 'key' }); d.createObjectStore('tanks', { keyPath: 'id' }); }; q.onsuccess = () => res(q.result); });
      await new Promise((res) => { const t = db.transaction('jobs', 'readwrite'); t.objectStore('jobs').put(job); t.objectStore('jobs').put({ ...job, id: 'second', info: { ...job.info, tankId: 'TK-202' } }); t.oncomplete = res; });
      db.close();
    }, demo);
    await pre.close();
    const page = await appPage(browser, url, { demo: false, ctx });
    // count full-job reads while the job list and dashboard render
    await page.evaluate(() => { const g = IDBObjectStore.prototype.getAll; window.__fullReads = 0; IDBObjectStore.prototype.getAll = function (...a) { if (this.name === 'jobs') window.__fullReads++; return g.apply(this, a); }; });
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.evaluate(() => window.tfi.go('dash'));
    const r = await page.evaluate(() => ({ jobs: window.__app.jobs.map((j) => [j.info.tankId, j.nInds, 'indications' in j]).sort(), rows: document.querySelectorAll('#main [data-act]').length, fullReads: window.__fullReads }));
    assert.deepEqual(r.jobs, [['TK-101', 14, false], ['TK-202', 14, false]]);
    assert.equal(r.fullReads, 0);
    await page.evaluate(() => window.tfi.go('jobs'));
    assert.match(await page.textContent('#main'), /TK-202/);
    // opening a job still loads all of it
    await page.click('[data-act="job-open"][data-id="second"]');
    await page.waitForFunction(() => window.tfi.job()?.id === 'second');
    assert.equal(await page.evaluate(() => window.tfi.job().indications.length), 14);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  async 'performance: Dashboard rescans only re-read job files that changed'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const r = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const dir = await root.getDirectoryHandle('jobs', { create: true });
      const job = window.tfi.job(), write = async (name, obj) => { const h = await dir.getFileHandle(name, { create: true }); const w = await h.createWritable(); await w.write(JSON.stringify(obj)); await w.close(); };
      for (const n of [1, 2, 3]) await write(`tk${n}.json`, { format: 'tank-floor-inspector', version: 1, rev: 1, job: { ...job, id: 'f' + n, info: { ...job.info, tankId: 'FILE-' + n } }, photos: [] });
      await write('other.json', { hello: 'not a job' });
      let full = 0; const text = Blob.prototype.text;
      Blob.prototype.text = function () { if (this instanceof File) full++; return text.call(this); };
      const S = window.__app;
      S.dash.dir = dir; S.dash.perm = 'granted'; S.dash.scanned = false;
      const rescan = async () => { full = 0; window.tfi.go('dash'); document.querySelector('[data-act="dash-rescan"]').click(); for (let i = 0; i < 50 && (S.dash.scanning || !S.dash.scanned); i++) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 100)); return full; };
      const first = await rescan();
      const second = await rescan();
      await write('tk2.json', { format: 'tank-floor-inspector', version: 1, rev: 2, job: { ...job, id: 'f2', updated: Date.now() + 9999, info: { ...job.info, tankId: 'FILE-2-NEW' } }, photos: [] });
      const third = await rescan();
      const cards = [...S.dash.files.values()].map((f) => f.card.tankId).sort();
      Blob.prototype.text = text;
      return { first, second, third, cards };
    });
    assert.deepEqual(r, { first: 3, second: 0, third: 1, cards: ['FILE-1', 'FILE-2-NEW', 'FILE-3'] });
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'job files: the file written in pieces is byte-for-byte the v3.4.2 format (version 2 adds the issued report)'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const job = window.tfi.job(), id = job.id;
      await db.replaceJob(job, [1, 2, 3].map((n) => ({ id: 'ph' + n, jobId: id, sec: 'floor', n, dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(1000 * n), caption: 'Photo "' + n + '" ü', anno: [{ k: 'arrow', x: n }] })));
      const dir = await navigator.storage.getDirectory(), hnd = await dir.getFileHandle('bytes.json', { create: true });
      const handles = new Map(), get = db.getMeta.bind(db), set = db.setMeta.bind(db);
      db.getMeta = async (k) => (k.startsWith('fh:') ? handles.get(k) : get(k));
      db.setMeta = async (k, v) => (k.startsWith('fh:') ? handles.set(k, v) : set(k, v));
      await db.setMeta('fh:' + id, hnd);
      window.__hnd = hnd;
    });
    await page.keyboard.press('Control+s');
    const r = await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const id = window.tfi.job().id, hnd = window.__hnd;
      for (let i = 0; i < 50 && !(await hnd.getFile()).size; i++) await new Promise((res) => setTimeout(res, 50));
      await new Promise((res) => setTimeout(res, 200));
      const text = await (await hnd.getFile()).text(), f = JSON.parse(text);
      const expected = JSON.stringify({ format: 'tank-floor-inspector', version: 2, saved: f.saved, rev: f.rev, job: f.job, photos: await db.jobPhotos(id), appVersion: f.appVersion });
      return { same: text === expected, photos: f.photos.length, len: text.length };
    });
    assert.deepEqual({ same: r.same, photos: r.photos }, { same: true, photos: 3 });
    // a Complete job: the issued report goes in after the photos (photos attached to an indication, so the report shows them)
    await page.evaluate(async () => {
      const { db } = await import('./js/db.js'), { S } = await import('./js/app/state.js'), job = window.tfi.job();
      for (const p of await db.jobPhotos(job.id)) { p.indId = job.indications[0].id; await db.putPhoto(p); }
      S.photos = await db.jobPhotos(job.id); S.reportOpts.photos = true;
    });
    // a Complete job: the issued report goes in after the photos, with its photos written as references
    await page.evaluate(() => window.tfi.go('setup'));
    await page.selectOption('select[data-bind="status.stage"]', 'complete');
    await page.waitForFunction(() => window.tfi.job().issued);
    await page.waitForTimeout(300);
    await page.evaluate(async () => { const w = await window.__hnd.createWritable(); await w.truncate(0); await w.close(); });
    await page.keyboard.press('Control+s');
    const c = await page.evaluate(async () => {
      const { db } = await import('./js/db.js'), { readIssued } = await import('./js/issuedfile.js');
      const job = window.tfi.job(), id = job.id, hnd = window.__hnd;
      for (let i = 0; i < 60 && !(await hnd.getFile()).size; i++) await new Promise((res) => setTimeout(res, 50));
      await new Promise((res) => setTimeout(res, 200));
      const text = await (await hnd.getFile()).text(), f = JSON.parse(text);
      const rv = await db.getRevision(`${id}:${job.issued.n}`);
      const issued = { n: rv.n, at: rv.issued.at, by: rv.by, appVersion: rv.issued.appVersion, opts: rv.issued.opts, hash: rv.issued.hash, job: rv.job, html: f.issued.html };
      const audit = await db.jobAudit(id); // stage 9: the audit trail follows the issued report
      const expected = JSON.stringify({ format: 'tank-floor-inspector', version: 2, saved: f.saved, rev: f.rev, job: f.job, photos: await db.jobPhotos(id), issued, ...(audit.length ? { audit } : {}), appVersion: f.appVersion });
      const back = await readIssued(f.issued, f.photos);
      return { same: text === expected, refs: (f.issued.html.match(/"tfi-photo:ph\d"/g) || []).length, inline: f.issued.html.includes('AAAAAAAAAA'), back: back.html === rv.issued.html };
    });
    assert.equal(c.same, true, 'the issued report sits between the photos and appVersion');
    assert.ok(c.refs >= 3 && !c.inline, 'the report’s photos are references in the file');
    assert.ok(c.back, 'read back, it is the issued report exactly');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'tablet: two-finger pinch zooms the floor map; one finger still pans and taps'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('map'));
    const r = await page.evaluate(async () => {
      const box = document.querySelector('#mapbox'), svg = () => box.querySelector('svg');
      const vbw = () => +svg().getAttribute('viewBox').split(/\s+/)[2];
      const rect = box.getBoundingClientRect(), cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      const ev = (type, id, x, y, kind = 'touch') => svg().dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: kind, clientX: x, clientY: y, button: 0, bubbles: true, isPrimary: id === 1 }));
      const start = vbw(), selBefore = window.__app.selPlate;
      ev('pointerdown', 1, cx - 20, cy); ev('pointerdown', 2, cx + 20, cy);
      for (let k = 1; k <= 5; k++) { ev('pointermove', 1, cx - 20 - k * 20, cy); ev('pointermove', 2, cx + 20 + k * 20, cy); }
      ev('pointerup', 1, cx - 120, cy); ev('pointerup', 2, cx + 120, cy);
      const zoomed = vbw();
      const sel = window.__app.selPlate;
      // one-finger pan: viewBox moves, width unchanged
      const vb0 = svg().getAttribute('viewBox');
      ev('pointerdown', 7, cx, cy); for (let k = 1; k <= 5; k++) ev('pointermove', 7, cx + k * 10, cy); ev('pointerup', 7, cx + 50, cy);
      const panned = svg().getAttribute('viewBox') !== vb0 && vbw() === zoomed;
      // one-finger tap still selects
      ev('pointerdown', 8, cx, cy); ev('pointerup', 8, cx, cy);
      await new Promise((res) => setTimeout(res, 50));
      return { start, zoomed, tappedDuringPinch: sel !== selBefore, panned, tapSelects: !!(window.__app.selPlate || window.__app.sel || window.__app.selFeature) };
    });
    assert.ok(r.zoomed < r.start * 0.3, `pinch should zoom in (width ${r.start} → ${r.zoomed})`);
    assert.equal(r.tappedDuringPinch, false);
    assert.ok(r.panned, 'one-finger drag should pan');
    assert.ok(r.tapSelects, 'a tap should still select');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'accessibility: every button on every page has a readable name'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const views = [...VIEWS, ...SECS.flatMap((s) => CHILD.map((c) => `${c}:${s}`)), 'an:shell', 'an:settle'];
    const bad = new Set();
    for (const v of views) {
      await page.evaluate((x) => window.tfi.go(x), v);
      for (const b of await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => !/[\p{L}\p{N}]/u.test(b.textContent) && !b.getAttribute('aria-label')).map((b) => (b.dataset.act || b.className) + ' ' + b.outerHTML.slice(0, 80)))) bad.add(b);
    }
    assert.deepEqual([...bad], []);
    await page.context().close();
  },

  async 'job files: opening an older job says what was updated, once'({ browser, url, appPage }) {
    const { readFileSync } = await import('node:fs');
    const legacy = readFileSync(new URL('../fixtures/legacy-schema1.json', import.meta.url));
    const page = await appPage(browser, url, { demo: false });
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.setInputFiles('#openFileInput', { name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'tank-floor-inspector', version: 1, job: JSON.parse(legacy), photos: [] })) });
    // this test job was made from a newer one, so its NDE methods point at equipment ids the update replaces:
    // the import check lists that (stage 6), and the job opens once the user chooses Open anyway
    await page.waitForSelector('#confirmDlg[open]');
    assert.match(await page.textContent('#confirmDlg'), /uses equipment that is not in the job’s equipment list/);
    await page.click('#confirmDlg [data-cf="open"]');
    await page.waitForTimeout(500);
    const t = await page.textContent('#toast');
    assert.match(t, /updated from an older version/);
    assert.match(t, /2 in past the corrosion/);
    assert.match(t, /plate edges/);
    // saved in the new shape, so the next open says nothing
    await page.waitForTimeout(600);
    const id = await page.evaluate(() => window.tfi.job().id);
    await page.evaluate(() => { document.querySelector('#toast').hidden = true; window.tfi.go('jobs'); });
    await page.click(`[data-act="job-open"][data-id="${id}"]`);
    await page.waitForFunction(() => window.__app.view === 'map' && document.querySelector('#mapbox svg'));
    await page.waitForTimeout(400);
    assert.equal(await page.isVisible('#toast'), false);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'storage: an old version open in another window delays the upgrade with a message, then it completes'({ browser, url }) {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const old = await ctx.newPage();
    await old.goto(url + 'icons/icon.svg');
    await old.evaluate(() => new Promise((res) => { const q = indexedDB.open('tank-floor-inspector', 2); q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('jobs', { keyPath: 'id' }); d.createObjectStore('photos', { keyPath: 'id' }).createIndex('jobId', 'jobId'); d.createObjectStore('meta', { keyPath: 'key' }); d.createObjectStore('tanks', { keyPath: 'id' }); }; q.onsuccess = () => { window.__keep = q.result; res(); }; }));
    const page = await ctx.newPage();
    await page.goto(url);
    await page.waitForFunction(() => /Close any other Tank Floor Inspector windows/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 10000 });
    await old.close();
    await page.waitForFunction(() => window.tfi && document.querySelector('#main').children.length, null, { timeout: 10000 });
    await ctx.close();
  }
  ,
  async 'migrations: upgrading a v3.6.0 database keeps every record, logs the step and adds baseline revisions'({ browser, url, appPage }) {
    const { readFileSync } = await import('node:fs');
    const demo = JSON.parse(readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'));
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const pre = await ctx.newPage();
    await pre.goto(url + 'icons/icon.svg');
    await pre.evaluate(seedV3, { ...demo, schema: 3 }); const before = await pre.evaluate(dumpStores);
    await pre.close();
    const page = await appPage(browser, url, { demo: false, ctx });
    await page.evaluate(async () => { const { db } = await import('./js/db.js'); for (let i = 0; i < 150 && !(await db.getMeta('baseline:v4') && await db.getMeta('tankAuto')); i++) await new Promise((r) => setTimeout(r, 100)); });
    const after = await page.evaluate(dumpStores);
    assert.equal(after.version, 4);
    assert.deepEqual(after.photos, before.photos, 'photos changed during the upgrade');
    // v3.54: the first start of the tank-first version links each job (and its card) to a registry tank (tankRef), nothing else
    const unlink = (js) => js.map(({ tankRef: _t, ...j }) => j);
    for (const s of ['jobs', 'cards']) assert.deepEqual(unlink(after[s]), before[s], `${s} changed during the upgrade`);
    assert.ok(after.jobs.every((j) => after.tanks.some((t) => t.id === j.tankRef)), 'every job is linked to a registry tank');
    for (const t of before.tanks) assert.deepEqual(after.tanks.find((x) => x.id === t.id), t, 'tanks changed during the upgrade');
    assert.deepEqual(after.newStores, ['audit', 'imports', 'revisions']);
    const dbLog = after.migrations.filter((m) => m.kind === 'db');
    assert.deepEqual(dbLog.map((m) => [m.from, m.to]), [[3, 4]]);
    assert.ok(dbLog[0].app, 'the log records the app version');
    // one baseline revision per job, holding the stored job exactly, with a matching checksum
    const revs = await page.evaluate(async () => { const { db } = await import('./js/db.js'), { sha256 } = await import('./js/util.js'); const out = []; for (const id of ['demo-a', 'demo-b']) for (const r of await db.jobRevisions(id)) out.push({ id: r.id, reason: r.reason, ok: r.hash === (await sha256(r.job)), job: r.job, photos: r.photoIds }); return out; });
    assert.deepEqual(revs.map((r) => [r.id, r.reason, r.ok]), [['demo-a:1', 'migration', true], ['demo-b:1', 'migration', true]]);
    assert.deepEqual(revs[0].job, before.jobs.find((j) => j.id === 'demo-a'));
    assert.deepEqual(revs[0].photos, ['p1']);
    // the baseline runs once: reloading adds nothing
    await page.reload(); await page.waitForFunction(() => window.tfi && document.querySelector('#main').children.length);
    await page.waitForTimeout(2500);
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.jobRevisions('demo-a')).length), 1);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  async 'migrations: opening an older job keeps a copy of it as it was, then migrates and logs it'({ browser, url, appPage }) {
    const { readFileSync } = await import('node:fs');
    const demo = JSON.parse(readFileSync(new URL('../fixtures/legacy-schema1.json', import.meta.url), 'utf8'));
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const pre = await ctx.newPage(); await pre.goto(url + 'icons/icon.svg');
    await pre.evaluate(seedV3, { ...demo, schema: 1 }); const before = await pre.evaluate(dumpStores);
    await pre.close();
    const page = await appPage(browser, url, { demo: false, ctx });
    await page.evaluate(async () => { const { db } = await import('./js/db.js'); for (let i = 0; i < 150 && !(await db.getMeta('baseline:v4')); i++) await new Promise((r) => setTimeout(r, 100)); });
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.click('[data-act="job-open"][data-id="demo-a"]');
    await page.waitForFunction(() => window.tfi.job()?.id === 'demo-a' && window.tfi.job().schema === 13);
    await page.waitForTimeout(800); // let the migrated job save
    const r = await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const revs = await db.jobRevisions('demo-a'), log = await db.migrationLog(), stored = await db.getJob('demo-a');
      return { revs: revs.map((x) => [x.n, x.reason, x.note, x.schema, x.job]), jobLog: log.filter((m) => m.kind === 'job' && m.jobId === 'demo-a').map((m) => [m.from, m.to]), storedSchema: stored.schema };
    });
    assert.deepEqual(r.revs.map((x) => x.slice(0, 4)), [[1, 'migration', 'Baseline at upgrade to the data integrity version', 1], [2, 'migration', 'Before migration from schema 1 to 13', 1]]);
    // the job as stored before the migration; the only addition is the registry link made at the first start of v3.54
    const { tankRef: _ref, ...asStored } = r.revs[1][4];
    assert.deepEqual(asStored, before.jobs.find((j) => j.id === 'demo-a'), 'the revision holds the job exactly as stored before the migration');
    assert.deepEqual(r.jobLog, [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13]]);
    assert.equal(r.storedSchema, 13);
    // opening it again adds no revision and no log entry
    const openVia = (id) => page.evaluate((i) => { window.tfi.go('jobs'); document.querySelector(`[data-act="job-open"][data-id="${i}"]`).click(); }, id);
    await openVia('demo-b');
    await page.waitForFunction(() => window.tfi.job()?.id === 'demo-b');
    await page.waitForTimeout(300);
    await openVia('demo-a');
    await page.waitForFunction(() => window.tfi.job()?.id === 'demo-a');
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.jobRevisions('demo-a')).length), 2);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  },

  async 'migrations: a database step that fails leaves the old database and its data untouched'({ browser, url }) {
    const { readFileSync } = await import('node:fs');
    const demo = JSON.parse(readFileSync(new URL('../fixtures/demo.json', import.meta.url), 'utf8'));
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const pre = await ctx.newPage(); await pre.goto(url + 'icons/icon.svg');
    await pre.evaluate(seedV3, { ...demo, schema: 3 }); const before = await pre.evaluate(dumpStores);
    await pre.close();
    await ctx.addInitScript(() => { window.__tfiFailDbStep = 4; });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url);
    await page.waitForFunction(() => /could not be opened/.test(document.querySelector('#main')?.textContent || ''), null, { timeout: 10000 });
    await page.close();
    const chk = await ctx.newPage(); await chk.goto(url + 'icons/icon.svg');
    const after = await chk.evaluate(dumpStores);
    assert.equal(after.version, 3);
    assert.deepEqual(after.newStores, []);
    for (const s of ['jobs', 'photos', 'tanks', 'cards']) assert.deepEqual(after[s], before[s]);
    assert.deepEqual(after.migrations, []);
    assert.deepEqual(errors, []);
    await ctx.close();
  },

  async 'backup: back up → restore on an empty device gives identical stores (checksummed file)'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await richDevice(page);
    const before = await storeSnapshot(page);
    const file = await takeBackup(page);
    assert.match(file.name, /^tfi-backup_.*\.tfibackup\.json$/);
    assert.match(await page.textContent('#backupLast'), /Last backup .*2 jobs, 1 photo/);
    await page.context().close();
    // a new browser profile = a wiped device
    const fresh = await appPage(browser, url, { demo: false });
    const msg = await restoreBackup(fresh, file);
    assert.match(msg, /Restored 2 jobs from the backup/);
    const after = await storeSnapshot(fresh), afterRaw = { ...after };
    // each restored job gains one 'restore' revision on top of the revisions it had; the rest is identical
    const restored = JSON.parse(after.revisions).filter((r) => r.reason === 'restore');
    assert.deepEqual(restored.map((r) => r.jobId).sort(), JSON.parse(before.jobs).map((j) => j.id).sort(), 'one restore revision per job');
    after.revisions = JSON.stringify(JSON.parse(after.revisions).filter((r) => r.reason !== 'restore'));
    // …and one 'restore' line in its audit trail (stage 9)
    assert.equal(JSON.parse(after.audit).filter((e) => e.source === 'restore').length, JSON.parse(before.jobs).length, 'one restore audit entry per job');
    after.audit = JSON.stringify(JSON.parse(after.audit).filter((e) => e.source !== 'restore'));
    for (const k of Object.keys(before)) assert.equal(after[k], before[k], `store ${k} differs after restore`);
    // restoring the same backup again changes nothing
    const again = await restoreBackup(fresh, file);
    assert.match(again, /Nothing needed restoring/);
    assert.deepEqual(await storeSnapshot(fresh), afterRaw);
    assert.deepEqual(fresh.errors, []);
    await fresh.context().close();
  },

  async 'backup: a damaged backup is refused and nothing changes'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const file = await takeBackup(page);
    const before = await storeSnapshot(page);
    const text = file.buffer.toString('utf8');
    const damaged = { name: file.name, buffer: Buffer.from(text.replace('"TK-101"', '"TK-1O1"')) };
    assert.notEqual(damaged.buffer.toString(), text);
    assert.match(await restoreBackup(page, damaged, {}, { expectPreview: false }), /checksum does not match.*Nothing was changed/s);
    const cut = { name: file.name, buffer: file.buffer.subarray(0, Math.floor(file.buffer.length / 2)) };
    assert.match(await restoreBackup(page, cut, {}, { expectPreview: false }), /not a readable backup file.*Nothing was changed/s);
    assert.deepEqual(await storeSnapshot(page), before);
    await page.context().close();
  },

  async 'backup: a job that fails to restore is left untouched; the others are restored in full'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await richDevice(page);
    const ids = await page.evaluate(() => window.__app.jobs.map((j) => j.id));
    const file = await takeBackup(page);
    await page.context().close();
    const fresh = await appPage(browser, url, { demo: false });
    await fresh.evaluate((id) => { window.__tfiFailRestore = id; }, ids[0]);
    const msg = await restoreBackup(fresh, file);
    assert.match(msg, /Restored 1 job\. Not restored \(left as they were\)/);
    const s = await storeSnapshot(fresh), has = (store, id) => JSON.parse(s[store]).some((r) => r.id === id || r.jobId === id);
    for (const store of ['jobs', 'cards', 'photos', 'revisions', 'audit']) assert.equal(has(store, ids[0]), false, `${store} has records of the failed job`);
    assert.equal(has('jobs', ids[1]), true);
    await fresh.context().close();
  },

  async 'backup: replacing a job keeps a revision of the device copy; "keep both" adds a separate copy'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const file = await takeBackup(page);
    const id = await page.evaluate(() => window.tfi.job().id);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.fill('input[data-bind="info.client"]', 'Changed after the backup'); await page.press('input[data-bind="info.client"]', 'Tab');
    await page.waitForTimeout(500);
    const msg = await restoreBackup(page, file, { [id]: 'replace' });
    assert.match(msg, /Restored 1 job from the backup \(1 replaced\).*open job was replaced/s);
    const st = await storeSnapshot(page);
    const job = JSON.parse(st.jobs).find((j) => j.id === id);
    assert.equal(job.info.client, 'Demo Energy Ltd.');
    const revs = JSON.parse(st.revisions).filter((r) => r.jobId === id);
    assert.ok(revs.some((r) => r.reason === 'before-replace' && r.job.info.client === 'Changed after the backup'), 'device copy kept as a revision');
    // change it again and keep both
    await page.click(`[data-act="job-open"][data-id="${id}"]`);
    await page.waitForFunction(() => window.__app.view === 'map' && document.querySelector('#mapbox svg'));
    await page.evaluate(() => window.tfi.go('setup'));
    await page.fill('input[data-bind="info.client"]', 'Second change'); await page.press('input[data-bind="info.client"]', 'Tab');
    await page.waitForTimeout(500);
    await restoreBackup(page, file, { [id]: 'both' });
    const jobs = JSON.parse((await storeSnapshot(page)).jobs);
    assert.equal(jobs.length, 2);
    assert.ok(jobs.some((j) => j.id === id && j.info.client === 'Second change'));
    assert.ok(jobs.some((j) => j.id !== id && /from backup/.test(j.info.tankId) && j.info.client === 'Demo Energy Ltd.'));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'backup: automatic backups go to the jobs folder (_backups, newest 5 kept); without access the card says one is due'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => {
      const fakeDir = (perm) => { const files = new Map(), dirs = new Map(); return { kind: 'directory', files, dirs,
        async queryPermission() { return perm; }, async getDirectoryHandle(n) { if (!dirs.has(n)) dirs.set(n, fakeDir(perm)); return dirs.get(n); },
        async getFileHandle(n) { return { kind: 'file', name: n, async createWritable() { let buf = ''; return { async write(c) { buf += c; }, async close() { files.set(n, buf); }, async abort() {} }; } }; },
        async *entries() { for (const [n] of files) yield [n, { kind: 'file' }]; for (const [n, v] of dirs) yield [n, v]; },
        async removeEntry(n) { files.delete(n); } }; };
      window.__fakeDir = fakeDir('granted'); window.__app.dash.dir = window.__fakeDir;
      const real = Date.now.bind(Date); window.__shift = 0; Date.now = () => real() + window.__shift;
      window.tfi.go('jobs');
    });
    const backups = () => page.evaluate(() => [...(window.__fakeDir.dirs.get('_backups')?.files.keys() || [])].sort());
    for (let k = 0; k < 7; k++) {
      await page.evaluate((k) => { window.__shift = k * 8 * 86400000; document.querySelector('#toast').hidden = true; }, k);
      await page.selectOption('select[data-backup-days]', k % 2 ? '7' : '1');
      await page.waitForFunction((n) => (window.__fakeDir.dirs.get('_backups')?.files.size || 0) >= Math.min(n, 5) && /Automatic backup made/.test(document.querySelector('#toast').textContent), k + 1);
    }
    const names = await backups();
    assert.equal(names.length, 5, names.join(', '));
    assert.ok(names.every((n) => /^tfi-backup_auto_.*\.tfibackup\.json$/.test(n)));
    const newest = JSON.parse(await page.evaluate((n) => window.__fakeDir.dirs.get('_backups').files.get(n), names.at(-1)));
    assert.equal(newest.format, 'tank-floor-inspector-backup');
    assert.match(await page.textContent('#backupLast'), /to the jobs folder/);
    // a folder the browser hasn't allowed this session: no backup, the card says one is due
    await page.evaluate(() => { window.__app.dash.dir = { ...window.__fakeDir, queryPermission: async () => 'prompt' }; window.__shift += 30 * 86400000; });
    await page.selectOption('select[data-backup-days]', '30');
    await page.waitForFunction(() => /automatic backup is due/i.test(document.querySelector('#backupLast').textContent));
    assert.equal((await backups()).length, 5);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'import validation: a job file with an error is refused with the reason, and nothing changes'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('jobs'));
    const before = await jobIds(page);
    const file = await demoFile(page, (d) => { d.job.indications[1].id = d.job.indications[0].id; d.job.indications[2].mflPct = 'deep'; });
    await page.setInputFiles('input[data-act="job-import"]', file);
    await page.waitForSelector('#confirmDlg[open]');
    const msg = await page.textContent('#confirmDlg');
    assert.match(msg, /tk-import\.json was not opened: it has 2 problems.*Nothing on this device was changed/s);
    assert.match(msg, /share the id .*edits would change both/);
    assert.match(msg, /MFL % is “deep”, which is not a number/);
    assert.equal(await page.locator('#confirmDlg [data-cf]').count(), 1, 'no way to open it anyway');
    await page.click('#confirmDlg [data-cf="ok"]');
    await page.waitForTimeout(300);
    assert.deepEqual(await jobIds(page), before);
    assert.deepEqual(await importRecords(page), [['refused', 2, 0]]);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'import validation: warnings are listed; Cancel changes nothing, Open anyway opens the job'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('jobs'));
    const before = await jobIds(page);
    const file = await demoFile(page, (d) => { d.job.indications[0].mflPct = 130; d.job.tank.diameter = String(d.job.tank.diameter); });
    await page.setInputFiles('input[data-act="job-import"]', file);
    await page.waitForSelector('#confirmDlg[open]');
    const msg = await page.textContent('#confirmDlg');
    assert.match(msg, /tk-import\.json has 2 things to check/);
    assert.match(msg, /MFL % is 130 — expected 0 to 100/);
    assert.match(msg, /Diameter was stored as the text/);
    await page.click('#confirmDlg [data-cf="cancel"]');
    await page.waitForTimeout(300);
    assert.deepEqual(await jobIds(page), before);
    await page.setInputFiles('input[data-act="job-import"]', file);
    await page.waitForSelector('#confirmDlg[open]');
    await page.click('#confirmDlg [data-cf="open"]');
    await page.waitForFunction(() => window.tfi.job()?.id === 'imported-job');
    const stored = await page.evaluate(() => ({ mfl: window.tfi.job().indications[0].mflPct, d: window.tfi.job().tank.diameter }));
    assert.equal(stored.mfl, 130);
    assert.equal(typeof stored.d, 'number', 'diameter stored as a number');
    assert.deepEqual(await importRecords(page), [['cancelled', 0, 2], ['opened', 0, 2]]);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'duplicates: importing the same file twice changes nothing, and the second time says so'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    // let the start-up tasks finish first (baseline revisions are added a moment after the app opens)
    await page.evaluate(async () => { const { db } = await import('./js/db.js'); for (let i = 0; i < 100 && !(await db.getMeta('baseline:v4')); i++) await new Promise((r) => setTimeout(r, 100)); });
    await page.evaluate(() => window.tfi.go('jobs'));
    const file = await demoFile(page);
    await page.setInputFiles('input[data-act="job-import"]', file);
    await page.waitForFunction(() => window.tfi.job()?.id === 'imported-job');
    await page.waitForTimeout(800); // the open job settles (its card is written)
    await page.evaluate(() => window.tfi.go('jobs'));
    const before = await storeSnapshot(page);
    await page.setInputFiles('input[data-act="job-import"]', file);
    await page.waitForSelector('#confirmDlg[open]');
    const msg = await page.textContent('#confirmDlg');
    assert.match(msg, /tk-import\.json is already on this device: “TK-IMPORT” here has the same data and photos, so there is nothing to import\. You opened this file on this device before/);
    await page.click('#confirmDlg [data-cf="ok"]');
    await page.waitForTimeout(400);
    const after = await storeSnapshot(page);
    for (const k of Object.keys(before)) assert.equal(after[k], before[k], `store ${k} changed`);
    assert.deepEqual(await importRecords(page), [['opened', 0, 0], ['already-on-device', 0, 0]]);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'duplicates: the same tank and inspection date under another id is flagged; each choice does what it says'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const deviceId = await page.evaluate(() => window.tfi.job().id);
    await page.evaluate(() => window.tfi.go('jobs'));
    const file = await demoFile(page, (d) => { d.job.info.tankId = 'TK-101'; });
    const ask = async (choice) => {
      await page.evaluate(() => window.tfi.go('jobs'));
      await page.setInputFiles('input[data-act="job-import"]', file);
      await page.waitForSelector('#confirmDlg[open]');
      const msg = await page.textContent('#confirmDlg');
      await page.click(`#confirmDlg [data-cf="${choice}"]`);
      await page.waitForTimeout(500);
      return msg;
    };
    const msg = await ask('cancel');
    assert.match(msg, /tk-import\.json may be an inspection that is already on this device\. This job has the same tank and inspection date, but it is a separate job:.*TK-101 — Demo Energy Ltd\., Example Terminal — inspection/s);
    assert.deepEqual(await jobIds(page), [deviceId]);
    await ask('existing');
    assert.equal(await page.evaluate(() => window.tfi.job().id), deviceId);
    assert.deepEqual(await jobIds(page), [deviceId]);
    await ask('import');
    await page.waitForFunction(() => window.tfi.job()?.id === 'imported-job');
    assert.deepEqual(await jobIds(page), [deviceId, 'imported-job'].sort());
    assert.deepEqual((await importRecords(page)).map((r) => r[0]), ['cancelled', 'opened-existing', 'added-separately']);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'duplicates: a different version of a job on this device goes to Replace / Keep both; Replace keeps a revision first'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const id = await page.evaluate(() => window.tfi.job().id);
    await page.evaluate(() => window.tfi.go('jobs'));
    const file = await demoFile(page, (d) => { d.job.id = id; d.job.info.tankId = 'TK-101'; d.job.info.client = 'Edited elsewhere'; });
    await page.setInputFiles('input[data-act="job-import"]', file);
    await page.waitForSelector('#confirmDlg[open]');
    assert.match(await page.textContent('#confirmDlg'), /is already on this device\.\s*File:/);
    await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForFunction(() => window.tfi.job()?.info.client === 'Edited elsewhere');
    const revs = JSON.parse((await storeSnapshot(page)).revisions).filter((r) => r.jobId === id);
    assert.ok(revs.some((r) => r.reason === 'before-replace' && r.job.info.client === 'Demo Energy Ltd.' && /tk-import\.json/.test(r.note)), 'device copy kept as a revision');
    assert.deepEqual(await importRecords(page), [['replaced', 0, 0]]);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'revisions: edits, stage changes, file saves and imports each add a revision; the Revisions screen lists them'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const id = await page.evaluate(() => window.tfi.job().id);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.fill('input[data-bind="info.client"]', 'Edited today'); await page.press('input[data-bind="info.client"]', 'Tab');
    await page.selectOption('select[data-bind="status.stage"]', 'reporting');
    await page.waitForTimeout(600);
    await page.evaluate(() => { delete Window.prototype.showSaveFilePicker; delete window.showSaveFilePicker; });
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#saveFileBtn')]);
    await page.waitForTimeout(600);
    const { readFile } = await import('node:fs/promises');
    const file = { name: 'again.json', mimeType: 'application/json', buffer: Buffer.from((await readFile(await d.path(), 'utf8')).replace('"Edited today"', '"Edited in the file"')) };
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.setInputFiles('input[data-act="job-import"]', file);
    await page.waitForSelector('#confirmDlg[open]'); await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForFunction(() => window.tfi.job()?.info.client === 'Edited in the file');
    // let the import finish (its last step records the 'import' revision and redraws) before moving on
    await page.evaluate(async (jid) => { const { db } = await import('./js/db.js'); for (let i = 0; i < 100; i++) { if ((await db.jobRevisions(jid)).some((r) => r.reason === 'import')) return; await new Promise((r) => setTimeout(r, 50)); } }, id);
    await page.waitForTimeout(200);
    await page.evaluate(() => window.tfi.go('revs'));
    await page.waitForSelector('#revList table');
    const rows = await page.$$eval('#revList tbody tr', (trs) => trs.map((tr) => tr.children[3].textContent + ' | ' + tr.children[6].textContent));
    const has = (re) => rows.some((r) => re.test(r));
    for (const re of [/Daily checkpoint/, /Stage changed.*Upcoming → Reporting/, /Saved to a file.*Rev 1/, /Before being replaced/, /Opened from a file.*again\.json/]) assert.ok(has(re), `${re} in\n${rows.join('\n')}`);
    assert.ok(rows.every((r) => /✓/.test(r)), 'every checksum matches');
    // the checkpoint holds the job as it was before the day's first change
    const cp = await page.evaluate(async (jid) => (await (await import('./js/db.js')).db.jobRevisions(jid)).find((r) => r.reason === 'checkpoint').job.info.client, id);
    assert.equal(cp, 'Demo Energy Ltd.');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'revisions: compare, report, and restore — a restored revision equals the original by content checksum'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.selectOption('select[data-bind="status.stage"]', 'inspection'); // revision: client still "Demo Energy Ltd."
    await page.waitForTimeout(400);
    await page.fill('input[data-bind="info.client"]', 'Changed later'); await page.press('input[data-bind="info.client"]', 'Tab');
    await page.waitForTimeout(600);
    await page.evaluate(() => window.tfi.go('revs'));
    await page.waitForSelector('#revList table');
    const n = await page.$eval('#revList tbody tr:has-text("Stage changed")', (tr) => +tr.dataset.n);
    // compare with now
    await page.check(`[data-revpick="${n}"]`);
    await page.click('#revCompare');
    await page.waitForSelector('#revDiff:not([hidden]) table');
    assert.match(await page.textContent('#revDiff'), /client.*Demo Energy Ltd\..*Changed later/s);
    // its report, read-only
    await page.click(`[data-act="rev-report"][data-n="${n}"]`);
    await page.waitForSelector('#dlg[open] .rev-report .report');
    assert.match(await page.textContent('#dlg .rev-report'), /Demo Energy Ltd\./);
    await page.click('#dlg [data-rv="close"]');
    // restore it
    const revBefore = await page.evaluate(() => window.tfi.job().rev || 0);
    await page.click(`[data-act="rev-restore"][data-n="${n}"]`);
    await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForFunction(() => window.tfi.job().info.client === 'Demo Energy Ltd.');
    const r = await page.evaluate(async (n) => {
      const { contentHash } = await import('./js/app/revisions.js'), { db } = await import('./js/db.js');
      const job = window.tfi.job();
      let revs = [];
      for (let i = 0; i < 100 && !revs.some((x) => x.reason === 'restore'); i++) { revs = await db.jobRevisions(job.id); if (!revs.some((x) => x.reason === 'restore')) await new Promise((res) => setTimeout(res, 50)); }
      const orig = revs.find((x) => x.n === n);
      return { same: (await contentHash(job)) === (await contentHash(orig.job)), stored: (await contentHash(await db.getJob(job.id))) === (await contentHash(orig.job)), reasons: revs.map((x) => x.reason), kept: revs.find((x) => x.reason === 'before-replace' && x.note.includes('revision ' + n))?.job.info.client, rev: job.rev || 0 };
    }, n);
    assert.ok(r.same && r.stored, 'restored content equals the revision by checksum (on screen and on the device)');
    assert.equal(r.kept, 'Changed later', 'the job as it was is kept as a revision first');
    assert.ok(r.reasons.includes('restore'));
    assert.equal(r.rev, revBefore, 'the file revision number is not taken back');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'complete lock: Complete freezes the report, locks the job, and Reopen asks for a reason'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.selectOption('select[data-bind="status.stage"]', 'complete');
    await page.waitForSelector('#jobTitle [data-act="reopen"]');
    await page.waitForFunction(() => window.tfi.job().issued);
    await page.waitForTimeout(300);
    const iss = await page.evaluate(async () => {
      const { db } = await import('./js/db.js'), { sha256 } = await import('./js/util.js');
      const j = window.tfi.job(), r = await db.getRevision(`${j.id}:${j.issued?.n}`);
      return { issued: j.issued, reason: r?.reason, note: r?.note, hashOk: r && (await sha256(r.issued.html)) === r.issued.hash, hasReport: /class="report/.test(r?.issued.html || ''), stored: (await db.getJob(j.id)).issued?.n };
    });
    assert.equal(iss.reason, 'issued'); assert.match(iss.note, /→ Complete: report issued/);
    assert.ok(iss.hashOk && iss.hasReport, 'the frozen report is stored with a matching checksum');
    assert.equal(iss.stored, iss.issued.n, 'job.issued is saved on the device');
    // locked: job fields disabled, the stage field and navigation are not
    await page.waitForFunction(() => document.querySelector('input[data-bind="info.client"]')?.disabled);
    assert.equal(await page.$eval('select[data-bind="status.stage"]', (e) => e.disabled), false);
    // a change that gets past the disabled field is refused and put back
    await page.evaluate(() => { const el = document.querySelector('input[data-bind="info.client"]'); el.disabled = false; el.value = 'Sneaky'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.tfi.job().info.client), 'Demo Energy Ltd.');
    assert.equal(await page.$eval('input[data-bind="info.client"]', (e) => e.value), 'Demo Energy Ltd.');
    // the save backstop: a change made straight to the job is not saved, and the stored job comes back
    await page.evaluate(async () => { const { commit, flushSave } = await import('./js/app/persist.js'); window.tfi.job().info.client = 'Behind the screens'; commit(); await flushSave(); });
    await page.waitForFunction(() => window.tfi.job().info.client === 'Demo Energy Ltd.');
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.getJob(window.tfi.job().id)).info.client), 'Demo Energy Ltd.');
    // the map: select only
    await page.evaluate(() => window.tfi.go('map'));
    await page.waitForSelector('[data-act="mode"][data-mode="add"]');
    await page.evaluate(() => document.querySelector('[data-act="mode"][data-mode="add"]').click());
    assert.equal(await page.evaluate(() => window.__app.mode), 'select');
    // the Report shows the issued report
    await page.evaluate(() => window.tfi.go('report'));
    await page.waitForSelector('#issuedBar');
    const bar = await page.textContent('#issuedBar');
    assert.match(bar, /Issued report.*checksum ✓/s); assert.doesNotMatch(bar, /different report/);
    assert.ok(await page.$('#issuedReport .report'));
    // Reopen: cancel keeps it locked; a reason is required
    await page.click('#jobTitle [data-act="reopen"]');
    await page.waitForSelector('#confirmDlg[open] #askText');
    assert.equal(await page.$eval('#confirmDlg [data-cf="yes"]', (b) => b.disabled), true);
    await page.click('#confirmDlg [data-cf="no"]');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.tfi.job().status.stage), 'complete');
    await page.click('#jobTitle [data-act="reopen"]');
    await page.fill('#askText', 'Client asked for nozzle readings');
    await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForFunction(() => window.tfi.job().status.stage === 'review');
    const after = await page.evaluate(async () => {
      const { db } = await import('./js/db.js'), j = window.tfi.job();
      for (let i = 0; i < 60; i++) { const revs = await db.jobRevisions(j.id); const r = revs.find((x) => x.reason === 'stage' && /Reopened/.test(x.note)); if (r) return { note: r.note, hist: j.status.history.at(-1) }; await new Promise((res) => setTimeout(res, 50)); }
      return null;
    });
    assert.match(after.note, /Complete → Peer review.*Reopened: Client asked for nozzle readings/);
    assert.equal(after.hist.reason, 'Client asked for nozzle readings');
    assert.equal(await page.$('#jobTitle [data-act="reopen"]'), null);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.waitForSelector('input[data-bind="info.client"]');
    assert.equal(await page.$eval('input[data-bind="info.client"]', (e) => e.disabled), false, 'unlocked after reopening');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'complete lock: the Report flags a report this version would produce differently, and compares them'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.selectOption('select[data-bind="status.stage"]', 'complete');
    await page.waitForFunction(() => window.tfi.job().issued);
    await page.waitForTimeout(300);
    // pretend the report was issued by an older version that printed it differently
    await page.evaluate(async () => {
      const { db } = await import('./js/db.js'), { sha256 } = await import('./js/util.js'), j = window.tfi.job();
      const r = await db.getRevision(`${j.id}:${j.issued.n}`);
      r.issued.html = r.issued.html.replace('Demo Energy Ltd.', 'Demo Energy Limited'); r.issued.hash = await sha256(r.issued.html);
      await new Promise((res, rej) => { const q = indexedDB.open('tank-floor-inspector'); q.onsuccess = () => { const t = q.result.transaction('revisions', 'readwrite'); t.objectStore('revisions').put(r); t.oncomplete = () => { q.result.close(); res(); }; t.onerror = rej; }; });
    });
    await page.evaluate(() => window.tfi.go('report'));
    await page.waitForSelector('#issuedBar.differs');
    assert.match(await page.textContent('#issuedBar'), /different report/);
    assert.match(await page.textContent('#issuedReport'), /Demo Energy Limited/, 'the issued report is shown as issued');
    await page.click('[data-act="rev-issued-cmp"]');
    await page.waitForSelector('#dlg[open] .issued-cmp');
    const cols = await page.$$eval('#dlg .issued-cmp > div', (d) => d.map((x) => x.textContent));
    assert.match(cols[0], /Demo Energy Limited/); assert.match(cols[1], /Demo Energy Ltd\./);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'complete lock: the Dashboard issues a stored job at Complete and asks why when it is moved back'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const id = await page.evaluate(() => window.tfi.job().id);
    // put the job away, so the Dashboard changes the stored copy (as for a job that isn't open)
    await page.evaluate(async () => { const { flushSave, recompute } = await import('./js/app/persist.js'); await flushSave(); window.__app.job = null; window.__app.photos = []; recompute(); window.tfi.go('dash'); });
    assert.equal(await page.evaluate(() => window.tfi.job()), null, 'no job open');
    const sel = `select[data-stage-of="${id}"]`;
    await page.waitForSelector(sel);
    await page.selectOption(sel, 'complete');
    const iss = await page.evaluate(async (id) => { const { db } = await import('./js/db.js'); for (let i = 0; i < 60; i++) { const j = await db.getJob(id); if (j.issued) { const r = await db.getRevision(`${id}:${j.issued.n}`); return { reason: r.reason, html: !!r.issued?.html }; } await new Promise((res) => setTimeout(res, 50)); } return null; }, id);
    assert.deepEqual(iss, { reason: 'issued', html: true });
    await page.waitForSelector(sel);
    await page.selectOption(sel, 'reporting');
    await page.waitForSelector('#confirmDlg[open] #askText');
    await page.click('#confirmDlg [data-cf="no"]');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(async (id) => (await (await import('./js/db.js')).db.getJob(id)).status.stage, id), 'complete', 'cancelled: still Complete');
    assert.equal(await page.$eval(sel, (e) => e.value), 'complete', 'the board shows it unchanged');
    await page.selectOption(sel, 'reporting');
    await page.fill('#askText', 'Typo in the client name');
    await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForFunction(async (id) => (await (await import('./js/db.js')).db.getJob(id)).status.stage === 'reporting', id);
    assert.equal(await page.evaluate(async (id) => (await (await import('./js/db.js')).db.getJob(id)).status.history.at(-1).reason, id), 'Typo in the client name');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'job files: a Complete job’s issued report travels in the file to another device'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.selectOption('select[data-bind="status.stage"]', 'complete');
    await page.waitForFunction(() => window.tfi.job().issued);
    await page.waitForTimeout(300);
    const orig = await page.evaluate(async () => { const { db } = await import('./js/db.js'), j = window.tfi.job(); return (await db.getRevision(`${j.id}:${j.issued.n}`)).issued; });
    await page.evaluate(() => { delete Window.prototype.showSaveFilePicker; delete window.showSaveFilePicker; });
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#saveFileBtn')]);
    const { readFile } = await import('node:fs/promises');
    const text = await readFile(await d.path(), 'utf8');
    assert.equal(JSON.parse(text).version, 2);
    await page.context().close();

    // another device: a fresh profile
    const other = await appPage(browser, url);
    await other.evaluate(() => window.tfi.go('jobs'));
    await other.setInputFiles('#openFileInput', { name: 'issued.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await other.waitForSelector('#confirmDlg[open]'); // this device has its own demo of the same tank and date
    await other.click('#confirmDlg [data-cf="import"]');
    await other.waitForFunction(() => window.tfi.job()?.issued && window.tfi.job().status.stage === 'complete');
    const got = await other.evaluate(async () => {
      const { db } = await import('./js/db.js'), j = window.tfi.job();
      for (let i = 0; i < 40 && !(await db.getJob(j.id)).issued; i++) await new Promise((res) => setTimeout(res, 50));
      const r = await db.getRevision(`${j.id}:${j.issued.n}`);
      return { reason: r.reason, html: r.issued.html, hash: r.issued.hash, stored: (await db.getJob(j.id)).issued?.n === j.issued.n };
    });
    assert.equal(got.reason, 'issued'); assert.ok(got.stored);
    assert.equal(got.hash, orig.hash); assert.ok(got.html === orig.html, 'the same report, byte for byte');
    await other.evaluate(() => window.tfi.go('report'));
    await other.waitForSelector('#issuedBar');
    assert.match(await other.textContent('#issuedBar'), /checksum ✓/);
    assert.ok(await other.$('#jobTitle [data-act="reopen"]'), 'locked on the other device too');
    assert.deepEqual(other.errors, []);
    await other.context().close();

    // a file whose issued report was changed: a warning, and the job opens without it
    const bad = JSON.parse(text); bad.issued.html = bad.issued.html.replace('Demo Energy Ltd.', 'Someone Else');
    const third = await appPage(browser, url);
    await third.evaluate(() => window.tfi.go('jobs'));
    await third.setInputFiles('#openFileInput', { name: 'changed.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
    await third.waitForSelector('#confirmDlg[open]');
    assert.match(await third.textContent('#confirmDlg'), /issued report does not match its checksum/);
    await third.click('#confirmDlg [data-cf="open"]');
    await third.waitForSelector('#confirmDlg[open] [data-cf="import"]');
    await third.click('#confirmDlg [data-cf="import"]');
    await third.waitForFunction(() => window.tfi.job()?.status.stage === 'complete');
    await third.waitForTimeout(500);
    assert.equal(await third.evaluate(() => window.tfi.job().issued), undefined, 'not kept as the issued report');
    assert.deepEqual(third.errors, []);
    await third.context().close();
  },

  async 'audit: typing, stage changes, the loader sheet and restores are logged with their source; the Audit trail screen filters them'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const id = await page.evaluate(() => window.tfi.job().id);
    const entries = () => page.evaluate(async (jid) => (await (await import('./js/db.js')).db.jobAudit(jid)), id);
    const waitFor = (src, n = 1) => page.evaluate(async ([jid, s, k]) => { const { db } = await import('./js/db.js'); for (let i = 0; i < 100; i++) { if ((await db.jobAudit(jid)).filter((e) => e.source === s).length >= k) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('no ' + s + ' entry'); }, [id, src, n]);
    // typing
    await page.evaluate(() => window.tfi.go('setup'));
    await page.fill('input[data-bind="info.client"]', 'Audit Client'); await page.press('input[data-bind="info.client"]', 'Tab');
    await waitFor('edit');
    let e = (await entries()).find((x) => x.source === 'edit');
    assert.deepEqual(e.changes.map((c) => [c.area, c.field, c.before, c.after]), [['Job', 'client', 'Demo Energy Ltd.', 'Audit Client']]);
    assert.ok(e.by.id.startsWith('dev-') && e.hash);
    // a stage change
    await page.selectOption('select[data-bind="status.stage"]', 'reporting');
    await waitFor('stage');
    e = (await entries()).find((x) => x.source === 'stage');
    assert.deepEqual(e.changes.filter((c) => c.field === 'stage').map((c) => [c.before, c.after]), [['upcoming', 'reporting']]);
    // the loader sheet: a reading changed in the sheet
    const ind = await page.evaluate(() => { const i = window.tfi.job().indications.find((x) => x.no); return { id: i.id, no: i.no, ut: i.utMin }; });
    const bytes = await page.evaluate(async (iid) => { const { buildLoader } = await import('./js/loader.js'); const j = structuredClone(window.tfi.job()); j.indications.find((x) => x.id === iid).utMin = 4.321; return [...new Uint8Array(await (await buildLoader(j)).arrayBuffer())]; }, ind.id);
    await page.setInputFiles('#utlInput', { name: 'readings.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(bytes) });
    await page.waitForSelector('#dlg[open] .lp'); await page.click('[data-lp="apply"]'); // the preview (stage 10)
    await waitFor('loader');
    e = (await entries()).find((x) => x.source === 'loader');
    assert.equal(e.note, 'readings.xlsx');
    assert.ok(e.changes.some((c) => c.field === 'utMin' && c.item === ind.no && c.path === `indications.${ind.id}.utMin`), JSON.stringify(e.changes));
    // restoring a revision
    await page.evaluate(() => window.tfi.go('revs'));
    await page.waitForSelector('#revList table');
    await page.click('#revList tbody tr:has-text("Stage changed") [data-act="rev-restore"]');
    await page.click('#confirmDlg [data-cf="yes"]');
    await waitFor('restore');
    e = (await entries()).find((x) => x.source === 'restore');
    assert.match(e.note, /^Revision \d+$/); assert.ok(e.changes.some((c) => c.field === 'utMin'), 'the restore undoes the sheet’s reading');
    // every entry follows the one before it
    const all = await entries();
    for (let i = 1; i < all.length; i++) assert.equal(all[i].prev, all[i - 1].hash, `entry ${i} follows entry ${i - 1}`);
    // the screen
    await page.evaluate(() => window.tfi.go('audit'));
    await page.waitForSelector('#audList table');
    assert.match(await page.textContent('#audState'), /every entry matches its checksum/);
    await page.selectOption('#audSrc', 'loader');
    let rows = await page.$$eval('#audList tbody tr', (t) => t.map((r) => r.textContent));
    assert.ok(rows.length >= 1 && rows.every((r) => /Excel loader sheet/.test(r)));
    await page.selectOption('#audSrc', '');
    await page.fill('#audText', 'client');
    rows = await page.$$eval('#audList tbody tr', (t) => t.map((r) => r.textContent));
    assert.ok(rows.length >= 1 && rows.every((r) => /client/i.test(r)), rows.join('\n'));
    assert.ok(rows.some((r) => /Demo Energy Ltd\..*Audit Client/.test(r)));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="exp-audit"]')]);
    const { readFile } = await import('node:fs/promises');
    assert.match(await readFile(await dl.path(), 'utf8'), /^﻿When,By,Source,Note,Section,Item,Field,Path,Before,After\r\n.*info\.client,Demo Energy Ltd\.,Audit Client/s);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'audit: the trail travels in the job file and joins the other device’s; a changed entry is not kept'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.fill('input[data-bind="info.client"]', 'Travelled'); await page.press('input[data-bind="info.client"]', 'Tab');
    await page.evaluate(async () => { const { db } = await import('./js/db.js'); for (let i = 0; i < 100 && !(await db.jobAudit(window.tfi.job().id)).some((e) => e.source === 'edit'); i++) await new Promise((r) => setTimeout(r, 50)); });
    await page.evaluate(() => { delete Window.prototype.showSaveFilePicker; delete window.showSaveFilePicker; });
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#saveFileBtn')]);
    const { readFile } = await import('node:fs/promises');
    const text = await readFile(await d.path(), 'utf8'), file = JSON.parse(text);
    assert.ok(Array.isArray(file.audit) && file.audit.some((e) => e.changes.some((c) => c.after === 'Travelled')), 'the file carries the audit trail');
    await page.context().close();

    const other = await appPage(browser, url);
    const open = async (pg, name, data) => {
      await pg.evaluate(() => window.tfi.go('jobs'));
      await pg.setInputFiles('#openFileInput', { name, mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) });
    };
    await open(other, 'a.json', text);
    await other.waitForFunction(() => window.tfi.job()?.info.client === 'Travelled');
    const got = await other.evaluate(async () => {
      const { db } = await import('./js/db.js'), { verifyAudit } = await import('./js/audit.js'), j = window.tfi.job();
      for (let i = 0; i < 40 && !(await db.jobAudit(j.id)).some((e) => e.source === 'import'); i++) await new Promise((r) => setTimeout(r, 50));
      const a = await db.jobAudit(j.id);
      return { sources: a.map((e) => e.source), problems: (await verifyAudit(a)).length, note: a.find((e) => e.source === 'import')?.note };
    });
    assert.deepEqual(got.sources.filter((s) => s !== 'import'), file.audit.map((e) => e.source), 'the file’s entries, in order');
    assert.match(got.note, /Opened from a\.json/);
    assert.equal(got.problems, 0, 'the merged trail verifies');
    // opening the same file again: already on this device, nothing added twice
    await open(other, 'a.json', text);
    await other.waitForSelector('#confirmDlg[open]'); await other.click('#confirmDlg [data-cf="ok"]');
    await other.waitForTimeout(300);
    const n1 = await other.evaluate(async () => (await (await import('./js/db.js')).db.jobAudit(window.tfi.job().id)).length);
    assert.equal(n1, got.sources.length);
    await other.context().close();

    // a file with one entry changed: a warning, and that entry is left out
    const bad = JSON.parse(text); bad.audit[0].changes = [];
    const third = await appPage(browser, url);
    await open(third, 'b.json', bad);
    await third.waitForSelector('#confirmDlg[open]');
    assert.match(await third.textContent('#confirmDlg'), /1 of the file’s \d+ audit entr(y|ies) does not match its checksum and is not kept/);
    await third.click('#confirmDlg [data-cf="open"]');
    await third.waitForFunction(() => window.tfi.job()?.info.client === 'Travelled');
    const n2 = await third.evaluate(async () => { const { db } = await import('./js/db.js'); for (let i = 0; i < 40; i++) { const a = await db.jobAudit(window.tfi.job().id); if (a.some((e) => e.source === 'import')) return a.filter((e) => e.source !== 'import').length; await new Promise((r) => setTimeout(r, 50)); } return -1; });
    assert.equal(n2, file.audit.length - 1);
    assert.ok(n1 > 0);
    assert.deepEqual(third.errors, []);
    await third.context().close();
  },

  async 'loader sheet: every reading gets a status, conflicts wait for a decision, and only decided readings apply'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const r = await page.evaluate(async () => {
      const { buildLoader, defaultDecisions, readLoader } = await import('./js/loader.js');
      const job = structuredClone(window.tfi.job()), sheet = structuredClone(job), ids = job.indications.slice(0, 4).map((i) => i.id);
      const ut = (k) => job.indications[k].utMin;
      sheet.indications[0].utMin = 3.5; sheet.indications[1].utMin = 5; sheet.indications[2].utMin = 2.9; sheet.personnel.find((p) => p.role === 'ut').name = 'J. Smith';
      const buf = await (await buildLoader(sheet)).arrayBuffer();
      job.nozzles.splice(0, 1);
      const res = await readLoader(job, buf, { verified: (it) => it.id === `ind:${ids[2]}:utMin` });
      const st = (id) => res.items.find((it) => it.id === id)?.status;
      const d = defaultDecisions(res.items);
      const out = {
        st: [st(`ind:${ids[0]}:utMin`), st(`ind:${ids[1]}:utMin`), st(`ind:${ids[2]}:utMin`), st(`ind:${ids[0]}:utMethod`), st(`ind:${ids[3]}:utMin`)],
        had: [ut(0), ut(1), ut(2), ut(3)],
        unmatched: res.items.filter((it) => it.status === 'unmatched').map((it) => it.area),
        shellSame: res.items.filter((it) => it.area === 'Shell').every((it) => it.status === 'same'),
        dflt: [d.get(`ind:${ids[0]}:utMin`), d.get(`ind:${ids[2]}:utMin`), d.get(`ind:${ids[0]}:utMethod`)],
        getOther: res.items.find((it) => it.id === `ind:${ids[0]}:utMin`).get({ indications: [{ id: ids[0], utMin: 9 }] }),
      };
      d.set(`ind:${ids[0]}:utMin`, 'keep'); d.set(`ind:${ids[2]}:utMin`, 'keep');
      res.apply(d);
      out.after = [job.indications[0].utMin, job.indications[1].utMin, job.indications[2].utMin, (job.personnel || []).find((p) => p.role === 'ut')?.name];
      const again = await readLoader(job, buf);
      out.again = [again.items.find((it) => it.id === `ind:${ids[1]}:utMin`).status, again.items.find((it) => it.id === `ind:${ids[0]}:utMin`).status];
      return out;
    });
    assert.ok(r.had[0] && !r.had[1] && r.had[2] && !r.had[3], 'fixture: readings 1 and 3 set, 2 and 4 blank');
    assert.deepEqual(r.st, ['changed', 'new', 'conflict', 'same', undefined], 'changed, new, conflict (verified), same; a blank cell is not listed');
    assert.deepEqual(r.unmatched, ['Nozzles']);
    assert.ok(r.shellSame);
    assert.deepEqual(r.dflt, ['sheet', '', 'skip'], 'unverified changes start as use the sheet; a conflict has no default');
    assert.equal(r.getOther, 9, 'get() reads the reading from any version of the job');
    assert.equal(r.after[0], r.had[0], 'unticked: kept'); assert.ok(Math.abs(r.after[1] - 5) < 0.01, 'new: applied');
    assert.equal(r.after[2], r.had[2], 'conflict kept'); assert.equal(r.after[3], 'J. Smith');
    assert.deepEqual(r.again, ['same', 'changed'], 'loaded again: what was applied is the same, what was kept still differs');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'loader sheet: the preview needs a choice for each conflict, keeps a revision, logs it, and recognises the sheet again'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    // verified: the readings were in a saved job file
    await page.evaluate(() => { delete Window.prototype.showSaveFilePicker; delete window.showSaveFilePicker; });
    await Promise.all([page.waitForEvent('download'), page.click('#saveFileBtn')]);
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => { const j = window.tfi.job(); return { id: j.id, ids: j.indications.slice(0, 2).map((i) => i.id), had: j.indications[0].utMin, no: j.indications[0].no }; });
    const bytes = await page.evaluate(async (ids) => { const { buildLoader } = await import('./js/loader.js'); const j = structuredClone(window.tfi.job()); j.indications.find((x) => x.id === ids[0]).utMin = 3.5; j.indications.find((x) => x.id === ids[1]).utMin = 5; return [...new Uint8Array(await (await buildLoader(j)).arrayBuffer())]; }, info.ids);
    const upload = () => page.setInputFiles('#utlInput', { name: 'returned.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(bytes) });
    await upload();
    await page.waitForSelector('#dlg[open] .lp');
    assert.match(await page.textContent("#dlg .lp"), /1 new.*1 conflict/s);
    assert.equal(await page.$eval('[data-lp="apply"]', (b) => b.disabled), true, 'Apply waits for the conflict');
    // "use the sheet for all" asks again; cancelling leaves it undecided
    await page.click('[data-lp="all-sheet"]');
    await page.waitForSelector('#confirmDlg[open]'); await page.click('#confirmDlg [data-cf="no"]');
    assert.equal(await page.$eval('[data-lp="apply"]', (b) => b.disabled), true);
    // nothing has changed yet
    assert.equal(await page.evaluate(() => window.tfi.job().indications[1].utMin ?? null), null);
    await page.selectOption(`[data-lp-dec="ind:${info.ids[0]}:utMin"]`, 'keep');
    assert.equal(await page.$eval('[data-lp="apply"]', (b) => b.disabled), false);
    assert.match(await page.textContent('[data-lp="apply"]'), /Apply 1 reading/);
    await page.click('[data-lp="apply"]');
    await page.waitForFunction(() => window.tfi.job().indications[1].utMin > 0);
    const r = await page.evaluate(async (jid) => {
      const { db } = await import('./js/db.js');
      for (let i = 0; i < 60; i++) { const imp = (await db.allImports()).filter((x) => x.kind === 'loader' && x.result === 'applied'); if (imp.length) break; await new Promise((res) => setTimeout(res, 50)); }
      const revs = await db.jobRevisions(jid), imp = (await db.allImports()).find((x) => x.kind === 'loader' && x.result === 'applied'), audit = await db.jobAudit(jid);
      const before = revs.find((x) => x.reason === 'before-replace' && /returned\.xlsx/.test(x.note));
      return { before: before && before.job.indications[1].utMin == null, imp: imp && { applied: imp.applied, decisions: imp.decisions.map((d) => [d.status, d.decision]).sort(), hash: imp.hash?.length }, audit: audit.filter((e) => e.source === 'loader').map((e) => e.changes.map((c) => c.field)) };
    }, info.id);
    assert.ok(r.before, 'a before-replace revision holds the job as it was');
    assert.deepEqual(r.imp, { applied: 1, decisions: [['conflict', 'keep'], ['new', 'sheet']], hash: 64 });
    assert.deepEqual(r.audit.map((f) => f.filter((x) => x !== 'utLoads')), [['utMin']], 'the reading, and the load in the job’s list of loads');
    assert.equal(await page.evaluate(() => window.tfi.job().indications[0].utMin), info.had, 'the verified reading is kept');
    // the same sheet again: recognised, and only what still differs is listed
    await upload();
    await page.waitForSelector('#dlg[open] .lp');
    const txt = await page.textContent('#dlg .lp');
    assert.match(txt, /This sheet was loaded on/); assert.match(txt, /1 conflict/); assert.doesNotMatch(txt, /\d+ new/);
    await page.click('#dlg [data-lp="cancel"]');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'overwrite protection: overwriting a job file someone else saved keeps their version as a revision'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(async () => { // a linked job file (handles kept in memory, as in the format test)
      const { db } = await import('./js/db.js'), id = window.tfi.job().id;
      const root = await navigator.storage.getDirectory(), hnd = await root.getFileHandle('theirs.json', { create: true });
      const handles = new Map(), get = db.getMeta.bind(db), set = db.setMeta.bind(db);
      db.getMeta = async (k) => (k.startsWith('fh:') ? handles.get(k) : get(k));
      db.setMeta = async (k, v) => (k.startsWith('fh:') ? handles.set(k, v) : set(k, v));
      await db.setMeta('fh:' + id, hnd);
      window.__hnd = hnd;
    });
    await page.keyboard.press('Control+s');
    await page.evaluate(async () => { for (let i = 0; i < 100 && !(await window.__hnd.getFile()).size; i++) await new Promise((r) => setTimeout(r, 50)); });
    await page.waitForTimeout(600);
    // someone else saves Rev 2 of the file with another client name
    await page.evaluate(async () => {
      const f = JSON.parse(await (await window.__hnd.getFile()).text());
      f.job.rev = 2; f.rev = 2; f.job.savedAt = Date.now() + 1000; f.job.info.client = 'Their client';
      const w = await window.__hnd.createWritable(); await w.write(JSON.stringify(f)); await w.close();
    });
    await page.evaluate(() => window.tfi.go('setup'));
    await page.fill('input[data-bind="info.client"]', 'My client'); await page.press('input[data-bind="info.client"]', 'Tab');
    await page.waitForTimeout(400);
    await page.keyboard.press('Control+s');
    await page.waitForSelector('#confirmDlg[open]');
    assert.match(await page.textContent('#confirmDlg'), /Someone else has saved/);
    await page.click('#confirmDlg [data-cf="ok"]');
    await page.evaluate(async () => { for (let i = 0; i < 100; i++) { try { if (JSON.parse(await (await window.__hnd.getFile()).text()).job.info.client === 'My client') return; } catch { /* being written */ } await new Promise((r) => setTimeout(r, 50)); } });
    const kept = await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      const r = (await db.jobRevisions(window.tfi.job().id)).find((x) => x.reason === 'before-replace' && /Their version in theirs\.json \(Rev 2\)/.test(x.note));
      return r && { client: r.job.info.client };
    });
    assert.deepEqual(kept, { client: 'Their client' });
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'storage: each warning level shows once, new photos are refused at 95 %, and the panel says why'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => { window.__full = 0.5; navigator.storage.estimate = async () => ({ usage: window.__full * 1e10, quota: 1e10 }); });
    const check = async (full) => page.evaluate(async (f) => { window.__full = f; document.querySelector('#toast').textContent = ''; const { checkStorage } = await import('./js/app/persist.js'); await checkStorage(); return document.querySelector('#toast').textContent; }, full);
    assert.equal(await check(0.5), '');
    assert.match(await check(0.72), /72 % full\. Save finished jobs/);
    assert.equal(await check(0.75), '', 'the 70 % warning shows once');
    assert.match(await check(0.86), /86 % full\. Save jobs to files and delete finished ones now/);
    assert.equal(await check(0.9), '');
    assert.match(await check(0.96), /96 % full\. New photos can’t be added/);
    assert.equal(await check(0.97), '');
    // a photo at 96 %: refused with the reason, nothing stored
    await page.evaluate(() => window.tfi.go('photos:floor'));
    const n0 = await page.evaluate(async () => (await (await import('./js/db.js')).db.jobPhotos(window.tfi.job().id)).length);
    await page.setInputFiles('input[data-act="ph-add"]', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await page.waitForFunction(() => /photo was not added: storage on this device is 97 % full/.test(document.querySelector('#toast').textContent));
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.jobPhotos(window.tfi.job().id)).length), n0);
    // the panel
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.waitForSelector('#storageSplit');
    assert.match(await page.textContent('#storageInfo'), /\(97 %\).*Full: new photos can’t be added/);
    assert.match(await page.textContent('#storageSplit'), /About \d+ kB in jobs · .+ in photos · .+ in revision history and the audit trail/);
    assert.match(await page.textContent('#storagePersist'), /Persistent|Best-effort/);
    assert.match(await page.textContent('#storageBackup'), /not been backed up yet/);
    // below 95 % again: photos are accepted
    await page.evaluate(() => { window.__full = 0.5; window.tfi.go('photos:floor'); });
    await page.setInputFiles('input[data-act="ph-add"]', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await page.waitForFunction((n) => window.__app.photos.length > n, n0);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'storage: pruning keeps 15 checkpoints, 5 others and every protected revision; a removed photo waits in the bin until no revision shows it'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    // a photo, then a revision that shows it, then the photo removed
    await page.evaluate(() => window.tfi.go('photos:floor'));
    await page.setInputFiles('input[data-act="ph-add"]', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await page.waitForFunction(() => window.__app.photos.length === 1);
    const r = await page.evaluate(async () => {
      const { db, TRASH } = await import('./js/db.js'), { addRevision, pruneJob } = await import('./js/app/revisions.js');
      const job = window.tfi.job(), pid = window.__app.photos[0].id;
      const withPhoto = await addRevision(job, 'stage', 'shows the photo');
      await db.binPhoto(pid);
      const binned = (await db.getPhoto(pid)).jobId === TRASH + job.id && !(await db.jobPhotos(job.id)).some((p) => p.id === pid);
      // lots of history
      for (let i = 0; i < 3; i++) await addRevision(job, 'file-save', 'saved ' + i);
      await addRevision(job, 'issued', 'issued');
      for (let i = 0; i < 20; i++) await addRevision(job, 'checkpoint', 'cp ' + i);
      for (let i = 0; i < 4; i++) await addRevision(job, 'import', 'imp ' + i); // with 'stage' above: exactly 5 others
      await pruneJob(job.id);
      const revs = await db.jobRevisions(job.id), count = (f) => revs.filter(f).length;
      const out = {
        binned, cps: count((x) => x.reason === 'checkpoint'), others: count((x) => !['checkpoint', 'file-save', 'issued'].includes(x.reason)),
        saves: count((x) => x.reason === 'file-save'), issued: count((x) => x.reason === 'issued'),
        stillThere: revs.some((x) => x.n === withPhoto.n), photoKept: !!(await db.getPhoto(pid)),
      };
      // two more: the revision that shows the photo is pruned, and the photo goes with it
      for (let i = 0; i < 2; i++) await addRevision(job, 'import', 'more ' + i);
      await pruneJob(job.id);
      out.after = { stillThere: (await db.jobRevisions(job.id)).some((x) => x.n === withPhoto.n), photo: !!(await db.getPhoto(pid)) };
      return out;
    });
    assert.ok(r.binned, 'the removed photo is in the job’s bin, not in the job');
    assert.deepEqual([r.cps, r.others, r.saves, r.issued], [15, 5, 3, 1]);
    assert.ok(r.stillThere && r.photoKept, 'the revision that shows it is one of the 5 kept, so the photo is kept');
    assert.deepEqual(r.after, { stillThere: false, photo: false }, 'once no revision shows it, the photo is removed');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'storage: restoring a revision brings back the photos it shows from the bin'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('photos:floor'));
    await page.setInputFiles('input[data-act="ph-add"]', { name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await page.waitForFunction(() => window.__app.photos.length === 1);
    await page.evaluate(async () => { const { flushSave } = await import('./js/app/persist.js'); await flushSave(); });
    await page.evaluate(() => window.tfi.go('setup'));
    await page.selectOption('select[data-bind="status.stage"]', 'inspection'); // a revision with the photo
    await page.waitForTimeout(500);
    // remove it through the app
    await page.evaluate(() => window.tfi.go('photos:floor'));
    page.once('dialog', (d) => d.accept());
    await page.evaluate(() => document.querySelector('[data-act="ph-del"]').click());
    await page.waitForSelector('#confirmDlg[open]').then(() => page.click('#confirmDlg [data-cf="yes"]')).catch(() => {});
    await page.waitForFunction(() => window.__app.photos.length === 0);
    await page.evaluate(() => window.tfi.go('revs'));
    await page.waitForSelector('#revList table');
    await page.click('#revList tbody tr:has-text("Stage changed") [data-act="rev-restore"]');
    await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForFunction(() => /1 removed photo brought back/.test(document.querySelector('#toast').textContent));
    assert.equal(await page.evaluate(() => window.__app.photos.length), 1);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'report frame: chapters are numbered in the order chosen, can be switched off, and the choice is kept'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('report'));
    await page.waitForSelector('#reportRoot .report h2.rp-ch');
    const chapters = () => page.$$eval('#reportRoot h2.rp-ch', (hs) => hs.map((x) => x.textContent.trim()));
    let ch = await chapters();
    assert.deepEqual(ch.slice(0, 5), ['1Executive summary', '2Tank identification and design', '3Inspection scope and limitations', '4Personnel, equipment and calibration', '5Floor — MFL inspection']);
    assert.ok(await page.$('#reportRoot .rp-cover'), 'cover'); assert.ok(await page.$('#reportRoot .rp-toc'), 'contents');
    assert.match(await page.textContent('#reportRoot'), /Table 5-3 API 653 bottom evaluation by area/);
    assert.match(await page.textContent('#reportRoot'), /Figure 5-1\s*Floor plan/);
    // contents lists each numbered section with a link to it
    const toc = await page.$$eval('#reportRoot .rp-toc a', (as) => as.map((a) => [a.textContent, document.querySelector(a.getAttribute('href')) ? 'ok' : 'missing']));
    assert.ok(toc.length > 20 && toc.every(([, ok]) => ok === 'ok'), 'every contents entry links to its heading');
    // switch the executive summary off; move Floor up above Personnel
    await page.click('.rsec summary');
    await page.uncheck('[data-act="rsec"][data-id="exec"]');
    await page.waitForFunction(() => !/Executive summary/.test(document.querySelector('#reportRoot h2.rp-ch')?.textContent));
    await page.click('[data-act="rsec-up"][data-id="floor"]');
    await page.waitForFunction(() => document.querySelectorAll('#reportRoot h2.rp-ch')[2]?.textContent.includes('Floor'));
    ch = await chapters();
    assert.deepEqual(ch.slice(0, 4), ['1Tank identification and design', '2Inspection scope and limitations', '3Floor — MFL inspection', '4Personnel, equipment and calibration']);
    assert.match(await page.textContent('#reportRoot'), /Table 3-3 API 653 bottom evaluation by area/, 'tables renumber with their chapter');
    // kept on the device (it is read back at start-up)
    const saved = await page.evaluate(async () => (await (await import('./js/db.js')).db.getMeta('report:opts')).layout);
    assert.ok(saved.off.includes('exec') && saved.order.indexOf('floor') < saved.order.indexOf('personnel'), JSON.stringify(saved));
    // back to the default
    await page.click('[data-act="rsec-reset"]');
    await page.waitForFunction(() => document.querySelector('#reportRoot h2.rp-ch')?.textContent.includes('Executive summary'));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'quick start: the Dashboard tiles start a small tank job from a short form; quick jobs are not locked; convert to full'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    await page.evaluate(() => window.tfi.go('dash'));
    await page.waitForSelector('.qstart .qtile');
    assert.deepEqual(await page.$$eval('.qtile', (x) => x.map((e) => e.dataset.k)), ['floor', 'tilt', 'small', 'tmin']);
    assert.deepEqual(await page.$$eval('.qtile', (x) => x.map((e) => e.disabled)), [false, false, false, false], 'all four quick starts are ready');
    // the form needs a tank ID and a diameter
    await page.click('.qtile[data-k="small"]');
    await page.waitForSelector('.qs-dlg');
    await page.click('.qs-dlg [data-qs="go"]');
    assert.match(await page.$eval('.qs-dlg .ni-err', (e) => e.textContent), /tank ID.*diameter/);
    await page.selectOption('.qs-dlg select[name="units"]', 'metric');
    assert.equal(await page.$eval('.qs-dlg [data-u]', (e) => e.textContent), 'm');
    await page.selectOption('.qs-dlg select[name="units"]', 'imperial');
    await page.fill('.qs-dlg [name="tankId"]', 'QT-7'); await page.fill('.qs-dlg [name="diameter"]', '12'); await page.fill('.qs-dlg [name="height"]', '16');
    await page.fill('.qs-dlg [name="client"]', 'Small Co'); await page.fill('.qs-dlg [name="inspector"]', 'Q. Inspector');
    await page.selectOption('.qs-dlg select[name="title"]', 'ins');
    await page.click('.qs-dlg [data-qs="go"]');
    await page.waitForFunction(() => window.tfi.job()?.info?.tankId === 'QT-7' && window.__app.view === 'small');
    const j = await page.evaluate(() => window.tfi.job());
    assert.equal(j.quick, 'small'); assert.equal(j.template, 'small'); assert.equal(j.small.title, 'ins'); assert.equal(j.units, 'imperial');
    assert.equal(j.tank.diameter, 3657.6); assert.equal(j.tank.height, 4876.8); assert.equal(j.status.stage, 'inspection'); assert.equal(j.schema, 13);
    assert.equal(j.personnel[0]?.name, 'Q. Inspector');
    assert.match(await page.$eval('#jobTitle', (e) => e.textContent), /Quick · Small tank inspection/);
    // Dashboard: chip on the card; the Full / Quick filter
    await page.evaluate(() => window.tfi.go('dash')); await page.waitForSelector('.tcard');
    assert.match(await page.$eval('.tcard[data-dash="' + j.id + '"]', (e) => e.textContent), /Quick · Small tank inspection/);
    await page.click('[data-act="dash-kind"][data-k="full"]'); await page.waitForTimeout(150);
    assert.equal(await page.$('.tcard[data-dash="' + j.id + '"]'), null, 'Full hides the quick job');
    await page.click('[data-act="dash-kind"][data-k="quick"]'); await page.waitForTimeout(150);
    assert.ok(await page.$('.tcard[data-dash="' + j.id + '"]'), 'Quick shows it');
    await page.click('[data-act="dash-kind"][data-k=""]');
    // Complete: an issued revision is kept, but the job is not locked
    await page.evaluate(() => window.tfi.go('setup'));
    await page.waitForSelector('.qk-card');
    await page.selectOption('select[data-bind="status.stage"]', 'complete');
    await page.waitForFunction(() => window.tfi.job().issued);
    await page.waitForTimeout(300);
    assert.equal(await page.$('#jobTitle [data-act="reopen"]'), null, 'no Reopen on a quick job');
    assert.equal(await page.$eval('input[data-bind="info.client"]', (e) => e.disabled), false, 'fields stay editable');
    await page.fill('input[data-bind="info.client"]', 'Small Co 2'); await page.press('input[data-bind="info.client"]', 'Tab');
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.getJob(window.tfi.job().id)).info.client), 'Small Co 2', 'the change is saved');
    const rev = await page.evaluate(async () => { const { db } = await import('./js/db.js'), jj = window.tfi.job(); return (await db.getRevision(`${jj.id}:${jj.issued.n}`))?.reason; });
    assert.equal(rev, 'issued');
    await page.evaluate(() => window.tfi.go('report')); await page.waitForTimeout(400);
    assert.equal(await page.$('#issuedBar'), null, 'the Report screen shows the current report');
    // convert to a full job: it is Complete, so it locks
    await page.evaluate(() => window.tfi.go('setup'));
    await page.click('[data-act="quick-convert"]');
    await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForSelector('#jobTitle [data-act="reopen"]');
    assert.equal(await page.evaluate(() => window.tfi.job().quick), '');
    assert.equal(await page.$('.qk-card'), null);
    await page.waitForFunction(() => document.querySelector('input[data-bind="info.client"]')?.disabled);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 't-min: the quick start opens the t-min page; readings give t-min, CR, RL and intervals; the Report prints the calculation sheet'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    const type = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Tab'); await page.waitForTimeout(120); };
    await page.evaluate(() => window.tfi.go('dash'));
    await page.click('.qtile[data-k="tmin"]');
    await page.waitForSelector('.qs-dlg');
    await page.fill('.qs-dlg [name="tankId"]', 'TM-1'); await page.fill('.qs-dlg [name="diameter"]', '40'); await page.fill('.qs-dlg [name="height"]', '24');
    await page.click('.qs-dlg [data-qs="go"]');
    await page.waitForFunction(() => window.tfi.job()?.info?.tankId === 'TM-1' && window.__app.view === 'tmin');
    assert.ok(await page.$('#nav [data-go="tmin"]'), 'the page is in the menu');
    assert.equal(await page.$('#nav [data-go="small"]'), null);
    // design basis, three courses from the shell height
    await type('[data-bind="tank.sg"]', '0.85');
    await type('[data-bind="tank.yearBuilt"]', '1996');
    await page.click('[data-act="tm-courses"][data-n="3"]');
    await page.waitForSelector('[data-tmc="tNom"]');
    const ids = await page.evaluate(() => window.tfi.job().shell.courses.map((c) => c.id));
    assert.equal(ids.length, 3);
    await type(`[data-tmc="tNom"][data-course="${ids[0]}"]`, '0.3125');
    await type(`[data-tms="act"][data-course="${ids[0]}"]`, '0.28');
    await type(`[data-tmc="tNom"][data-course="${ids[1]}"]`, '0.25');
    await type(`[data-tms="act"][data-course="${ids[1]}"]`, '0.2');
    await type(`[data-tms="prev"][data-course="${ids[1]}"]`, '0.24');
    await type(`[data-tms="yrs"][data-course="${ids[1]}"]`, '10');
    // what the page shows is what the calculation returns
    const R = await page.evaluate(async () => { const { tminCalc } = await import('./js/tmin.js'); const r = tminCalc(window.tfi.job()); return { c: r.courses.map((c) => ({ tMin: c.tMinCalc, cr: c.cr, rl: c.rl })), ut: r.intervals.ut.years, gov: r.gov?.course, svc: r.svc.years }; });
    assert.equal(R.svc, (await page.evaluate(() => +window.tfi.job().info.inspDate.slice(0, 4))) - 1996);
    assert.ok(Math.abs(R.c[0].tMin / 25.4 - (2.6 * 23 * 40 * 0.85) / (23600 * 0.7)) < 1e-6, 'course 1 t-min with the default (unknown) material');
    assert.ok(Math.abs(R.c[1].cr / 25.4 - 0.004) < 1e-9);
    assert.equal(R.gov, 2);
    const rlTxt = await page.$$eval('.tm-tbl tbody tr', (rows) => rows.map((r) => r.children[9]?.textContent.trim()));
    assert.equal(rlTxt[1], String(Math.round(R.c[1].rl * 10) / 10), 'course 2 RL shown (top course first)');
    assert.match(await page.$eval('.tm-res', (e) => e.textContent), new RegExp(`${Math.round(R.ut * 10) / 10} yr`));
    // a component with its own t-min
    await page.click('[data-act="tm-line-add"]');
    await page.waitForSelector('[data-tml="comp"]');
    const lid = await page.evaluate(() => window.tfi.job().tmin.lines[0].id);
    await type(`[data-tml="comp"][data-lid="${lid}"]`, 'Nozzle N2 neck');
    await type(`[data-tml="tNom"][data-lid="${lid}"]`, '0.28'); await type(`[data-tml="act"][data-lid="${lid}"]`, '0.1'); await type(`[data-tml="tMin"][data-lid="${lid}"]`, '0.12');
    await page.waitForFunction(() => /Below t-min/.test(document.querySelector('.tm-page').textContent));
    // saved on the device
    await page.waitForTimeout(500);
    const stored = await page.evaluate(async () => (await (await import('./js/db.js')).db.getJob(window.tfi.job().id)).tmin);
    assert.equal(stored.lines[0].comp, 'Nozzle N2 neck'); assert.equal(Object.keys(stored.shell).length, 2);
    // the calculation sheet
    await page.evaluate(() => window.tfi.go('report')); await page.waitForTimeout(600);
    const txt = await page.$eval('#reportRoot', (e) => e.textContent);
    assert.match(txt, /t-min and Remaining Life Calculation/);
    assert.match(txt, /Nozzle N2 neck/); assert.match(txt, /4 Working/);
    assert.match(await page.$eval('.rsec-note', (e) => e.textContent), /calculation sheet/);
    const pdf = await page.pdf({ format: 'Letter' });
    assert.ok(pdf.length > 10000);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 't-min floor: add the floor, type locations, the scenarios compare repairs and lining; the sheet prints them'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    const type = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Tab'); await page.waitForTimeout(120); };
    await page.evaluate(() => window.tfi.go('dash'));
    await page.click('.qtile[data-k="tmin"]');
    await page.waitForSelector('.qs-dlg');
    await page.fill('.qs-dlg [name="tankId"]', 'TF-1');
    await page.click('.qs-dlg [data-qs="go"]');
    await page.waitForFunction(() => window.__app.view === 'tmin');
    await type('[data-bind="tmin.yrs"]', '20');
    await page.click('[data-act="tm-floor-on"]');
    await page.waitForSelector('[data-tfl="rem"]');
    await type('[data-bind="tank.tBottom"]', '0.25');
    let ids = await page.evaluate(() => window.tfi.job().tmin.floor.locs.map((l) => l.id));
    await type(`[data-tfl="label"][data-lid="${ids[0]}"]`, 'S1'); await type(`[data-tfl="rem"][data-lid="${ids[0]}"]`, '0.13');
    await page.click('[data-act="tm-loc-add"]'); await page.waitForTimeout(150);
    ids = await page.evaluate(() => window.tfi.job().tmin.floor.locs.map((l) => l.id));
    await type(`[data-tfl="label"][data-lid="${ids[1]}"]`, 'P1'); await page.selectOption(`[data-tfl="side"][data-lid="${ids[1]}"]`, 'ps'); await page.waitForTimeout(150);
    await type(`[data-tfl="rem"][data-lid="${ids[1]}"]`, '0.19');
    const R = await page.evaluate(async () => { const { floorCalc } = await import('./js/tmin.js'); return floorCalc(window.tfi.job()).scenarios.map((r) => ({ n: r.repaired.length, life: r.life, ok: r.ok })); });
    assert.deepEqual(R.map((r) => r.n), [0, 1, 1]); assert.equal(R[0].ok, false); assert.equal(R[1].ok, true);
    assert.ok(Math.abs(R[2].life - 15) < 1e-6, 'repaired and lined: (0.19 − 0.10) / 0.006');
    const rows = await page.$$eval('.tm-sc tbody tr', (x) => x.map((r) => r.textContent));
    assert.match(rows[0], /Below limit at 10 yr/); assert.match(rows[2], /\b15\b/);
    await page.evaluate(() => window.tfi.go('report')); await page.waitForTimeout(600);
    const txt = await page.$eval('#reportRoot', (e) => e.textContent);
    assert.match(txt, /Floor repair scenarios at the target interval/); assert.match(txt, /Repair round 1/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'indication list: on the floor sheet up to 22, a separate table by option, proven-up and governing only'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('report')); await page.waitForSelector('.report .floormap');
    assert.ok(await page.$('.report .dwg-side .sm-ind'), 'the demo tank lists its indications on the sheet');
    assert.ok(await page.$('.report .floormap .govmark'), 'governing indications are marked on the drawing');
    assert.equal(await page.$('.report .ind-tbl'), null);
    await page.click('summary[data-act="rsec-toggle"]');
    await page.check('[data-act="ropt"][data-k="indSep"]');
    await page.waitForSelector('.report .ind-tbl');
    assert.equal(await page.$('.report .dwg-side .sm-ind'), null, 'no list on the sheet');
    const all = await page.$$eval('.report .ind-tbl tbody tr', (r) => r.length);
    await page.selectOption('select[data-act="rindrows"]', 'key');
    await page.waitForFunction((n) => document.querySelectorAll('.report .ind-tbl')[0]?.querySelectorAll('tbody tr').length < n, all);
    assert.ok(await page.$('.report .ind-tbl tr.gov'), 'governing rows are bold');
    assert.equal(await page.evaluate(() => window.__app.reportOpts?.indRows ?? null) ?? 'key', 'key');
    await page.selectOption('select[data-act="rindrows"]', 'all'); await page.uncheck('[data-act="ropt"][data-k="indSep"]');
    await page.waitForSelector('.report .dwg-side .sm-ind');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async '0° at: the Floor map slider turns the degree ring and the nozzles; plates and indications stay put; nozzles can keep their place'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const pos = () => page.evaluate(async () => { const { itemFloor } = await import('./js/geometry.js'); return window.tfi.job().indications.map((i) => itemFloor(window.__app.layout, i)); });
    const mh1 = () => page.evaluate(() => +window.tfi.job().nozzles.find((n) => n.mark === 'MH1').angle);
    const zero = () => page.evaluate(() => window.tfi.job().info.zeroAt ?? 0);
    await page.evaluate(() => window.tfi.go('map'));
    await page.waitForSelector('#zeroCtl');
    const before = await pos();
    await page.click('#zeroSum');
    await page.waitForSelector('#zeroSlider', { state: 'visible' });
    assert.ok(await page.isVisible('.zero-nz'), 'the nozzle choice shows when the job has nozzles');
    // drag the slider to 90°: input events while moving, change when let go
    await page.$eval('#zeroSlider', (el) => { for (const v of [10, 45, 90]) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForFunction(() => document.querySelector('#mapbox .zero-mark'));
    assert.equal(await zero(), 90);
    assert.equal(await page.textContent('#zeroLbl'), '90°');
    assert.equal(await mh1(), 0, 'by default nozzles keep their angles');
    const after = await pos();
    before.forEach((b, i) => { if (b) assert.ok(Math.hypot(b.x - after[i].x, b.y - after[i].y) < 0.01, 'indication stays put'); });
    // the 0° label is now at the right of the drawing
    const lab = await page.$eval('#mapbox .ticks text.zero', (t) => [+t.getAttribute('x'), +t.getAttribute('y')]);
    assert.ok(lab[0] > 0 && Math.abs(lab[1]) < 1);
    // keep nozzles where they are: +15 renumbers MH1 to 345°
    await page.check('input[name="zeroNz"][value="stay"]');
    await page.click('[data-act="zero-step"][data-d="15"]');
    assert.equal(await zero(), 105);
    assert.equal(await mh1(), 345);
    // typed value; then back to following, and 0° at the top
    await page.check('input[name="zeroNz"][value="follow"]');
    await page.fill('#zeroNum', '-30'); await page.press('#zeroNum', 'Enter');
    assert.equal(await zero(), 330);
    assert.equal(await mh1(), 345);
    // north arrow: none, then follows 0°, then its own slider
    assert.equal(await page.$('#mapbox .north'), null);
    await page.check('input[name="northMode"][value="follow"]');
    await page.waitForSelector('#mapbox .north');
    assert.equal(await page.isVisible('#northSlider'), false);
    await page.check('input[name="northMode"][value="set"]');
    await page.waitForSelector('#northSlider', { state: 'visible' });
    await page.$eval('#northSlider', (el) => { el.value = 45; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.click('[data-act="north-step"][data-d="5"]');
    assert.deepEqual(await page.evaluate(() => [window.tfi.job().info.northMode, window.tfi.job().info.northAt]), ['set', 50]);
    assert.equal(await zero(), 330, 'north does not move 0°');
    await page.check('input[name="northMode"][value=""]');
    await page.waitForFunction(() => !document.querySelector('#mapbox .north'));
    assert.equal(await page.evaluate(() => 'northMode' in window.tfi.job().info), false);
    await page.click('[data-act="zero-reset"]');
    assert.equal(await page.evaluate(() => 'zeroAt' in window.tfi.job().info), false, 'back at the top leaves no setting behind');
    assert.equal(await page.$('#mapbox .zero-mark'), null);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'free layout: the Floor map\'s Edit floor layout button switches a grid floor to the free layout and back out'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const pos = () => page.evaluate(async () => { const { itemFloor } = await import('./js/geometry.js'); return window.tfi.job().indications.map((i) => itemFloor(window.__app.layout, i)); });
    await page.evaluate(() => window.tfi.go('map'));
    await page.waitForSelector('[data-act="fl-edit"]');
    assert.equal(await page.evaluate(() => window.tfi.job().layout.mode), 'grid');
    const before = await pos();
    await page.click('[data-act="fl-edit"]');
    await page.click('#confirmDlg [data-cf="yes"]');
    await page.waitForSelector('.fl-side');
    assert.equal(await page.evaluate(() => window.tfi.job().layout.mode), 'free');
    assert.equal(await page.evaluate(() => window.__app.mode), 'layout');
    assert.ok(await page.$eval('[data-act="fl-edit"]', (b) => b.classList.contains('on')));
    const after = await pos();
    before.forEach((b, i) => { if (b) assert.ok(Math.hypot(b.x - after[i].x, b.y - after[i].y) < 0.2, 'indication stays put'); });
    // the button again leaves Edit layout; next time it opens straight away (already free)
    await page.click('[data-act="fl-edit"]'); await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => window.__app.mode), 'select');
    assert.equal(await page.$('.fl-side'), null);
    await page.click('[data-act="fl-edit"]'); await page.waitForSelector('.fl-side');
    assert.equal(await page.$('#confirmDlg[open]'), null, 'no question once the floor is free');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'free layout: convert keeps the indications; drag snaps a plate back into place; edge resize, band, nudge, rotate, delete and undo'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const before = await page.evaluate(async () => { const { itemFloor } = await import('./js/geometry.js'); return window.tfi.job().indications.map((i) => itemFloor(window.__app.layout, i)); });
    await page.evaluate(() => window.tfi.go('setup'));
    await page.selectOption('select[data-bind="layout.mode"]', 'free');
    await page.waitForSelector('[data-act="fl-open"]');
    const after = await page.evaluate(async () => { const { itemFloor } = await import('./js/geometry.js'); return window.tfi.job().indications.map((i) => itemFloor(window.__app.layout, i)); });
    before.forEach((b, i) => { if (b) assert.ok(Math.hypot(b.x - after[i].x, b.y - after[i].y) < 0.2, 'indication stays put'); });
    const nFree = await page.evaluate(() => window.tfi.job().layout.free.length);
    assert.equal(nFree, await page.evaluate(() => window.__app.layout.plates.filter((p) => p.kind === 'floor').length));
    await page.click('[data-act="fl-open"]');
    await page.waitForFunction(() => window.__app.view === 'map' && window.__app.mode === 'layout' && document.querySelector('.fl-side'));
    // a plate near the centre with no indications
    const pick = await page.evaluate(() => { const j = window.tfi.job(), used = new Set(j.indications.map((i) => i.plate)); return j.layout.free.filter((p) => !used.has(p.id)).sort((a, b) => Math.hypot(a.x0 + a.w / 2, a.y0 + a.h / 2) - Math.hypot(b.x0 + b.w / 2, b.y0 + b.h / 2))[0]; });
    const client = (x, y) => page.evaluate(([x, y]) => { const svg = document.querySelector('#mapbox svg'), pt = svg.createSVGPoint(); pt.x = x; pt.y = -y; const q = pt.matrixTransform(svg.getScreenCTM()); return { x: q.x, y: q.y }; }, [x, y]);
    const drag = async (from, to) => { const a = await client(from.x, from.y), b = await client(to.x, to.y); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(250); };
    const cur = () => page.evaluate((id) => window.tfi.job().layout.free.find((p) => p.id === id), pick.id);
    const c0 = { x: pick.x0 + pick.w / 2, y: pick.y0 + pick.h / 2 };
    await drag(c0, { x: c0.x + pick.w * 0.6, y: c0.y + 600 });
    let p = await cur();
    assert.ok(Math.abs(p.x0 - pick.x0) > 100, 'the plate moved');
    assert.ok(await page.evaluate(() => window.__app.freeCheck.overlaps.length > 0), 'its new place overlaps a neighbour');
    // drag it back close to where it was: it snaps exactly into place
    const c1 = { x: p.x0 + p.w / 2, y: p.y0 + p.h / 2 };
    await drag(c1, { x: c0.x + 15, y: c0.y - 12 });
    p = await cur();
    assert.equal(p.x0, pick.x0); assert.equal(p.y0, pick.y0);
    assert.equal(await page.evaluate(() => window.__app.freeCheck.overlaps.length), 0);
    // drag its top edge down 1 m: a gap opens; undo twice puts it back
    await drag({ x: c0.x, y: pick.y0 + pick.h }, { x: c0.x, y: pick.y0 + pick.h - 1000 });
    p = await cur(); assert.ok(Math.abs(p.h - (pick.h - 1000)) < 30, 'resized by its edge');
    assert.ok(await page.evaluate(() => window.__app.freeCheck.gaps.length > 0));
    await page.click('[data-act="fl-undo"]'); await page.waitForTimeout(150);
    p = await cur(); assert.equal(p.h, pick.h);
    // a band of six vertical plates, numbered row 5 from 2, selected; nudge it, rotate, delete, undo
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('Escape'); // clears the selection, stays in Edit layout
    await page.waitForSelector('[data-act="fl-band"]');
    assert.equal(await page.evaluate(() => window.__app.mode), 'layout');
    await page.fill('#flRow', '5'); await page.fill('#flFirst', '2');
    await page.click('[data-act="fl-band"]'); await page.waitForTimeout(200);
    const band = await page.evaluate(() => { const j = window.tfi.job(); return j.layout.free.filter((p) => window.__app.freeSel.has(p.id)); });
    assert.equal(band.length, 6); assert.deepEqual(band.map((q) => `${q.row}/${q.no}`), ['5/2', '5/3', '5/4', '5/5', '5/6', '5/7']);
    assert.ok(band.every((q) => q.h > q.w), 'vertical plates');
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
    const moved = await page.evaluate((id) => window.tfi.job().layout.free.find((q) => q.id === id).x0, band[0].id);
    assert.ok(Math.abs(moved - band[0].x0 - 25.4) < 0.01, 'nudged 1 in');
    const labels = await page.evaluate(() => window.__app.layout.plates.map((q) => q.label));
    assert.ok(labels.includes('5/2') && labels.includes('5/7'));
    await page.keyboard.press('Delete'); await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.tfi.job().layout.free.length), nFree);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.tfi.job().layout.free.length), nFree + 6);
    // saved on the device
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.getJob(window.tfi.job().id)).layout.free.length), nFree + 6);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'tilt: the quick start opens the tilt page; four stations give the tilt and out of plumb; Annex B links to the survey; the sheet prints'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    const type = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Tab'); await page.waitForTimeout(120); };
    await page.evaluate(() => window.tfi.go('dash'));
    await page.click('.qtile[data-k="tilt"]');
    await page.waitForSelector('.qs-dlg');
    await page.fill('.qs-dlg [name="tankId"]', 'TL-1'); await page.fill('.qs-dlg [name="diameter"]', '30'); await page.fill('.qs-dlg [name="height"]', '24');
    await page.click('.qs-dlg [data-qs="go"]');
    await page.waitForFunction(() => window.tfi.job()?.info?.tankId === 'TL-1' && window.__app.view === 'tilt');
    assert.ok(await page.$('#nav [data-go="tilt"]'));
    for (const [i, v] of [['0', '0'], ['1', '0.5'], ['2', '1.0'], ['3', '0.3']]) await type(`[data-bind="small.tilt.${i}.elev"]`, v);
    await type('[data-tlt="drain"]', '0'); // S is highest, so the low side is near N (about 349°)
    const X = await page.evaluate(async () => { const { tiltEval } = await import('./js/smallcalc.js'); const x = tiltEval(window.tfi.job()); return { plumb: x.plumb, status: x.status, drain: x.planar.drain?.rel }; });
    assert.ok(Math.abs(X.plumb / 25.4 - Math.hypot(0.2, -1.0) / 360 * 288) < 1e-6, 'out of plumb = height difference / D × H');
    assert.equal(X.status, 'Acceptable'); assert.equal(X.drain, 'toward');
    const kv = await page.$eval('.tl-kv', (e) => e.textContent);
    assert.match(kv, new RegExp(`${(X.plumb / 25.4).toFixed(2)} in`)); assert.match(kv, /the low side is toward the drain/);
    // Annex B: the survey is on the Settlement page
    await page.selectOption('[data-bind="small.basis.settle"]', '653');
    await page.waitForSelector('[data-act="tilt-survey"]');
    await page.click('[data-act="tilt-survey"]');
    await page.waitForFunction(() => window.__app.view === 'settle');
    await page.evaluate(() => window.tfi.go('tilt'));
    await page.selectOption('[data-bind="small.basis.settle"]', 'small');
    await page.waitForSelector('[data-bind="small.tilt.0.elev"]');
    await page.evaluate(() => window.tfi.go('report')); await page.waitForTimeout(600);
    const txt = await page.$eval('#reportRoot', (e) => e.textContent);
    assert.match(txt, /Tilt and Settlement Evaluation/); assert.match(txt, /4 Working/);
    assert.ok((await page.pdf({ format: 'Letter' })).length > 10000);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'floor DWG: the quick start builds the floor from the form and opens the map; the sheet adds the API 653 evaluation only when ticked'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    await page.evaluate(() => window.tfi.go('dash'));
    await page.click('.qtile[data-k="floor"]');
    await page.waitForSelector('.qs-dlg [name="plateW"]');
    await page.fill('.qs-dlg [name="tankId"]', 'FL-1'); await page.fill('.qs-dlg [name="diameter"]', '40');
    await page.fill('.qs-dlg [name="plateW"]', '6'); await page.fill('.qs-dlg [name="plateL"]', '20'); await page.fill('.qs-dlg [name="tBottom"]', '0.25');
    await page.click('.qs-dlg [data-qs="go"]');
    await page.waitForFunction(() => window.tfi.job()?.info?.tankId === 'FL-1' && window.__app.view === 'map' && document.querySelector('#mapbox svg'));
    const j = await page.evaluate(() => window.tfi.job());
    assert.equal(j.quick, 'floor'); assert.ok(Math.abs(j.layout.plateW - 6 * 304.8) < 1e-6); assert.equal(j.calc.dwgMrt, false);
    assert.equal(await page.$('#nav [data-sec="shell"]'), null, 'the menu shows the floor only');
    // an indication, proven up
    await page.evaluate(async () => {
      const { buildLayout } = await import('./js/geometry.js'); const job = window.tfi.job(), L = buildLayout(job), p = L.plates.find((x) => !x.annular && x.full !== false) || L.plates[0];
      job.indications.push({ id: 'qi1', no: '001', plate: p.key, x: 300, y: 300, mflPct: 40, result: 'ss', utMin: 3.0 }); window.tfi.commit();
    });
    await page.evaluate(() => window.tfi.go('report')); await page.waitForTimeout(600);
    let txt = await page.$eval('#reportRoot', (e) => e.textContent);
    assert.match(txt, /Floor Inspection — MFL Indications and UT Prove-up/); assert.match(txt, /indications and prove-up only/);
    assert.doesNotMatch(txt, /Results by area/);
    await page.check('.rsec-quick input[data-bind="calc.dwgMrt"]'); await page.waitForTimeout(700);
    txt = await page.$eval('#reportRoot', (e) => e.textContent);
    assert.match(txt, /API 653 floor evaluation/); assert.match(txt, /Results by area/);
    assert.equal(await page.evaluate(() => window.tfi.job().calc.dwgMrt), true);
    assert.ok((await page.pdf({ format: 'Letter' })).length > 10000);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'small tank S1: the template is suggested under 40 ft, chosen per job, and the checklist saves every item'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const go = async (v) => { await page.evaluate((x) => window.tfi.go(x), v); await page.waitForTimeout(150); };
    const job = () => page.evaluate(() => window.tfi.job());
    const type = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Tab'); await page.waitForTimeout(60); };
    // the demo tank (120 ft) has no suggestion and no checklist in the menu
    await go('setup');
    assert.equal(await page.$('.sm-suggest'), null);
    assert.equal(await page.$('#nav [data-go="small"]'), null);
    // a 30 ft tank: the suggestion appears on Tank setup
    await type('[data-bind="tank.diameter"]', '30');
    await page.waitForSelector('.sm-suggest');
    await page.click('[data-act="tpl-set"][data-v="small"]');
    await page.waitForSelector('#nav [data-go="small"]');
    assert.equal((await job()).template, 'small');
    assert.equal(await page.$('.sm-suggest'), null, 'chosen: suggestion gone');
    // the checklist, in the report order
    await go('small');
    const heads = await page.$$eval('.sm-page h2', (x) => x.map((e) => e.textContent.trim()));
    assert.deepEqual(heads.map((t) => t.split(' ')[0]), ['1', '2', '3', '4–5', '6', '7', '8', '9', '10', '11', '12']);
    assert.equal(await page.$$eval('.sm-item', (x) => x.length), 16);
    await page.selectOption('[data-bind="small.title"]', 'ins');
    await type('[data-bind="info.jobNo"]', 'J-2041'); await type('[data-bind="info.poNo"]', 'PO-77');
    await type('[data-bind="tank.maker"]', 'Acme Tank'); await type('[data-bind="tank.capacity"]', '400 bbl');
    await page.click('[data-act="sm-rate"][data-k="x-shell"][data-v="fair"]');
    await page.waitForSelector('#sm-x-shell.r-fair');
    await type('[data-bind="small.items.x-shell.text"]', 'Paint failing at the chime');
    await type('[data-bind="small.proj.0.t"]', '0.24');
    await page.click('[data-act="sm-add"][data-list="opp"]');
    await page.waitForSelector('[data-bind="small.opp.0.dev"]');
    await type('[data-bind="small.opp.0.dev"]', 'PVRV'); await type('[data-bind="small.opp.0.serial"]', 'SN-9');
    await type('[data-bind="small.tilt.1.elev"]', '0.75');
    await page.selectOption('[data-bind="small.basis.settle"]', '12r1');
    await page.waitForSelector('[data-bind="small.lim.plumb"][placeholder="from API 12R1"]');
    await type('[data-bind="small.lim.refs"]', 'API 12R1 cl. x.y');
    await page.click('[data-act="sm-add"][data-list="edge"]');
    await page.waitForSelector('[data-bind="small.edge.4.st"]');
    await page.selectOption('[data-bind="small.fit"]', 'fit');
    // code-required tick on a recommendation
    const rec = await page.$('.sm-page input[data-f="code"]');
    if (rec) { await rec.check(); await page.waitForTimeout(150); }
    const j = await job();
    assert.equal(j.small.title, 'ins');
    assert.deepEqual([j.info.jobNo, j.info.poNo, j.tank.maker, j.tank.capacity], ['J-2041', 'PO-77', 'Acme Tank', '400 bbl']);
    assert.deepEqual(j.small.items['x-shell'], { rating: 'fair', text: 'Paint failing at the chime' });
    assert.ok(Math.abs(j.small.proj[0].t - 0.24 * 25.4) < 1e-6, 'thickness stored in mm');
    assert.equal(j.small.opp[0].dev, 'PVRV'); assert.equal(j.small.opp[0].serial, 'SN-9');
    assert.ok(Math.abs(j.small.tilt[1].elev - 0.75 * 25.4) < 1e-6);
    assert.equal(j.small.basis.settle, '12r1'); assert.equal(j.small.lim.refs, 'API 12R1 cl. x.y');
    assert.equal(j.small.edge.length, 5); assert.equal(j.small.fit, 'fit');
    if (rec) assert.ok(Object.values(j.secs).some((x) => x.recs.some((r) => r.code)));
    // clicking the same rating again clears it
    await page.click('[data-act="sm-rate"][data-k="x-shell"][data-v="fair"]');
    await page.waitForSelector('#sm-x-shell:not(.rated)');
    // the code-required tick is also on the section's recommendations page
    await go('recs:shell');
    assert.ok(await page.$('input[data-f="code"]') || !(await job()).secs.shell.recs.length);
    // switching back to the full report hides the checklist; the data is kept
    await go('setup');
    await page.selectOption('[data-bind="template"]', 'full');
    await page.waitForFunction(() => !document.querySelector('#nav [data-go="small"]'));
    assert.equal((await job()).small.opp[0].dev, 'PVRV');
    // the device setting for the suggestion
    await go('jobs');
    await page.fill('[data-smallmax]', '12 m'); await page.dispatchEvent('[data-smallmax]', 'change');
    await page.waitForFunction(() => window.__app.company.smallMaxD === 12000);
    assert.equal(await page.inputValue('[data-smallmax]'), '39.37 ft');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'observations: bullets by default, numbers, two levels, toolbar; move up and down; printed as lists'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('obs:shell'));
    await page.waitForSelector('[data-act="sx-add"][data-kind="obs"]');
    const n0 = await page.$$eval('.obs-row', (r) => r.length);
    await page.click('[data-act="sx-add"][data-kind="obs"]'); await page.click('[data-act="sx-add"][data-kind="obs"]');
    await page.waitForFunction((n) => document.querySelectorAll('.obs-row').length === n + 2, n0);
    const last = page.locator('.obs-row').last(), ta = last.locator('textarea[data-fmt]');
    await ta.click();
    await page.keyboard.type('Pitting at course 1'); await page.keyboard.press('Enter');
    await page.keyboard.press('Tab'); await page.keyboard.type('max 0.040 in'); await page.keyboard.press('Enter');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.type('Coating failed'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
    await page.keyboard.type('Actions'); await page.keyboard.press('Enter'); await page.keyboard.type('Blast and recoat');
    await page.keyboard.press('Shift+ArrowUp'); // select the last two lines
    await last.locator('[data-act="tf"][data-op="num"]').click();
    await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await page.keyboard.type('Within 12 months');
    await last.locator('input[data-f="item"]').click();
    const v = await ta.inputValue();
    assert.equal(v, '• Pitting at course 1\n    ◦ max 0.040 in\n• Coating failed\n1. Actions\n2. Blast and recoat\n    2.1 Within 12 months');
    await page.waitForTimeout(300);
    const stored = await page.evaluate(async () => { const { secData } = await import('./js/app/state.js'); return secData('shell').obs.at(-1)?.text; });
    assert.equal(stored, v, 'saved to the job');
    // move: the last observation goes up one, then back
    const ids = () => page.$$eval('.obs-row [data-act="obs-move"][data-d="1"]', (b) => b.map((x) => x.dataset.iid));
    const before = await ids();
    await page.click(`.obs-row [data-act="obs-move"][data-d="-1"][data-iid="${before.at(-1)}"]`);
    await page.waitForFunction((id) => [...document.querySelectorAll('.obs-row [data-act="obs-move"][data-d="1"]')].at(-2)?.dataset.iid === id, before.at(-1));
    assert.equal(await page.locator('.obs-row').first().locator('[data-act="obs-move"][data-d="-1"]').isDisabled(), true);
    await page.click(`.obs-row [data-act="obs-move"][data-d="1"][data-iid="${before.at(-1)}"]`);
    await page.waitForFunction((ids) => JSON.stringify([...document.querySelectorAll('.obs-row [data-act="obs-move"][data-d="1"]')].map((x) => x.dataset.iid)) === JSON.stringify(ids), before);
    // report: nested list and paragraph numbers
    await page.evaluate(() => window.tfi.go('report')); await page.waitForSelector('.report .floormap');
    const r = await page.$eval('.report', (e) => { const ul = [...e.querySelectorAll('ul.tf-ul')].find((u) => u.textContent.includes('Pitting at course 1')); return { li: ul?.querySelectorAll(':scope > li').length, sub: ul?.querySelector('ul.tf-ul2 li')?.textContent, n: [...e.querySelectorAll('.tf-n2 .tf-no')].map((x) => x.textContent) }; });
    assert.deepEqual(r, { li: 2, sub: 'max 0.040 in', n: ['2.1'] });
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'user guide: in the side menu with or without a job; contents, search and its buttons open the pages'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    const btn = page.locator('#nav [data-go="guide"]');
    assert.equal(await btn.isDisabled(), false, 'open with no job');
    await btn.click(); await page.waitForSelector('.guide-page');
    assert.ok((await page.$$eval('.gd-sec', (x) => x.length)) >= 10);
    await page.fill('[data-act="guide-search"]', 'critical zone scans');
    assert.match(await page.$eval('#guideCount', (e) => e.textContent), /of \d+ sections/);
    assert.ok((await page.$$eval('.gd-sec:not([hidden])', (x) => x.length)) < (await page.$$eval('.gd-sec', (x) => x.length)));
    await page.fill('[data-act="guide-search"]', '');
    await page.evaluate(() => window.tfi.go('jobs')); await page.click('[data-act="job-demo"]');
    await page.waitForFunction(() => window.tfi.job()?.info?.tankId === 'TK-101');
    await page.waitForFunction(() => window.__app.view === 'map');
    await page.click('#nav [data-go="guide"]'); await page.waitForSelector('.guide-page');
    await page.click('#gd-ut .gd-go[data-go="flut"]'); await page.waitForSelector('.flut-page');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'floor map: the Indications toggle hides and shows the indications; adding one turns them back on'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const n = () => page.$$eval('#mapbox g.ind', (x) => x.length);
    const all = await n(); assert.ok(all > 0);
    await page.click('#mapLayers > summary');
    await page.uncheck('[data-act="toggle"][data-k="showInds"]');
    assert.equal(await n(), 0);
    await page.check('[data-act="toggle"][data-k="showInds"]');
    assert.equal(await n(), all);
    await page.uncheck('[data-act="toggle"][data-k="showInds"]');
    await page.click('[data-act="mode"][data-mode="add"]');
    assert.equal(await n(), all); assert.ok(await page.isChecked('[data-act="toggle"][data-k="showInds"]'));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'floor map layers: nozzles, floor features, seams and the rest switch off on the map, in the export and in the report'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const has = (sel) => page.$$eval(`#mapbox ${sel}`, (x) => x.length);
    assert.ok((await has('g.nozzle')) > 0 && (await has('[data-feature]')) > 0 && (await has('.shseams line')) > 0);
    await page.click('#mapLayers > summary');
    for (const k of ['showNozzles', 'showFeatures', 'shellSeams', 'showScan']) await page.uncheck(`[data-act="toggle"][data-k="${k}"]`);
    assert.equal(await has('g.nozzle'), 0); assert.equal(await has('[data-feature]'), 0); assert.equal(await has('.shseams'), 0); assert.equal(await has('.plate.scan-not'), 0);
    assert.match(await page.$eval('#layersOff', (e) => e.textContent), /4 hidden/);
    // + Nozzle shows the nozzles while placing one
    await page.click('[data-act="mode"][data-mode="nozzle"]'); assert.ok((await has('g.nozzle')) > 0);
    await page.keyboard.press('Escape'); await page.click('[data-act="mode"][data-mode="select"]');
    // plates and indications only, then show all
    await page.click('#mapLayers > summary'); await page.click('[data-act="layers-all"][data-v="0"]');
    assert.equal(await has('.plabels'), 0); assert.ok((await has('g.ind')) > 0); assert.equal(await has('.patches'), 0);
    await page.click('[data-act="layers-all"][data-v="1"]'); assert.ok((await has('g.nozzle')) > 0); assert.equal(await page.$eval('#layersOff', (e) => e.textContent), '');
    // report: floor plan layers
    await page.evaluate(() => window.tfi.go('report')); await page.waitForSelector('.report .floormap');
    assert.ok((await page.$$eval('.report .floormap g.nozzle', (x) => x.length)) > 0);
    await page.click('summary[data-act="rsec-toggle"]');
    await page.uncheck('[data-act="ropt"][data-k="mapNozzles"]'); await page.uncheck('[data-act="ropt"][data-k="mapFeatures"]');
    await page.waitForFunction(() => document.querySelector('.report .floormap') && !document.querySelector('.report .floormap g.nozzle') && !document.querySelector('.report .floormap [data-feature]'));
    await page.check('[data-act="ropt"][data-k="mapNozzles"]'); await page.check('[data-act="ropt"][data-k="mapFeatures"]');
    await page.waitForFunction(() => document.querySelector('.report .floormap g.nozzle'));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'floor UT: areas, critical zone and lower shell scans, five readings per plate — screen, map, API 653 and the loader sheet'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('flut')); await page.waitForSelector('.flut-page');
    // an area: plate, X / Y to its centre, size, readings and condition
    await page.click('[data-act="flut-area-add"]'); await page.waitForSelector('.flut-areas [data-f="plate"]');
    const plate = await page.evaluate(() => window.__app.layout.plates.find((p) => p.kind === 'floor' && !p.cut).label);
    await page.fill('.flut-areas [data-f="plate"]', plate); await page.press('.flut-areas [data-f="plate"]', 'Tab');
    await page.waitForFunction(() => window.tfi.job().floorUT.areas[0].plate); await page.waitForTimeout(30);
    for (const [f, v] of [['x', '24'], ['y', '30'], ['tMin', '0.120'], ['tAvg', '0.180']]) {
      await page.fill(`.flut-areas [data-f="${f}"]`, v); await page.press(`.flut-areas [data-f="${f}"]`, 'Tab');
      await page.waitForFunction((k) => window.tfi.job().floorUT.areas[0][k] != null, f); await page.waitForTimeout(30);
    }
    await page.selectOption('.flut-areas select[data-f="type"]', 'custom');
    await page.waitForSelector('.flut-areas [data-f="typeText"]');
    await page.waitForFunction(() => /Below MRT/.test(document.querySelector('.flut-areas')?.innerText || ''));
    const a = await page.evaluate(() => window.tfi.job().floorUT.areas[0]);
    assert.equal(a.no, 'A-1'); assert.ok(Math.abs(a.x - 24 * 25.4) < 0.01 && Math.abs(a.tMin - 0.12 * 25.4) < 1e-6); assert.equal(a.type, 'custom');
    // critical zone scans with lower shell scans
    await page.check('[data-bind="floorUT.cz.on"]'); await page.waitForSelector('[data-bind="floorUT.cz.spacing"]');
    await page.check('[data-bind="floorUT.cz.shell"]'); await page.waitForSelector('.flut-cz [data-f="sMin"]');
    const n = await page.$$eval('.flut-cz tbody tr', (r) => r.length);
    const D = await page.evaluate(() => window.tfi.job().tank.diameter);
    assert.equal(n, Math.ceil((Math.PI * D) / (10 * 304.8) - 1e-6), 'one scan every 10 ft');
    await page.fill('.flut-cz tbody tr:first-child [data-f="tMin"]', '0.200'); await page.press('.flut-cz tbody tr:first-child [data-f="tMin"]', 'Tab');
    await page.waitForFunction(() => Object.values(window.tfi.job().floorUT.cz.rd)[0]?.tMin); await page.waitForTimeout(30);
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.f), 'tAvg', 'focus stays in the row');
    await page.fill('.flut-cz tbody tr:first-child [data-f="sMin"]', '0.050'); await page.press('.flut-cz tbody tr:first-child [data-f="sMin"]', 'Tab');
    await page.waitForFunction(() => /Below t-min/.test(document.querySelector('.flut-cz')?.innerText || ''));
    // five readings per plate
    await page.check('[data-bind="floorUT.plates.on"]'); await page.waitForSelector('.flut-pl [data-pt="c"]');
    await page.fill('.flut-pl tbody tr:first-child [data-pt="c"]', '0.230'); await page.press('.flut-pl tbody tr:first-child [data-pt="c"]', 'Tab');
    await page.waitForFunction(() => Object.keys(window.tfi.job().floorUT.plates.rd).length === 1);
    // API 653 page and the floor map
    await page.evaluate(() => window.tfi.go('api')); await page.waitForSelector('#apiResults');
    assert.match(await page.$eval('#apiResults', (e) => e.innerText), /Floor UT readings \(3\)/i);
    assert.match(await page.$eval('#apiResults', (e) => e.innerHTML), /RT<sub>UT<\/sub>/);
    await page.evaluate(() => window.tfi.go('map')); await page.waitForSelector('#mapbox svg .flut');
    assert.equal(await page.$$eval('#mapbox .ut-area', (x) => x.length), 1);
    await page.click('[data-act="mode"][data-mode="utarea"]');
    const box = await page.$('#mapbox svg'); const bb = await box.boundingBox();
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.waitForFunction(() => window.tfi.job().floorUT.areas.length === 2);
    // loader sheet: floor UT sheets go out and come back
    const r = await page.evaluate(async () => {
      const { buildLoader, readLoader, defaultDecisions } = await import('./js/loader.js');
      const job = window.tfi.job(), sheet = structuredClone(job), k = Object.keys(job.floorUT.cz.rd)[0], a2 = sheet.floorUT.areas[1];
      a2.tMin = 5.5; sheet.floorUT.cz.rd[k].tAvg = 5.9;
      const res = await readLoader(job, await (await buildLoader(sheet)).arrayBuffer());
      const st = Object.fromEntries(res.items.filter((it) => /^f(ua|cz|pl):/.test(it.id)).map((it) => [it.id, it.status]));
      res.apply(defaultDecisions(res.items));
      return { st, a2: job.floorUT.areas[1].tMin, avg: job.floorUT.cz.rd[k].tAvg, id2: a2.id, k };
    });
    assert.equal(r.st[`fua:${r.id2}:tMin`], 'new'); assert.equal(r.st[`fcz:${r.k}:tAvg`], 'new'); assert.equal(r.st[`fcz:${r.k}:tMin`], 'same');
    assert.ok(Math.abs(r.a2 - 5.5) < 1e-3 && Math.abs(r.avg - 5.9) < 1e-3);
    // report
    await page.evaluate(() => window.tfi.go('report')); await page.waitForSelector('.report');
    const txt = await page.$eval('.report', (e) => e.innerText);
    assert.match(txt, /UT thickness survey/); assert.match(txt, /Critical zone and lower shell scans/); assert.match(txt, /Plate UT readings/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'small tank S2: the checklist shows thickness, rates, intervals, tilt and edge results as readings are typed'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    const { readFileSync } = await import('node:fs');
    const job = JSON.parse(readFileSync(new URL('../small/small-tank.json', import.meta.url), 'utf8'));
    await page.evaluate(async (j) => { const { db } = await import('./js/db.js'); await db.putJob(j); const { openJob } = await import('./js/views/jobs.js'); await openJob(j.id, 'small'); }, job);
    await page.waitForFunction(() => window.tfi.job()?.id === 'small-tank-fixture');
    await page.evaluate(() => window.tfi.go('small')); await page.waitForSelector('.sm-page');
    const sec = (n) => page.$eval(`.sm-page > section.card:nth-of-type(${n})`, (e) => e.innerText);
    // 8: thickness table (fixture values; see tests/smallcalc.test.mjs)
    const th = await sec(7);
    assert.match(th, /Floor\s+0\.250\s+0\.080\s+30\s+0\.0077\s+0\.100\s+0/i);
    assert.match(th, /After the repairs: 11\.7 yr/);
    assert.match(th, /Shell \(course 1\)\s+0\.250\s+0\.231\s+30\s+0\.0006\s+0\.100\s+30 \+/i);
    // 7: intervals
    const iv = await sec(6);
    assert.match(iv, /15 yr · 2041-11-16/); assert.match(iv, /5 yr · 2031-11-16/); assert.match(iv, /11\.7 yr/); assert.match(iv, /§6\.3\.3\.2/);
    // tilt: typing an elevation updates the result and keeps focus on the next field
    assert.match(await page.$eval('#sm-x-settle .sm-res', (e) => e.innerText), /Acceptable/);
    await page.fill('[data-bind="small.lim.plumb"]', '0.5'); await page.press('[data-bind="small.lim.plumb"]', 'Tab');
    await page.waitForFunction(() => /Exceeds/.test(document.querySelector('#sm-x-settle .sm-res')?.innerText || ''));
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.bind), 'small.lim.refs', 'focus moved on to the next field');
    // edge: station 2 exceeds the entered 1.5 in limit; switching to Annex B shows its allowable
    assert.match(await page.$eval('#sm-i-edge', (e) => e.innerText), /Exceeds/);
    await page.selectOption('[data-bind="small.basis.settle"]', '653');
    await page.waitForFunction(() => /no limits to enter/.test(document.querySelector('#sm-i-edge')?.innerText || ''));
    assert.match(await page.$eval('#sm-x-settle .sm-res', (e) => e.innerText), /No Annex B survey/);
    // interval override is kept beside the calculated value
    await page.fill('[data-bind="small.intOv.extDone"]', '2028-06-01'); await page.press('[data-bind="small.intOv.extDone"]', 'Tab');
    await page.waitForFunction(() => window.tfi.job().small.intOv.extDone === '2028-06-01');
    // 12R1 intervals: entered maximums
    await page.selectOption('[data-bind="small.basis.intervals"]', '12r1');
    await page.waitForSelector('[data-bind="small.r12int.ut"]');
    await page.fill('[data-bind="small.r12int.ut"]', '10'); await page.press('[data-bind="small.r12int.ut"]', 'Tab');
    await page.waitForFunction(() => /10 yr · 2036-11-16/.test(document.querySelectorAll('.sm-page > section.card')[5]?.innerText || ''));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'small tank S3: the Report screen shows the small report in the template order and prints it'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    const { readFileSync } = await import('node:fs');
    const job = JSON.parse(readFileSync(new URL('../small/small-tank.json', import.meta.url), 'utf8'));
    await page.evaluate(async (j) => { const { db } = await import('./js/db.js'); await db.putJob(j); const { openJob } = await import('./js/views/jobs.js'); await openJob(j.id, 'report'); }, job);
    await page.waitForSelector('#reportRoot .rp-small h2.rp-ch');
    const heads = await page.$$eval('#reportRoot .rp-chap h2.rp-ch', (x) => x.map((e) => e.textContent.trim()));
    assert.equal(heads[0], '1Inspection summary'); assert.equal(heads.at(-1), '5Follow-up and sign-off'); assert.equal(heads.length, 5);
    assert.match(await page.$eval('#reportRoot .rp-cover h1', (e) => e.textContent), /Out of Service Tank Inspection Report \(Small Diameter\)/);
    await page.click('.rsec summary');
    assert.match(await page.$eval('.rsec', (e) => e.innerText), /small tank report/i);
    // changing the title on the checklist changes the report
    await page.evaluate(() => { window.tfi.job().small.title = 'ins'; window.tfi.commit(); window.tfi.go('report'); });
    await page.waitForFunction(() => /In Service/.test(document.querySelector('#reportRoot .rp-cover h1')?.textContent || ''));
    const pdf = await page.pdf({ format: 'Letter' });
    assert.ok(pdf.length > 10000);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'small tank S4: appendices — nothing wider than the page, three drawing sheets, the appendix switches work'({ browser, url, appPage }) {
    const page = await appPage(browser, url, { demo: false });
    const { readFileSync } = await import('node:fs');
    const job = JSON.parse(readFileSync(new URL('../small/small-tank.json', import.meta.url), 'utf8'));
    await page.evaluate(async (j) => { const { db } = await import('./js/db.js'); await db.putJob(j); const { openJob } = await import('./js/views/jobs.js'); await openJob(j.id, 'report'); }, job);
    await page.waitForSelector('#reportRoot .rp-small .rp-app');
    const apps = await page.$$eval('#reportRoot .rp-app h2.rp-ch', (x) => x.map((e) => e.textContent.trim()));
    assert.deepEqual(apps.map((x) => x[0]), ['A', 'B', 'C', 'D']);
    const sheets = await page.$$eval('#reportRoot .rp-draw.dwg', (ds) => ds.map((d) => ({ title: d.querySelector('.tb-title')?.textContent.replace('Title', '').trim(), zones: d.querySelectorAll('.zt span').length + d.querySelectorAll('.zl span').length })));
    assert.deepEqual(sheets.map((x) => x.title), ['External shell and nozzle UT — plan', 'Fixed roof UT — plan', 'Floor internal — MFL indications and UT prove-up']);
    assert.ok(sheets.every((x) => x.zones === 0), 'v3.39: no grid references on the sheet border');
    await page.emulateMedia({ media: 'print' });
    for (const [paper, px] of [['Letter', Math.floor((8.5 - 1.2) * 96)], ['A4', Math.floor((8.27 - 1.2) * 96)]]) {
      await page.setViewportSize({ width: px, height: 900 }); await page.waitForTimeout(200);
      const wide = await page.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('#reportRoot .report *')].filter((e) => !e.closest('.rp-draw') && e.getBoundingClientRect().right > W + 1).slice(0, 5).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().width)}px`); });
      assert.deepEqual(wide, [], `${paper}: elements wider than the printable width`);
    }
    await page.emulateMedia({ media: 'screen' }); await page.setViewportSize({ width: 1280, height: 900 });
    // switch off the floor calculation appendix on the Report screen
    await page.click('.rsec summary');
    await page.click('input[data-act="rsec"][data-id="small-calcfloor"]');
    await page.waitForFunction(() => document.querySelectorAll('#reportRoot .rp-app').length === 3);
    await page.click('input[data-act="rsec"][data-id="small-calcfloor"]');
    await page.waitForFunction(() => document.querySelectorAll('#reportRoot .rp-app').length === 4);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
  async 'report R2: personnel, calibration, design sources, scope and document control are entered and printed; no engineering assessment (v3.47)'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const go = async (v) => { await page.evaluate((x) => window.tfi.go(x), v); await page.waitForTimeout(150); };
    // personnel: add a visual inspector with an expired certificate
    await go('setup');
    const before = await page.$$eval('.pe-row', (r) => r.length);
    await page.click('[data-act="pe-add"][data-role="other"]');
    await page.waitForFunction((n) => document.querySelectorAll('.pe-row').length === n + 1, before);
    const id = await page.$eval('.pe-row:last-child [data-pe="name"]', (el) => el.dataset.id);
    await page.selectOption(`[data-pe="role"][data-id="${id}"]`, 'vt');
    await page.fill(`[data-pe="name"][data-id="${id}"]`, 'V. Isual'); await page.press(`[data-pe="name"][data-id="${id}"]`, 'Tab');
    await page.fill(`[data-pe="expiry"][data-id="${id}"]`, '2020-01-01'); await page.dispatchEvent(`[data-pe="expiry"][data-id="${id}"]`, 'change');
    // design source
    await page.selectOption('[data-bind="tank.ddm.SVC-07.src"]', 'assumed');
    // calibration: an on-site check on the UT instrument
    await go('equip');
    const eid = await page.evaluate(() => window.tfi.job().equipment.find((e) => e.type === 'ut').id);
    await page.click(`[data-act="ck-add"][data-eid="${eid}"]`);
    await page.waitForSelector(`[data-ck="check"][data-eid="${eid}"]:not([value])`, { timeout: 5000 }).catch(() => {});
    const ck = await page.evaluate((e) => window.tfi.job().equipment.find((x) => x.id === e).checks.at(-1).id, eid);
    await page.fill(`[data-ck="check"][data-id="${ck}"]`, 'Zero check on probe'); await page.press(`[data-ck="check"][data-id="${ck}"]`, 'Tab');
    await page.fill(`[data-ck="result"][data-id="${ck}"]`, 'Within 0.001 in'); await page.press(`[data-ck="result"][data-id="${ck}"]`, 'Tab');
    // scope and limitations on the nozzle NDE page; v3.47: no engineering assessment card on the analysis page
    await go('nde:nozzles');
    await page.fill('[data-bind="secs.nozzles.scope.notInspected"]', 'N7 behind insulation'); await page.press('[data-bind="secs.nozzles.scope.notInspected"]', 'Tab');
    await go('an:shell');
    assert.equal(await page.$('[data-bind="secs.shell.assess.text"]'), null);
    await go('summary');
    assert.equal(await page.$('[data-bind="summary.assessBy"]'), null);
    assert.ok(await page.$('[data-bind="summary.condition"]'), 'the overall condition stays');
    // report: document control
    await go('report');
    await page.waitForSelector('#reportRoot .report h2.rp-ch');
    await page.click('[data-act="rdoc-toggle"]');
    await page.fill('[data-bind="docctl.approvedBy"]', 'P. Approver'); await page.press('[data-bind="docctl.approvedBy"]', 'Tab');
    await page.waitForFunction(() => /P\. Approver/.test(document.querySelector('#reportRoot .rp-front')?.parentElement?.textContent || ''));
    const txt = await page.textContent('#reportRoot');
    assert.doesNotMatch(txt, /Engineering assessment/);
    assert.match(txt, /Visual inspector\s*V\. Isual/);
    assert.match(txt, /2020-01-01 \(expired at the inspection date\)/);
    assert.match(txt, /Zero check on probe\s*Within 0\.001 in/);
    assert.match(txt, /N7 behind insulation/);
    assert.match(txt, /Maximum operating temperature[^]*?Assumed/);
    assert.match(txt, /Approved by · Signature and date|P\. Approver/);
    // saved in the job
    const j = await page.evaluate(() => window.tfi.job());
    assert.equal(j.schema, 13); assert.equal(j.docctl.approvedBy, 'P. Approver'); assert.equal(j.tank.ddm['SVC-07'].src, 'assumed'); // v3.56: the source lives in the tank data record
    assert.ok(!('inspector' in j.info));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'report R3: repair status is entered on Floor → Analysis and printed in the floor chapter; the register is an appendix'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('api'));
    await page.waitForSelector('.rs-t select');
    const key = await page.$eval('.rs-t select', (el) => el.dataset.bind);
    await page.selectOption('.rs-t select >> nth=0', 'verified');
    await page.waitForFunction((k) => window.tfi.job().repairs?.[k.split('.')[1]]?.status === 'verified', key);
    const date = key.replace('.status', '.date'), exam = key.replace('.status', '.exam');
    await page.fill(`[data-bind="${date}"]`, '2026-11-21'); await page.dispatchEvent(`[data-bind="${date}"]`, 'change');
    await page.fill(`[data-bind="${exam}"]`, 'MT of the fillet welds'); await page.press(`[data-bind="${exam}"]`, 'Tab');
    await page.evaluate(() => window.tfi.go('report'));
    await page.waitForSelector('#reportRoot .report h2.rp-ch');
    const txt = await page.textContent('#reportRoot');
    assert.match(txt, /Verified\s*2026-11-21\s*MT of the fillet welds/);
    assert.match(txt, /Lowest remaining thickness — \d+ worst location/);
    assert.match(txt, /Floor indication register — all MFL indications and prove-up results/);
    const apps = await page.$$eval('#reportRoot .rp-app h2.rp-ch', (hs) => hs.map((x) => x.textContent.trim()));
    assert.ok(apps.some((x) => /Floor indication register/.test(x)), apps.join(' | '));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'report header and footer: the company sets the text, logo, colour and rules, sees a preview, and the PDF prints them'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.waitForSelector('#hfCard');
    // default preview is the original header and footer
    assert.match(await page.textContent('#hfPreview'), /Tank TK-101 · Report DEMO-001/);
    await page.fill('[data-hf="hc"]', 'CONFIDENTIAL — {client}');
    await page.fill('[data-hf="fl"]', 'Form QF-12 · {report} · {nothing}');
    await page.fill('[data-hf="fr"]', '{page}/{pages}');
    await page.dispatchEvent('[data-hf="fr"]', 'change');
    await page.fill('[data-hf="color"]', '#123456').catch(async () => { await page.$eval('[data-hf="color"]', (el) => { el.value = '#123456'; el.dispatchEvent(new Event('change', { bubbles: true })); }); });
    await page.check('[data-hf="rule"]');
    await page.waitForTimeout(200);
    assert.match(await page.textContent('#hfPreview'), /CONFIDENTIAL — Demo Energy Ltd\./);
    // saved with the company settings
    const saved = await page.evaluate(async () => (await (await import('./js/db.js')).db.getMeta('company')).hf);
    assert.equal(saved.hc, 'CONFIDENTIAL — {client}'); assert.equal(saved.rule, true);
    await page.evaluate(() => window.tfi.go('report'));
    await page.waitForSelector('#reportRoot .report h2.rp-ch');
    const css = await page.$eval('#reportRoot .report style', (s) => s.textContent);
    assert.match(css, /@top-center \{ content: "CONFIDENTIAL — Demo Energy Ltd\."/);
    assert.match(css, /@bottom-right \{ content: counter\(page\) "\/" counter\(pages\)/);
    assert.match(css, /border-bottom: 0\.75pt solid #123456/);
    assert.match(css, /@bottom-left \{ content: "Form QF-12 · DEMO-001 · \{nothing\}"/);
    await page.emulateMedia({ media: 'print' });
    const buf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
    assert.ok(buf.length > 10000);
    // reset brings back the original
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.click('[data-act="hf-reset"]');
    await page.waitForFunction(() => /Page 3 of 24/.test(document.getElementById('hfPreview')?.textContent || ''));
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.getMeta('company')).hf), undefined);
  },
  async 'report frame: the PDF has numbered pages, landscape drawing pages, and follows the page-size and orientation options'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    const pdfPages = async () => {
      await page.evaluate(() => window.tfi.go('report'));
      await page.waitForSelector('#reportRoot .report h2.rp-ch');
      await page.waitForTimeout(300);
      await page.emulateMedia({ media: 'print' });
      const buf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      await page.emulateMedia({ media: 'screen' });
      return [...buf.toString('latin1').matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => (+m[1] > +m[2] ? 'land' : 'port') + ':' + Math.round(+m[1]) + 'x' + Math.round(+m[2]));
    };
    let p = await pdfPages();
    const count = (k) => p.filter((x) => x === k).length;
    assert.ok(count('port:612x792') > 10, 'Letter portrait pages');
    assert.ok(count('land:792x612') >= 3, `landscape drawing pages: ${p.join(' ')}`);
    // the report carries its own page set-up and running header / footer
    const css = await page.$eval('#reportRoot .report style', (s) => s.textContent);
    assert.match(css, /@page \{ size: letter portrait/); assert.match(css, /counter\(page\) " of " counter\(pages\)/); assert.match(css, /Tank TK-101/);
    // A4 and portrait drawings
    await page.evaluate(() => window.tfi.go('jobs'));
    await page.selectOption('select[data-cb="pageSize"]', 'a4');
    await page.evaluate(() => window.tfi.go('report'));
    await page.waitForSelector('.rsec');
    await page.click('.rsec summary');
    await page.selectOption('[data-act="rdraw"]', 'portrait');
    await page.waitForSelector('#reportRoot .rp-draw.port');
    p = await pdfPages();
    assert.ok(p.length > 10 && p.every((x) => x === 'port:595x842'), `all A4 portrait: ${[...new Set(p)].join(' ')}`);
    // floor, shell and roof drawings on 11 × 17, landscape; the settlement drawing stays on the report paper
    await page.selectOption('[data-act="rdraw"]', 'landscape');
    await page.selectOption('[data-act="rpaper"]', 'tabloid');
    await page.waitForSelector('#reportRoot .rp-draw.lg');
    p = await pdfPages();
    assert.equal(p.filter((x) => x === 'land:1224x792').length, 4, `four 11 × 17 drawings: ${p.join(' ')}`);
    assert.equal(p.filter((x) => x === 'land:842x595').length, 1, 'the settlement drawing on A4 landscape');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'report frame: an issued report keeps its document control and still matches the live report'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => { delete Window.prototype.showSaveFilePicker; delete window.showSaveFilePicker; });
    await Promise.all([page.waitForEvent('download'), page.click('#saveFileBtn')]);
    await page.waitForTimeout(500);
    await page.evaluate(() => window.tfi.go('setup'));
    await page.selectOption('select[data-bind="status.stage"]', 'complete');
    await page.waitForFunction(() => window.tfi.job().issued);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.tfi.go('report'));
    await page.waitForSelector('#issuedBar');
    assert.doesNotMatch(await page.textContent('#issuedBar'), /different report/);
    const rep = await page.textContent('#issuedReport');
    assert.match(rep, /Revision history\s*Rev\s*Date\s*By\s*Description\s*1\s*\d{4}-\d\d-\d\d/, 'the file save is in the revision history');
    assert.match(rep, /ISSUED/); assert.equal(await page.$('#issuedReport .rp-draft'), null, 'no draft mark on the issued report');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'report frame: nothing is wider than the printed page (which would shrink the whole report), and drawings fill their page'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('report'));
    await page.waitForSelector('#reportRoot .report h2.rp-ch');
    await page.emulateMedia({ media: 'print' });
    for (const [paper, px] of [['Letter', Math.floor((8.5 - 1.2) * 96)], ['A4', Math.floor((8.27 - 1.2) * 96)]]) {
      await page.setViewportSize({ width: px, height: 900 });
      await page.waitForTimeout(200);
      const wide = await page.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('#reportRoot .report *')].filter((e) => !e.closest('.rp-draw') && e.getBoundingClientRect().right > W + 1).slice(0, 5).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().width)}px`); });
      assert.deepEqual(wide, [], `${paper}: elements wider than the printable width`);
    }
    // a drawing page: the floor map takes most of the page height left by its heading, legend and caption
    const r = await page.evaluate(() => { const d = document.querySelector('.rp-draw.dwg'), s = d.querySelector('.map-wrap svg'); return { page: d.getBoundingClientRect().height, svg: s.getBoundingClientRect().height }; });
    assert.ok(r.svg > 0.7 * r.page, `floor map ${Math.round(r.svg)} px of ${Math.round(r.page)} px`);
    // drawing sheets: border with grid references, design data, legend, notes and a title block for floor, shell and roof
    const sheets = await page.$$eval('#reportRoot .rp-draw.dwg', (ds) => ds.map((d) => ({ zones: d.querySelectorAll('.zt span').length + d.querySelectorAll('.zl span').length, title: d.querySelector('.tb-title')?.textContent.replace('Title', '').trim(), no: d.querySelector('.tb-no')?.textContent.replace('Drawing no.', '').trim(), notes: d.querySelectorAll('.dwg-notes li').length, data: d.querySelectorAll('.dwg-kv tr').length, legend: !!d.querySelector('.dwg-side .legend, .dwg-side .dwg-legend') })));
    assert.deepEqual(sheets.map((x) => x.title.split(' — ')[0]), ['Floor plan', 'Shell roll-out', 'Fixed roof plan', 'Floating roof plan']);
    assert.ok(sheets.every((x) => x.zones === 0 && x.notes >= 2 && x.data >= 4 && /^DEMO-001-F\d+-\d+$/.test(x.no)), JSON.stringify(sheets));
    assert.deepEqual(sheets.map((x) => x.legend), [true, false, true, true]);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },


  async 'tank data T2: tank first — registry tank data editor, New job picker, existing jobs get their tanks'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    // existing jobs get their tanks once per device
    const auto = await page.evaluate(async () => {
      const { db } = await import('./js/db.js'), { autoBuildRegistry } = await import('./js/views/registry.js');
      await db.setMeta('tankAuto', null); await autoBuildRegistry();
      const n1 = (await db.allTanks()).length; await autoBuildRegistry();
      const jobs = await db.allJobs();
      return { n1, n2: (await db.allTanks()).length, linked: jobs.filter((j) => j.tankRef).length, at: !!(await db.getMeta('tankAuto')) };
    });
    assert.deepEqual(auto, { n1: 1, n2: 1, linked: 1, at: true });
    await page.evaluate(() => window.tfi.go('reg')); await page.waitForSelector('[data-act="reg-edit"]');
    assert.match(await page.textContent('#main'), /Tank data \d+\/\d+/);
    // the registry's Edit opens the tank data record
    await page.click('[data-act="reg-edit"]'); await page.waitForSelector('.td-page');
    const reqDone = async () => +(await page.textContent('.td-page .card b')).trim();
    const before = await reqDone();
    await page.fill('[data-tp="tank.dd.drawing_nos"]', 'D-101 rev 3'); await page.press('[data-tp="tank.dd.drawing_nos"]', 'Tab');
    await page.waitForTimeout(150);
    await page.fill('#td-SVC-06 input[data-tk="temp"]', '150'); await page.press('#td-SVC-06 input[data-tk="temp"]', 'Tab');
    await page.waitForTimeout(150);
    await page.selectOption('#td-FDN-09 select[data-tk="yn"]', 'no'); await page.waitForTimeout(150);
    await page.selectOption('#td-COD-05 [data-tdm="st"]', 'nav'); await page.waitForTimeout(150);
    await page.fill('#td-COD-05 [data-tdm="why"]', 'Owner to confirm'); await page.press('#td-COD-05 [data-tdm="why"]', 'Tab'); await page.waitForTimeout(150);
    await page.selectOption('[data-tfact="seismic"]', 'yes'); await page.waitForTimeout(150);
    await page.click('#td-IDN-12 [data-act="td-applies"][data-v="yes"]'); await page.waitForTimeout(150);
    await page.click('[data-act="td-hist-add"][data-list="hydro"]'); await page.waitForTimeout(150);
    await page.fill('[data-th="hydro"][data-key="date"]', '2019-05-02'); await page.press('[data-th="hydro"][data-key="date"]', 'Tab'); await page.waitForTimeout(150);
    assert.ok(await reqDone() >= before + 3, `required done ${before} → ${await reqDone()}`);
    assert.equal(await page.inputValue('#td-SVC-06 input[data-tk="temp"]'), '150');
    // the filter chips narrow the page to what is left
    await page.click('[data-act="td-filter"][data-v="missing"]'); await page.waitForTimeout(150);
    assert.equal(await page.$('#td-IDN-11'), null);
    await page.click('[data-act="td-filter"][data-v="all"]');
    await page.click('[data-act="reg-done"]'); await page.waitForTimeout(400);
    const t = await page.evaluate(async () => (await (await import('./js/db.js')).db.allTanks())[0]);
    assert.equal(t.tank.dd.drawing_nos, 'D-101 rev 3'); assert.ok(Math.abs(t.tank.dd.temp_max_design - 65.556) < 0.01, 'stored in °C: ' + t.tank.dd.temp_max_design);
    assert.equal(t.tank.facts.seismic, true); assert.equal(t.tank.ddm['COD-05'].st, 'nav'); assert.equal(t.tank.ddm['COD-05'].why, 'Owner to confirm');
    assert.equal(t.tank.ddm['IDN-12'].applies, true); assert.equal(t.tank.hist.hydro[0].date, '2019-05-02');
    // New job asks which tank; Start inspection goes on to the New inspection dialog with the tank data warning
    await page.evaluate(() => window.tfi.go('dash')); await page.waitForTimeout(200);
    await page.click('[data-act="job-new"]'); await page.waitForSelector('[data-act="nj-tank"]');
    await page.click('[data-act="nj-tank"]'); await page.waitForSelector('[data-ni="go"]');
    assert.match(await page.textContent('#dlg'), /Tank data: \d+ of \d+ required fields done/);
    await page.click('[data-ni="close"]'); await page.waitForTimeout(150);
    // + New tank adds a registry tank and opens its tank data
    await page.click('[data-act="job-new"]'); await page.waitForSelector('[data-act="nj-new-tank"]');
    await page.click('[data-act="nj-new-tank"]'); await page.waitForSelector('.td-page');
    assert.equal(await page.evaluate(async () => (await (await import('./js/db.js')).db.allTanks()).length), 2);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'tank data T3: a job shows its registry tank data read-only, edits it in the registry and takes changes'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('reg')); await page.click('[data-act="reg-build"]'); await page.waitForTimeout(500);
    const jid = await page.evaluate(() => window.tfi.job().id);
    assert.ok(await page.evaluate(() => !!window.tfi.job().tankRef));
    await page.evaluate(() => window.tfi.go('tankdata')); await page.waitForSelector('.td-reg');
    assert.match(await page.textContent('.td-reg'), /Matches the registry/);
    // the record is read-only in the job; per-inspection values stay editable
    assert.equal(await page.$('[data-tp="tank.dd.drawing_nos"]'), null);
    assert.ok(await page.$('#td-SVC-03 input'));
    assert.equal(await page.$('[data-act="td-hist-add"]'), null);
    // Edit tank data → the registry editor → Done goes back to the job, which takes the new data
    await page.click('[data-act="td-edit-reg"]'); await page.waitForSelector('[data-tp="tank.dd.drawing_nos"]');
    assert.match(await page.textContent('#nav'), /Done — back to the job/);
    await page.fill('[data-tp="tank.dd.drawing_nos"]', 'D-101 rev 4'); await page.press('[data-tp="tank.dd.drawing_nos"]', 'Tab'); await page.waitForTimeout(300);
    await page.click('[data-act="reg-done"]');
    await page.waitForFunction((id) => window.tfi.job()?.id === id && window.__app.view === 'tankdata', jid);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.tfi.job().tank.dd.drawing_nos), 'D-101 rev 4');
    assert.match(await page.textContent('.td-reg'), /Matches the registry/);
    // the registry changes elsewhere: the Dashboard flags the job, and the job takes the change on request
    await page.evaluate(async () => {
      const { db } = await import('./js/db.js'), { loadTanks } = await import('./js/app/persist.js');
      const t = (await db.allTanks())[0]; t.tank.dd.drawing_nos = 'D-101 rev 5'; t.tank.facts = { ...(t.tank.facts || {}), seismic: true }; t.updated = Date.now() + 1000;
      await db.putTank(t); await loadTanks();
    });
    await page.evaluate(() => window.tfi.go('dash')); await page.waitForTimeout(300);
    assert.match(await page.textContent(`[data-dash="${jid}"]`), /Registry tank data changed/);
    assert.match(await page.textContent(`[data-dash="${jid}"]`), /Tank data \d+\/\d+/);
    await page.evaluate(() => window.tfi.go('tankdata')); await page.waitForSelector('.td-diff');
    assert.match(await page.textContent('.td-diff'), /registry’s tank data changed.*Drawing numbers and revisions.*Tank characteristics/s);
    await page.click('[data-act="td-take"]'); await page.click('#confirmDlg [data-cf="yes"]'); await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.tfi.job().tank.dd.drawing_nos), 'D-101 rev 5');
    assert.equal(await page.evaluate(() => window.tfi.job().tank.facts.seismic), true);
    assert.match(await page.textContent('.td-reg'), /Matches the registry/);
    await page.evaluate(() => window.tfi.go('dash')); await page.waitForTimeout(300);
    assert.doesNotMatch(await page.textContent(`[data-dash="${jid}"]`), /Registry tank data changed/);
    // a job not linked to the registry edits its own copy
    await page.evaluate(() => { window.tfi.job().tankRef = null; window.tfi.commit(); window.tfi.go('tankdata'); }); await page.waitForTimeout(300);
    assert.ok(await page.$('[data-tp="tank.dd.drawing_nos"]'));
    assert.match(await page.textContent('.td-reg'), /not linked to a tank in the registry/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'tank data T4: the report prints the tank data record appendix; it can be switched off'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => { const j = window.tfi.job(); j.tank.dd.drawing_nos = 'D-101 rev 3'; j.tank.ddm['COD-05'] = { st: 'nav', why: 'Owner to confirm' }; j.tank.ddm['GEO-01'] = { src: 'drawing' }; window.tfi.commit(); window.tfi.go('report'); });
    await page.waitForSelector('#reportRoot #app-tankrec');
    const app = await page.textContent('#reportRoot #app-tankrec');
    assert.match(app, /Tank data record/); assert.match(app, /D-101 rev 3/); assert.match(app, /Not available — Owner to confirm/);
    assert.match(app, /Tank characteristics/); assert.match(app, /Identification & nameplate/);
    const ch2 = await page.textContent('#reportRoot #ch-tank');
    assert.match(ch2, /appendix "Tank data record": \d+ of \d+ required fields recorded/);
    // the source recorded on the Tank data page is the one chapter 2 prints
    assert.match(ch2, /Diameter[^\n]*Drawing/);
    await page.evaluate(() => document.querySelector('[data-act="rsec"][data-id="tankrec"]').click()); await page.waitForTimeout(400);
    assert.equal(await page.$('#reportRoot #app-tankrec'), null);
    assert.doesNotMatch(await page.textContent('#reportRoot #ch-tank'), /appendix "Tank data record"/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'tank data T5: export the tank data workbook, fill it in, import it through the preview'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('reg')); await page.click('[data-act="reg-build"]'); await page.waitForTimeout(400);
    await page.evaluate(() => window.tfi.go('reg')); await page.waitForSelector('[data-act="reg-edit"]');
    await page.click('[data-act="reg-edit"]'); await page.waitForSelector('[data-act="td-xlsx-in"]');
    // Export downloads a workbook
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="td-xlsx-out"]')]);
    assert.match(dl.suggestedFilename(), /^TK-101_tank-data\.xlsx$/);
    // the technician's edits, made to the exported workbook
    const b64 = await page.evaluate(async () => {
      const { buildTankXlsx } = await import('./js/tankxlsx.js'), { readXlsx, writeXlsx } = await import('./js/xlsx.js');
      const book = await readXlsx(await (await buildTankXlsx(window.tfi.job())).arrayBuffer());
      const sheets = book.map((s) => { const rows = []; for (const [r, row] of s.rows) { rows[r] = []; for (const [c, v] of row) rows[r][c] = v; } return { name: s.name, rows }; });
      const sh = (n) => sheets.find((s) => s.name === n), row = (s, id) => s.rows.find((r) => r && r[0] === id);
      const td = sh('Tank data');
      row(td, 'IDN-11')[6] = 'D-202 rev 1'; row(td, 'IDN-11')[10] = 'Drawing';
      row(td, 'COD-05')[8] = 'Not available'; row(td, 'COD-05')[9] = 'Owner to confirm';
      row(td, 'GEO-01')[6] = 'about 120';
      row(sh('Characteristics'), 'seismic')[2] = 'Yes';
      const hy = sheets.find((s) => /^Hist — Hydro/.test(s.name)); hy.rows.push([null, '2020-06-01']);
      const blob = await writeXlsx(sheets), u8 = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s);
    });
    await page.setInputFiles('#tdxInput', { name: 'returned.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(b64, 'base64') });
    await page.waitForSelector('[data-tx="apply"]');
    const dlg = await page.textContent('#dlg');
    assert.match(dlg, /Drawing numbers and revisions/); assert.match(dlg, /D-202 rev 1/); assert.match(dlg, /Owner to confirm/);
    assert.match(dlg, /Seismic design applies/); assert.match(dlg, /2020-06-01 — new entry/);
    assert.match(dlg, /Unreadable · Nominal diameter, D: expected a number in ft/);
    assert.match(dlg, /Current applicable standard — status—Not availableNew/); assert.match(dlg, /source—DrawingNew/);
    // untick the source, apply the rest
    const srcBox = await page.$$eval('[data-tx-use]', (bs) => bs.find((b) => /Drawing numbers and revisions — source/.test(b.closest('tr').textContent))?.dataset.txUse);
    await page.click(`[data-tx-use="${srcBox}"]`);
    await page.click('[data-tx="apply"]'); await page.waitForTimeout(400);
    const t = await page.evaluate(() => window.tfi.job().tank);
    assert.equal(t.dd.drawing_nos, 'D-202 rev 1'); assert.equal(t.ddm['IDN-11']?.src, undefined, 'unticked: not applied');
    assert.deepEqual({ st: t.ddm['COD-05'].st, why: t.ddm['COD-05'].why }, { st: 'nav', why: 'Owner to confirm' });
    assert.equal(t.facts.seismic, true); assert.ok(t.hist.hydro.some((r) => r.date === '2020-06-01'));
    assert.equal(t.diameter, 36576, 'unreadable: not applied');
    // a job linked to the registry exports but does not import (edit the tank in the registry)
    await page.click('[data-act="reg-done"]'); await page.waitForTimeout(300);
    await page.evaluate(() => window.tfi.go('jobs')); await page.waitForTimeout(200);
    await page.click('[data-act="job-open"]'); await page.waitForTimeout(400);
    await page.evaluate(() => window.tfi.go('tankdata')); await page.waitForSelector('[data-act="td-xlsx-out"]');
    assert.equal(await page.$('[data-act="td-xlsx-in"]'), null);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'tank data T6a: the shell page shows the original design, takes a temperature factor and suggests a joint'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => { const j = window.tfi.job(); j.tank.dd.temp_max_design = 120; j.tank.sg = 1.05; j.tank.dd.sg_design = 1.0;
      j.tank.code = 'API 650'; j.tank.edition = 'Ninth, July 1993'; j.tank.dd.constr_annex = ['A']; j.tank.dd.rt_extent = 'Spot'; j.shell.joint = ''; j.shell.courses.forEach((c) => { c.joint = ''; });
      j.shell.courses[0].dd = { t_req: 9 }; window.tfi.commit(); window.tfi.go('shell'); });
    await page.waitForSelector('.shell-review');
    const txt = await page.textContent('.shell-review');
    assert.match(txt, /Elevated temperature/); assert.match(txt, /Specific gravity above the original design/); assert.match(txt, /Annex A spot RT \(E 0\.85\)/);
    assert.match(txt, /Original required t/);
    const sd0 = await page.evaluate(async () => (await import('./js/design.js')).courseDesigns(window.tfi.job())[0].Sd);
    await page.fill('[data-bind="tank.sdFactor"]', '0.9'); await page.press('[data-bind="tank.sdFactor"]', 'Tab'); await page.waitForTimeout(300);
    const sd1 = await page.evaluate(async () => (await import('./js/design.js')).courseDesigns(window.tfi.job())[0].Sd);
    assert.ok(Math.abs(sd1 - 0.9 * sd0) < 1e-6, `${sd0} → ${sd1}`);
    await page.click('[data-act="shd-joint"]'); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.tfi.job().shell.joint), 'w:650-7:1');
    await page.evaluate(() => window.tfi.go('report')); await page.waitForSelector('#reportRoot #ch-shell');
    const rp = await page.textContent('#reportRoot #ch-shell');
    assert.match(rp, /Original design/); assert.match(rp, /multiplied by 0\.9/); assert.match(rp, /above the original design SG/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'tank data T6b: shell rates, the previous inspection, next inspections and the floor age'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    // an earlier inspection of the same tank on this device, 0.5 mm thicker everywhere
    await page.evaluate(async () => {
      const { db } = await import('./js/db.js'), { loadJobs } = await import('./js/app/persist.js');
      const j = structuredClone(window.tfi.job()); j.id = 'earlier'; j.info.inspDate = '2021-11-14'; j.info.reportNo = 'OLD-1';
      for (const k of Object.keys(j.shell.rd || {})) for (const z of Object.keys(j.shell.rd[k] || {})) if (typeof j.shell.rd[k][z] === 'number') j.shell.rd[k][z] += 0.5;
      await db.putJob(j); await loadJobs(); window.tfi.go('shell');
    });
    await page.waitForSelector('.shell-rates');
    assert.match(await page.textContent('.shell-rates'), /Years in service: \d+\.\d/);
    await page.click('[data-act="sr-prev"]'); await page.waitForTimeout(400);
    const P = await page.evaluate(() => window.tfi.job().prevShell);
    assert.equal(P.date, '2021-11-14'); assert.equal(P.report, 'OLD-1'); assert.ok(Object.keys(P.courses).length >= 1);
    const R0 = await page.evaluate(async () => (await import('./js/shellrates.js')).shellRates(window.tfi.job()));
    assert.ok(R0.courses.some((c) => c.st > 0)); assert.equal(R0.basis, 'lt');
    await page.selectOption('[data-bind="calc.shellRate"]', 'max'); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.tfi.job().calc.shellRate), 'max');
    // a typed previous minimum
    const cid = await page.evaluate(() => window.tfi.job().shell.courses[4].id);
    await page.fill(`[data-srp="${cid}"]`, '0.300'); await page.press(`[data-srp="${cid}"]`, 'Tab'); await page.waitForTimeout(300);
    assert.ok(Math.abs((await page.evaluate((id) => window.tfi.job().prevShell.courses[id], cid)) - 7.62) < 1e-6);
    // next inspections on the Executive summary, offered into the fields
    await page.evaluate(() => window.tfi.go('summary')); await page.waitForSelector('.next-insp');
    assert.match(await page.textContent('.next-insp'), /Internal/);
    await page.click('[data-act="sum-next"]'); await page.waitForTimeout(300);
    assert.match(await page.evaluate(() => window.tfi.job().summary.nextInt), /^\d{4}-\d{2}-\d{2}$/);
    // the floor age from the bottom installation date, offered on the API 653 page
    await page.evaluate(() => { const j = window.tfi.job(); j.tank.dd.btm_dates = '2016-11-14'; window.tfi.commit(); window.tfi.go('api'); });
    await page.waitForSelector('[data-act="api-use-age"]'); await page.click('[data-act="api-use-age"]'); await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.tfi.job().calc.years), await page.evaluate(async () => (await import('./js/shellrates.js')).floorAge(window.tfi.job()).years));
    assert.ok(Math.abs((await page.evaluate(() => window.tfi.job().calc.years)) - 10) < 0.2, 'about ten years since 2016-11-14');
    // the report prints the rates and the calculated next inspections
    await page.evaluate(() => window.tfi.go('report')); await page.waitForSelector('#reportRoot #ch-shell');
    assert.match(await page.textContent('#reportRoot #ch-shell'), /Corrosion rates and remaining life[\s\S]*higher of the long-term and short-term/);
    assert.match(await page.textContent('#reportRoot #ch-exec'), /Next inspections — calculated/);
    // the Dashboard shows the next due date on a complete job's card
    await page.evaluate(() => window.tfi.go('dash')); await page.waitForTimeout(300);
    const nd = await page.evaluate(() => window.tfi.job().nextDue);
    assert.ok(nd.length >= 1);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },

  async 'tank data T6c: API 12R1 limits as company settings, overridden per job; 12R1 intervals in a full job'({ browser, url, appPage }) {
    const page = await appPage(browser, url);
    await page.evaluate(() => window.tfi.go('jobs')); await page.waitForSelector('.r12-card');
    const fill = async (k, v) => { await page.fill(`[data-r12="${k}"]`, v); await page.press(`[data-r12="${k}"]`, 'Tab'); await page.waitForTimeout(150); };
    await fill('plumb', '2'); await fill('refs', 'Co 12R1 x.y'); await fill('ut', '5'); await fill('ext', '1'); await fill('int', '10');
    const co = await page.evaluate(async () => (await (await import('./js/db.js')).db.getMeta('company')).r12);
    assert.equal(co.plumb, 50.8); assert.equal(co.refs, 'Co 12R1 x.y'); assert.equal(co.int, 10);
    // the demo job on the small template, 12R1 settlement and intervals: the company values apply, then a job value overrides
    await page.evaluate(() => { const j = window.tfi.job(); j.template = 'small'; j.small.basis.settle = '12r1'; j.small.basis.intervals = '12r1'; j.tank.code = 'API 12F'; window.tfi.commit(); });
    const t1 = await page.evaluate(async () => (await import('./js/smallcalc.js')).tiltEval(window.tfi.job()));
    assert.equal(t1.plumbLim, 50.8); assert.match(t1.limSrc, /company settings/);
    await page.evaluate(() => window.tfi.go('small')); await page.waitForTimeout(300);
    assert.ok(await page.$('[placeholder="company: 2.000 in"], [placeholder^="company: 2"]'), 'the company value is the placeholder');
    await page.evaluate(() => { window.tfi.job().small.lim.plumb = 25.4; window.tfi.commit(); });
    const t2 = await page.evaluate(async () => (await import('./js/smallcalc.js')).tiltEval(window.tfi.job()));
    assert.equal(t2.plumbLim, 25.4); assert.match(t2.limSrc, /entered/);
    // a full job: the interval rules on the Executive summary
    await page.evaluate(() => { const j = window.tfi.job(); j.template = 'full'; j.small.basis.intervals = '653'; window.tfi.commit(); window.tfi.go('summary'); });
    await page.waitForSelector('.next-insp'); assert.match(await page.textContent('.next-insp'), /Built to API 12F/);
    await page.selectOption('[data-bind="small.basis.intervals"]', '12r1'); await page.waitForTimeout(300);
    assert.match(await page.textContent('.next-insp'), /Internal[\s\S]*API 12R1 maximum \(company settings\)/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  },
};

/** In the page: create the v3.6.0 database (version 3) with two jobs, a photo, a tank and their cards. Returns the stores. */
async function seedV3(job) {
  const lite = (j) => { const { indications, plates, features, shell, roof, settle, ...rest } = j; return { ...rest, nInds: (indications || []).length }; };
  const db = await new Promise((res) => { const q = indexedDB.open('tank-floor-inspector', 3); q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('jobs', { keyPath: 'id' }); d.createObjectStore('photos', { keyPath: 'id' }).createIndex('jobId', 'jobId'); d.createObjectStore('meta', { keyPath: 'key' }); d.createObjectStore('tanks', { keyPath: 'id' }); d.createObjectStore('cards', { keyPath: 'id' }); }; q.onsuccess = () => res(q.result); });
  const a = { ...job, id: 'demo-a' }, b = { ...job, id: 'demo-b', info: { ...job.info, tankId: 'TK-202' } };
  await new Promise((res) => { const t = db.transaction(['jobs', 'photos', 'tanks', 'cards'], 'readwrite'); for (const j of [a, b]) { t.objectStore('jobs').put(j); t.objectStore('cards').put(lite(j)); } t.objectStore('photos').put({ id: 'p1', jobId: 'demo-a', indId: null, caption: 'x', dataUrl: 'data:image/png;base64,AA==' }); t.objectStore('tanks').put({ id: 't1', kind: 'tank', info: { tankId: 'TK-101' } }); t.oncomplete = res; });
  db.close();
}
/** In the page: every record of the main stores, the version, new stores and the migration log. */
async function dumpStores() {
  const db = await new Promise((res) => { const q = indexedDB.open('tank-floor-inspector'); q.onsuccess = () => res(q.result); });
  const all = (n) => new Promise((res) => { const r = db.transaction(n).objectStore(n).getAll(); r.onsuccess = () => res(r.result.sort((x, y) => String(x.id).localeCompare(String(y.id)))); });
  const out = { version: db.version, newStores: [...db.objectStoreNames].filter((n) => ['revisions', 'audit', 'imports'].includes(n)).sort() };
  for (const n of ['jobs', 'photos', 'tanks', 'cards']) out[n] = await all(n);
  const m = await new Promise((res) => { const r = db.transaction('meta').objectStore('meta').get('migrations'); r.onsuccess = () => res(r.result?.value || []); });
  out.migrations = m; db.close();
  return out;
}

/** In the page: give the open job a real file (Origin Private File System) as its job file, and window.__file() to read it. */
async function linkTestFile() {
  const { db } = await import('./js/db.js');
  const dir = await navigator.storage.getDirectory();
  const hnd = await dir.getFileHandle('job-' + Math.random().toString(36).slice(2) + '.json', { create: true });
  // keep file handles in memory: reading a handle back from IndexedDB crashes headless Chrome
  const handles = new Map(), get = db.getMeta.bind(db), set = db.setMeta.bind(db);
  db.getMeta = async (k) => (k.startsWith('fh:') ? handles.get(k) : get(k));
  db.setMeta = async (k, v) => (k.startsWith('fh:') ? handles.set(k, v) : set(k, v));
  await db.setMeta('fh:' + window.tfi.job().id, hnd);
  window.__file = async () => JSON.parse(await (await hnd.getFile()).text());
}
