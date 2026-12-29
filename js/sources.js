// Sources of design data (report improvements R2, schema 5): where each design value came from, kept in
// job.tank.src by field. No imports.
export const SRC_OPTS = [['', '—'], ['nameplate', 'Nameplate'], ['drawing', 'Drawing'], ['prev', 'Previous report'], ['measured', 'Measured'], ['assumed', 'Assumed'],
  ['datasheet', 'Data sheet / data book'], ['mtr', 'Mill test report'], ['owner', 'Owner records']]; // v3.56: the tank data record's sources too
export const SRC_LABEL = Object.fromEntries(SRC_OPTS.filter(([k]) => k));
/** Design values whose source can be recorded, in the order the report lists them. */
export const SRC_FIELDS = [
  ['code', 'Construction code and edition'], ['yearBuilt', 'Year built'], ['diameter', 'Diameter'], ['height', 'Shell height'], ['courses', 'Shell courses (heights, thicknesses)'],
  ['materials', 'Materials'], ['tBottom', 'Bottom nominal thickness'], ['tAnnular', 'Annular nominal thickness'], ['bottomType', 'Bottom construction'],
  ['roof', 'Roof type and plate thickness'], ['sg', 'Product specific gravity'], ['fillH', 'Maximum fill height'], ['opTemp', 'Maximum operating temperature'], ['coating', 'Coating, CP and RPB'],
];

/** v3.56 (T4): the design values that are a field of the tank data record keep their source there (`tank.ddm[id].src`, the
 * one the Tank data page shows); the others (courses, materials, roof, coating) stay in `tank.src`. */
export const SRC_FIELD_ID = { code: 'COD-01', yearBuilt: 'IDN-07', diameter: 'GEO-01', height: 'GEO-02', tBottom: 'BTM-01', tAnnular: 'BTM-12', bottomType: 'BTM-05', sg: 'SVC-03', fillH: 'GEO-03', opTemp: 'SVC-07' };
export const srcPath = (k) => (SRC_FIELD_ID[k] ? `tank.ddm.${SRC_FIELD_ID[k]}.src` : `tank.src.${k}`);
/** The recorded source of a design value: the tank data record's first, then the older per-job list. */
export const srcOf = (tank, k) => (SRC_FIELD_ID[k] && tank?.ddm?.[SRC_FIELD_ID[k]]?.src) || tank?.src?.[k] || '';
