"""t-min hand check, step 2: recalculate the t-min fixtures (imperial and metric) independently of the app's JavaScript,
from the raw inputs exported by tmin-export.mjs, and compare with the app's results. Writes tmin-handcheck.md.
Allowable stresses and joint efficiencies are inputs (Table 4.1 / 4.2 lookups); everything else is recalculated:
course elevations, fill height, t-min (API 653 §4.3.3.1 a, imperial and SI forms), the course minimum from the
Shell UT grid, years in service, corrosion rate, remaining life, status, maximum fill and hydrotest heights, the
governing course and the §6.3.2.1 / §6.3.3.2 intervals with their due dates.
Run: node tests/handcheck/tmin-export.mjs && python3 tests/handcheck/tmin_handcheck.py
"""
import json, math, os, datetime, re

HERE = os.path.dirname(__file__)
D = json.load(open(os.path.join(HERE, 'tmin-inputs.json')))
IN, FT = 25.4, 304.8
rows = []


def chk(part, q, hand, appv, unit='', tol=1e-6):
    if appv == 'inf':
        appv = math.inf
    if hand is None or appv is None:
        ok = hand is None and appv is None
    elif isinstance(hand, str):
        ok = hand == appv
    elif math.isinf(hand) or (isinstance(appv, float) and math.isinf(appv)):
        ok = hand == appv
    else:
        ok = abs(hand - appv) <= tol * max(1, abs(appv))
    rows.append((part, q, hand, appv, unit, ok))


def num(v):
    return None if v is None or v == '' else float(v)


def pos(v):
    n = num(v)
    return n if n is not None and n > 0 else None


def add_years(iso, years):
    y, m, d = (int(x) for x in iso.split('-'))
    whole = math.floor(years)
    t = datetime.date(y + whole, m, d) + datetime.timedelta(days=round((years - whole) * 365.25))
    return t.isoformat()


def life(tnom, prev, act, tmin, yrs, svc):
    base = prev if prev is not None else tnom
    years = yrs if prev is not None else (yrs if yrs is not None else svc)
    cr = max(0.0, (base - act) / years) if base is not None and act is not None and years is not None else None
    rca = act - tmin if act is not None and tmin is not None else None
    rl = None if rca is None or cr is None else 0.0 if rca <= 0 else math.inf if cr == 0 else rca / cr
    return base, years, cr, rca, rl


for name, d in D.items():
    A, T, TM = d['app'], d['tank'], d['tmin']
    metric = d['units'] == 'metric'
    tu, bu = ('mm', 'm') if metric else ('in', 'ft')
    ts = (lambda v: v) if metric else (lambda v: None if v is None else v / IN)
    bs = (lambda v: None if v is None else v / 1000) if metric else (lambda v: None if v is None else v / FT)
    P = name

    # years in service: entered, else inspection year less the year built
    svc = pos(TM.get('yrs'))
    if svc is None:
        m = re.search(r'\b(1[89]\d\d|2\d\d\d)\b', str(T.get('yearBuilt') or ''))
        iy = d['inspDate'][:4]
        svc = int(iy) - int(m.group(1)) if m and iy.isdigit() and int(iy) > int(m.group(1)) else None
    chk(P, 'years in service', svc, A['svc']['years'], 'yr')

    # course elevations and the fill height
    z, el = 0.0, []
    for c in d['courses']:
        el.append((z, z + c['h']))
        z += c['h']
    H = z
    fill = pos(T.get('fillH')) or H
    Dmm, G = T['diameter'], num(T['sg'])
    chk(P, 'shell height', bs(H), bs(A['B']['H']), bu)

    hand_rows = []
    for i, c in enumerate(d['courses']):
        no = i + 1
        z0, z1 = el[i]
        Sd, St, E = c['Sd'], c['St'], c['E']
        if metric:
            tcalc = max(4.9 * (Dmm / 1000) * max(0.0, (fill - z0) / 1000 - 0.3) * G / (c['SdMPa'] * E), 2.5)
        else:
            tcalc = max(2.6 * max(0.0, (fill - z0) / FT - 1) * (Dmm / FT) * G / (Sd * E), 0.1) * IN
        tmin = pos(c.get('tMin')) or tcalc
        ac = A['courses'][i]
        chk(P, f'course {no} t-min calculated', ts(tcalc), ts(ac['tMinCalc']), tu)
        chk(P, f'course {no} t-min used', ts(tmin), ts(ac['tMin']), tu)
        # minimum reading: typed, else the lowest grid reading in the course
        e = TM['shell'].get(c['id'], {})
        g = [v for (zz, v) in d['grid'] if z0 - 1e-6 <= zz < z1 - 1e-6 and v is not None]
        act = num(e.get('act')) if e.get('act') is not None else (min(g) if g else None)
        chk(P, f'course {no} minimum reading', ts(act), ts(ac['act']), tu)
        base, years, cr, rca, rl = life(pos(c.get('tNom')), pos(e.get('prev')), act, tmin, pos(e.get('yrs')), svc)
        chk(P, f'course {no} CR', ts(cr), ts(ac['cr']), tu + '/yr')
        chk(P, f'course {no} RL', rl, ac['rl'], 'yr')
        status = '' if act is None else 'fail' if act < 0.6 * tmin - 1e-9 else 'below' if act < tmin - 1e-9 else 'ok'
        chk(P, f'course {no} status', status, ac['status'])
        # fill heights from the minimum reading, measured from the tank bottom
        if metric:
            prod = ((c['SdMPa'] * E * act) / (4.9 * (Dmm / 1000) * G) + 0.3) * 1000 + z0
            hyd = ((c['StMPa'] * E * act) / (4.9 * (Dmm / 1000)) + 0.3) * 1000 + z0
        else:
            prod = ((Sd * E * act / IN) / (2.6 * (Dmm / FT) * G) + 1) * FT + z0
            hyd = ((St * E * act / IN) / (2.6 * (Dmm / FT)) + 1) * FT + z0
        chk(P, f'course {no} maximum product fill', bs(prod), bs(ac['fillProd']), bu)
        chk(P, f'course {no} hydrostatic test height', bs(hyd), bs(ac['fillHydro']), bu)
        hand_rows.append(dict(no=no, rl=rl, cr=cr, rca=rca, act=act))

    # governing course (shortest remaining life) and the intervals
    rated = [r for r in hand_rows if r['act'] is not None]
    gov = min(rated, key=lambda r: math.inf if r['rl'] is None else r['rl']) if rated else None
    chk(P, 'governing course', gov['no'] if gov else None, A['gov']['course'] if A['gov'] else None)
    if gov and gov['cr'] is not None:
        q = lambda k: math.inf if gov['cr'] == 0 else max(0.0, gov['rca']) / (k * gov['cr'])
        ut, ext = min(15, q(2)), min(5, q(4))
    else:
        ut, ext = 5, 5
    chk(P, 'UT thickness interval (§6.3.3.2)', ut, A['intervals']['ut']['years'], 'yr')
    chk(P, 'external interval (§6.3.2.1)', ext, A['intervals']['ext']['years'], 'yr')
    chk(P, 'UT thickness due date', add_years(d['inspDate'], ut), A['intervals']['ut']['date'])
    chk(P, 'external due date', add_years(d['inspDate'], ext), A['intervals']['ext']['date'])

    # other components (t-min entered)
    for j, x in enumerate(TM['lines']):
        al = A['lines'][j]
        act, tmin = num(x.get('act')), pos(x.get('tMin'))
        base, years, cr, rca, rl = life(pos(x.get('tNom')), pos(x.get('prev')), act, tmin, pos(x.get('yrs')), svc)
        chk(P, f'{x["comp"]}: CR', ts(cr), ts(al['cr']), tu + '/yr')
        chk(P, f'{x["comp"]}: RL', rl, al['rl'], 'yr')
        chk(P, f'{x["comp"]}: status', '' if act is None or tmin is None else 'low' if act < tmin - 1e-9 else 'ok', al['status'])


# ---------------------------------------------------------------- floor (API 653 §4.4.5, repair scenarios)
for name, d in D.items():
    F = d['tmin'].get('floor') or {}
    if not F.get('on'):
        continue
    P = name + ' floor'
    T, C, lim = d['tank'], d['calc'], d['floorLimits']
    metric = d['units'] == 'metric'
    tu = 'mm' if metric else 'in'
    ts = (lambda v: v) if metric else (lambda v: None if v is None else v / IN)
    svc = D[name]['app']['svc']['years']
    Or, thr = float(C['Or']), num(C.get('mflThresholdPct'))
    tB = num(T['tBottom']); tA = num(T.get('tAnnular')) or tB
    nom = {'bottom': tB, 'annular': tA if F.get('annular') else tB}
    nom['critical'] = nom['annular'] if F.get('annular') else tB
    base = 'annular' if F.get('annular') else 'bottom'
    areas = ['bottom'] + (['annular'] if F.get('annular') else []) + (['critical'] if any(l['area'] == 'critical' for l in F['locs']) else [])
    locs = []
    for l in F['locs']:
        a = l['area'] if l['area'] in nom and (l['area'] != 'annular' or F.get('annular')) else 'bottom'
        loss = max(0.0, nom[a] - l['rem'])
        locs.append(dict(id=l['id'], label=l['label'], area=a, rem=l['rem'], top=loss if l['side'] == 'ps' else 0.0, bot=loss if l['side'] == 'ss' else 0.0, limit=lim[a]))
    for i, sc in enumerate(F['sc']):
        app = d['floorApp']['scenarios'][i]
        q = f'{sc["name"]}: '
        thr_rate = max(nom['bottom'], nom['annular']) * thr / 100 / svc if F.get('mfl') and not sc['cp'] and thr and svc else 0.0

        def rates(rep):
            st = max([l['top'] / svc for l in locs if l['id'] not in rep] + [0.0])
            up = max([l['bot'] / svc for l in locs] + [thr_rate])   # soil side under a patch keeps its rate
            if sc['lining']:
                st = 0.0
            if sc['cp']:
                up = 0.0
            return st, up

        rep = set()
        if sc['rule'] == 'below' and sc.get('below'):
            rep = {l['id'] for l in locs if l['rem'] < sc['below'] - 1e-9}
        if sc['rule'] == 'target':
            auto = []
            while True:
                k = sum(rates(rep))
                fails = [(l['rem'] - Or * k - l['limit'], l) for l in locs if l['id'] not in rep and l['rem'] - Or * k - l['limit'] < -1e-9]
                if not fails:
                    break
                w = min(fails, key=lambda x: x[0])[1]
                rep.add(w['id']); auto.append(w)
            def passes(rset):
                k = sum(rates(rset))
                return all(l['id'] in rset or l['rem'] - Or * k - l['limit'] >= -1e-9 for l in locs)
            for w in sorted(auto, key=lambda l: -l['rem']):
                rep.discard(w['id'])
                if not passes(rep):
                    rep.add(w['id'])
        st, up = rates(rep); K = st + up
        chk(P, q + 'repaired', ','.join(sorted(l['label'] for l in locs if l['id'] in rep)), ','.join(sorted(l['label'] for l in app['repaired'])))
        chk(P, q + 'StPr', ts(st), ts(app['StPr']), tu + '/yr')
        chk(P, q + 'UPr', ts(up), ts(app['UPr']), tu + '/yr')
        life = math.inf
        for ak in areas:
            un = [l for l in locs if l['id'] not in rep and (l['area'] == ak or (l['area'] == 'critical' and ak == base))]
            RT = min([nom[ak]] + [l['rem'] for l in un]) if un else nom[ak]
            MRT = RT - Or * K
            orm = max(0.0, (RT - lim[ak]) / K) if K > 0 else (math.inf if RT >= lim[ak] - 1e-9 else 0.0)
            aa = next(a for a in app['areas'] if a['k'] == ak)
            chk(P, q + f'{ak} RT', ts(RT), ts(aa['RT']), tu)
            chk(P, q + f'{ak} MRT at Or', ts(MRT), ts(aa['MRT']), tu)
            chk(P, q + f'{ak} largest Or', orm, aa['OrMax'], 'yr')
            life = min(life, orm)
        chk(P, q + 'remaining life', life, app['life'], 'yr')
        cap = 30 if d.get('rpb') else 20
        iv = min(cap, life)
        chk(P, q + 'next internal (§6.4.2.2.1)', iv, app['interval'], 'yr')
        chk(P, q + 'due date', add_years(d['inspDate'], iv), app['due'])


def show(v):
    if v is None:
        return '—'
    if isinstance(v, str):
        return v
    if math.isinf(v):
        return '∞ (no loss)'
    return f'{v:.6g}'


ok = sum(1 for r in rows if r[5])
lines = ['# t-min and remaining life hand check (v3.44)', '',
         'Independent recalculation of the t-min fixtures, including the floor repair scenarios (API 653 §4.4.5), (`tests/tmin/tmin-imperial.json`, `tests/tmin/tmin-metric.json`) by `tmin_handcheck.py` from the raw inputs, compared with the app (`js/tmin.js`). Allowable stresses, joint efficiencies and the floor area limits are taken from the app as inputs (table lookups and the §4.4.5.4 / §4.4.6 rules, checked in R5).', '',
         f'**{ok} of {len(rows)} values agree.**', '',
         '| Fixture | Quantity | Hand | App | Unit | |', '|---|---|---|---|---|---|']
for p, q, hv, av, u_, k in rows:
    lines.append(f'| {p} | {q} | {show(hv)} | {show(math.inf if av == "inf" else av)} | {u_} | {"✓" if k else "✗"} |')
open(os.path.join(HERE, 'tmin-handcheck.md'), 'w').write('\n'.join(lines) + '\n')
print(f'{ok} of {len(rows)} values agree')
if ok != len(rows):
    for r in rows:
        if not r[5]:
            print('DIFF', r)
    raise SystemExit(1)
