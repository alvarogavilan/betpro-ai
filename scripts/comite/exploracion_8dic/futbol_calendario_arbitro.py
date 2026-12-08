import glob, os, math, sys, numpy as np, pandas as pd, warnings; warnings.filterwarnings('ignore')
L = []
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.csv'))):
    try: d = pd.read_csv(f, encoding='latin-1', on_bad_lines='skip')
    except Exception: continue
    d['div'] = os.path.basename(f).split('_')[0]; L.append(d)
X = pd.concat(L, ignore_index=True).dropna(subset=['HomeTeam', 'FTHG', 'FTAG'])
X['fe'] = pd.to_datetime(X.Date, dayfirst=True, errors='coerce'); X = X.dropna(subset=['fe']).sort_values('fe').reset_index(drop=True)
X['y'] = X.fe.dt.year + (X.fe.dt.month >= 7)
num = lambda c: pd.to_numeric(X.get(c), errors='coerce')
qo = num('B365>2.5').fillna(num('Avg>2.5') * 0.98).fillna(num('BbAv>2.5') * 0.98); qu = num('B365<2.5').fillna(num('Avg<2.5') * 0.98).fillna(num('BbAv<2.5') * 0.98)
qh, qd, qa = num('B365H'), num('B365D'), num('B365A'); tg = X.FTHG + X.FTAG
P = {'menos': np.where(tg <= 2, qu - 1, -1.), 'más': np.where(tg >= 3, qo - 1, -1.), 'empate': np.where(X.FTHG == X.FTAG, qd - 1, -1.),
     'local': np.where(X.FTHG > X.FTAG, qh - 1, -1.), 'visitante': np.where(X.FTHG < X.FTAG, qa - 1, -1.)}
T = [(X.y <= 2014).values, X.y.between(2015, 2019).values, (X.y >= 2020).values]
def zr(x):
    x = x[~np.isnan(x)]; n = len(x)
    if n < 60: return n, float('nan'), 0.
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)
APR = []; NF = 0
def fam(nom, vs, mk, T=T):
    global NF; NF += 1; fil = [(et, *[zr(P[mk][m.fillna(False).values & t]) for t in T]) for et, m in vs]
    ok = [x for x in fil if x[1][2] > 1 and x[2][2] > 1]
    if ok:
        et, a, b, c = max(ok, key=lambda x: x[2][2]); ap = c[1] > 0 and c[2] > 1.65
        print(('✅ APRUEBA ' if ap else '✗ elegida, falla a ciegas ') + f'{nom} → {mk} «{et}»: entreno {a[1]:+.1f}% elegir {b[1]:+.1f}% CIEGO {c[1]:+.1f}% (n {c[0]}, z {c[2]:+.2f})')
        if ap: APR.append((nom, mk, et))
wd = X.fe.dt.weekday; hora = pd.to_datetime(X.get('Time'), format='%H:%M', errors='coerce').dt.hour; mes = X.fe.dt.month; dia = X.fe.dt.day
for mk in P:
    fam('entre semana (mar-jue)', [('mar-jue', wd.isin([1, 2, 3])), ('lunes', wd == 0), ('viernes', wd == 4)], mk)
    fam('fiestas de Navidad', [('26 dic-2 ene', ((mes == 12) & (dia >= 26)) | ((mes == 1) & (dia <= 2)))], mk)
    fam('primera jornada (agosto)', [('agosto', mes == 8), ('jul-ago', mes.isin([7, 8]))], mk)
    fam('última semana de temporada', [('mayo ≥20', (mes == 5) & (dia >= 20))], mk)
    # hora: solo desde que existe la columna (2019+): entreno 2019-21, elegir 2022-23, ciego 2024+
    TH = [X.y.between(2019, 2021).values, X.y.between(2022, 2023).values, (X.y >= 2024).values]
    fam('hora de inicio', [('≤13 h', hora <= 13), ('≥20 h', hora >= 20), ('14-16 h', hora.between(14, 16))], mk, TH)
# árbitros (Inglaterra/Escocia): tasa de «más de 2,5» del árbitro en partidos ANTERIORES (paseo hacia delante)
ref = X.get('Referee'); X['ov'] = (tg >= 3).astype(float); tasa = []; cnt = []
acc = {}
for r, o in zip(ref.fillna(''), X.ov):
    a = acc.get(r, [0, 0]); tasa.append(a[0] / a[1] if a[1] >= 40 and r else np.nan); cnt.append(a[1]); acc[r] = [a[0] + o, a[1] + 1]
X['rt'] = tasa
for mk in ('más', 'menos'):
    fam('árbitro de muchos goles', [(f'tasa ≥{p}', X.rt >= p) for p in (0.55, 0.58, 0.62)], 'más') if mk == 'más' else fam('árbitro de pocos goles', [(f'tasa ≤{p}', X.rt <= p) for p in (0.45, 0.42, 0.38)], 'menos')
print('partidos', len(X), '· familias', NF, '· APRUEBAN:', APR or 'ninguna')
