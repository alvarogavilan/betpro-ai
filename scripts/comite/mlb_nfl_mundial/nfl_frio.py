"""Top 10 mundial, punto 8: NFL frío extremo en casa contra visitante de clima cálido o de domo (Borghesi 2007).
No repetido: las «31 familias» NFL estructurales (teasers, husos, descanso, números clave, motivación, QB) y las
12 familias de tiempo previsto (totales con frío/calor/lluvia/nieve) no cruzan el frío con el clima habitual del VISITANTE
ni prueban el hándicap del local.
Datos: nflverse games.csv 1999-2026 (temperatura oficial al inicio, techo, hándicap/total de cierre con cuotas reales
2006+; antes −110). Clima de referencia del visitante: 70 °F si su estadio es domo/cerrado esa temporada; si no, mediana
de la temperatura de sus partidos en casa al aire libre de la semana 12 en adelante en temporadas ANTERIORES.
dif = ref_visitante − temperatura del partido. Solo local al aire libre, sin neutrales.
Uso: python3 -I nfl_frio.py games.csv"""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import Comite, ganancia, etapas

g = pd.read_csv(sys.argv[1])
g = g[g.result.notna() & g.spread_line.notna()].copy()
g['fecha'] = pd.to_datetime(g.gameday)
g = g.sort_values(['fecha', 'gametime', 'game_id']).reset_index(drop=True)
REN = {'SD': 'LAC', 'STL': 'LA', 'OAK': 'LV'}
g['h'] = g.home_team.replace(REN); g['a'] = g.away_team.replace(REN)
g['et'], c1, c2 = etapas(g.fecha.values)
print(f'NFL {len(g)} partidos {g.season.min()}-{g.season.max()} · ENTRENO < {str(c1)[:10]} ≤ ELEGIR < {str(c2)[:10]} ≤ CIEGO')

# techo habitual de cada equipo por temporada (con el nombre original del equipo, que es el que tiene estadio)
casa = g[g.location != 'Neutral']
techo = casa.groupby(['season', 'home_team']).roof.agg(lambda s: s.isin(['dome', 'closed']).mean())
# clima de diciembre del equipo: mediana de temperatura en casa al aire libre, semana ≥ 12, temporadas anteriores
fr = casa[(casa.week >= 12) & (casa.roof == 'outdoors') & casa.temp.notna()]
med = {}
for (s, t), x in fr.groupby(['season', 'home_team']).temp:
    med.setdefault(t, []).append((s, list(x)))

def ref(team, s):
    dom = techo.get((s, team), np.nan)
    if np.isnan(dom):   # sin partidos en casa esa temporada (raro): temporada anterior
        dom = techo.get((s - 1, team), 0)
    if dom >= 0.5:
        return 70.0, 'domo'
    v = [t for ss, xs in med.get(team, []) if s - 4 <= ss < s for t in xs]
    if len(v) < 3:
        v = [t for ss, xs in med.get(team, []) if ss <= s for t in xs]
    return (float(np.median(v)) if v else np.nan), 'aire'

R = [ref(t, s) for t, s in zip(g.away_team, g.season)]
g['ref_v'] = [r[0] for r in R]; g['tipo_v'] = [r[1] for r in R]
g['dif'] = g.ref_v - g.temp
g['calido'] = (g.tipo_v == 'domo') | (g.ref_v >= 58)
aire = g.roof.isin(['outdoors', 'open']) & (g.location != 'Neutral') & g.temp.notna()

def am(x, defecto=-110):
    x = pd.to_numeric(x, errors='coerce').fillna(defecto)
    return np.where(x > 0, 1 + x / 100, 1 + 100 / -x)

mh = g.result - g.spread_line
g['p_local'] = ganancia(np.where(mh > 0, 1, np.where(mh < 0, 0, np.nan)), am(g.home_spread_odds))
mt = g.total - g.total_line
g['p_menos'] = ganancia(np.where(mt < 0, 1, np.where(mt > 0, 0, np.nan)), am(g.under_odds))
g['p_mas'] = ganancia(np.where(mt > 0, 1, np.where(mt < 0, 0, np.nan)), am(g.over_odds))

print('\nEfecto (sin mercado): margen del local − hándicap de cierre y total − línea, local al aire libre')
for nom, m in (('todos aire libre', aire), ('dif ≥ 15', aire & (g.dif >= 15)), ('dif ≥ 20', aire & (g.dif >= 20)),
               ('dif ≥ 25', aire & (g.dif >= 25)), ('≤32 °F y visitante domo/cálido', aire & (g.temp <= 32) & g.calido),
               ('≤32 °F y visitante frío (control)', aire & (g.temp <= 32) & ~g.calido)):
    x = g[m]
    print(f'  {nom:36s} n={len(x):5d}  local vs hándicap {mh[m].mean():+5.2f} (z {mh[m].mean() / mh[m].std() * np.sqrt(m.sum()):+.2f})'
          f'  total vs línea {mt[m].mean():+5.2f} (z {mt[m].mean() / mt[m].std() * np.sqrt(m.sum()):+.2f})  '
          f'p_local_cubre {np.mean(mh[m] > 0) / max(1e-9, np.mean(mh[m] != 0)):.3f}')

C = Comite('NFL frío en casa vs visitante cálido/domo (Borghesi)')
wk10 = (g.week >= 10)
V = [('hándicap → local', 'p_local', 'dif ≥ 15', aire & (g.dif >= 15)),
     ('hándicap → local', 'p_local', 'dif ≥ 20', aire & (g.dif >= 20)),
     ('hándicap → local', 'p_local', 'dif ≥ 25', aire & (g.dif >= 25)),
     ('hándicap → local', 'p_local', 'dif ≥ 20 · visitante de domo', aire & (g.dif >= 20) & (g.tipo_v == 'domo')),
     ('hándicap → local', 'p_local', 'dif ≥ 20 · visitante cálido aire libre', aire & (g.dif >= 20) & (g.tipo_v == 'aire') & (g.ref_v >= 58)),
     ('hándicap → local', 'p_local', 'dif ≥ 20 · semana ≥ 10', aire & (g.dif >= 20) & wk10),
     ('hándicap → local', 'p_local', '≤ 32 °F · visitante domo/cálido', aire & (g.temp <= 32) & g.calido),
     ('hándicap → local', 'p_local', '≤ 25 °F · visitante domo/cálido', aire & (g.temp <= 25) & g.calido),
     ('total', 'p_menos', 'dif ≥ 20 → menos', aire & (g.dif >= 20)),
     ('total', 'p_mas', 'dif ≥ 20 → más', aire & (g.dif >= 20)),
     ('total', 'p_menos', '≤ 32 °F · visitante domo/cálido → menos', aire & (g.temp <= 32) & g.calido),
     ('total', 'p_menos', 'dif ≥ 25 → menos', aire & (g.dif >= 25))]
for fam, col, nom, m in V:
    C.var(fam, nom, np.where(m, g[col], np.nan), g.et.values, min_n=60)
N, P, A = C.informe()
print('(n mínimo a ciegas rebajado a 60 por la rareza del frío extremo; el criterio z > 1,65 se mantiene)')

print('\nPor temporada (dif ≥ 20, hándicap → local, ROI %):')
m = aire & (g.dif >= 20)
print(g[m].groupby('season').p_local.agg(['count', lambda v: 100 * np.nanmean(v)]).rename(columns={'<lambda_0>': 'roi'}).round(1).T.to_string())
print('\nCasos 2024-2026 (dif ≥ 20):')
print(g[m & (g.season >= 2024)][['gameday', 'away_team', 'home_team', 'temp', 'ref_v', 'dif', 'spread_line', 'result', 'total_line', 'total']].to_string())
