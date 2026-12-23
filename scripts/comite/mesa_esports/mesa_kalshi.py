"""Réplica a ciegas de la «mano caliente» en Kalshi (TT Elite Series y TT Star Series, 26/8-16/10/2026) con la regla ya congelada en Smarkets.
Inicio programado = occurrence_datetime − 3 h (coincide con la hora del ticker, en ET). Comprable del jugador a: tomador que compra Sí de a, o No de b."""
import gzip, json, collections, sys
from datetime import datetime
import numpy as np, pandas as pd
from comun import st, DAT
from smk_mesa import senal, CONGELADO
ts = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
ck = lambda p: p + .01 + .07 * p * (1 - p)
def cargar(serie):
    E = collections.defaultdict(list)
    for l in gzip.open(f'{DAT}/act/kalshi_{serie}.jsonl.gz', 'rt'): m = json.loads(l); E[m['event_ticker']].append(m)
    F = []
    for ev, M in E.items():
        if len(M) != 2: continue
        M.sort(key=lambda m: m['ticker']); ini = ts(M[0]['occurrence_datetime']) - 10800; O = [[], []]; fin = ts(M[0]['close_time'])
        for q, m in enumerate(M):
            for t, p, n, lado in m['tr']: p = float(p); O[q if lado == 'yes' else 1 - q].append((ts(t), p if lado == 'yes' else 1 - p))
        for o in O: o.sort()
        y = {('yes', 'no'): 1., ('no', 'yes'): 0.}.get((M[0]['result'], M[1]['result']), np.nan)
        r = dict(ev=ev, ini=ini, dur=(fin - ini) / 60, a=M[0]['yes_sub_title'], b=M[1]['yes_sub_title'], y=y)
        for nom, desde, hasta, cual in (('', 3600, 60, -1), ('30', 1800, 60, 0)):
            for q, s in ((0, 'a'), (1, 'b')):
                o = [x for x in O[q] if ini - desde <= x[0] <= ini - hasta]; p = pj = np.nan
                if o:
                    t, p = o[cual]; c = [x for x in O[1 - q] if ini - 3600 * 6 <= x[0] <= t]; pj = (p + 1 - c[-1][1]) / 2 if c else p - .01     # precio justo solo con lo ANTERIOR a la compra
                r['p' + nom + s], r['j' + nom + s] = p, pj
        F.append(r)
    D = pd.DataFrame(F).sort_values(['ini', 'ev']).reset_index(drop=True); u = {}; x = []
    for r in D.itertuples(): x.append([min((r.ini - u.get(k, -1e12)) / 60, 999) for k in (r.a, r.b)]); u[r.a] = u[r.b] = r.ini
    D['desa'], D['desb'] = np.array(x).T; D.loc[D.desa > 480, 'desa'] = 999; D.loc[D.desb > 480, 'desb'] = 999; return D
def prueba(D):
    Y = D.y.values; print('  ', len(D), 'partidos ·', pd.to_datetime([D.ini.min(), D.ini.max()], unit='s').strftime('%F').tolist(), '· con precio', int((D.pa.notna() | D.pb.notna()).sum()), '· cierre − inicio, mediana', round(D.dur.median()), 'min (p5', round(D.dur.quantile(.05)), ')')
    X = senal(D.assign(qa=1., qb=1.)); w = X[:, 1:] @ CONGELADO[1:]; cal = np.sign(X[:, 1] + X[:, 2] + X[:, 3]); caso = {}
    k = (cal != 0) & np.isfinite(Y); g = np.where(cal > 0, Y, 1 - Y)[k]; print(f'   sin precio: el caliente gana {g.mean():.4f} (n {k.sum()}, z {(g.mean() - .5) * 2 * k.sum() ** .5:+.1f})')
    for nom in ('', '30'):
        L = lambda p: np.log(np.clip(p, .02, .98) / (1 - np.clip(p, .02, .98))); s = cal > 0; p = np.where(s, D['p' + nom + 'a'], D['p' + nom + 'b']); j = np.where(s, D['j' + nom + 'a'], D['j' + nom + 'b']); yy = np.where(s, Y, 1 - Y); pr = np.where(s, D['p' + nom + 'b'], D['p' + nom + 'a'])
        mod = 1 / (1 + np.exp(-(CONGELADO[0] * L(j) + np.abs(w)))); ok = (cal != 0) & np.isfinite(p) & (p > .03) & (p < .97) & np.isfinite(yy); v = mod / ck(p) - 1 > .04; caso[nom] = (p, j, yy, pr, ok, v)
    def lin(n, k, p, y):
        k = k & np.isfinite(p); r = y[k] / ck(p[k]) - 1; h = D.ini.values[k] < np.median(D.ini.values[k]) if k.sum() else []; e = st(r, np.arange(len(r))); m = [st(r[z], np.arange(z.sum())) for z in (h, ~h)] if k.sum() > 10 else [(0, 0, 0)] * 2
        print(f'   {n}: {100 * e[1]:+.1f}% n {e[0]} z {e[2]:+.2f} · gana {y[k].mean():.3f}, paga {p[k].mean():.3f} · mitades {100 * m[0][1]:+.1f}% / {100 * m[1][1]:+.1f}%')
    p, j, yy, pr, ok, v = caso['']; lin('PRINCIPAL valor >4 %, solo el caliente', ok & v, p, yy); lin('sin exigir valor', ok, p, yy); lin('el rival (control)', ok & v & (pr > .03) & (pr < .97), pr, 1 - yy)
    mn, mx = np.minimum(D.desa, D.desb).values, np.maximum(D.desa, D.desb).values; lin('jugó ≤60 y rival ≥85', ok & (mn <= 60) & (mx >= 85), p, yy); q = caso['30']; lin('1.ª operación desde 30 min antes, valor >4 %', q[4] & q[5], q[0], q[2])
if __name__ == '__main__':
    for s in ('KXTTELITEMATCH', 'KXTTSTARMATCH'): print(s); prueba(cargar(s))
