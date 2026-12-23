"""Hockey fuera de la NHL, uno jugó ayer y el otro no, y NBL no favorito: cada partido UNA vez (Kalshi si tiene precio; si no, Polymarket).
Uso: python3 union.py <kalshi.pkl> <poly.pkl>. Lectura descriptiva posterior: no cuenta como aprobación."""
import sys, os, io, contextlib, collections, datetime
import numpy as np
AQ = os.path.dirname(os.path.abspath(__file__)); K, P = sys.argv[1:3]
def corre(f, argv):
    ns = {'__file__': os.path.join(AQ, f), '__name__': 'x'}; v = sys.argv; sys.argv = [f] + argv
    with contextlib.redirect_stdout(io.StringIO()): exec(compile(open(os.path.join(AQ, f)).read(), f, 'exec'), ns)
    sys.argv = v; return ns
k = corre('kalshi.py', [K, P]); p = corre('poly.py', [P]); est = k['est']
# claves de los partidos de Kalshi por hora y palabras de los nombres, para no contar dos veces
W = lambda ns, n: {w for w in ns['nz'](n).split() if len(w) > 3}
KI = collections.defaultdict(list)
for i, r in enumerate(k['L']): KI[int(r['gi'] // 10800)].append(i)
def en_k(m):
    A = [W(k, n) for n in m['lados']]
    for h in (-1, 0, 1):
        for i in KI[int(m['gi'] // 10800) + h]:
            B = [W(k, n) for n in k['L'][i]['nom']]
            if k['G'][i] == m['g'] and ((A[0] & B[0] and A[1] & B[1]) or (A[0] & B[1] and A[1] & B[0])): return True
    return False
def junta(mk, vk, mp, vp):
    o = [(k['F'][i], vk[i], k['GI'][i], k['SR'][i]) for i in np.where(mk & ~np.isnan(vk))[0]]
    o += [(p['F'][i], vp[i], p['GI'][i], p['SR'][i].upper().split('-')[0]) for i in np.where(mp & ~np.isnan(vp))[0] if not en_k(p['ML'][i])]
    return o
def di(t, o):
    f = lambda x: '{1:+.1f}% n{0} z{2:+.2f}'.format(*est(np.array(x))) if len(x) > 1 else 'n%d' % len(x)
    print(f'\n{t}: ' + ' | '.join(f([a[1] for a in o if a[0] == q]) for q in (0, 1, 2)) + ' · TODO ' + f([a[1] for a in o]))
    v = np.array([a[1] for a in o]); print('  sin las 3 mejores', f(np.sort(v)[:-3]), '· cuota media', round(float(np.mean(v[v > 0] + 1)), 2), 'acierto', round(100 * float(np.mean(v > 0)), 1))
    M = collections.defaultdict(list); S = collections.defaultdict(list)
    for a in o: M[datetime.datetime.fromtimestamp(a[2], datetime.timezone.utc).strftime('%y-%m')].append(a[1]); S[a[3]].append(a[1])
    print('  meses', {m: (len(x), round(100 * float(np.mean(x)))) for m, x in sorted(M.items())}); print('  ligas', {str(m): (len(x), round(100 * float(np.mean(x)))) for m, x in S.items()})
hk, ph = k['hk'], p['hk']; kd, kc = k['contra'](k['b'][:, 0], k['b'][:, 1]); pd_, pc = p['contra'](p['b2b'][:, 0], p['b2b'][:, 1])
di('Descansado frente a quien jugó ayer', junta(hk, kd, ph, pd_)); di('El que jugó ayer', junta(hk, kc, ph, pc))
kc0 = hk & k['b'][:, 0]                                                                                        # descansado en casa: en Kalshi local = 1
ahl = p['SR'] == 'ahl-2026'; pl = ph & np.where(ahl, p['b2b'][:, 0], p['b2b'][:, 1])
di('Descansado EN CASA', junta(kc0, kd, pl, pd_)); di('Descansado FUERA', junta(hk & k['b'][:, 1], kd, ph & ~pl, pd_))
q = np.maximum(k['p1'], 1 - k['p1']); knf = np.where(k['p1'] >= .5, k['P0'], k['P1'])
di('NBL no favorito', junta(k['SR'] == 'NBL', knf, p['SR'] == 'nbl', p['PN'])); di('Euroliga no favorito', junta(k['SR'] == 'EUROLEAGUE', knf, p['SR'] == 'euroleague-basketball', p['PN']))
