"""Tenis de mesa en el registro propio de Smarkets (rama mercados-registro): carga, resultados y rasgos previos de cada partido.
Cuota comprable de un jugador = mejor entre su back y la que sale de poner lay al rival (L/(L-1)); comisión 2 % de la ganancia."""
import gzip, json, glob, collections
from datetime import datetime
import numpy as np, pandas as pd

# Mano caliente: coeficientes congelados con ENTRENO+ELEGIR (9/12 - 19/12 12:00 UTC): logit del precio, ≤35 min, 36-65 min, el rival debuta
CONGELADO = np.array([1.249, 0.387, 0.173, 0.532])


def cargar(REG):
    ts = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    FO = collections.defaultdict(list); INF = {}
    for f in sorted(glob.glob(f'{REG}/fotos/*.gz')):
        for l in gzip.open(f, 'rt'):
            r = json.loads(l)
            if r.get('dep') != 'table_tennis_match': continue
            w = [m for m in r['merc'] if m.get('s') == 'winner' and len(m['c']) == 2]
            if not w: continue
            c = w[0]['c']; ini = ts(r['inicio']); INF[r['ev']] = (r['comp'].split('/')[3], ini, c[0]['n'], c[1]['n'], c[0]['id'], c[1]['id']); FO[r['ev']].append((ts(r['t']), [(x.get('back'), x.get('lay'), x.get('vb')) for x in c]))
    RES = {}
    for l in gzip.open(f'{REG}/resultados.jsonl.gz', 'rt'): r = json.loads(l); RES[r['ev']] = r['res']
    F = []
    def comp(c, i):
        b, L = c[i][0], c[1 - i][1]; x = [b] if b else []
        if L and L > 1.001: x.append(L / (L - 1))
        return max(x) if x else np.nan
    for ev, (lig, ini, a, b, ia, ib) in INF.items():
        q = RES.get(ev, {}); wa, wb = q.get(ia), q.get(ib)
        y = 1. if wa == 'winner' and wb == 'loser' else 0. if wa == 'loser' and wb == 'winner' else np.nan
        v = sorted(x for x in FO[ev] if x[0] < ini - 30)
        r = dict(ev=ev, lig=lig, ini=int(ini), a=a, b=b, y=y)
        if v: t, c = v[-1]; r.update(t1=t, qa=comp(c, 0), qb=comp(c, 1), q0a=comp(v[0][1], 0), q0b=comp(v[0][1], 1), t0=v[0][0])
        F.append(r)
    D = pd.DataFrame(F).sort_values(['ini', 'ev']).reset_index(drop=True); D['m'] = 1 / D.qa + 1 / D.qb - 1
    print(len(D), 'partidos', D.lig.value_counts().to_dict(), '· con resultado', D.y.notna().sum(), '· con precio', D.qa.notna().sum(), '· margen mediano', round(D.m.median(), 3), '· min antes', round(((D.ini - D.t1) / 60).median(), 1))
    H = collections.defaultdict(list); HH = collections.defaultdict(list); El = collections.defaultdict(float); pend = collections.deque(); o = []
    for r in D.itertuples():
        while pend and pend[0][0] + 1500 <= r.ini:
            t, l, a, b, y = pend.popleft()
            if y != y: continue
            H[(l, a)].append((t, y)); H[(l, b)].append((t, 1 - y)); HH[(l,) + tuple(sorted((a, b)))].append((t, a if y else b)); e = 1 / (1 + np.exp(El[(l, b)] - El[(l, a)])); El[(l, a)] += .1 * (y - e); El[(l, b)] -= .1 * (y - e)
        x = dict(elo=El[(r.lig, r.a)] - El[(r.lig, r.b)])
        for s, n in (('a', r.a), ('b', r.b)):
            h = [z for z in H[(r.lig, n)][-14:] if z[0] > r.ini - 8 * 3600]; x['hoy' + s] = len(h); x['gs' + s] = sum(z[1] for z in h); x['des' + s] = (r.ini - h[-1][0]) / 60 if h else 999; x['d3' + s] = sum(z[0] > r.ini - 72 * 3600 for z in H[(r.lig, n)][-60:])
        hh = HH[(r.lig,) + tuple(sorted((r.a, r.b)))]; x['hh'] = len(hh); x['hha'] = sum(z[1] == r.a for z in hh); x['uw'] = hh[-1][1] == r.a if hh else None; x['ut'] = (r.ini - hh[-1][0]) / 3600 if hh else 1e9
        o.append(x); pend.append((r.ini, r.lig, r.a, r.b, r.y))
    D = pd.concat([D, pd.DataFrame(o)], axis=1)
    return D


def senal(d):
    """matriz [logit del precio sin margen, w1, w2, deb] vista desde el jugador a; + si a es el caliente, − si lo es b"""
    da, db = d.desa.values, d.desb.values; mn, mx, s = np.minimum(da, db), np.maximum(da, db), np.sign(db - da)
    deb = np.where((da > 400) & (db < 400), -1., np.where((db > 400) & (da < 400), 1., 0.))
    w1 = np.where(deb != 0, 0, s * ((mn <= 35) & (mx - mn >= 20))); w2 = np.where(deb != 0, 0, s * ((mn > 35) & (mn <= 65) & (mx - mn >= 20)))
    with np.errstate(all='ignore'): return np.column_stack([np.log(d.qb.values / d.qa.values), w1, w2, deb])


def valor(d, X, w=CONGELADO):
    """valor esperado (por unidad apostada, neto de comisión) de apostar a cada jugador según el modelo"""
    p = 1 / (1 + np.exp(-X @ w)); return p * (.98 * (d.qa.values - 1) + 1) - 1, (1 - p) * (.98 * (d.qb.values - 1) + 1) - 1, p
