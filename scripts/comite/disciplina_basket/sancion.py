"""A1-A3: jugador a una técnica de la sanción. B1: qué pasa tras meterse en faltas (jugada a jugada 2023-26). Uso: sancion.py <dir>"""
import sys, numpy as np, pandas as pd
D = sys.argv[1]; A = pd.read_parquet(D + '/tecn.parquet'); A = A[A.e_min.notna()].copy(); r = A[A.po == 0]
A['ritmo'] = (A.tprev + 1.5) / (A.minprev + 1500) * 36                                # técnicas por 36 min previas, encogidas
def z(x, j): x = x.dropna(); m = x.mean(); s = (x - m).groupby(j.loc[x.index]).sum(); return f'{m:+.3f} (z {m / (np.sqrt((s ** 2).sum()) / len(x) + 1e-12):+.1f})'
for n, k in (('NBA 15, 17… (a una)', (A.po == 0) & (A.a_una == 1)), ('NBA 12-14', (A.po == 0) & A.tprev.between(12, 14)), ('NBA 9-11', (A.po == 0) & A.tprev.between(9, 11)), ('playoffs 5-6 (cerca de la 7)', (A.po == 1) & A.tprev.between(5, 6)), ('playoffs 3-4', (A.po == 1) & A.tprev.between(3, 4))):
    d = A[k]
    if not len(d): print(n, 'sin casos'); continue
    e = d.ritmo * d['min'] / 36; print(f'{n:30s} partidos {len(d):5d} jug {d.j.nunique():3d} técnicas {int(d.tec.sum()):4d} esperadas {e.sum():6.1f} razón {d.tec.sum() / e.sum():.2f} | min {z(d["min"] - d.e_min, d.j)} pts {z(d.pts - d.e_pts, d.j)} pf {z(d.pf - d.e_pf, d.j)} fta {z(d.fta - d.e_fta, d.j)}')
g = A[(A.po == 0) & (A.a_una == 1) & (A.e_min >= 28)].drop_duplicates('id'); g = g[g.to_c.notna()]; mm = np.where(g['loc'] == 1, g.ph - g.pa, g.pa - g.ph)
print('A3 a una, ≥28 min: partidos', len(g), 'total − cierre', round((g.ph + g.pa - g.to_c).mean(), 2), 'equipo − hándicap', round((mm + g.sp).mean(), 2), 'cubre', round((mm + g.sp > 0).mean(), 3))
S = '/tmp/claude-0/s/121186258727/scratchpad/nba'; p = pd.read_parquet(S + '/p.parquet', columns='id k per clk tipo j1 j2 anota sh sa'.split()).sort_values(['id', 'k']); p = p[p.per <= 6]
fal = p.tipo.str.contains('Foul', na=False) & ~p.tipo.str.contains('Turnover|Technical|No Foul', na=False); q = p[fal & (p.j1 > 0)].copy(); q['nf'] = q.groupby(['id', 'j1']).cumcount() + 1; B = pd.read_parquet(D + '/nba.parquet', columns='id j min pts reb ast e_min e_pts e_reb e_ast pf ses'.split())
# puntos ya hechos en el momento de la falta
s = p[(p.anota == 1) & (p.j1 > 0)].copy(); s['v'] = (p.sh.astype(float) + p.sa.astype(float)).groupby(p.id).diff().loc[s.index].clip(0, 3); s['ac'] = s.groupby(['id', 'j1']).v.cumsum()
E = []
for n, k, c in (('2 en 1.er cuarto', 2, q.per <= 1), ('3 en 1.ª parte', 3, q.per <= 2), ('4 antes de acabar el 3.º', 4, q.per <= 3), ('5 a más de 6 min', 5, (q.per <= 4) & ((q.per < 4) | (q.clk >= 360)))): E.append(q[(q.nf == k) & c].assign(n=n))
E = pd.concat(E).rename(columns=dict(j1='j')); E['s'] = (4 - E.per) * 720 + E.clk; E = pd.merge_asof(E.sort_values('k'), s[['id', 'j1', 'k', 'ac']].rename(columns=dict(j1='j')).sort_values('k'), on='k', by=['id', 'j']); E['ac'] = E.ac.fillna(0); E = E.merge(B, on=['id', 'j']); E = E[E.e_min >= 24]
E['queda'] = E.pts - E.ac; E['esp'] = E.e_pts * E.s / 2880; E['fuera'] = (E.pf >= 6).astype(int)
for n, d in E.groupby('n'): x = d.queda - d.esp; m = d['min'] - d.e_min; print(f'B1 {n:26s} n {len(d):5d} eliminado {d.fuera.mean():.1%} | minutos del partido {z(m, d.j)} | puntos que quedan: hechos {d.queda.mean():.2f}, esperados por su media {d.esp.mean():.2f}, diferencia {z(x, d.j)} = {100 * x.mean() / d.esp.mean():+.0f} %')
# control B1: en el mismo instante, los demás jugadores de ≥24 min que juegan ese partido
T = E[['id', 'k', 's', 'n', 'j']].rename(columns=dict(j='jf')).merge(B[(B.e_min >= 24) & (B['min'] > 0)], on='id'); T = T[T.j != T.jf]; T = pd.merge_asof(T.sort_values('k'), s[['id', 'j1', 'k', 'ac']].rename(columns=dict(j1='j')).sort_values('k'), on='k', by=['id', 'j']); T['ac'] = T.ac.fillna(0)
for n, d in T.groupby('n'): x = d.pts - d.ac - d.e_pts * d.s / 2880; print(f'control {n:26s} n {len(d):6d} puntos que quedan frente a su media {z(x, d.j)} = {100 * x.mean() / (d.e_pts * d.s / 2880).mean():+.0f} %')
