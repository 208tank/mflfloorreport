// Quantities of the tank data record (stage T1) other than lengths: stored in SI (as the workbook's Assumption A3
// asks), entered and shown in the job's units. Lengths keep the app's own kinds in js/units.js (mm stored).
// psi values (course Y and T, Young's modulus) are stored in psi as the shell design tables already do.
// No imports, no browser APIs.
export const QUANTITY = {
  temp: { si: '°C', us: '°F', toUs: (c) => c * 1.8 + 32, toSi: (f) => (f - 32) / 1.8, dec: [1, 0] },
  pg: { si: 'kPa(g)', us: 'in. H₂O', f: 4.014631, dec: [2, 1] },
  stress: { si: 'MPa', us: 'psi', f: 145.0377, dec: [1, 0] },
  psi: { si: 'MPa', us: 'psi', f: 1, store: 'us', dec: [1, 0] },
  vol: { si: 'm³', us: 'bbl', f: 6.289811, dec: [1, 0] },
  flow: { si: 'm³/h', us: 'bbl/h', f: 6.289811, dec: [1, 0] },
  force: { si: 'kN', us: 'lb', f: 224.8089, dec: [1, 0] },
  load: { si: 'kPa', us: 'psf', f: 20.88543, dec: [2, 1] },
  area: { si: 'm²', us: 'ft²', f: 10.76391, dec: [1, 0] },
  modulus: { si: 'cm³', us: 'in.³', f: 1 / 16.387064, dec: [1, 2] },
  speed: { si: 'km/h', us: 'mph', f: 1 / 1.609344, dec: [0, 0] },
  num: { si: '', us: '', f: 1, dec: [3, 3] }, int: { si: '', us: '', f: 1, dec: [0, 0] },
  deg: { si: '°', us: '°', f: 1, dec: [1, 1] }, yr: { si: 'yr', us: 'yr', f: 1, dec: [1, 1] }
};
const MPA_PER_PSI = 1 / 145.0377;
const isUs = (job) => (job?.units || 'imperial') !== 'metric';

/** Stored value → the number shown in the job's units. */
export function qShow(v, kind, job) {
  const Q = QUANTITY[kind]; if (!Q || v === null || v === undefined || v === '' || !Number.isFinite(+v)) return null;
  if (Q.store === 'us') return isUs(job) ? +v : +v * MPA_PER_PSI; // psi stored
  if (!isUs(job)) return +v;
  return Q.toUs ? Q.toUs(+v) : +v * Q.f;
}
/** A number typed in the job's units → the stored value. */
export function qStore(x, kind, job) {
  const Q = QUANTITY[kind], n = typeof x === 'string' ? parseFloat(x.replace(/,/g, '')) : x;
  if (!Q || !Number.isFinite(n)) return null;
  if (Q.store === 'us') return isUs(job) ? n : n / MPA_PER_PSI;
  if (!isUs(job)) return n;
  return Q.toSi ? Q.toSi(n) : n / Q.f;
}
export const qUnit = (kind, job) => (QUANTITY[kind] ? QUANTITY[kind][isUs(job) ? 'us' : 'si'] : '');
/** Formatted, with its unit. */
export function qFmt(v, kind, job, withUnit = true) {
  const s = qShow(v, kind, job); if (s === null) return '—';
  const Q = QUANTITY[kind], d = Q.dec[isUs(job) ? 1 : 0];
  const t = s.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });
  const u = qUnit(kind, job);
  return withUnit && u ? `${t} ${u}` : t;
}
