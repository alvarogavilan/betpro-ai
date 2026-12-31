"""Paso 1 (sin cuotas): B2 riesgo de faltas, suplente, C trío × tiros libres, D edad y vuelta de lesión. NBA."""
import sys, numpy as np, pandas as pd, glob
D = sys.argv[1]; A = pd.read_parquet(D + '/nba.parquet'); A = A[(A.f >= '2012-10-01') & A.e_min.notna() & (A.nj >= 15)].copy()
A['fase'] = np.where(A.ses <= 2023, 'desc', 'conf')
for c in ('min', 'pts', 'reb', 'ast', 'pra', 'pf', 'fta'): A['d_' + c] = A[c] - A['e_' + c]
def m(d, c):
    x = d[c].dropna(); e = x.groupby(d.loc[x.index, 'j']).agg(['sum', 'size']); mu = x.mean(); s = np.sqrt(((e['sum'] - mu * e['size']) ** 2).sum()) / max(len(x), 1); return f'{mu:+.2f}({mu / s if s else 0:+.1f})'
# centrar: quitar media por temporada y grupo de minutos (regresión de minutos altos/bajos)
A['gm'] = pd.cut(A.e_min, [0, 12, 18, 22, 26, 30, 34, 50]).astype(str)
for c in ('min', 'pts', 'reb', 'ast', 'pra', 'pf', 'fta'): A['c_' + c] = A['d_' + c] - A.groupby(['ses', 'gm'])['d_' + c].transform('mean')
A['foulout'] = (A.pf >= 6).astype(float); A['pf5'] = (A.pf >= 5).astype(float)
def linea(nom, d, ref=None):
    for f in ('desc', 'conf'):
        x = d[d.fase == f]
        print(f'{nom:62s} {f} n{len(x):6d} min {m(x, "c_min")} pts {m(x, "c_pts")} reb {m(x, "c_reb")} ast {m(x, "c_ast")} pra {m(x, "c_pra")} pf {m(x, "c_pf")} fta {m(x, "c_fta")} | 5+ faltas {x.pf5.mean():.3f} elim {x.foulout.mean():.3f}')
R = A[A.e_min >= 20].copy(); print('Media centrada por temporada y tramo de minutos (z agrupado por jugador entre paréntesis)')
R['pr'] = R.groupby('ses').risk.rank(pct=True); R['mult'] = R.prov_riv.fillna(1) * R.ftri.fillna(1); R['pm'] = R.groupby('ses').mult.rank(pct=True); R['prf'] = R.groupby('ses').rf.rank(pct=True)
for u in (.9, .95, .98): linea(f'B2 riesgo total ≥{u}', R[R.pr >= u])
linea('B2 riesgo ≤0,1', R[R.pr <= .1])
for u in (.8, .9, .95): linea(f'B2 partido que pita (rival×trío ≥{u}), cualquiera', R[R.pm >= u])
for u, v in ((.8, .8), (.9, .8), (.8, .9), (.9, .9)): linea(f'B2 faltón ≥{u} y partido que pita ≥{v}', R[(R.prf >= u) & (R.pm >= v)])
linea('B2 faltón ≥0,8 y partido que NO pita ≤0,2', R[(R.prf >= .8) & (R.pm <= .2)])
for a in ('C', 'PF', 'F', 'G'): linea(f'B2 {a} faltón ≥0,8 y partido que pita ≥0,8', R[(R.pos == a) & (R.prf >= .8) & (R.pm >= .8)])
# suplente: mismo puesto, 8-22 min
G = A.assign(gp=A.pos.map(lambda p: 'C' if p == 'C' else 'F' if p in ('PF', 'SF', 'F') else 'G')); H = R[(R.prf >= .8) & (R.pm >= .8)].copy(); H['gp'] = H.pos.map(lambda p: 'C' if p == 'C' else 'F' if p in ('PF', 'SF', 'F') else 'G')
s = G[(G.e_min.between(8, 22))].merge(H[['id', 'eq', 'gp', 'j']].rename(columns=dict(j='jt')).drop_duplicates(['id', 'eq', 'gp']), on=['id', 'eq', 'gp']); s = s[s.j != s.jt].sort_values('e_min', ascending=False).drop_duplicates(['id', 'eq', 'gp']); linea('B2 suplente del faltón en partido que pita', s); linea('    solo pívots', s[s.gp == 'C'])
q = R.groupby('ses').e_fta.rank(pct=True)
for u in (.8, .9): linea(f'C vive del TL (20 %) y trío que pita TL ≥{u}', R[(q >= .8) & (R.ptri_tl >= u)]); linea(f'C vive del TL (20 %) y trío que pita TL ≤{1 - u:.1f}', R[(q >= .8) & (R.ptri_tl <= 1 - u)])
linea('C todos, trío ≥0,9', R[R.ptri_tl >= .9]); linea('C todos, trío ≤0,1', R[R.ptri_tl <= .1])
# edad
B = pd.concat([pd.read_parquet(f, columns=['player', 'birth_date']) for f in glob.glob(D + '/sdv/sportsdataverse/sportsdataverse-data/nba_stats_rosters/*.parquet') if int(f[-12:-8]) >= 2010]).drop_duplicates('player'); B['b'] = pd.to_datetime(B.birth_date, errors='coerce', format='%b %d, %Y')
import re, unicodedata
nz = lambda x: re.sub(r'\b(jr|sr|ii|iii|iv)\b', '', re.sub(r"[.'’\-]", '', unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower())).replace(' ', '')
b = dict(zip(B.player.map(nz), B.b)); n = R.n.drop_duplicates(); mp = {x: b.get(nz(x)) for x in n}; R['edad'] = (R.f - pd.to_datetime(R.n.map(mp))).dt.days / 365.25; print('con edad', R.edad.notna().mean().round(3))
for a, z in ((0, 24), (24, 30), (30, 33), (33, 36), (36, 50)): linea(f'D 2.º en dos días, media ≥28 min, edad {a}-{z}', R[(R.desc == 1) & (R.e_min >= 28) & R.edad.between(a, z - .001)])
linea('D ≥33 descansado (3+ días)', R[(R.desc >= 3) & (R.desc < 8) & (R.e_min >= 28) & (R.edad >= 33)])
W = R[R.ses_ult == R.ses]
for a, z in ((10, 20), (20, 40), (40, 200)): linea(f'D 1.º tras {a}-{z} días fuera', W[W.desc.between(a, z - 1)]); linea(f'D 2.º partido tras {a}-{z} días fuera', W[W.desc_ant.between(a, z - 1) & (W.desc < 8)])
linea('D 1.º tras ≥10 días, media ≥30 min', W[(W.desc >= 10) & (W.e_min >= 30)]); linea('D 2.º tras ≥10 días, media ≥30 min', W[(W.desc_ant >= 10) & (W.desc < 8) & (W.e_min >= 30)])
