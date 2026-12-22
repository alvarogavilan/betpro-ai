"""LoL: parche nuevo (E1), lado azul/rojo y quién lo elige (E4). Partidas: Leaguepedia vía gptilt/lol-esports-matches (CC BY-SA).
El lado se compra al empezar la partida: fin del mapa detectado en las operaciones − duración − 2 min (el draft ya es público)."""
import glob, difflib, collections
import numpy as np, pandas as pd
from comun import *; from protocolo import ESPORTS
G = pd.read_parquet(glob.glob(f'{DAT}/x/gp/**/games.parquet', recursive=True)[0]); G = G[G.datetime_utc > '2025-09-20'].copy()
G['t'] = pd.to_datetime(G.datetime_utc).astype('int64') // 10 ** (9 if str(pd.to_datetime(G.datetime_utc).dtype).endswith('ns]') else 6 if 'us' in str(pd.to_datetime(G.datetime_utc).dtype) else 0)
G['dur'] = G.gamelength.map(lambda s: sum(int(x) * 60 ** i for i, x in enumerate(reversed(str(s).split(':')))) if ':' in str(s) else np.nan); G['nr'] = pd.to_numeric(G.game_number, errors='coerce'); G['patch'] = G.patch.str.strip()
G['nb'], G['nrj'] = G.team_blue.map(nn), G.team_red.map(nn); G = G.dropna(subset=['nr']).sort_values('t')
D = pd.read_pickle(f'{DAT}/esports.pkl'); D = D[D.j == 'lol'].reset_index(drop=True); O = Ops()
M = collections.defaultdict(list)
for mid, g in G.groupby('match_id'): M[int(g.t.min() // 86400)].append((g.t.min(), {g.nb.iloc[0], g.nrj.iloc[0]}, g))
sim = lambda x, y: 1. if x == y else .9 if len(min(x, y, key=len)) >= 3 and (x in y or y in x) else difflib.SequenceMatcher(None, x, y).ratio()
rec = []
for r in D.itertuples():
    best = (0, None)
    for dd in (-1, 0, 1):
        for t, s, g in M.get(int(r.ini // 86400) + dd, []):
            if abs(t - r.ini) > 5 * 3600 or len(s) < 2: continue
            u, v = sorted(s); q = max(min(sim(r.na, u), sim(r.nb, v)), min(sim(r.na, v), sim(r.nb, u))) - abs(t - r.ini) / 3e5
            if q > best[0]: best = (q, g)
    if best[0] < .72: continue
    g = best[1]
    for z in g.itertuples():
        az = sim(r.na, z.nb) + sim(r.nb, z.nrj) >= sim(r.na, z.nrj) + sim(r.nb, z.nb); rec.append(dict(i=r.Index, k=int(z.nr), az=az, gana_a=(z.winner == z.team_blue) == az, dur=z.dur, t=z.t, patch=z.patch, lig=z.tournament))
R = pd.DataFrame(rec).drop_duplicates(['i', 'k']); R = R.merge(D.assign(i=D.index), on='i')
for k in (1, 2): x = R[(R.k == k) & R[f'y{k}'].isin([0, 1])]; print(f'cruce mapa {k}: {len(x)} · ganador coincide {(x.gana_a == (x[f"y{k}"] == 1)).mean():.4f}')
bad = set(R[(R.k == 1) & R.y1.isin([0, 1]) & (R.gana_a != (R.y1 == 1))].i); R = R[~R.i.isin(bad)]; print('series cruzadas', R.i.nunique(), 'de', len(D))
gl = G[G.t > 0].drop_duplicates('match_id'); print('azul gana', round((G.winner == G.team_blue).mean(), 3))
C = Comite(ESPORTS, 'LoL: lado y parche')
# E4
P = []
for k in range(1, 5):
    x = R[(R.k == k) & R[f'f{k}'].notna() & R.dur.notna() & R[f'm{k}'].notna()].copy(); x['t0'] = (x[f'f{k}'] - x.dur - 120).astype('int64'); s = x[f's{k}'].astype(int).values; mid = x[f'm{k}'].astype('int64').values
    x['qa'], x['tq'] = O.despues(mid, s, x.t0.values, x.t0.values + 420); x['qb'], _ = O.despues(mid, 1 - s, x.t0.values, x.t0.values + 420); x['yy'] = x[f'y{k}']; x['prev'] = x[f'g{k - 1}'] if k > 1 else np.nan; P.append(x)
P = pd.concat(P); P['maj'] = P.lig.str.contains(r'LCK/|LPL/|LEC/|LCS/|Worlds|World Championship|MSI|Mid-Season|First Stand|LCP/|LTA', regex=True) & ~P.lig.str.contains('CL/|Academy|Challengers')
P['g'] = P.ev
def lado(fam, var, sa, sb): C.add(fam, var, np.r_[P.t0[sa], P.t0[sb]], np.r_[P.ev[sa], P.ev[sb]], np.r_[P.qa[sa], P.qb[sb]], np.r_[P.yy[sa], 1 - P.yy[sb]])
az = P.az.astype(bool)
print('azul gana en las partidas con precio', round(np.where(az, P.yy, 1 - P.yy).mean(), 3), 'precio medio', round(float(np.nanmean(np.where(az, P.qa, P.qb))), 3), 'n', len(P))
for n, m in (('todas', az | True), ('mapa 1', P.k == 1), ('mapa 2+', P.k > 1), ('ligas mayores', P.maj), ('ligas menores', ~P.maj), ('2026 (elección de lado o de pick)', P.ini > 1767225600), ('parejo', P.p0.between(.4, .6))):
    lado('E4 lado', f'azul, {n}', m & az, m & ~az); lado('E4 lado', f'rojo, {n}', m & ~az, m & az)
pr = P.prev
lado('E4 lado', 'perdedor del mapa anterior en azul', (pr == 0) & az, (pr == 1) & ~az); lado('E4 lado', 'perdedor del mapa anterior en rojo', (pr == 0) & ~az, (pr == 1) & az); lado('E4 lado', 'ganador del mapa anterior en azul', (pr == 1) & az, (pr == 0) & ~az); lado('E4 lado', 'ganador del mapa anterior en rojo', (pr == 1) & ~az, (pr == 0) & az)
# E1: días desde que ese parche se estrena en cualquier competición y si es el estreno del equipo con él
S = R[R.k == 1].copy(); G['pn'] = G.patch; ini_p = G[G.pn.str.match(r'\d+\.\d+$', na=False)].groupby('pn').t.quantile(.01); S['dp'] = (S.ini - S.patch.map(ini_p)) / 86400
tg = pd.concat([G[['t', 'pn', 'nb']].rename(columns={'nb': 'q'}), G[['t', 'pn', 'nrj']].rename(columns={'nrj': 'q'})]).groupby(['q', 'pn']).t.min(); lt = G.groupby(['tournament', 'pn']).t.min()
S['dl'] = [(r.ini - lt.get((r.lig, r.patch), np.nan)) / 86400 for r in S.itertuples()]; big = S.patch.isin(['26.01', '26.09', '26.17'])     # inicio de temporada / fase (parches grandes de Riot 2026)
def serie(fam, var, sa, sb): C.add(fam, var, np.r_[S.ini[sa], S.ini[sb]], np.r_[S.ev[sa], S.ev[sb]], np.r_[S.pa[sa], S.pb[sb]], np.r_[S.y[sa], 1 - S.y[sb]])
fa = S.p0 >= .5
for n, m in (('≤3 días de parche', S.dp <= 3), ('≤7 días de parche', S.dp <= 7), ('≥14 días de parche (control)', S.dp >= 14), ('primeros 3 días del parche en su liga', S.dl <= 3), ('parche grande, ≤14 días', big & (S.dp <= 14))):
    serie('E1 parche', f'no favorito, {n}', m & ~fa, m & fa); serie('E1 parche', f'favorito, {n}', m & fa, m & ~fa); serie('E1 parche', f'no favorito ≤0,35, {n}', m & (S.p0 <= .35), m & (S.p0 >= .65))
C.informe()
