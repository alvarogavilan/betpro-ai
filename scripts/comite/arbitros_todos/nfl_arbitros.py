"""NFL: el equipo arbitral (referee jefe) → faltas / yardas de penalti → puntos frente al total de cierre, y sesgo local → hándicap.
Datos: nflverse schedules (games.csv: referee, total_line, over/under_odds, spread_line y cuotas de hándicap) +
nflverse stats_team_week_<año>.csv (penalties, penalty_yards por equipo y partido). 1999-2026, temporada regular y playoffs.
Tendencia del referee SOLO con partidos de días anteriores (encogida k, «carrera» y «reciente»), percentil frente a los
1.500 partidos previos. Precio: cuota real de cierre de nflverse (over_odds/under_odds; −110 si falta, 1999-2005).
Reparto 50/25/25 por fecha. Uso: python3 -I nfl_arbitros.py <dir_datos>"""
import glob, os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import Comite, res_total, etapas, pago, tendencias, percentil_previo, media_movil_previa, corr_etapas, quintiles

DIR = sys.argv[1]
g = pd.read_csv(os.path.join(DIR, 'games.csv'))
g = g[g.result.notna() & g.referee.notna()].copy()
st = pd.concat([pd.read_csv(f, usecols=['game_id', 'team', 'penalties', 'penalty_yards']) for f in sorted(glob.glob(os.path.join(DIR, 'st_*.csv')))])
pen = st.groupby('game_id')[['penalties', 'penalty_yards']].sum(min_count=2)
g = g.join(pen, on='game_id')
sth = st.set_index(['game_id', 'team'])
g['pen_h'] = [sth.penalties.get((i, t), np.nan) for i, t in zip(g.game_id, g.home_team)]
g['pen_a'] = [sth.penalties.get((i, t), np.nan) for i, t in zip(g.game_id, g.away_team)]
g['fecha'] = pd.to_datetime(g.gameday)
D = g.sort_values(['fecha', 'gametime']).reset_index(drop=True)
D['ofic_s'] = D.referee.str.strip()
print(f'NFL partidos {len(D)} ({D.season.min()}-{D.season.max()}), con faltas {D.penalties.notna().sum()}, referees {D.ofic_s.nunique()}')
fe = D.fecha.values
D['r_pen'] = D.penalties - media_movil_previa(D.penalties.values, fe, 256)
D['r_yds'] = D.penalty_yards - media_movil_previa(D.penalty_yards.values, fe, 256)
D['r_tot'] = D.total - D.total_line
D['r_hp'] = (D.pen_a - D.pen_h) - media_movil_previa((D.pen_a - D.pen_h).values, fe, 256)   # faltas a favor del local
D['r_h'] = D.result - D.spread_line
T = tendencias(D, ['r_pen', 'r_yds', 'r_tot', 'r_hp', 'r_h'], k=16.0, lam=0.97)
D = pd.concat([D, T], axis=1)
exp = (D.r_tot_nmin >= 16).values
PC = {c: percentil_previo(D[c].where(D.r_tot_nmin >= 16).values, fe, w=1500, minimo=250) for c in T.columns if not c.endswith('nmin')}
ok = exp & D.total_line.notna().values & ~np.isnan(PC['r_pen_car'])
et, c1, c2 = etapas(D.fecha.values, ok)
print(f'Evaluables {ok.sum()} · ENTRENO < {str(c1)[:10]} ≤ ELEGIR < {str(c2)[:10]} ≤ CIEGO (hasta {str(D.fecha.max())[:10]})')
oc, uc = res_total(D.total.values.astype(float), D.total_line.values.astype(float), D.over_odds.values.astype(float), D.under_odds.values.astype(float))
x = D.result - D.spread_line
ph, pa = pago(D.home_spread_odds.values.astype(float)), pago(D.away_spread_odds.values.astype(float))
hc = np.where(x > 0, ph, np.where(x < 0, -1.0, 0.0)); vc = np.where(x < 0, pa, np.where(x > 0, -1.0, 0.0))
hc[D.spread_line.isna().values] = np.nan; vc[D.spread_line.isna().values] = np.nan
print(f'Control: más {np.mean(oc[ok & ~np.isnan(oc)] > 0) * 100:.1f}% · ROI más {np.nanmean(oc[ok]) * 100:+.1f}% · menos {np.nanmean(uc[ok]) * 100:+.1f}%')

print('\nDiagnóstico (correlación ENTRENO | ELEGIR | CIEGO, referees con ≥16 partidos previos):')
for s in ('car', 'rec'):
    for m, y, nom in (('r_pen', 'r_pen', 'faltas − media'), ('r_yds', 'r_yds', 'yardas − media'), ('r_pen', 'r_tot', 'puntos − cierre'),
                      ('r_yds', 'r_tot', 'puntos − cierre'), ('r_tot', 'r_tot', 'puntos − cierre'), ('r_hp', 'r_hp', 'faltas pro-local'),
                      ('r_hp', 'r_h', 'ATS local'), ('r_h', 'r_h', 'ATS local')):
        print(f'   {m}_{s:3s} → {nom:17s}: ' + corr_etapas(D, f'{m}_{s}', y, et, ok))
quintiles(D, PC['r_pen_car'], 'r_pen', et, nombre='Referee por faltas (carrera) → faltas', etapas_=((None, 'todo'), (2, 'ciego')))
quintiles(D, PC['r_pen_car'], 'r_tot', et, nombre='Referee por faltas (carrera) → puntos − cierre', etapas_=((None, 'todo'), (2, 'ciego')))
quintiles(D, PC['r_yds_car'], 'r_tot', et, nombre='Referee por yardas (carrera) → puntos − cierre', etapas_=((None, 'todo'), (2, 'ciego')))

C = Comite('NFL árbitros', ex_en_ciego=True, ex_nombre='2024-26')
EX = (D.fecha >= '2024-08-01').values
for s, sn in (('car', 'carrera'), ('rec', 'reciente')):
    for m, mn in (('r_pen', 'faltas'), ('r_yds', 'yardas de penalti'), ('r_tot', 'puntos−cierre')):
        sc = PC[f'{m}_{s}']; base = ok & ~np.isnan(sc)
        for q in (0.10, 0.20, 0.33):
            C.var(f'N1 Referee → total ({mn}, {sn})', f'top {int(q * 100)}% → más', oc, base & (sc >= 1 - q), et, EX)
            C.var(f'N1 Referee → total ({mn}, {sn})', f'bottom {int(q * 100)}% → menos', uc, base & (sc <= q), et, EX)
    for m, mn in (('r_hp', 'faltas pro-local'), ('r_h', 'ATS local')):
        sc = PC[f'{m}_{s}']; base = ok & ~np.isnan(sc)
        for q in (0.10, 0.20):
            C.var(f'N2 Referee → hándicap ({mn}, {sn})', f'top {int(q * 100)}% → local', hc, base & (sc >= 1 - q), et, EX)
            C.var(f'N2 Referee → hándicap ({mn}, {sn})', f'bottom {int(q * 100)}% → visitante', vc, base & (sc <= q), et, EX)
R = C.resumen()
D[['game_id', 'fecha', 'ofic_s', 'r_pen_car', 'r_pen_rec', 'r_yds_car', 'r_tot_car', 'r_tot_nmin']].assign(
    et=et, pc_pen_car=PC['r_pen_car'], pc_pen_rec=PC['r_pen_rec'], pc_yds_car=PC['r_yds_car'], pc_tot_car=PC['r_tot_car'],
    uc=uc, oc=oc).to_csv(os.path.join(DIR, 'nfl_tabla.csv.gz'), index=False)
