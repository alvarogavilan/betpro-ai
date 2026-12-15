"""NHL físico · comprobación FUERA DE MUESTRA 2023-24 … 2026-27 (después del archivo SBR, que acaba en nov-2022).
Mismas familias que nhl_fisico.py (variantes principales, ya fijadas; no se elige nada aquí), con tres fuentes de precio:
  DK   : DraftKings, dinero 2 vías previo (biblioteca_datos/nhl/nhl_cuotas_jjerlee.parquet, 2024-25; última foto previa al inicio)
  MMX  : cierre consenso 2025-26 y 2026-27 (minmaxxxer), cuota justa × 0,975 (margen de una casa ~5 %)
  KAL  : Kalshi, operaciones REALES: última compra (taker) del equipo en los 60 min previos — SÍ de su mercado o NO del rival —
         coste = precio + comisión 0,07·p·(1−p)
  POLY : Polymarket, operaciones REALES (taker) en los 60 min previos; coste = p + 0,01 + 0,05·p(1−p) (como el laboratorio)
Calendario y porteros: NHL API (nhl_porteros.csv.gz); hora de inicio: nhl_calendario.csv.gz.
Uso: python3 nhl_mercados.py <nhl_porteros.csv.gz> <nhl_calendario.csv.gz> <kalshi_nhl.jsonl.gz> <poly_nhl.jsonl.gz>"""
import sys, os, json, gzip, re
import numpy as np, pandas as pd
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI); sys.path.insert(0, os.path.join(AQUI, '..', 'fisico_otros'))
import metodo as M  # noqa: E402
from equipos_nhl import EQ, ESTRICTO, AMPLIO  # noqa: E402
RAIZ = os.path.join(AQUI, '..', '..', '..')
POR, CAL, KAL, POLY = sys.argv[1:5]

G = pd.read_csv(POR); G['fecha'] = pd.to_datetime(G.fecha)
G = G[G.temporada >= 20212022]
cal = pd.read_csv(CAL)
# partidos: a partir de las filas de porteros (una por portero); local = casa 'H'
P = (G.sort_values('titular', ascending=False).groupby(['gameId', 'equipo']).first().reset_index())
H = P[P.casa == 'H'].set_index('gameId'); A = P[P.casa == 'R'].set_index('gameId')
ids = H.index.intersection(A.index)
J = pd.DataFrame(dict(gameId=ids, fecha=H.loc[ids, 'fecha'].values, temporada=H.loc[ids, 'temporada'].values, h=H.loc[ids, 'equipo'].values,
                      a=A.loc[ids, 'equipo'].values, gh_contra=H.loc[ids, 'goles'].values, ga_contra=A.loc[ids, 'goles'].values))
# goles: los que encaja el portero titular no bastan (cambios de portero); se usan los del calendario cuando existen
gc = cal.set_index('gameId')
J['pl'] = J.gameId.map(gc.g_casa) if 'g_casa' in gc else np.nan
J['pv'] = J.gameId.map(gc.g_fuera) if 'g_fuera' in gc else np.nan
# para partidos sin calendario: suma de goles encajados por todos los porteros del equipo rival
GA = G.groupby(['gameId', 'casa']).goles.sum().unstack()
J['pl'] = J.pl.fillna(J.gameId.map(GA['R'])); J['pv'] = J.pv.fillna(J.gameId.map(GA['H']))
J['t0'] = pd.to_datetime(J.gameId.map(gc.inicio_utc), utc=True, errors='coerce')
J = J.sort_values(['fecha', 'gameId']).reset_index(drop=True)
# gana el local (incluye prórroga/penaltis): por la decisión W del portero
WIN = G[G.decision == 'W'].groupby('gameId').casa.first()
J['gana_h'] = J.gameId.map(WIN).map({'H': 1, 'R': 0})
J['gana_h'] = J.gana_h.fillna((J.pl > J.pv).astype(int)).astype(int)

# titulares y suplentes (misma definición que nhl_fisico.py)
T = G[G.titular == 1].sort_values(['fecha', 'gameId'])
SUP = {}
for (eq, tem), x in T.groupby(['equipo', 'temporada']):
    prev = []
    for r in x.itertuples(index=False):
        ult = prev[-20:]
        cnt = pd.Series(ult).value_counts() if ult else pd.Series(dtype=int)
        SUP[(r.gameId, eq)] = int(bool(len(cnt) and r.playerId != cnt.index[0] and cnt.iloc[0] / len(ult) >= 0.6 and len(ult) >= 8))
        prev.append(r.playerId)
ult = {}; F = []
for r in J.itertuples(index=False):
    f = {}
    for lado, eq in (('h', r.h), ('a', r.a)):
        p = ult.get(eq)
        f[lado + '_rest'] = (r.fecha - p[0]).days if p else 9
        f[lado + '_viaje'] = int(bool(p and p[1] != r.h))
        f[lado + '_prev'] = p[1] if p else None
        f[lado + '_sup'] = SUP.get((r.gameId, eq), np.nan)
    for eq in (r.h, r.a): ult[eq] = (r.fecha, r.h)
    F.append(f)
J = pd.concat([J, pd.DataFrame(F)], axis=1)
J['tz_d'] = [EQ.get(h, (0, 0, 0, 0))[2] - EQ.get(a, (0, 0, 0, 0))[2] for h, a in zip(J.h, J.a)]
J['mes'] = J.fecha.dt.month
print(f'partidos NHL API {J.temporada.min()}…{J.temporada.max()}: {len(J)} · con hora {J.t0.notna().sum()} · suplente conocido {J.h_sup.notna().mean():.3f}')

# ------------------------------------------------------------------ precios por partido y lado
PR = {}   # (gameId, 'h'/'a', fuente) -> cuota
# DraftKings 2024-25
dk = pd.read_parquet(os.path.join(RAIZ, 'biblioteca_datos/nhl/nhl_cuotas_jjerlee.parquet'))
dk = dk[(dk.odds_description == 'MONEY_LINE_2_WAY') & dk.is_pregame & (dk.betting_partner == 'DraftKings')].sort_values('last_updated_utc')
dk = dk.groupby('game_id').last()
amer = lambda x: 1 + x / 100 if x > 0 else 1 + 100 / abs(x)
for gid, r in dk.iterrows():
    if pd.notna(r.home_odds) and pd.notna(r.away_odds):
        PR[(int(gid), 'h', 'DK')] = amer(r.home_odds); PR[(int(gid), 'a', 'DK')] = amer(r.away_odds)
# minmaxxxer: se casa por fecha y local (nombres completos → siglas por el calendario de la NHL API)
NOM = {'Anaheim Ducks': 'ANA', 'Boston Bruins': 'BOS', 'Buffalo Sabres': 'BUF', 'Calgary Flames': 'CGY', 'Carolina Hurricanes': 'CAR',
       'Chicago Blackhawks': 'CHI', 'Colorado Avalanche': 'COL', 'Columbus Blue Jackets': 'CBJ', 'Dallas Stars': 'DAL', 'Detroit Red Wings': 'DET',
       'Edmonton Oilers': 'EDM', 'Florida Panthers': 'FLA', 'Los Angeles Kings': 'LAK', 'Minnesota Wild': 'MIN', 'Montreal Canadiens': 'MTL',
       'Montréal Canadiens': 'MTL', 'Nashville Predators': 'NSH', 'New Jersey Devils': 'NJD', 'New York Islanders': 'NYI', 'New York Rangers': 'NYR',
       'Ottawa Senators': 'OTT', 'Philadelphia Flyers': 'PHI', 'Pittsburgh Penguins': 'PIT', 'San Jose Sharks': 'SJS', 'Seattle Kraken': 'SEA',
       'St. Louis Blues': 'STL', 'St Louis Blues': 'STL', 'Tampa Bay Lightning': 'TBL', 'Toronto Maple Leafs': 'TOR', 'Utah Hockey Club': 'UTA',
       'Utah Mammoth': 'UTA', 'Vancouver Canucks': 'VAN', 'Vegas Golden Knights': 'VGK', 'Washington Capitals': 'WSH', 'Winnipeg Jets': 'WPG'}
idx = {(r.fecha.date(), r.h): r.gameId for r in J.itertuples(index=False)}
nmmx = 0
for f in ('minmaxxxer_nhl_2025_26_closing_odds.parquet', 'minmaxxxer_nhl_2026_27_odds.parquet'):
    m = pd.read_parquet(os.path.join(RAIZ, 'biblioteca_datos/nhl', f))
    for r in m.itertuples(index=False):
        h = NOM.get(r.home_team)
        gid = idx.get((pd.Timestamp(r.date_et).date(), h))
        if gid is None or pd.isna(r.close_fair_home_odds): continue
        PR[(gid, 'h', 'MMX')] = float(r.close_fair_home_odds) * 0.975; PR[(gid, 'a', 'MMX')] = float(r.close_fair_away_odds) * 0.975; nmmx += 1
print('precios: DK', sum(1 for k in PR if k[2] == 'DK') // 2, '· MMX', nmmx)


def ultima_compra(ops, lados, ventana=60):
    """ops: [min antes, lado, precio, tamaño]; última compra (la más cercana al inicio) de alguno de los lados en la ventana."""
    c = [o for o in ops if o[1] in lados and 0 <= o[0] <= ventana and 0.02 <= o[2] <= 0.98]
    return min(c, key=lambda o: o[0])[2] if c else None


nk = 0
if os.path.exists(KAL):
    porg = {}
    for ln in gzip.open(KAL, 'rt'):
        r = json.loads(ln)
        if 'gameId' in r and r.get('lado_equipo'): porg.setdefault(r['gameId'], {})[r['lado_equipo']] = r
    for gid, d in porg.items():
        for lado, otro in (('casa', 'fuera'), ('fuera', 'casa')):
            cands = []
            if lado in d: cands += [(o[0], o[2]) for o in d[lado]['ops'] if o[1] == 'y' and 0 <= o[0] <= 60]
            if otro in d: cands += [(o[0], o[2]) for o in d[otro]['ops'] if o[1] == 'n' and 0 <= o[0] <= 60]
            cands = [c for c in cands if 0.02 <= c[1] <= 0.98]
            if not cands: continue
            p = min(cands)[1]
            PR[(gid, 'h' if lado == 'casa' else 'a', 'KAL')] = 1 / (p + 0.07 * p * (1 - p)); nk += 1
print('precios Kalshi (lado-partido):', nk)
npl = 0
if os.path.exists(POLY):
    abr_de = {}
    for nm, ab in NOM.items(): abr_de[nm.split()[-1].lower()] = ab
    abr_de.update({'blues': 'STL', 'wings': 'DET', 'leafs': 'TOR', 'knights': 'VGK', 'jackets': 'CBJ', 'club': 'UTA', 'mammoth': 'UTA', 'hc': 'UTA'})
    for ln in gzip.open(POLY, 'rt'):
        r = json.loads(ln)
        t0 = pd.Timestamp(r['inicio'], unit='s', tz='UTC')
        eqs = [abr_de.get(str(o).split()[-1].lower()) for o in r['resultados']]
        if None in eqs: continue
        x = J[(J.t0.notna()) & ((J.t0 - t0).abs() <= pd.Timedelta(hours=3)) & J.h.isin(eqs) & J.a.isin(eqs)]
        if len(x) != 1: continue
        g = x.iloc[0]
        for i, eq in enumerate(eqs):
            p = ultima_compra(r['ops'], [i])
            if p is None: continue
            PR[(int(g.gameId), 'h' if eq == g.h else 'a', 'POLY')] = 1 / (p + 0.01 + 0.05 * p * (1 - p)); npl += 1
print('precios Polymarket (lado-partido):', npl)

# ------------------------------------------------------------------ reglas fijadas (las principales de nhl_fisico.py)
REGLAS = {
    'N1 suplente local, rival con nº1 → visitante': ((J.h_sup == 1) & (J.a_sup == 0), 'a'),
    'N1 suplente visitante, rival con nº1 → local': ((J.a_sup == 1) & (J.h_sup == 0), 'h'),
    'N2 visitante b2b con viaje, local descansado → local': ((J.a_rest == 1) & (J.a_viaje == 1) & (J.h_rest >= 2), 'h'),
    'N2 local b2b con viaje, visitante descansado → visitante': ((J.h_rest == 1) & (J.h_viaje == 1) & (J.a_rest >= 2), 'a'),
    'N3 visitante ≥2 h al este → local': (J.tz_d >= 2, 'h'),
    'N3 visitante ≥2 h al oeste → local': (J.tz_d <= -2, 'h'),
    'N4 en Denver → local': (J.h == 'COL', 'h'),
    'N4 en Denver, visitante b2b → local': ((J.h == 'COL') & (J.a_rest == 1), 'h'),
    'N4 altitud ≥1000 m (COL, CGY, UTA) → local': (J.h.isin(['COL', 'CGY', 'UTA']), 'h'),
    'N5 cálido, visitante de clima frío → local': (J.h.isin(ESTRICTO) & ~J.a.isin(AMPLIO), 'h'),
    'referencia: todos los locales': (pd.Series(True, index=J.index), 'h'),
    'referencia: todos los visitantes': (pd.Series(True, index=J.index), 'a'),
}
print('\nROI por regla y fuente de precio (n, ROI, z). Sin selección: es una comprobación descriptiva fuera de muestra.')
filas = []
for nom, (m, lado) in REGLAS.items():
    s = J[m.fillna(False).astype(bool)]
    fila = dict(regla=nom)
    for fu in ('DK', 'MMX', 'KAL', 'POLY'):
        q = s.gameId.map(lambda g: PR.get((int(g), lado, fu)))
        ok = q.notna()
        g = (s.gana_h if lado == 'h' else 1 - s.gana_h)[ok]
        n, roi, z = M.resumen(g, q[ok].astype(float))
        fila[f'{fu}_n'], fila[f'{fu}_roi'], fila[f'{fu}_z'] = n, roi, z
    filas.append(fila)
with pd.option_context('display.width', 250, 'display.float_format', '{:.3f}'.format):
    print(pd.DataFrame(filas).to_string(index=False))
