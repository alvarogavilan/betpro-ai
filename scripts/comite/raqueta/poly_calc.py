"""Gran cálculo sobre Polymarket completo (tenis, tenis de mesa y todos los esports), cada deporte por separado y todos juntos.
Para cada partido: precio del lado 1 a la apertura, 24 h, 6 h, 1 h antes y al cierre; ganador. Rasgos walk-forward: Elo propio
(con el resultado de cada partido anterior del mismo deporte), forma (últimos 8), movimiento de precio, volumen.
Familias: M0 mercado · M1 logística (calibra el sesgo favorito/no favorito + Elo + forma + movimiento) · reglas sencillas.
Se apuesta al precio de 1 h antes (o 6 h) con un 6 % de margen tipo Bet365 (más duro que Polymarket).
Tramos cronológicos 50 % entrenar · 20 % elegir · 30 % ciego. Uso: python3 -I poly_calc.py <polymarket.jsonl.gz> <salida.json>"""
import sys, json, gzip, math, itertools, re
from collections import defaultdict, deque
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
IN, OUT = sys.argv[1:3]; L = []
def P(*a):
    s = ' '.join(str(x) for x in a); L.append(s); print(s, flush=True)
lg = lambda p: np.log(np.clip(p, 1e-3, 1 - 1e-3) / (1 - np.clip(p, 1e-3, 1 - 1e-3)))
op = gzip.open if IN.endswith('.gz') else open
F = [json.loads(l) for l in op(IN, 'rt') if l.strip()]
D = pd.DataFrame([dict(dep=f['juego'], ini=pd.Timestamp(f['inicio']).timestamp(), a=str(f['equipos'][0]).strip(), b=str(f['equipos'][1]).strip(),
                       y=1 if f['ganador'] == 0 else 0, vol=f.get('volumen') or 0, **{k: (f.get('precio_eq1') or {}).get(k) for k in ('apertura', 'p24', 'p6', 'p1', 'cierre', 'n')})
                  for f in F if f.get('ganador') in (0, 1)])
D = D.dropna(subset=['cierre']).sort_values('ini').reset_index(drop=True)
D['f'] = pd.to_datetime(D.ini, unit='s')
GRUPO = lambda d: 'tenis' if re.search(r'atp|wta|tennis|itf|chall', d, re.I) and not re.search(r'table', d, re.I) else ('tenis de mesa' if re.search(r'table|tt|pong|setka', d, re.I) else 'esports')
D['grupo'] = D.dep.map(GRUPO)
P('mercados con precio por deporte:\n' + D.groupby(['grupo', 'dep']).size().to_string())
# Elo y forma walk-forward por deporte
E = defaultdict(lambda: 1500.0); N = defaultdict(int); FR = defaultdict(lambda: deque(maxlen=8)); eo, fa, fb, na, nb = [], [], [], [], []
for r in D.itertuples():
    ka, kb = (r.dep, r.a), (r.dep, r.b)
    eo.append(1 / (1 + 10 ** ((E[kb] - E[ka]) / 400))); na.append(N[ka]); nb.append(N[kb])
    fa.append(np.mean(FR[ka]) if len(FR[ka]) >= 3 else np.nan); fb.append(np.mean(FR[kb]) if len(FR[kb]) >= 3 else np.nan)
    pe = eo[-1]; k = 32 if min(N[ka], N[kb]) > 10 else 48
    E[ka] += k * (r.y - pe); E[kb] -= k * (r.y - pe); N[ka] += 1; N[kb] += 1; FR[ka].append(r.y); FR[kb].append(1 - r.y)
D['elo'], D['fa'], D['fb'], D['na'], D['nb'] = eo, fa, fb, na, nb
M = 0.06
def evalua(d, lado1, precio):
    pm = d[precio].values; ok = np.isfinite(pm) & (pm > 0.04) & (pm < 0.96)
    pl = np.where(lado1, pm, 1 - pm); g = np.where(lado1, d.y.values == 1, d.y.values == 0)
    q = 1 / pl * (1 - M); r = np.where(g, q - 1, -1.0)[ok & np.isfinite(pl)]
    return r
def st(r):
    if len(r) < 2: return dict(n=int(len(r)))
    m = r.mean(); return dict(n=int(len(r)), roi=round(100 * m, 1), z=round(m / (r.std(ddof=1) or 1) * math.sqrt(len(r)), 2))
RES = {}
def examen(nombre, d):
    d = d.dropna(subset=['p1']).reset_index(drop=True)
    if len(d) < 400: P(f'{nombre}: solo {len(d)} partidos con precio 1 h antes, no hay examen'); return
    c1, c2 = d.f.iloc[int(len(d) * 0.5)], d.f.iloc[int(len(d) * 0.7)]
    TR, SE, TE = d[d.f < c1], d[(d.f >= c1) & (d.f < c2)], d[d.f >= c2]
    # calibración del mercado: ¿gana el favorito más (o menos) de lo que dice el precio?
    pc = d.p1.clip(0.02, 0.98); bins = pd.cut(pc.where(pc >= 0.5, 1 - pc), [0.5, 0.6, 0.7, 0.8, 0.9, 0.98])
    fav = np.where(pc >= 0.5, d.y, 1 - d.y)
    cal = pd.DataFrame(dict(b=bins, fav=fav, p=pc.where(pc >= 0.5, 1 - pc))).groupby('b', observed=True).agg(n=('fav', 'size'), gana=('fav', 'mean'), precio=('p', 'mean'))
    P(f'\n=== {nombre}: {len(d)} partidos ({TR.f.min().date()}..{TE.f.max().date()}) · ciego desde {c2.date()} ===')
    P('calibración (favorito, precio 1 h antes):\n' + (cal.assign(dif_pp=(100 * (cal.gana - cal.precio)).round(1)).round(3)).to_string())
    def X(z):
        return np.column_stack([lg(z.p1), lg(z.elo) - lg(z.p1), np.nan_to_num(z.fa - z.fb), (z.fa - z.fb).isna(), np.nan_to_num(lg(z.p1) - lg(z.p24.fillna(z.p1))),
                                np.log1p(z.vol.fillna(0)), np.minimum(z.na, 50) - np.minimum(z.nb, 50)])
    fam = {}
    m = LogisticRegression(C=0.5, max_iter=2000).fit(X(TR), TR.y)
    for nom, dd in (('elegir', SE), ('ciego', TE)):
        p = m.predict_proba(X(dd))[:, 1]; fam.setdefault('M1', {})[nom] = (dd, p)
    for nom, dd in (('elegir', SE), ('ciego', TE)): fam.setdefault('Elo', {})[nom] = (dd, dd.elo.values)
    out = {}
    for fname, v in fam.items():
        best = None
        for u, side, cmax in itertools.product((0.02, 0.04, 0.06, 0.08, 0.12), ('ambos', 'fav', 'nofav'), (2.0, 3.0, 6.0)):
            def reglas(dd, p):
                pm = dd.p1.values; ev1 = p * (1 - M) / pm - 1; ev2 = (1 - p) * (1 - M) / (1 - pm) - 1
                l1 = ev1 >= ev2; ev = np.maximum(ev1, ev2); q = np.where(l1, (1 - M) / pm, (1 - M) / (1 - pm))
                sel = (ev >= u) & (q <= cmax)
                if side == 'fav': sel &= q < 2
                if side == 'nofav': sel &= q >= 2
                g = np.where(l1, dd.y.values == 1, dd.y.values == 0); r = np.where(g, q - 1, -1.0)
                return r[sel & np.isfinite(pm) & (pm > 0.04) & (pm < 0.96)]
            se = st(reglas(*v['elegir']))
            if se.get('n', 0) >= 80 and (best is None or se['z'] > best[0]['z']): best = (se, u, side, cmax, reglas)
        if best:
            se, u, side, cmax, rg = best; ci = st(rg(*v['ciego']))
            out[fname] = dict(umbral=u, lado=side, cuota_max=cmax, elegir=se, ciego=ci)
            P(f'  {fname:4s} EV≥{u} {side:5s} cuota≤{cmax}: elegir {se["roi"]:+.1f}% z {se["z"]:+.2f} n={se["n"]} → CIEGO {ci.get("roi", 0):+.1f}% z {ci.get("z", 0):+.2f} n={ci["n"]}')
    # reglas fijas sin elegir nada: favorito fuerte / no favorito / seguir el movimiento 24 h → 1 h
    ext = TE[(TE.p1 >= 0.7) | (TE.p1 <= 0.3)]
    for nom, lado in (('siempre favorito ≥70 %', ext.p1.values >= 0.5), ('siempre no favorito ≤30 %', ext.p1.values < 0.5)):
        r = evalua(ext, lado, 'p1'); out[nom] = dict(ciego=st(r)); P(f'  {nom}: CIEGO {st(r)}')
    mv = TE.dropna(subset=['p24']); mvs = (mv.p1 - mv.p24); sig = mvs.abs() >= 0.05
    r = evalua(mv[sig], (mvs[sig] > 0).values, 'p1'); out['seguir movimiento 24h→1h ≥5pp'] = dict(ciego=st(r)); P(f'  seguir movimiento ≥5 pp: CIEGO {st(r)}')
    RES[nombre] = dict(n=len(d), calibracion=cal.reset_index().astype(str).to_dict('records'), familias=out)
for g, d in D.groupby('grupo'): examen(g, d)
for dep, d in D.groupby('dep'):
    if len(d) >= 600: examen(f'{GRUPO(dep)} · {dep}', d)
ap = [f'{k} {f}' for k, v in RES.items() for f, x in v['familias'].items() if 'elegir' in x and x['ciego'].get('n', 0) >= 100 and x['ciego'].get('z', 0) >= 2 and x['elegir']['z'] >= 1.5]
P('\nAPRUEBAN:', ap or 'ninguna')
json.dump(dict(resultados=RES, aprueban=ap, log=L), open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
