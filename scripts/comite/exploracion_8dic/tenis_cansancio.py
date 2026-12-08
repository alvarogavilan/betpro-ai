import sys, math, numpy as np, pandas as pd
d = pd.read_excel(sys.argv[1])
extra = [pd.read_csv(f) for f in sys.argv[2:]]
for e in extra:
    e['Tour'] = 'WTA' if 'wta' in str(e.get('Tour', '')).lower() else e.get('Tour', 'ATP')
d = pd.concat([d] + extra, ignore_index=True) if extra else d
d['Date'] = pd.to_datetime(d.Date, errors='coerce'); d = d.dropna(subset=['Date', 'Winner', 'Loser'])
for c in ('W1','L1','W2','L2','W3','L3','W4','L4','W5','L5','B365W','B365L','AvgW','AvgL','PSW','PSL','Wsets','Lsets'):
    d[c] = pd.to_numeric(d.get(c), errors='coerce')
d['juegos'] = d[[c for c in ('W1','L1','W2','L2','W3','L3','W4','L4','W5','L5')]].fillna(0).sum(axis=1)
d['sets'] = d[['Wsets', 'Lsets']].fillna(0).sum(axis=1)
d['tb'] = sum(((d[f'W{i}'] == 7) & (d[f'L{i}'] == 6)) | ((d[f'W{i}'] == 6) & (d[f'L{i}'] == 7)) for i in range(1, 6))
d['ok'] = d.Comment.fillna('Completed').astype(str).str.startswith('Compl')
d = d.sort_values(['Date']).reset_index(drop=True)
d = d.drop_duplicates(subset=['Date', 'Winner', 'Loser'])
# historial por jugador: (fecha, torneo, ronda, juegos, sets, tb, ganó)
ult = {}; titulo = {}
F = []
for r in d.itertuples():
    def prev(p):
        u = ult.get(p)
        if not u: return None
        return dict(dias=(r.Date - u['f']).days, mismo=(u['t'] == r.Tournament), juegos=u['j'], sets=u['s'], tb=u['tb'], bo=u['bo'])
    pw, pl = prev(r.Winner), prev(r.Loser)
    tw = titulo.get(r.Winner); tl = titulo.get(r.Loser)
    F.append((pw, pl, tw is not None and 0 <= (r.Date - tw).days <= 9, tl is not None and 0 <= (r.Date - tl).days <= 9))
    for p in (r.Winner, r.Loser): ult[p] = dict(f=r.Date, t=r.Tournament, j=r.juegos, s=r.sets, tb=r.tb, bo=r._5 if False else getattr(r, '_5', 3))
    if str(r.Round).lower().startswith('the final'): titulo[r.Winner] = r.Date
d['pw'], d['pl'], d['tw'], d['tl'] = zip(*F)
qW = d.B365W.fillna(d.AvgW * 0.98); qL = d.B365L.fillna(d.AvgL * 0.98)
d = d.assign(qW=qW, qL=qL); d = d[d.qW.notna() & d.qL.notna() & d.ok].reset_index(drop=True)
# reescribir en términos de "jugador A" (el que cumple la condición) para evaluar apuestas
def apuesta(cond_jugador):
    """cond_jugador(prev_propio, prev_rival, titulo_propio, titulo_rival, cuota_propia, cuota_rival) -> True si apostamos A ese jugador"""
    out = []
    for r in d.itertuples():
        for (pa, pb, ta, tb, qa, qb, gana) in ((r.pw, r.pl, r.tw, r.tl, r.qW, r.qL, True), (r.pl, r.pw, r.tl, r.tw, r.qL, r.qW, False)):
            if cond_jugador(pa, pb, ta, tb, qa, qb): out.append((r.Date.year, qa - 1 if gana else -1.0))
    return out
def zr(x):
    x = np.asarray(x); n = len(x)
    if n < 40: return n, float('nan'), 0.
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)
print('partidos con cuota', len(d), d.Date.min().date(), d.Date.max().date(), '· entreno ≤2017, elegir 2018-20, CIEGO 2021+')
APR = []; NF = 0
def fam(nom, vs):
    global NF; NF += 1; fil = []
    for et, fn in vs:
        o = apuesta(fn); y = np.array([a for a, _ in o]); p = np.array([b for _, b in o])
        fil.append((et, zr(p[y <= 2017]), zr(p[(y >= 2018) & (y <= 2020)]), zr(p[y >= 2021])))
    for et, a, b, c in fil: print(f'   {nom:40s} {et:26s} entreno {a[1]:+6.1f}% n{a[0]:5d} z{a[2]:+.2f} | elegir {b[1]:+6.1f}% n{b[0]:4d} z{b[2]:+.2f} | CIEGO {c[1]:+6.1f}% n{c[0]:4d} z{c[2]:+.2f}')
    ok = [x for x in fil if x[1][2] > 1 and x[2][2] > 1]
    if ok:
        et, a, b, c = max(ok, key=lambda x: x[2][2]); ap = c[1] > 0 and c[2] > 1.65
        print(('✅ APRUEBA ' if ap else '✗ elegida, falla a ciegas ') + f'{nom} «{et}» CIEGO {c[1]:+.1f}% (n {c[0]}, z {c[2]:+.2f})')
        if ap: APR.append((nom, et))
cons = lambda p: p is not None and p['mismo'] and p['dias'] <= 1
fam('rival cansado (muchos juegos ayer) → fresco', [(f'rival ≥{g} juegos, yo ≤{h}', (lambda g, h: lambda pa, pb, ta, tb, qa, qb: cons(pa) and cons(pb) and pb['juegos'] >= g and pa['juegos'] <= h)(g, h)) for g, h in ((30, 20), (35, 22), (40, 25), (28, 18))])
fam('rival cansado → fresco y no favorito', [(f'rival ≥{g}, yo ≤{h}, cuota ≥2', (lambda g, h: lambda pa, pb, ta, tb, qa, qb: cons(pa) and cons(pb) and pb['juegos'] >= g and pa['juegos'] <= h and qa >= 2)(g, h)) for g, h in ((30, 20), (35, 22))])
fam('rival jugó ayer, yo descansé ≥2 días', [('sí', lambda pa, pb, ta, tb, qa, qb: pa is not None and pb is not None and pa['mismo'] and pb['mismo'] and pb['dias'] <= 1 and pa['dias'] >= 2), ('y rival a 3 sets', lambda pa, pb, ta, tb, qa, qb: pa is not None and pb is not None and pa['mismo'] and pb['mismo'] and pb['dias'] <= 1 and pa['dias'] >= 2 and pb['sets'] >= 3)])
fam('rival viene de ≥2 tie-breaks → fresco', [(f'rival tb ≥{k}', (lambda k: lambda pa, pb, ta, tb, qa, qb: cons(pa) and cons(pb) and pb['tb'] >= k and pa['tb'] == 0)(k)) for k in (2, 3)])
fam('resaca de título → contra el campeón', [('campeón semana pasada', lambda pa, pb, ta, tb, qa, qb: tb and not ta and pb is not None and not pb['mismo']), ('y es favorito', lambda pa, pb, ta, tb, qa, qb: tb and not ta and qb < qa and pb is not None and not pb['mismo'])])
fam('cansado yo → apostar contra mí (favorito cansado)', [(f'yo favorito con ≥{g} juegos ayer', (lambda g: lambda pa, pb, ta, tb, qa, qb: False)(g)) for g in (30,)])
fam('favorito cansado → rival no favorito', [(f'favorito ≥{g} juegos ayer, rival ≤{h}', (lambda g, h: lambda pa, pb, ta, tb, qa, qb: cons(pa) and cons(pb) and qb < qa and pb['juegos'] >= g and pa['juegos'] <= h)(g, h)) for g, h in ((30, 22), (35, 24), (25, 18))])
print('familias', NF, '· APRUEBAN:', APR or 'ninguna')
print('\n--- REVERSO (descubierto mirando lo anterior): apostar al que JUGÓ AYER contra el que descansó ≥2 días en el mismo torneo')
for et, fn in (('todos', lambda pa, pb, ta, tb, qa, qb: pa is not None and pb is not None and pa['mismo'] and pb['mismo'] and pa['dias'] <= 1 and pb['dias'] >= 2),
               ('y yo no favorito', lambda pa, pb, ta, tb, qa, qb: pa is not None and pb is not None and pa['mismo'] and pb['mismo'] and pa['dias'] <= 1 and pb['dias'] >= 2 and qa > qb),
               ('y yo favorito', lambda pa, pb, ta, tb, qa, qb: pa is not None and pb is not None and pa['mismo'] and pb['mismo'] and pa['dias'] <= 1 and pb['dias'] >= 2 and qa <= qb)):
    o = apuesta(fn); y = np.array([a for a, _ in o]); p = np.array([b for _, b in o])
    print(f'   {et:18s}', ' | '.join(f'{k} {zr(p[m])[1]:+.1f}% n{zr(p[m])[0]} z{zr(p[m])[2]:+.2f}' for k, m in (('entreno', y <= 2017), ('elegir', (y >= 2018) & (y <= 2020)), ('ciego', y >= 2021))))
    print('      por año:', ' '.join(f'{a}:{100*p[y==a].mean():+.0f}%' for a in sorted(set(y))))
