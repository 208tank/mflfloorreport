# t-min and remaining life hand check (v3.44)

Independent recalculation of the t-min fixtures, including the floor repair scenarios (API 653 §4.4.5), (`tests/tmin/tmin-imperial.json`, `tests/tmin/tmin-metric.json`) by `tmin_handcheck.py` from the raw inputs, compared with the app (`js/tmin.js`). Allowable stresses, joint efficiencies and the floor area limits are taken from the app as inputs (table lookups and the §4.4.5.4 / §4.4.6 rules, checked in R5).

**139 of 139 values agree.**

| Fixture | Quantity | Hand | App | Unit | |
|---|---|---|---|---|---|
| imperial | years in service | 30 | 30 | yr | ✓ |
| imperial | shell height | 32 | 32 | ft | ✓ |
| imperial | course 1 t-min calculated | 0.152924 | 0.152924 | in | ✓ |
| imperial | course 1 t-min used | 0.152924 | 0.152924 | in | ✓ |
| imperial | course 1 minimum reading | 0.28 | 0.28 | in | ✓ |
| imperial | course 1 CR | 0.00108333 | 0.00108333 | in/yr | ✓ |
| imperial | course 1 RL | 117.301 | 117.301 | yr | ✓ |
| imperial | course 1 status | ok | ok |  | ✓ |
| imperial | course 1 maximum product fill | 57.7602 | 57.7602 | ft | ✓ |
| imperial | course 1 hydrostatic test height | 54.1462 | 54.1462 | ft | ✓ |
| imperial | course 2 t-min calculated | 0.11346 | 0.11346 | in | ✓ |
| imperial | course 2 t-min used | 0.11346 | 0.11346 | in | ✓ |
| imperial | course 2 minimum reading | 0.231 | 0.231 | in | ✓ |
| imperial | course 2 CR | 0.000633333 | 0.000633333 | in/yr | ✓ |
| imperial | course 2 RL | 185.59 | 185.59 | yr | ✓ |
| imperial | course 2 status | ok | ok |  | ✓ |
| imperial | course 2 maximum product fill | 55.8271 | 55.8271 | ft | ✓ |
| imperial | course 2 hydrostatic test height | 52.8456 | 52.8456 | ft | ✓ |
| imperial | course 3 t-min calculated | 0.1 | 0.1 | in | ✓ |
| imperial | course 3 t-min used | 0.1 | 0.1 | in | ✓ |
| imperial | course 3 minimum reading | 0.18 | 0.18 | in | ✓ |
| imperial | course 3 CR | 0.006 | 0.006 | in/yr | ✓ |
| imperial | course 3 RL | 13.3333 | 13.3333 | yr | ✓ |
| imperial | course 3 status | ok | ok |  | ✓ |
| imperial | course 3 maximum product fill | 57.1946 | 57.1946 | ft | ✓ |
| imperial | course 3 hydrostatic test height | 51.8923 | 51.8923 | ft | ✓ |
| imperial | course 4 t-min calculated | 0.1 | 0.1 | in | ✓ |
| imperial | course 4 t-min used | 0.1 | 0.1 | in | ✓ |
| imperial | course 4 minimum reading | 0.186 | 0.186 | in | ✓ |
| imperial | course 4 CR | 5e-05 | 5e-05 | in/yr | ✓ |
| imperial | course 4 RL | 1720 | 1720 | yr | ✓ |
| imperial | course 4 status | ok | ok |  | ✓ |
| imperial | course 4 maximum product fill | 66.5344 | 66.5344 | ft | ✓ |
| imperial | course 4 hydrostatic test height | 61.0554 | 61.0554 | ft | ✓ |
| imperial | governing course | 3 | 3 |  | ✓ |
| imperial | UT thickness interval (§6.3.3.2) | 6.66667 | 6.66667 | yr | ✓ |
| imperial | external interval (§6.3.2.1) | 3.33333 | 3.33333 | yr | ✓ |
| imperial | UT thickness due date | 2033-08-01 | 2033-08-01 |  | ✓ |
| imperial | external due date | 2030-04-02 | 2030-04-02 |  | ✓ |
| imperial | Fixed roof plate: CR | 0.00225 | 0.00225 | in/yr | ✓ |
| imperial | Fixed roof plate: RL | 13.3333 | 13.3333 | yr | ✓ |
| imperial | Fixed roof plate: status | ok | ok |  | ✓ |
| imperial | Nozzle N2 neck: CR | 0.006 | 0.006 | in/yr | ✓ |
| imperial | Nozzle N2 neck: RL | 0 | 0 | yr | ✓ |
| imperial | Nozzle N2 neck: status | low | low |  | ✓ |
| imperial | Patch P-1: CR | 0 | 0 | in/yr | ✓ |
| imperial | Patch P-1: RL | ∞ (no loss) | ∞ (no loss) | yr | ✓ |
| imperial | Patch P-1: status | ok | ok |  | ✓ |
| metric | years in service | 22 | 22 | yr | ✓ |
| metric | shell height | 9.6 | 9.6 | m | ✓ |
| metric | course 1 t-min calculated | 3.53043 | 3.53043 | mm | ✓ |
| metric | course 1 t-min used | 3.53043 | 3.53043 | mm | ✓ |
| metric | course 1 minimum reading | 7.1 | 7.1 | mm | ✓ |
| metric | course 1 CR | 0.0409091 | 0.0409091 | mm/yr | ✓ |
| metric | course 1 RL | 87.256 | 87.256 | yr | ✓ |
| metric | course 1 status | ok | ok |  | ✓ |
| metric | course 1 maximum product fill | 17.7964 | 17.7964 | m | ✓ |
| metric | course 1 hydrostatic test height | 19.5714 | 19.5714 | m | ✓ |
| metric | course 2 t-min calculated | 2.5 | 2.5 | mm | ✓ |
| metric | course 2 t-min used | 2.5 | 2.5 | mm | ✓ |
| metric | course 2 minimum reading | 2.2 | 2.2 | mm | ✓ |
| metric | course 2 CR | 0.172727 | 0.172727 | mm/yr | ✓ |
| metric | course 2 RL | 0 | 0 | yr | ✓ |
| metric | course 2 status | below | below |  | ✓ |
| metric | course 2 maximum product fill | 8.92143 | 8.92143 | m | ✓ |
| metric | course 2 hydrostatic test height | 9.47143 | 9.47143 | m | ✓ |
| metric | course 3 t-min calculated | 2.5 | 2.5 | mm | ✓ |
| metric | course 3 t-min used | 2.5 | 2.5 | mm | ✓ |
| metric | course 3 minimum reading | 6 | 6 | mm | ✓ |
| metric | course 3 CR | 0 | 0 | mm/yr | ✓ |
| metric | course 3 RL | ∞ (no loss) | ∞ (no loss) | yr | ✓ |
| metric | course 3 status | ok | ok |  | ✓ |
| metric | course 3 maximum product fill | 22.9857 | 22.9857 | m | ✓ |
| metric | course 3 hydrostatic test height | 23.5571 | 23.5571 | m | ✓ |
| metric | governing course | 2 | 2 |  | ✓ |
| metric | UT thickness interval (§6.3.3.2) | 0 | 0 | yr | ✓ |
| metric | external interval (§6.3.2.1) | 0 | 0 | yr | ✓ |
| metric | UT thickness due date | 2026-11-20 | 2026-11-20 |  | ✓ |
| metric | external due date | 2026-11-20 | 2026-11-20 |  | ✓ |
| imperial floor | As found: repaired |  |  |  | ✓ |
| imperial floor | As found: StPr | 0.00266667 | 0.00266667 | in/yr | ✓ |
| imperial floor | As found: UPr | 0.00433333 | 0.00433333 | in/yr | ✓ |
| imperial floor | As found: bottom RT | 0.12 | 0.12 | in | ✓ |
| imperial floor | As found: bottom MRT at Or | 0.05 | 0.05 | in | ✓ |
| imperial floor | As found: bottom largest Or | 2.85714 | 2.85714 | yr | ✓ |
| imperial floor | As found: annular RT | 0.24 | 0.24 | in | ✓ |
| imperial floor | As found: annular MRT at Or | 0.17 | 0.17 | in | ✓ |
| imperial floor | As found: annular largest Or | 10 | 10 | yr | ✓ |
| imperial floor | As found: critical RT | 0.26 | 0.26 | in | ✓ |
| imperial floor | As found: critical MRT at Or | 0.19 | 0.19 | in | ✓ |
| imperial floor | As found: critical largest Or | 12.8571 | 12.8571 | yr | ✓ |
| imperial floor | As found: remaining life | 2.85714 | 2.85714 | yr | ✓ |
| imperial floor | As found: next internal (§6.4.2.2.1) | 2.85714 | 2.85714 | yr | ✓ |
| imperial floor | As found: due date | 2029-10-10 | 2029-10-10 |  | ✓ |
| imperial floor | Repair for Or: repaired | F2,F3 | F2,F3 |  | ✓ |
| imperial floor | Repair for Or: StPr | 0.00266667 | 0.00266667 | in/yr | ✓ |
| imperial floor | Repair for Or: UPr | 0.00433333 | 0.00433333 | in/yr | ✓ |
| imperial floor | Repair for Or: bottom RT | 0.17 | 0.17 | in | ✓ |
| imperial floor | Repair for Or: bottom MRT at Or | 0.1 | 0.1 | in | ✓ |
| imperial floor | Repair for Or: bottom largest Or | 10 | 10 | yr | ✓ |
| imperial floor | Repair for Or: annular RT | 0.24 | 0.24 | in | ✓ |
| imperial floor | Repair for Or: annular MRT at Or | 0.17 | 0.17 | in | ✓ |
| imperial floor | Repair for Or: annular largest Or | 10 | 10 | yr | ✓ |
| imperial floor | Repair for Or: critical RT | 0.26 | 0.26 | in | ✓ |
| imperial floor | Repair for Or: critical MRT at Or | 0.19 | 0.19 | in | ✓ |
| imperial floor | Repair for Or: critical largest Or | 12.8571 | 12.8571 | yr | ✓ |
| imperial floor | Repair for Or: remaining life | 10 | 10 | yr | ✓ |
| imperial floor | Repair for Or: next internal (§6.4.2.2.1) | 10 | 10 | yr | ✓ |
| imperial floor | Repair for Or: due date | 2036-11-30 | 2036-11-30 |  | ✓ |
| imperial floor | Repair and line: repaired | F2 | F2 |  | ✓ |
| imperial floor | Repair and line: StPr | 0 | 0 | in/yr | ✓ |
| imperial floor | Repair and line: UPr | 0.00433333 | 0.00433333 | in/yr | ✓ |
| imperial floor | Repair and line: bottom RT | 0.16 | 0.16 | in | ✓ |
| imperial floor | Repair and line: bottom MRT at Or | 0.116667 | 0.116667 | in | ✓ |
| imperial floor | Repair and line: bottom largest Or | 13.8462 | 13.8462 | yr | ✓ |
| imperial floor | Repair and line: annular RT | 0.24 | 0.24 | in | ✓ |
| imperial floor | Repair and line: annular MRT at Or | 0.196667 | 0.196667 | in | ✓ |
| imperial floor | Repair and line: annular largest Or | 16.1538 | 16.1538 | yr | ✓ |
| imperial floor | Repair and line: critical RT | 0.26 | 0.26 | in | ✓ |
| imperial floor | Repair and line: critical MRT at Or | 0.216667 | 0.216667 | in | ✓ |
| imperial floor | Repair and line: critical largest Or | 20.7692 | 20.7692 | yr | ✓ |
| imperial floor | Repair and line: remaining life | 13.8462 | 13.8462 | yr | ✓ |
| imperial floor | Repair and line: next internal (§6.4.2.2.1) | 13.8462 | 13.8462 | yr | ✓ |
| imperial floor | Repair and line: due date | 2040-10-05 | 2040-10-05 |  | ✓ |
| imperial floor | All below 0.18 in, CP: repaired | F1,F2,F3 | F1,F2,F3 |  | ✓ |
| imperial floor | All below 0.18 in, CP: StPr | 0.00175 | 0.00175 | in/yr | ✓ |
| imperial floor | All below 0.18 in, CP: UPr | 0 | 0 | in/yr | ✓ |
| imperial floor | All below 0.18 in, CP: bottom RT | 0.2 | 0.2 | in | ✓ |
| imperial floor | All below 0.18 in, CP: bottom MRT at Or | 0.1825 | 0.1825 | in | ✓ |
| imperial floor | All below 0.18 in, CP: bottom largest Or | 57.1429 | 57.1429 | yr | ✓ |
| imperial floor | All below 0.18 in, CP: annular RT | 0.24 | 0.24 | in | ✓ |
| imperial floor | All below 0.18 in, CP: annular MRT at Or | 0.2225 | 0.2225 | in | ✓ |
| imperial floor | All below 0.18 in, CP: annular largest Or | 40 | 40 | yr | ✓ |
| imperial floor | All below 0.18 in, CP: critical RT | 0.26 | 0.26 | in | ✓ |
| imperial floor | All below 0.18 in, CP: critical MRT at Or | 0.2425 | 0.2425 | in | ✓ |
| imperial floor | All below 0.18 in, CP: critical largest Or | 51.4286 | 51.4286 | yr | ✓ |
| imperial floor | All below 0.18 in, CP: remaining life | 40 | 40 | yr | ✓ |
| imperial floor | All below 0.18 in, CP: next internal (§6.4.2.2.1) | 20 | 20 | yr | ✓ |
| imperial floor | All below 0.18 in, CP: due date | 2046-12-01 | 2046-12-01 |  | ✓ |
