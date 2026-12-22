"""3b) Polymarket frente a Bet365 / Betfair Exchange / media (football-data: cuota TEMPRANA de viernes o martes por la tarde y cuota de CIERRE).
Precio de Polymarket: última operación real ANTES de viernes/martes 12:00 UTC (temprana) o antes de T−1 h (cierre). Uso: entre_casas.py <dir_datos> <dir_fd>"""
import sys, os, glob, re, math, unicodedata, datetime as dt, numpy as np, polars as pl, csv
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import mercados, est
D, FD = sys.argv[1:3]; UK = ZoneInfo('Europe/London')
M = mercados(D).filter(pl.col('dep').str.starts_with('futbol'))
H = pl.concat([pl.read_parquet(f) for f in sorted(glob.glob(f'{D}/hora_*.parquet'))]).join(M.select('mid'), on='mid', how='semi').sort('mid', 'h')
ser = {m[0]: (g['h'].to_numpy(), g['p'].to_numpy(), g['a'].to_numpy(), g['b'].to_numpy()) for m, g in H.group_by(['mid'])}


def nor(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower().replace("'", '').replace('.', ' ').replace('-', ' ')
    s = re.sub(r'\b(fc|cf|afc|sc|ac|as|ss|ssc|us|cd|ud|sd|rc|rcd|ca|club|de|calcio|1907|1909|1913|1899|04|05|1846|1910|sv|vfl|vfb|tsg|fsv|bk|sk|jk|as|kv|krc|kaa|rsc|royal|the|and|fk|spor|kulubu|real)\b', ' ', s)
    return re.sub(r'\s+', ' ', s).strip()


ALI = {'man united': 'manchester united', 'man city': 'manchester city', 'nottm forest': 'nottingham forest', 'wolves': 'wolverhampton wanderers', 'ath madrid': 'atletico madrid', 'ath bilbao': 'athletic bilbao', 'paris sg': 'paris saint germain', 'spurs': 'tottenham',
       'ein frankfurt': 'eintracht frankfurt', 'mgladbach': 'borussia monchengladbach', 'dortmund': 'borussia dortmund', 'leverkusen': 'bayer leverkusen', 'inter': 'internazionale milano', 'sociedad': 'sociedad futbol', 'espanol': 'espanyol', 'betis': 'betis balompie',
       'vallecano': 'rayo vallecano', 'celta': 'celta vigo', 'sp lisbon': 'sporting cp', 'sp braga': 'sporting braga', 'sheffield weds': 'sheffield wednesday', 'qpr': 'queens park rangers', 'st gilloise': 'union saint gilloise', 'fc koln': 'koln', 'milan': 'milan', 'psv eindhoven': 'psv', 'hertha': 'hertha berlin'}


def sim(a, b):
    a = ALI.get(a, a); A, B = set(a.split()), set(b.split())
    if not A or not B: return 0
    t = sum(max([1.0 if x == y else (0.8 if len(x) >= 4 and len(y) >= 4 and (x.startswith(y[:4]) or y.startswith(x[:4])) else 0) for y in B]) for x in A)
    return t / max(len(A), 1)


P = {}
for r in M.filter(pl.col('mt') == 'moneyline').select('kid', 'mid', 'g', 'eq1', 't', 'gi', 'L0', 'r0', 'serie').rows(named=True):
    if r['L0'] not in ('empate_si', 'eq1_si', 'eq2_si'): continue
    d = P.setdefault(r['kid'], dict(gi=r['gi'], t=r['t'], ou=None)); d[r['L0']] = (r['mid'], r['r0'], r['g'])
for r in M.filter((pl.col('mt') == 'totals') & (pl.col('l') == 2.5)).select('kid', 'mid', 'r0').rows():
    if r[0] in P: P[r[0]]['ou'] = (r[1], r[2])
P = [d for d in P.values() if all(k in d for k in ('empate_si', 'eq1_si', 'eq2_si'))]
pord = {}
for d in P: d['n1'], d['n2'] = nor(d['eq1_si'][2] or ''), nor(d['eq2_si'][2] or ''); pord.setdefault(d['gi'] // 86400, []).append(d)
num = lambda x: float(x) if x not in (None, '') else float('nan')
filas = []; nfd = 0; malos = 0
for f in sorted(glob.glob(f'{FD}/*.csv')):
    for r in csv.DictReader(open(f, encoding='utf-8-sig', errors='replace')):
        if not r.get('Date') or not r.get('FTR'): continue
        nfd += 1
        dd = dt.datetime.strptime(r['Date'] + ' ' + (r.get('Time') or '15:00'), '%d/%m/%Y %H:%M').replace(tzinfo=UK); ts = int(dd.timestamp()); h, a = nor(r['HomeTeam']), nor(r['AwayTeam'])
        best = None
        for k in (-1, 0, 1):
            for d in pord.get(ts // 86400 + k, []):
                if abs(d['gi'] - ts) > 5400: continue
                s1, s2 = sim(h, d['n1']), sim(a, d['n2'])
                if min(s1, s2) >= 0.4 and s1 + s2 > (best[0] if best else 1.25): best = (s1 + s2, d)
        if not best: continue
        d = best[1]; res = {'H': 'eq1_si', 'D': 'empate_si', 'A': 'eq2_si'}[r['FTR']]
        if d[res][1] != 1.0: malos += 1; continue
        # corte temprano: último viernes o martes 12:00 UTC anterior al partido
        u = dt.datetime.fromtimestamp(ts, dt.timezone.utc); wd = u.weekday(); back = (wd - 4) % 7 if wd in (4, 5, 6, 0) else (wd - 1) % 7
        ct = int((u - dt.timedelta(days=back)).replace(hour=12, minute=0, second=0, microsecond=0).timestamp())
        def precio(mid, corte, maxh):
            x = ser.get(mid)
            if x is None: return None
            hh = (corte - d['gi']) // 3600            # última hora COMPLETA antes del corte
            i = np.searchsorted(x[0], hh) - 1
            return None if i < 0 or hh - x[0][i] > maxh else float(x[1][i])
        filas.append(dict(f=os.path.basename(f)[:-4], ts=ts, d=d, r=r, res=r['FTR'], tem=[precio(d[k][0], ct, 24) for k in ('eq1_si', 'empate_si', 'eq2_si')] if ct < ts else [None] * 3,
                          cie=[precio(d[k][0], d['gi'] - 3600 + 3600, 6) for k in ('eq1_si', 'empate_si', 'eq2_si')], tou=precio(d['ou'][0], ct, 24) if d['ou'] and ct < ts else None, cou=precio(d['ou'][0], d['gi'], 6) if d['ou'] else None, id=len(filas), ot=[precio(d[k][0], ct - 86400 * 1, 24) for k in ('eq1_si', 'empate_si', 'eq2_si')]))
print(f'partidos football-data 2025-27: {nfd} · emparejados con Polymarket {len(filas)} · descartados por resultado distinto {malos}')
filas.sort(key=lambda x: x['ts']); N = len(filas); fase = lambda i: 0 if i < N * .5 else (1 if i < N * .75 else 2)
print('cortes:', [dt.datetime.fromtimestamp(filas[int(N * q)]['ts'], dt.timezone.utc).strftime('%Y-%m-%d') for q in (0, .5, .75, .9999)])
COLS = {'B365': ('B365H', 'B365D', 'B365A'), 'BFE': ('BFEH', 'BFED', 'BFEA'), 'Avg': ('AvgH', 'AvgD', 'AvgA'), 'Max': ('MaxH', 'MaxD', 'MaxA')}
CC = {'B365': ('B365CH', 'B365CD', 'B365CA'), 'BFE': ('BFECH', 'BFECD', 'BFECA'), 'Avg': ('AvgCH', 'AvgCD', 'AvgCA'), 'Max': ('MaxCH', 'MaxCD', 'MaxCA')}
OU = {'B365': ('B365>2.5', 'B365<2.5'), 'BFE': ('BFE>2.5', 'BFE<2.5'), 'Avg': ('Avg>2.5', 'Avg<2.5'), 'Max': ('Max>2.5', 'Max<2.5')}; OUC = {k: tuple(x.replace('>', 'C>').replace('<', 'C<') for x in v) for k, v in OU.items()}
def justa(q):
    o = np.array([num(x) for x in q]); 
    if np.isnan(o).any() or (o <= 1).any(): return None, None
    p = 1 / o; return p / p.sum(), o


# --- ¿anticipa? ---
print('\n¿Quién anticipa? (1X2 y 2,5; probabilidades sin margen; Δ = cierre − temprana). Pendiente de la regresión Δcasa ~ (Polymarket temprano − casa temprana), errores por partido')
def reg(x, y, g):
    x, y = np.array(x), np.array(y); b = (x * y).sum() / (x * x).sum(); e = y - b * x; _, inv = np.unique(g, return_inverse=True); s = np.bincount(inv, x * e); se = math.sqrt((s ** 2).sum()) / (x * x).sum(); return b, b / se, len(x)
pol = lambda v: None if any(z is None for z in v) or not 0.94 < sum(v) < 1.08 else np.array(v) / sum(v)
for casa in ('B365', 'BFE', 'Avg'):
    for nom, kp, C0, C1 in (('1X2', 'tem', COLS, CC), ('2,5', 'tou', OU, OUC)):
        X, Y, G, X2, Y2 = [], [], [], [], []; e0 = []; 
        for q in filas:
            pe, _ = justa([q['r'].get(c) for c in C0[casa]]); pc, _ = justa([q['r'].get(c) for c in C1[casa]])
            pp = pol(q[kp]) if kp == 'tem' else (np.array([q[kp], 1 - q[kp]]) if q[kp] is not None else None)
            pcl = pol(q['cie']) if kp == 'tem' else (np.array([q['cou'], 1 - q['cou']]) if q['cou'] is not None else None)
            if pe is None or pc is None or pp is None: continue
            m = 3 if kp == 'tem' else 1
            X += list((pp - pe)[:m]); Y += list((pc - pe)[:m]); G += [q['id']] * m
            if pcl is not None: X2 += list((pe - pp)[:m]); Y2 += list((pcl - pp)[:m]); e0 += [q['id']] * m
        if len(X) > 50:
            b, t, n = reg(X, Y, G); b2, t2, n2 = reg(X2, Y2, e0)
            print(f'  {casa:5s} {nom}: casa se mueve hacia Polymarket {b:+.3f} (t {t:+.1f}, n {n}) · Polymarket se mueve hacia la casa {b2:+.3f} (t {t2:+.1f}) · |dif| media {np.mean(np.abs(X))*100:.2f} pts')
# --- apostar en la casa ---
print('\nApostar en la casa cuando Polymarket × cuota ≥ 1+x (1 unidad; BFE con 5 % de comisión sobre la ganancia; una por partido y mercado: la de mayor valor)')
NOM = ['ENTRENO', 'ELEGIR', 'CIEGO']; var = 0; tab = []
for cu, kp, ko, A, O in (('TEMPRANA', 'tem', 'tou', COLS, OU), ('CIERRE', 'cie', 'cou', CC, OUC)):
    for casa in ('B365', 'BFE', 'Max'):
        for mer in ('1X2', '2,5'):
            for x in (0, .02, .04, .07, .10):
                R = [[], [], []]; CL = [[], [], []]
                for i, q in enumerate(filas):
                    cs = (A if mer == '1X2' else O)[casa]; _, o = justa([q['r'].get(c) for c in cs])
                    if o is None: continue
                    if casa == 'BFE': o = 1 + (o - 1) * .95
                    pp = pol(q[kp]) if mer == '1X2' else (np.array([q[ko], 1 - q[ko]]) if q[ko] is not None else None)
                    if pp is None: continue
                    j = int(np.argmax(pp * o))
                    if pp[j] * o[j] < 1 + x or o[j] > 8: continue
                    if mer == '1X2': g = 'HDA'[j] == q['res']
                    else: g = (int(q['r']['FTHG']) + int(q['r']['FTAG']) > 2) == (j == 0)
                    R[fase(i)].append(o[j] - 1 if g else -1.0)
                    pc, _ = justa([q['r'].get(c) for c in (CC if mer == '1X2' else OUC)['Avg']])
                    if pc is not None: CL[fase(i)].append(pc[j] * o[j] - 1)
                var += 1; s = []
                for f in range(3):
                    v = np.array(R[f]); s.append((len(v), v.mean() if len(v) else float('nan'), v.mean() / (v.std() / math.sqrt(len(v))) if len(v) > 2 and v.std() > 0 else 0, np.mean(CL[f]) if CL[f] else float('nan')))
                tab.append((cu, casa, mer, x, s))
                print(f'  {cu:8s} {casa:4s} {mer} x≥{x:.2f}: ' + ' | '.join(f'{NOM[f]} n {s[f][0]:4d} ROI {100*s[f][1]:+6.1f} % z {s[f][2]:+5.2f} (frente al cierre justo {100*s[f][3]:+5.1f} %)' for f in range(3)))
pas = [t for t in tab if t[4][0][1] > 0 and t[4][0][2] > 1 and t[4][1][1] > 0 and t[4][1][2] > 1]
print(f'variantes {var} · pasan ENTRENO+ELEGIR {len(pas)} (azar ≈ {var*.159**2:.1f}) · aprueban CIEGO {sum(1 for t in pas if t[4][2][2] > 1.65)}')
