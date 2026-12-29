"""Bloque C con líneas SBR. Uso: python3 -I ncaab_descanso.py <d2h.pkl> <um.pkl> <ncaab.pkl> <dir t2> <ext.pkl> <salida.pkl>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ncaab_base import *
a = sys.argv[1:]; D = pd.read_pickle(a[0]); X = extra(pd.read_pickle(a[2]), a[3], a[4]); X.to_pickle(a[5]); D = D.merge(X, on='id', how='left').merge(pd.read_pickle(a[1])[['id', 'zs', 's2']].assign(id=lambda x: x.id.astype(int)).drop_duplicates('id'), on='id', how='left').reset_index(drop=True); D['alt'] = D.alt.fillna(False).astype(bool); D['ay_h'] = D.ay_h.fillna(False).astype(bool); D['ay_a'] = D.ay_a.fillna(False).astype(bool); D['neu'] = D.neu.fillna(False).astype(bool)
T = D.temp.values; f = np.where(T <= 2014, 1, np.where(T <= 2017, 2, 3)); e = f == 1; D['pm'], _ = cv(D, e, F1, 'z', 'temp', l=300.); D['pj'], b = cv(D, e, ['pm', 'trio'], 'z', 'temp', l=1.); print('recta modelo + trío', b); q = lambda c, p: np.nanquantile(D[c][e], p)
k = dict(pj5=q('pj', .05), pj10=q('pj', .1), PJ5=q('pj', .95), PJ10=q('pj', .9), t5=q('trio', .05), m10=q('pm', .1), r80=q('rit', .8)); print({x: round(v, 2) for x, v in k.items()}); print('mejor jugador identificado', D.fm_h.notna().mean().round(2), 'los dos ayer', (D.ay_h & D.ay_a).sum(), 'altura', D.alt.sum())
for n, (s, m, t) in reglas(D, k).items(): reg(n, m, (D.z if t == 't' else D.zs).values * s, f, T)
fin(); import json; E = D[D.z.notna()]; json.dump(k, open(os.path.dirname(a[5]) + '/cortes_c.json', 'w')); D.to_pickle(os.path.dirname(a[5]) + '/c_sbr.pkl')
