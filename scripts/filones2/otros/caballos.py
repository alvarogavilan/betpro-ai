# Caballos PMU (Francia, 2014-2026): ¿alguna regla de forma/driver/entrenador con ROI positivo en apuesta simple (ganador o colocado)?
# El ROI es EXACTO: se usa el dividendo pari-mutuo definitivo (dividendePourUnEuro/100) cuando el caballo gana/coloca.
# Modelo: regresión logística (numpy) entrenada solo con años anteriores; reglas elegidas con años anteriores; prueba ciega año a año.
# Uso: python3 -I caballos.py
import pandas as pd, numpy as np, re, json, os, glob, collections
HERE = os.path.dirname(os.path.abspath(__file__)); SRC = '/tmp/claude-0/hf/caballos/'
C = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(SRC + 'courses-*.parquet'))])
P = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(SRC + 'participants-*.parquet'))])
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(SRC + 'rapports-*.parquet'))])
print('carreras', len(C), 'dup', C.raceKey.duplicated().sum(), 'participantes', len(P), 'dup', P.duplicated(['raceKey','numPmu']).sum())
C = C.drop_duplicates('raceKey'); P = P.drop_duplicates(['raceKey','numPmu']); R = R.drop_duplicates(['raceKey','typePari','combinaison'])
C = C[C.arriveeDefinitive & C.rapportsDefinitifsDisponibles]
P = P[(P.statut == 'PARTANT') & P.raceKey.isin(C.raceKey)].copy()
def win_of(o):
    try: return set(json.loads(o)[0])
    except Exception: return set()
C['winners'] = C.ordreArrivee.map(win_of)
SG = R[R.typePari == 'SIMPLE_GAGNANT'][['raceKey','combinaison','dividendePourUnEuro']]
SP = R[R.typePari == 'SIMPLE_PLACE'][['raceKey','combinaison','dividendePourUnEuro']]
# solo carreras con dividendos publicados de ganador y colocado
okr = set(SG.raceKey) & set(SP.raceKey)
P = P[P.raceKey.isin(okr)]
SG = SG.assign(numPmu=pd.to_numeric(SG.combinaison, errors='coerce')).dropna(subset=['numPmu']).groupby(['raceKey','numPmu']).dividendePourUnEuro.max().rename('divG')
SP = SP.assign(numPmu=pd.to_numeric(SP.combinaison, errors='coerce')).dropna(subset=['numPmu']).groupby(['raceKey','numPmu']).dividendePourUnEuro.max().rename('divP')
P = P.join(SG, on=['raceKey','numPmu']).join(SP, on=['raceKey','numPmu'])
P['win'] = P.divG.notna(); P['plc'] = P.divP.notna()
P = P.merge(C[['raceKey','discipline','specialite','distance','montantPrix','nombreDeclaresPartants','heureDepart','categorieParticularite']], on='raceKey')
P['nrun'] = P.groupby('raceKey').numPmu.transform('size')
P['year'] = P.date.str[:4].astype(int)
# musique -> últimas posiciones (0 = 10º o peor, letras = no clasificado)
TOK = re.compile(r'(\d|[DTARdtar])([amphscAMPHSC])')
def mus(s):
    if not isinstance(s, str): return []
    out = []
    for a, _ in TOK.findall(s):
        out.append(int(a) if a.isdigit() and a != '0' else 10 if a == '0' else 12)
    return out[:6]
M = P.musique.map(mus)
P['m_n'] = M.map(len)
P['m_last'] = M.map(lambda l: l[0] if l else 11)
P['m_avg3'] = M.map(lambda l: np.mean(l[:3]) if l else 11)
P['m_w5'] = M.map(lambda l: sum(1 for x in l[:5] if x == 1))
P['m_p5'] = M.map(lambda l: sum(1 for x in l[:5] if x <= 3))
P['m_fail5'] = M.map(lambda l: sum(1 for x in l[:5] if x == 12))
P['wr'] = (P.nombreVictoires + 0.5) / (P.nombreCourses + 5); P['pr'] = (P.nombrePlaces + 1) / (P.nombreCourses + 5)
P['gpr'] = np.log1p(P.gainsCarriere.fillna(0) / (P.nombreCourses + 1))
P['rider'] = P.driver.fillna('?')
P = P.sort_values(['heureDepart','raceKey','numPmu']).reset_index(drop=True)
# tasas walk-forward de jinete/driver y entrenador (solo carreras con fecha anterior)
def wf_rate(key):
    acc = collections.defaultdict(lambda: [0, 0]); out = np.zeros(len(P)); n = np.zeros(len(P))
    dates = P.date.values; keys = P[key].values; wins = P.win.values
    i = 0; N = len(P)
    while i < N:
        j = i
        while j < N and dates[j] == dates[i]: j += 1
        for k in range(i, j):
            a = acc[keys[k]]; out[k] = (a[0] + 1) / (a[1] + 10); n[k] = a[1]
        for k in range(i, j):
            a = acc[keys[k]]; a[0] += wins[k]; a[1] += 1
        i = j
    return out, n
P['r_rate'], P['r_n'] = wf_rate('rider'); P['t_rate'], P['t_n'] = wf_rate('entraineur')
# comprobación de fuga en nombreVictoires: tras ganar, ¿la siguiente carrera del caballo suma 1?
s = P[['nom','date','nombreVictoires','win']].sort_values(['nom','date'])
s['nv_next'] = s.groupby('nom').nombreVictoires.shift(-1); w = s[s.win & s.nv_next.notna()]
print('chequeo fuga nombreVictoires (debe ser ~1):', round(float((w.nv_next - w.nombreVictoires).mean()), 3))
F = ['m_last','m_avg3','m_w5','m_p5','m_fail5','wr','pr','gpr','r_rate','t_rate','nrun']
# rasgos relativos a la carrera (z dentro de la carrera)
for f in ['wr','pr','gpr','r_rate','t_rate','m_avg3','m_p5']:
    g = P.groupby('raceKey')[f]; P[f + '_z'] = (P[f] - g.transform('mean')) / (g.transform('std') + 1e-6)
F += [f + '_z' for f in ['wr','pr','gpr','r_rate','t_rate','m_avg3','m_p5']]
def fit(X, y, l2=1.0, it=25):
    X = np.c_[np.ones(len(X)), X]; b = np.zeros(X.shape[1])
    for _ in range(it):
        p = 1 / (1 + np.exp(-X @ b)); W = p * (1 - p)
        H = X.T @ (X * W[:, None]) + l2 * np.eye(len(b)); g = X.T @ (y - p) - l2 * b
        b += np.linalg.solve(H, g)
    return b
def pred(X, b): return 1 / (1 + np.exp(-(np.c_[np.ones(len(X)), X] @ b)))
YEARS = list(range(2017, 2027))
P['pw'] = np.nan
for Y in YEARS:
    tr = P[(P.year < Y) & (P.year >= Y - 3)]; te = P.year == Y
    mu, sd = tr[F].mean(), tr[F].std() + 1e-9
    b = fit(((tr[F] - mu) / sd).fillna(0).values, tr.win.values.astype(float))
    P.loc[te, 'pw'] = pred(((P.loc[te, F] - mu) / sd).fillna(0).values, b)
P = P[P.pw.notna()].copy()
P['pw_n'] = P.pw / P.groupby('raceKey').pw.transform('sum')  # normalizado por carrera
P['rk'] = P.groupby('raceKey').pw_n.rank(ascending=False, method='first')
P['gap'] = P.pw_n - P.groupby('raceKey').pw_n.transform(lambda x: x.nlargest(2).iloc[-1] if len(x) > 1 else 0)
top = P[P.rk == 1].copy()
top['retG'] = np.where(top.win, top.divG / 100, 0) - 1; top['retP'] = np.where(top.plc, top.divP / 100, 0) - 1
top['nrb'] = pd.cut(top.nrun, [0, 8, 12, 30], labels=['<=8', '9-12', '13+'])
top['gapb'] = pd.qcut(top.gap, 4, labels=['g1','g2','g3','g4'])
top['pb'] = pd.cut(top.pw_n, [0, .2, .3, .4, .5, 1], labels=['<20', '20-30', '30-40', '40-50', '50+'])
out = {'global_top1': {}, 'reglas': [], 'ciego': []}
for Y in YEARS:
    t = top[top.year == Y]
    if len(t): out['global_top1'][Y] = dict(n=len(t), aciertoG=round(100 * t.win.mean(), 1), roiG=round(100 * t.retG.mean(), 1), aciertoP=round(100 * t.plc.mean(), 1), roiP=round(100 * t.retP.mean(), 1))
print('TOP1 del modelo por año', out['global_top1'])
# rejilla de reglas: especialidad x tamaño de campo x tramo prob del modelo x mercado
recs = []
for sp in [None] + sorted(top.specialite.dropna().unique()):
    for nr in [None, '<=8', '9-12', '13+']:
        for pb in [None, '<20', '20-30', '30-40', '40-50', '50+']:
            m = np.ones(len(top), bool)
            if sp: m &= (top.specialite == sp).values
            if nr: m &= (top.nrb == nr).values
            if pb: m &= (top.pb == pb).values
            t = top[m]
            for mk in ['G', 'P']:
                g = t.groupby('year')['ret' + mk].agg(['mean', 'size'])
                recs.append(dict(esp=sp, campo=nr, prob=pb, mercado='ganador' if mk == 'G' else 'colocado', por_año={int(y): (int(r['size']), round(100 * r['mean'], 1)) for y, r in g.iterrows()}))
for Y in range(2020, 2027):
    prev = [y for y in YEARS if Y - 3 <= y < Y]
    best = []
    for r in recs:
        pa = r['por_año']
        if not all(y in pa for y in prev): continue
        n = sum(pa[y][0] for y in prev)
        if n < 600: continue
        roi = sum(pa[y][0] * pa[y][1] for y in prev) / n
        best.append((roi, min(pa[y][1] for y in prev), r))
    best.sort(key=lambda x: -x[0])
    b = best[0]
    out['ciego'].append(dict(prueba=Y, regla={k: b[2][k] for k in ['esp','campo','prob','mercado']}, roi_previo=round(b[0], 1), peor_previo=b[1], prueba_res=b[2]['por_año'].get(Y)))
    print('prueba', Y, out['ciego'][-1])
rob = [(min(v[1] for y, v in r['por_año'].items() if y >= 2018), r) for r in recs if all(r['por_año'].get(y, (0, 0))[0] >= 150 for y in range(2018, 2027))]
rob.sort(key=lambda x: -x[0])
out['robustas'] = [dict(peor=m, **r) for m, r in rob[:8]]
for m, r in rob[:8]: print('robusta', m, r['esp'], r['campo'], r['prob'], r['mercado'], r['por_año'])
json.dump(out, open(os.path.join(HERE, 'caballos.json'), 'w'), ensure_ascii=False, indent=1, default=str)
