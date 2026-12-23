"""Familia 1: calibración de cada mercado derivado antes del saque (tipo × resultado × tramo de precio × ventana)."""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *
pd.set_option('display.width', 220); pd.set_option('display.max_rows', 500)
x = cargar(sys.argv[1]); x = x[~x.nulo]
def res(r):
    q = r.q.lower(); return q
q = x.q.astype(str); loc = x.base.str.split(r' vs\.? ', regex=True).str[0]; vis = x.base.str.split(r' vs\.? ', regex=True).str[1]
c = np.full(len(x), '', object); mt = x.mt.astype(str).values
dr = q.str.contains('draw|Neither', case=False).values
emp = np.array([a.startswith(b) if isinstance(b, str) else False for a, b in zip(q.str.replace('Will ', '', regex=False), loc)])
tres = np.isin(mt, ['moneyline', 'soccer_halftime_result', 'soccer_second_half_result', 'soccer_first_to_score'])
c = np.where(tres, np.where(dr, 'X', np.where(emp, '1', '2')), c)
lin = x.linea.fillna(0).astype(str).values
c = np.where(np.isin(mt, ['totals', 'first_half_totals', 'second_half_totals', 'total_corners', 'soccer_first_half_total_corners', 'soccer_team_totals', 'soccer_first_half_team_totals', 'soccer_team_total_corners', 'spreads']), lin, c)
ex = q.str.extract(r'(\d+) - (\d+)'); c = np.where(np.isin(mt, ['soccer_exact_score', 'soccer_first_half_exact_score']), (ex[0] + '-' + ex[1]).fillna('otro').values, c)
x['r'] = c; x['lado'] = np.where(x.l == 0, 'Sí/Más', 'No/Menos')
x['tr'] = pd.cut(x.p, [0, .2, .4, .6, .8, 1]).astype(str)
F = []
for v, xv in x.groupby('v'):
    vn = '<2h' if v else '2-48h'
    for (mt_, la), g in xv.groupby(['mt', 'lado'], observed=True):
        if g.par.nunique() < 120: continue
        F.append(dict(mt=mt_, lado=la, r='*', tr='*', v=vn, **medir(g)))
        for tr, h in g.groupby('tr'):
            if h.par.nunique() >= 120: F.append(dict(mt=mt_, lado=la, r='*', tr=tr, v=vn, **medir(h)))
        for r, h in g.groupby('r'):
            if r and h.par.nunique() >= 120: F.append(dict(mt=mt_, lado=la, r=r, tr='*', v=vn, **medir(h)))
o = informe(F, 'F1 calibración'); o.to_csv(sys.argv[1] + '/F1.csv', index=False)
print(o[(o.r == '*') & (o.tr == '*')].drop(columns=['r', 'tr', 'pasa', 'aprueba', 'nC', 'roiC', 'zC']).round(3).to_string())
print(o[o.pasa].drop(columns=['nC', 'roiC', 'zC', 'aprueba']).round(3).to_string())
