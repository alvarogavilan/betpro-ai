"""Gran cálculo · MLB (2010-2021) y baloncesto NCAA (2007-2021) con las cuotas históricas de SportsBookReview.
MLB: se apuesta a la cuota de APERTURA (moneyline); rasgos: Elo de equipo, carreras a favor/en contra (últimos 10),
lanzador abridor (carreras que encajó su equipo en sus últimas 5 salidas), descanso.
NCAA: se apuesta a la moneyline de CIERRE (la única que trae el archivo); rasgos: Elo, margen medio (últimos 8), ritmo.
Uso: python3 -I sbr.py <dir xlsx> <salida.json>"""
import sys, os, glob, re, json
from collections import defaultdict, deque
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import predecir, examinar, aprueba
DIR, OUT = sys.argv[1:3]
LOG = []
def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)
def dec(ml):
    try: ml = float(ml)
    except Exception: return np.nan
    if ml >= 100: return 1 + ml / 100
    if ml <= -100: return 1 + 100 / -ml
    return np.nan
def fecha(mmdd, ano_ini, liga):
    mmdd = int(mmdd); m, d = mmdd // 100, mmdd % 100
    y = ano_ini if (liga == 'mlb' or m >= 8) else ano_ini + 1
    try: return pd.Timestamp(year=y, month=m, day=d)
    except Exception: return pd.NaT

def pares(liga):
    out = []
    for f in sorted(glob.glob(os.path.join(DIR, f'{liga}-*.xlsx'))):
        a = int(re.search(r'(\d{4})', os.path.basename(f)).group(1)); d = pd.read_excel(f)
        d = d[d.VH.isin(['V', 'H', 'N'])].reset_index(drop=True)
        for i in range(0, len(d) - 1, 2):
            v, h = d.iloc[i], d.iloc[i + 1]
            out.append(dict(f=fecha(v.Date, a, liga), temp=a, vis=v.Team, loc=h.Team, gv=v.Final, gl=h.Final,
                            ov=v.get('Open'), ol=h.get('Open'), cv=v.get('Close') if liga == 'mlb' else v.get('ML'), cl=h.get('Close') if liga == 'mlb' else h.get('ML'),
                            pv=v.get('Pitcher', ''), pl=h.get('Pitcher', '')))
    X = pd.DataFrame(out).dropna(subset=['f']).sort_values('f').reset_index(drop=True)
    X['gv'] = pd.to_numeric(X.gv, errors='coerce'); X['gl'] = pd.to_numeric(X.gl, errors='coerce'); return X.dropna(subset=['gv', 'gl'])

def rasgos(X, liga):
    E = defaultdict(lambda: 1500.0); RF = defaultdict(lambda: deque(maxlen=10 if liga == 'mlb' else 8)); RA = defaultdict(lambda: deque(maxlen=10 if liga == 'mlb' else 8))
    PIT = defaultdict(lambda: deque(maxlen=5)); UL = {}; cols = defaultdict(list)
    for r in X.itertuples():
        a, b = r.loc, r.vis
        cols['elo'].append(E[a] - E[b] + (24 if liga == 'mlb' else 80))
        for k, t in (('l', a), ('v', b)):
            cols['rf_' + k].append(np.mean(RF[t]) if len(RF[t]) >= 4 else np.nan); cols['ra_' + k].append(np.mean(RA[t]) if len(RA[t]) >= 4 else np.nan)
            cols['desc_' + k].append(min((r.f - UL[t]).days, 10) if t in UL else np.nan)
        cols['pit_l'].append(np.mean(PIT[r.pl]) if liga == 'mlb' and len(PIT[r.pl]) >= 2 else np.nan)
        cols['pit_v'].append(np.mean(PIT[r.pv]) if liga == 'mlb' and len(PIT[r.pv]) >= 2 else np.nan)
        p = 1 / (1 + 10 ** (-(E[a] - E[b] + (24 if liga == 'mlb' else 80)) / 400)); s = float(r.gl > r.gv)
        k = (6 if liga == 'mlb' else 20) * (1 + abs(r.gl - r.gv)) ** (0.3 if liga == 'mlb' else 0.5)
        E[a] += k * (s - p); E[b] -= k * (s - p)
        RF[a].append(r.gl); RA[a].append(r.gv); RF[b].append(r.gv); RA[b].append(r.gl); UL[a] = UL[b] = r.f
        if liga == 'mlb': PIT[r.pl].append(r.gv); PIT[r.pv].append(r.gl)
    for k, v in cols.items(): X['X_' + k] = v
    X['X_dif'] = (X.X_rf_l - X.X_ra_l) - (X.X_rf_v - X.X_ra_v)
    if liga == 'mlb': X['X_pit'] = X.X_pit_v - X.X_pit_l
    return X

R = {'familias': {}}
for liga, col_q, mom in (('mlb', ('ol', 'ov'), 'apertura'), ('mlb', ('cl', 'cv'), 'cierre'), ('ncaa-basketball', ('cl', 'cv'), 'cierre')):
    X = rasgos(pares(liga), liga)
    X['q_L'], X['q_V'] = X[col_q[0]].map(dec), X[col_q[1]].map(dec)
    X = X.dropna(subset=['q_L', 'q_V']); X = X[(X.q_L > 1) & (X.q_V > 1)]
    il, iv = 1 / X.q_L, 1 / X.q_V; X = X[((il + iv) > 1.0) & ((il + iv) < 1.15)]   # fuera cuotas imposibles (errores del archivo)
    il, iv = 1 / X.q_L, 1 / X.q_V; X['p_L'], X['p_V'] = il / (il + iv), iv / (il + iv)
    X['y'] = np.where(X.gl > X.gv, 0, np.where(X.gl < X.gv, 1, -1)); X['t'] = X.temp
    P(f'== {liga} · {mom}: {len(X)} partidos {X.f.min().date()}..{X.f.max().date()}')
    feats = [c for c in X.columns if c.startswith('X_')]
    Pr = predecir(X, ['L', 'V'], feats, t_min_train=3, min_train=3000, log=P, nombre=f'{liga} {mom}')
    ts = sorted(Pr.t.unique()); n = len(ts); el = (ts[0], ts[n // 2]); ci = ts[n // 2 + 1]
    P(f'  elegir {el[0]}-{el[1]} · ciego {ci}-{ts[-1]}')
    R['familias'].update(examinar(Pr, el, ci, f'{liga} {mom}', log=P))
R['aprueban'] = {k: v for k, v in R['familias'].items() if aprueba(v)}; R['log'] = LOG
P('APRUEBAN:', list(R['aprueban']) or 'ninguna')
json.dump(R, open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
