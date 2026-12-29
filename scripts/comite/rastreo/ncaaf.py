"""Ideas 1 y 2. Uso: ncaaf.py <cfb.pkl> <dir calendarios cfbfastR>"""
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__))]
from comun import *; from importlib import util
s = util.spec_from_file_location('c', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ncaaf_filon', 'comun.py')); c = util.module_from_spec(s); s.loader.exec_module(c)
D = c.carga(sys.argv[1], sys.argv[2]); D = D[D.fbs & D.tot.notna()].copy()
E = D[~D.neu & D.est.notna()].groupby('h').est.agg(lambda x: x.mode().iloc[0]); D['ev'] = D.a.map(E); D['eh'] = D.h.map(E)
off = lambda e, t: pd.Timestamp(t).tz_convert(HUSO[e]).utcoffset().total_seconds() / 3600 if e in HUSO else np.nan
D['pierde'] = [off(x, t) - off(v, t) for x, v, t in zip(D.est, D.ev, D.t)]
print('FBS', len(D), 'sin huso', D.pierde.isna().sum(), D.pierde.value_counts().to_dict(), D.groupby('f').size().to_dict())
tarde = (D['sem'] >= 10) & (D.tipo == 2); casa = ~D.neu; nf = D.hl < 0
for n, m in (('semana ≥ 10', tarde), ('todas', D.tipo == 2)): lados(1, f'visitante no favorito pierde 1 h, {n}', casa & nf & (D.pierde == 1) & m, D, TODO)
SEC = set('AZ NM NV UT CO WY ID MT'.split()); a, b = D.est.isin(SEC), D.ev.isin(SEC)
lados(2, 'visitante húmedo en estado seco', casa & a & ~b & D.ev.notna(), D, TODO); lados(2, 'visitante seco en estado húmedo', casa & ~a & b, D, TODO); fin('NCAAF')
