"""Lo que pasa SBR en el bloque C, a precio real de Kalshi. Uso: python3 -I ncaab_vivo.py <c_sbr.pkl> <extra_m.pkl> <cortes_c.json> <-- vivo_kalshi.py: dir_t m ncaab.pkl f_mt.pkl modelo2h.json h_m.pkl>"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ncaab_base import *; import comun2h
S = pd.read_pickle(sys.argv[1]); X = pd.read_pickle(sys.argv[2]); k = json.load(open(sys.argv[3])); E = S[(S.temp <= 2014) & S.trio.notna() & S.pm.notna()]; co = np.linalg.lstsq(np.c_[np.ones(len(E)), E.pm, E.trio], E.z.clip(-30, 30), rcond=None)[0]; print('recta congelada (ENTRENO): %.2f + %.2f·modelo + %.2f·trío' % tuple(co)); ex = {'__file__': os.path.join(A, '../basket_vivo/vivo_kalshi.py')}
sys.argv = ['x', *sys.argv[4:]]; exec('from comun2h import *\n' + open(os.path.join(A, '../basket_vivo/vivo_kalshi.py')).read().replace('from comun2h import *', '').split("if __name__ == '__main__':")[0], ex)
D, compra, M = ex['D'], ex['compra'], ex['MO']['R1']; D = D.merge(X, on='id', how='left'); D['pm'] = M['m'] + ((D[M['F']].values.astype(float) - M['mu']) / M['sd']) @ np.array(M['b']); D['pj'] = co[0] + co[1] * D.pm + co[2] * D.trio
for c in ('alt', 'ay_h', 'ay_a', 'neu'): D[c] = D[c].fillna(False).astype(bool)
D['mas'] = [(compra(i, 60, 1) or [0, 0, np.nan])[2] for i in D.id]; D['men'] = [(compra(i, 60, -1) or [0, 0, np.nan])[2] for i in D.id]; q = lambda u: tx(est(u)); print('sin elegir Más', q(D.mas), 'Menos', q(D.men)); R = reglas(D, k); a2 = (D.trio >= 1.79) & (D.pm >= 1.54)
def linea(n, m, u): print(f'{n:46s} {q(u[m])}', {t: q(u[m & (D.temp == t)]) for t in ('2025-26', '2026-27')})
for n in ('C1 modelo con trío 5 % → Menos', 'C1 modelo con trío 5 % → Más', 'C1 modelo con trío 10 % → Menos', 'C1 modelo con trío 10 % → Más', 'C2 trío 5 % bajo + modelo 10 % bajo → Menos', 'C10 los dos + modelo < 0 → Menos'):
    s, m, _ = R[n]; m = m.fillna(False); u = D.men if s < 0 else D.mas; linea(n, m, u); w = D.z[m] * s; print('      contra la línea media a 1,909', q(paga(w)), '| a 1,83', q(paga(w, 1.83)), '| ½ punto peor a 1,87', q(paga(w - .5, 1.87)))
    if s > 0: linea('      sin las que ya elige la regla activa A2', m & ~a2, u)
o = D[D.pj.notna()]; b, c = np.polyfit(o.pj, o.z, 1, cov=True); print('Kalshi: puntos − línea = %.2f + %.2f(±%.2f)·predicción' % (b[1], b[0], c[0, 0] ** .5))
for lo, hi in ((0, 1), (1, 2), (2, 3), (3, 99)): m = (D.pj >= lo) & (D.pj < hi); print(f'  informativo, Más con predicción {lo}-{hi}', q(D.mas[m]), '| Menos con −', q(D.men[(D.pj <= -lo) & (D.pj > -hi)]))
D.to_pickle('/home/user/ag_datos/cruces/c_kalshi.pkl')
