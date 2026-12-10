"""NFL estructural (10/12/2026): ¿hay reglas tan sólidas como «viento previsto ≥10 mph → menos»?
Familias con literatura detrás: teasers de Wong (NFL y NCAAF), ritmo circadiano / husos horarios, descanso,
números clave (hándicap y total), motivación de final de temporada, revancha de división y sobrerreacción,
cambio de QB / entrenador.

Datos (gratis): nflverse games.csv (líneas de cierre 1999-2026), cfbfastR-data cfb_line_odds.csv.gz (mediana de
casas) + cfbfastR-data schedules/csv (resultados NCAAF, mismo game_id de ESPN).

Método (el del repo): orden cronológico por fecha; ENTRENO 50 % → ELEGIR 25 % (z > 1 en ambos) → CIEGO 25 %
(ROI > 0, z > 1,65, n ≥ 80). Se cuenta lo esperado por azar: N_variantes × 0,159² (pasa entreno+elegir) y
× 0,159² × 0,0495 (aprueba). Ciego > 30 % = sospechoso. Hándicap y totales a −110 (1,909). Teasers de 2 patas
a 1,91 / 1,83 / 1,80 con ROI = D·p² − 1 (patas independientes; p = patas ganadas / (ganadas + perdidas)).
Nada se ajusta mirando el CIEGO.
Uso: python3 -I nfl_estructural.py games.csv cfb_line_odds.csv.gz <dir con cfb_schedules_AAAA.csv>"""
import sys, os, glob, math
import numpy as np, pandas as pd

GAMES, CFBL, CFBS = sys.argv[1:4]
W = 100 / 110  # ganancia a −110
PT = 0.1587 ** 2; PA = PT * 0.0495

# ------------------------------------------------------------------ NFL: filas por equipo
g = pd.read_csv(GAMES)
g = g[g.result.notna() & g.spread_line.notna()].copy()
g['fecha'] = pd.to_datetime(g.gameday)
g = g.sort_values(['fecha', 'gametime', 'game_id']).reset_index(drop=True)
INTL = ('LON', 'MEX', 'GER', 'FRA', 'MUN', 'MAD', 'MEL', 'PAR', 'RIO', 'SAO', 'BUF01')  # BUF01 = Toronto
g['intl'] = g.stadium_id.fillna('').apply(lambda s: s.startswith(INTL))
n = len(g); c1, c2 = g.fecha.iloc[n // 2], g.fecha.iloc[3 * n // 4]
print(f'NFL: {n} partidos {g.season.min()}-{g.season.max()} · ENTRENO < {c1.date()} ≤ ELEGIR < {c2.date()} ≤ CIEGO')

def lado(local):
    s = 1 if local else -1
    d = pd.DataFrame({
        'gid': g.game_id, 'fecha': g.fecha, 'season': g.season, 'week': g.week, 'tipo': g.game_type,
        'weekday': g.weekday, 'hora': g.gametime.fillna(''), 'local': local, 'neutral': g.location == 'Neutral',
        'team': g.home_team if local else g.away_team, 'opp': g.away_team if local else g.home_team,
        'line': -s * g.spread_line,             # hándicap del equipo (negativo = favorito)
        'margin': s * g.result, 'total_line': g.total_line, 'total': g.total, 'div': g.div_game == 1,
        'rest': g.home_rest if local else g.away_rest, 'orest': g.away_rest if local else g.home_rest,
        'qb': g.home_qb_id if local else g.away_qb_id, 'coach': g.home_coach if local else g.away_coach,
        'intl': g.intl})
    return d
T = pd.concat([lado(True), lado(False)]).sort_values(['fecha', 'gid', 'local']).reset_index(drop=True)
x = T.margin + T.line
T['ats'] = np.where(x > 0, W, np.where(x < 0, -1.0, 0.0))
t6 = x + 6; T['tz'] = np.where(t6 > 0, 1, np.where(t6 < 0, 0, np.nan))  # pata de teaser +6 (NaN = empate)

# historial previo del equipo en la temporada (sin mirar el futuro)
T = T.sort_values(['team', 'fecha']).reset_index(drop=True)
gr = T.groupby(['team', 'season'])
T['prev_margin'] = gr.margin.shift(1); T['prev_intl'] = gr.intl.shift(1).fillna(False).astype(bool)
T['prev_weekday'] = gr.weekday.shift(1); T['prev_coach'] = gr.coach.shift(1); T['prev_qb'] = gr.qb.shift(1)
reg = (T.tipo == 'REG')
T['w'] = (T.margin > 0) & reg; T['l'] = (T.margin < 0) & reg; T['gp'] = reg.astype(int)
for k in ('w', 'l', 'gp'): T['c_' + k] = gr[k].cumsum() - T[k]
T['pct'] = np.where(T.c_gp > 0, (T.c_w + 0.5 * (T.c_gp - T.c_w - T.c_l)) / T.c_gp.where(T.c_gp > 0, 1), np.nan)
# QB habitual: el que más partidos ha empezado esta temporada antes de hoy (≥3 partidos jugados)
hab, nuevo = [], []
for (tm, se), d in T.groupby(['team', 'season'], sort=False):
    cnt = {}
    for q in d.qb:
        if sum(cnt.values()) >= 3:
            top = max(cnt, key=cnt.get); hab.append(q != top)
        else: hab.append(False)
        cnt[q] = cnt.get(q, 0) + 1
T['qb_suplente'] = hab
vistos = {}; nu = []
for tm, q in zip(T.team, T.qb):  # T está ordenado por equipo y fecha
    k = (tm, q); nu.append(k not in vistos); vistos[k] = 1
T['qb_debut'] = np.array(nu) & (T.season > 1999).values
# entrenador: primer año con el equipo (coach distinto del de la temporada anterior) y cambio a mitad de temporada
last = T.groupby(['team', 'season']).coach.last().groupby(level=0).shift(1).rename('coach_ant')
T = T.join(last, on=['team', 'season'])
T['coach_nuevo'] = T.coach_ant.notna() & (T.coach != T.coach_ant)
T['coach_cambio'] = T.prev_coach.notna() & (T.coach != T.prev_coach)
T['coach_cambio_n'] = T.groupby(['team', 'season']).coach_cambio.cumsum()
T['g_desde_cambio'] = T.groupby(['team', 'season', 'coach_cambio_n']).cumcount()
# revancha de división: cuántas veces se han visto antes esta temporada, y el margen de la ida
T = T.sort_values(['fecha', 'gid']).reset_index(drop=True)
T['previas'] = T.groupby(['season', 'team', 'opp']).cumcount()
T['ida_margin'] = T.groupby(['season', 'team', 'opp']).margin.shift(1)
# rival: unir sus rasgos
O = T[['gid', 'team', 'pct', 'c_gp', 'qb_suplente', 'prev_intl', 'prev_weekday', 'rest']].rename(
    columns=lambda c: 'o_' + c if c not in ('gid',) else c).rename(columns={'o_team': 'opp'})
T = T.merge(O, on=['gid', 'opp'], how='left')
T['maxweek'] = T.groupby('season').week.transform(lambda w: w[T.loc[w.index, 'tipo'] == 'REG'].max())
T['et'] = np.where(T.fecha < c1, 0, np.where(T.fecha < c2, 1, 2))

# husos horarios (Arizona sin horario de verano ≈ Pacífico en otoño; se trata como «oeste ampliado»)
PAC = {'SEA', 'SF', 'OAK', 'LV', 'SD', 'LAC', 'LA'}; MTN = {'DEN', 'ARI'}
EST = {'ATL', 'BAL', 'BUF', 'CAR', 'CIN', 'CLE', 'DET', 'IND', 'JAX', 'MIA', 'NE', 'NYG', 'NYJ', 'PHI', 'PIT', 'TB', 'WAS'}
CEN = {'CHI', 'DAL', 'GB', 'HOU', 'KC', 'MIN', 'NO', 'TEN', 'STL'}
pac = T.team.isin(PAC); oeste = T.team.isin(PAC | MTN); o_ec = T.opp.isin(EST | CEN); o_e = T.opp.isin(EST)
ec = T.team.isin(EST | CEN); o_pac = T.opp.isin(PAC); o_oeste = T.opp.isin(PAC | MTN)
noche = T.hora >= '20:00'; noche19 = T.hora >= '19:00'; temprano = T.hora.between('12:00', '13:05')
tarde = T.hora.between('16:00', '16:40')

# partidos (una fila) para totales
G = g.copy(); G['et'] = np.where(G.fecha < c1, 0, np.where(G.fecha < c2, 1, 2))
G['under'] = np.where(G.total < G.total_line, W, np.where(G.total > G.total_line, -1.0, 0.0))
G['over'] = np.where(G.total > G.total_line, W, np.where(G.total < G.total_line, -1.0, 0.0))
G = G[G.total_line.notna()]

# ------------------------------------------------------------------ motor
RES = []
def zr(x):
    k = len(x)
    if k < 30: return k, float('nan'), 0.0
    sd = x.std(ddof=1)
    return k, 100 * x.mean(), (x.mean() / sd * math.sqrt(k)) if sd > 0 else 0.0
def zt(y, D):
    """teaser de 2 patas a cuota D a partir de las patas y (1 gana, 0 pierde, NaN empate)."""
    y = y[~np.isnan(y)]; k = len(y)
    if k < 30: return k, float('nan'), 0.0
    p = y.mean(); p0 = math.sqrt(1 / D); se = math.sqrt(max(p * (1 - p), 1e-9) / k)
    return k, 100 * (D * p * p - 1), (p - p0) / se
def var(fam, nom, df, mask, col, D=None, etcol='et'):
    m = mask.fillna(False).values if hasattr(mask, 'fillna') else mask
    out = []
    for e in (0, 1, 2):
        v = df[col].values[m & (df[etcol].values == e)].astype(float)
        out.append(zt(v, D) if D else zr(v))
    extra = ''
    if D:
        y = df[col].values[m & (df[etcol].values == 2)].astype(float); y = y[~np.isnan(y)]
        extra = f' p_ciego={100 * y.mean():.1f}%' if len(y) else ''
    RES.append(dict(fam=fam, var=nom, tr=out[0], el=out[1], ci=out[2], extra=extra))

# ------------------------------------------------------------------ 1. teasers de Wong (NFL)
dogW = T.line.between(1.5, 2.5); favW = T.line.between(-8.5, -7.5); wong = dogW | favW
filtros = [('todas', True), ('total <44', T.total_line < 44), ('total <45', T.total_line < 45), ('total ≥45 (contraste)', T.total_line >= 45)]
lados = [('perro +1,5/+2,5', dogW), ('favorito −7,5/−8,5', favW), ('patas Wong', wong),
         ('perro local', dogW & T.local & ~T.neutral), ('perro visitante', dogW & ~T.local),
         ('favorito local', favW & T.local & ~T.neutral), ('favorito visitante', favW & ~T.local)]
for D in (1.91, 1.83, 1.80):
    for ln, lm in lados:
        for fn, fm in filtros:
            if fn != 'todas' and ln not in ('perro +1,5/+2,5', 'favorito −7,5/−8,5', 'patas Wong'): continue
            var('1 Teaser Wong NFL', f'{ln} · {fn} · @{D}', T, lm & fm, 'tz', D)
# era tras el cambio del PAT (2015): reparto 50/25/25 dentro de 2015+
P15 = T[T.season >= 2015].copy(); f15 = P15.fecha.sort_values().values; k15 = len(f15)
P15['et15'] = np.where(P15.fecha < f15[k15 // 2], 0, np.where(P15.fecha < f15[3 * k15 // 4], 1, 2))
d15 = P15.line.between(1.5, 2.5); fv15 = P15.line.between(-8.5, -7.5)
for D in (1.91, 1.83, 1.80):
    for ln, lm in (('perro', d15), ('favorito', fv15), ('patas Wong', d15 | fv15), ('patas Wong · total <45', (d15 | fv15) & (P15.total_line < 45))):
        var('1b Teaser Wong NFL 2015+', f'{ln} · @{D}', P15, lm, 'tz', D, 'et15')
# patas que NO cruzan 3 y 7 (control): perro +3,5/+6,5 y favorito −3/−6,5
print('\nPatas de teaser +6 (todas las temporadas, % ganadas sin empates):')
for nom, m in (('perro +1,5/+2,5', dogW), ('favorito −7,5/−8,5', favW), ('perro +3/+6,5 (no Wong)', T.line.between(3, 6.5)),
               ('favorito −1/−6,5 (no Wong)', T.line.between(-6.5, -1)), ('perro +7/+10', T.line.between(7, 10))):
    for e, en in ((0, 'entreno'), (1, 'elegir'), (2, 'ciego')):
        y = T.tz[m & (T.et == e)].dropna()
        print(f'   {nom:28s} {en:8s} n={len(y):4d} p={100 * y.mean():5.1f}%  (equilibrio 1,91→72,4 % · 1,83→73,9 % · 1,80→74,5 %)')

# ------------------------------------------------------------------ 1c. teasers NCAAF
L = pd.read_csv(CFBL); L = L[(L.market_type == 'spread') & L.lines.notna()]
# abreviatura → id de equipo: el id que más se repite (local o visitante) en los partidos de esa abreviatura
ab = pd.concat([L[['abbr', 'home_team_id']].rename(columns={'home_team_id': 'tid'}), L[['abbr', 'away_team_id']].rename(columns={'away_team_id': 'tid'})])
amap = ab.dropna().groupby('abbr').tid.agg(lambda s: s.value_counts().index[0])
L['tid'] = L.abbr.map(amap)
Lh = L[L.tid == L.home_team_id].groupby('game_id').lines.median().rename('hline')
S = pd.concat([pd.read_csv(f) for f in sorted(glob.glob(os.path.join(CFBS, '*.csv')))])
S = S[S.completed.astype(str).str.upper().isin(['TRUE', '1']) & S.home_points.notna() & S.away_points.notna()]
S = S.join(Lh, on='game_id'); S = S[S.hline.notna()].copy()
S['fecha'] = pd.to_datetime(S.start_date, utc=True); S = S.sort_values('fecha').reset_index(drop=True)
S['res'] = S.home_points - S.away_points
chk = ((S.res + S.hline) > 0).mean(); cor = np.corrcoef(-S.hline, S.res)[0, 1]
print(f'\nNCAAF: {len(S)} partidos con línea {S.season.min()}-{S.season.max()} · control: local cubre {100 * chk:.1f}% · corr(línea, margen) {cor:.2f}')
k = len(S); n1, n2 = S.fecha.iloc[k // 2], S.fecha.iloc[3 * k // 4]
def ncl(local):
    s = 1 if local else -1
    return pd.DataFrame({'fecha': S.fecha, 'line': s * S.hline, 'margin': s * S.res, 'local': local,
                         'neutral': S.neutral_site.astype(str).str.upper() == 'TRUE'})
N = pd.concat([ncl(True), ncl(False)]).reset_index(drop=True)
N['et'] = np.where(N.fecha < n1, 0, np.where(N.fecha < n2, 1, 2))
t6 = N.margin + N.line + 6; N['tz'] = np.where(t6 > 0, 1, np.where(t6 < 0, 0, np.nan))
print(f'   ENTRENO < {n1.date()} ≤ ELEGIR < {n2.date()} ≤ CIEGO')
nd = N.line.between(1.5, 2.5); nf = N.line.between(-8.5, -7.5)
for D in (1.91, 1.83, 1.80):
    for ln, lm in (('perro +1,5/+2,5', nd), ('favorito −7,5/−8,5', nf), ('patas Wong', nd | nf), ('perro local', nd & N.local & ~N.neutral),
                   ('perro +1/+3', N.line.between(1, 3)), ('favorito −7/−9', N.line.between(-9, -7))):
        var('1c Teaser Wong NCAAF', f'{ln} · @{D}', N, lm, 'tz', D)

# ------------------------------------------------------------------ 2. ritmo circadiano
var('2 Circadiano', 'Pacífico vs Este/Centro, noche ≥20h → oeste', T, pac & o_ec & noche, 'ats')
var('2 Circadiano', 'Pacífico vs Este/Centro, noche ≥19h → oeste', T, pac & o_ec & noche19, 'ats')
var('2 Circadiano', 'Pacífico vs Este, noche ≥20h → oeste', T, pac & o_e & noche, 'ats')
var('2 Circadiano', 'Pac+Montaña vs Este/Centro, noche → oeste', T, oeste & o_ec & noche, 'ats')
var('2 Circadiano', 'Pacífico local de noche vs E/C → oeste', T, pac & o_ec & noche & T.local, 'ats')
var('2 Circadiano', 'Pacífico visitante de noche en E/C → oeste', T, pac & o_ec & noche & ~T.local, 'ats')
var('2 Circadiano', 'lunes noche Pacífico vs E/C → oeste', T, pac & o_ec & noche & (T.weekday == 'Monday'), 'ats')
var('2 Circadiano', 'Pacífico a las 13h en el Este → local', T, ec & T.local & o_pac & temprano & ~T.neutral, 'ats')
var('2 Circadiano', 'Pac+Montaña a las 13h en E/C → local', T, ec & T.local & o_oeste & temprano & ~T.neutral, 'ats')
var('2 Circadiano', 'Pacífico a las 13h en el Este, local favorito', T, ec & T.local & o_pac & temprano & ~T.neutral & (T.line < 0), 'ats')
var('2 Circadiano', 'Pacífico a las 13h en el Este, local no fav.', T, ec & T.local & o_pac & temprano & ~T.neutral & (T.line > 0), 'ats')
var('2 Circadiano', 'Este en el Pacífico a las 16h → local oeste', T, pac & T.local & T.opp.isin(EST) & tarde & ~T.neutral, 'ats')

# ------------------------------------------------------------------ 3. descanso
rd = T.rest - T.orest; wk = (T.week > 1) & (T.tipo == 'REG')
for d in (3, 4):
    var('3 Descanso', f'descanso ≥{d} días más → descansado, no favorito', T, wk & (rd >= d) & (T.line > 0), 'ats')
    var('3 Descanso', f'descanso ≥{d} días más → descansado, local', T, wk & (rd >= d) & T.local, 'ats')
    var('3 Descanso', f'descanso ≥{d} días más → descansado, visitante', T, wk & (rd >= d) & ~T.local, 'ats')
var('3 Descanso', 'ambos tras semana libre → local', T, wk & (T.rest >= 13) & (T.orest >= 13) & T.local, 'ats')
var('3 Descanso', 'jueves (sem>1) → local', T, wk & (T.weekday == 'Thursday') & T.local & ~T.neutral, 'ats')
var('3 Descanso', 'jueves (sem>1) → visitante', T, wk & (T.weekday == 'Thursday') & ~T.local, 'ats')
var('3 Descanso', 'jueves, visitante no favorito', T, wk & (T.weekday == 'Thursday') & ~T.local & (T.line > 0), 'ats')
var('3 Descanso', 'jugó el lunes (6 días) vs rival ≥7 → rival', T, wk & (T.o_rest == 6) & (T.o_prev_weekday == 'Monday') & (T.rest >= 7), 'ats')
var('3 Descanso', 'jugó el lunes y viaja vs rival ≥7 → rival local', T, wk & (T.o_rest == 6) & (T.o_prev_weekday == 'Monday') & (T.rest >= 7) & T.local, 'ats')
var('3 Descanso', 'partido internacional → no favorito', T, T.intl & (T.line > 0), 'ats')
var('3 Descanso', 'semana tras internacional sin descanso → rival', T, wk & T.o_prev_intl & (T.o_rest < 10), 'ats')
var('3 Descanso', 'semana tras internacional con descanso → equipo', T, wk & T.prev_intl & (T.rest >= 10), 'ats')
var('3 Descanso', 'semana tras internacional (cualquiera) → rival', T, wk & T.o_prev_intl, 'ats')
var('3 Descanso', 'internacional → menos', G, G.intl, 'under')
var('3 Descanso', 'ambos con semana libre → menos', G, (G.home_rest >= 13) & (G.away_rest >= 13), 'under')

# ------------------------------------------------------------------ 4. números clave
for v in (1, 1.5, 2, 2.5, 3, 3.5, 4, 6, 6.5, 7, 7.5, 9.5, 10, 10.5, 13.5, 14):
    var('4 Números clave (hándicap)', f'no favorito +{v} → no favorito', T, (T.line == v), 'ats')
    var('4 Números clave (hándicap)', f'favorito −{v} → favorito', T, (T.line == -v), 'ats')
for v in np.arange(36, 52.5, 0.5):
    var('4 Números clave (total)', f'total {v:g} → menos', G, G.total_line == v, 'under')
    var('4 Números clave (total)', f'total {v:g} → más', G, G.total_line == v, 'over')
# medio punto: valor de comprar ±3/±7 (descriptivo; no entra en la selección)
print('\nEmpates en números clave (todas las temporadas): ' + ' · '.join(
    f'{v:g}: {100 * (T.margin[T.line == -v] == v).mean():.1f}% de empate' for v in (3, 7, 10, 14)))
print('Frecuencia de margen exacto (partidos): ' + ' · '.join(f'{v}: {100 * (g.result.abs() == v).mean():.1f}%' for v in (1, 2, 3, 4, 6, 7, 8, 10, 14)))

# ------------------------------------------------------------------ 5. motivación de final de temporada
late = (T.tipo == 'REG') & (T.week >= 13) & (T.c_gp >= 10)
fuera = T.pct <= 0.33; carrera = T.pct.between(0.45, 0.65); o_fuera = T.o_pct <= 0.33; o_carrera = T.o_pct.between(0.45, 0.65)
var('5 Motivación', 'sem≥13: en carrera vs eliminado → en carrera', T, late & carrera & o_fuera, 'ats')
var('5 Motivación', 'sem≥13: eliminado vs en carrera → eliminado', T, late & fuera & o_carrera, 'ats')
var('5 Motivación', 'sem≥13: eliminado no favorito ≥7 → eliminado', T, late & fuera & (T.line >= 7), 'ats')
var('5 Motivación', 'sem≥15: en carrera vs eliminado → en carrera', T, late & (T.week >= 15) & carrera & o_fuera, 'ats')
var('5 Motivación', 'sem≥15: eliminado vs en carrera → eliminado', T, late & (T.week >= 15) & fuera & o_carrera, 'ats')
last_w = (T.tipo == 'REG') & (T.week == T.maxweek)
var('5 Motivación', 'última semana: rival ≥75 % (descansa) → equipo', T, last_w & (T.o_pct >= 0.75), 'ats')
var('5 Motivación', 'última semana: ≥75 % → ese equipo', T, last_w & (T.pct >= 0.75), 'ats')
var('5 Motivación', 'última semana: en carrera vs eliminado', T, last_w & carrera & o_fuera, 'ats')
var('5 Motivación', 'última semana: eliminado local', T, last_w & fuera & T.local, 'ats')
var('5 Motivación', 'última semana → menos', G, (G.game_type == 'REG') & (G.week == G.groupby('season').week.transform(lambda w: w[G.loc[w.index, 'game_type'] == 'REG'].max())), 'under')

# ------------------------------------------------------------------ 6. revancha de división y sobrerreacción
rev = T['div'] & (T.previas >= 1) & (T.tipo == 'REG')
var('6 Revancha / sobrerreacción', 'revancha de división → no favorito', T, rev & (T.line > 0), 'ats')
var('6 Revancha / sobrerreacción', 'revancha: no fav. que perdió la ida', T, rev & (T.line > 0) & (T.ida_margin < 0), 'ats')
var('6 Revancha / sobrerreacción', 'revancha: no fav. que perdió la ida por ≥14', T, rev & (T.line > 0) & (T.ida_margin <= -14), 'ats')
var('6 Revancha / sobrerreacción', 'revancha: no fav. que ganó la ida', T, rev & (T.line > 0) & (T.ida_margin > 0), 'ats')
var('6 Revancha / sobrerreacción', 'revancha: local no favorito', T, rev & (T.line > 0) & T.local, 'ats')
pm = T.prev_margin
var('6 Revancha / sobrerreacción', 'favorito ≥7 tras perder por ≥20 → favorito', T, (T.line <= -7) & (pm <= -20), 'ats')
var('6 Revancha / sobrerreacción', 'favorito ≥7 tras ganar por ≥20 → rival', T, (T.line >= 7) & T.gid.isin(T.gid[(T.line <= -7) & (pm >= 20)]) & (T.line > 0), 'ats')
var('6 Revancha / sobrerreacción', 'no favorito tras ganar por ≥20 → equipo', T, (T.line > 0) & (pm >= 20), 'ats')
var('6 Revancha / sobrerreacción', 'favorito tras perder por ≥20 → rival', T, T.gid.isin(T.gid[(T.line < 0) & (pm <= -20)]) & (T.line > 0), 'ats')
for u in (7.5, 9.5):
    var('6 Revancha / sobrerreacción', f'visitante favorito ≥{u} → local', T, T.local & ~T.neutral & (T.line >= u), 'ats')
var('6 Revancha / sobrerreacción', 'visitante favorito ≥7,5 en división → local', T, T.local & ~T.neutral & (T.line >= 7.5) & T['div'], 'ats')

# ------------------------------------------------------------------ 7. QB suplente / entrenador
sup = T.qb_suplente & (T.tipo == 'REG')
var('7 QB / entrenador', 'QB suplente → en contra', T, T.o_qb_suplente.fillna(False).astype(bool) & (T.o_c_gp >= 3), 'ats')
var('7 QB / entrenador', 'QB suplente → a favor', T, sup, 'ats')
var('7 QB / entrenador', 'QB suplente no favorito ≥3 → a favor', T, sup & (T.line >= 3), 'ats')
var('7 QB / entrenador', 'QB suplente favorito → en contra', T, T.o_qb_suplente.fillna(False).astype(bool) & (T.line > 0), 'ats')
var('7 QB / entrenador', 'QB debutante con el equipo (sem>1) → a favor', T, T.qb_debut & (T.week > 1) & (T.tipo == 'REG'), 'ats')
Tq = T[T.local].set_index('gid'); Ta = T[~T.local].set_index('gid')
sup_g = G.game_id.map(Tq.qb_suplente).fillna(False).astype(bool) | G.game_id.map(Ta.qb_suplente).fillna(False).astype(bool)
var('7 QB / entrenador', 'algún QB suplente → menos', G, sup_g, 'under')
var('7 QB / entrenador', 'algún QB suplente → más', G, sup_g, 'over')
var('7 QB / entrenador', 'entrenador nuevo, semanas 1-4 → a favor', T, T.coach_nuevo & (T.week <= 4) & (T.tipo == 'REG'), 'ats')
var('7 QB / entrenador', 'entrenador nuevo, semanas 1-4 → en contra', T, T.gid.isin(T.gid[T.coach_nuevo & (T.week <= 4) & (T.tipo == 'REG')]) & ~(T.coach_nuevo & (T.week <= 4)), 'ats')
var('7 QB / entrenador', 'interino (cambio a mitad), 1.er partido → a favor', T, T.coach_cambio, 'ats')
var('7 QB / entrenador', 'interino, partidos 1-3 → a favor', T, (T.coach_cambio_n >= 1) & (T.g_desde_cambio <= 2), 'ats')

# ------------------------------------------------------------------ informe
def f(r): k, roi, z = r; return f'{roi:+6.1f}% n{k:5d} z{z:+5.2f}'
print('\n=== Todas las variantes (ENTRENO | ELEGIR | CIEGO) ===')
fam_ant = None
for r in RES:
    if r['fam'] != fam_ant: print(f'\n[{r["fam"]}]'); fam_ant = r['fam']
    print(f'   {r["var"][:58]:58s} {f(r["tr"])} | {f(r["el"])} | {f(r["ci"])}{r["extra"]}')
Nv = len(RES); pasan = [r for r in RES if r['tr'][2] > 1 and r['el'][2] > 1]
apr = [r for r in pasan if r['ci'][1] > 0 and r['ci'][2] > 1.65 and r['ci'][0] >= 80]
print(f'\n=== RESUMEN: {Nv} variantes en {len(set(r["fam"] for r in RES))} familias ===')
Ne = sum(1 for r in RES if r['tr'][0] >= 30 and r['el'][0] >= 30 and r['ci'][0] >= 80)
print(f'Evaluables (n≥30 en entreno y elegir, n≥80 a ciegas): {Ne}')
print(f'Pasan ENTRENO+ELEGIR: {len(pasan)} (por azar ~{Nv * PT:.1f} sobre todas · ~{Ne * PT:.1f} sobre evaluables)')
print(f'Aprueban a ciegas: {len(apr)} (por azar ~{Nv * PA:.2f} sobre todas · ~{Ne * PA:.2f} sobre evaluables)')
for r in pasan:
    a = r in apr; sos = a and r['ci'][1] > 30
    print(f'   {"✅ APRUEBA" if a else "✗ falla  "}{" (SOSPECHOSA >30 %)" if sos else ""} [{r["fam"]}] {r["var"]}: CIEGO {f(r["ci"])}{r["extra"]}')
print('\nTop 8 por z a ciegas (entre las que pasan entreno+elegir):')
for r in sorted(pasan, key=lambda r: -r['ci'][2])[:8]:
    print(f'   [{r["fam"]}] {r["var"]}: {f(r["ci"])}')
print('\nTop 8 por z a ciegas (todas, solo informativo, sin filtro previo):')
for r in sorted([r for r in RES if r['ci'][0] >= 80], key=lambda r: -r['ci'][2])[:8]:
    print(f'   [{r["fam"]}] {r["var"]}: entreno {f(r["tr"])} | elegir {f(r["el"])} | CIEGO {f(r["ci"])}')

# ------------------------------------------------------------------ detalle de la pata de teaser Wong «perro +1,5/+2,5, total <45»
m = dogW & (T.total_line < 45)
print('\nDetalle «perro +1,5/+2,5 con total <45», pata +6 por temporada (ganadas/jugadas sin empate):')
print('   ' + ' · '.join(f'{s_}: {int(y.sum())}/{len(y)}' for s_, y in T[m].groupby('season').tz.apply(lambda v: v.dropna())
                         .groupby(level=0) if len(y)))
# teasers reales: se emparejan las patas de la misma semana por orden de fecha (sobra una si es impar)
for e, en in ((0, 'entreno'), (1, 'elegir'), (2, 'ciego')):
    d = T[m & (T.et == e)].sort_values(['fecha', 'gid'])
    tk = []
    for _, w in d.groupby(['season', 'week']):
        y = w.tz.values
        for i in range(0, len(y) - 1, 2):
            a, b = y[i], y[i + 1]
            tk.append(0 if (a == 0 or b == 0) else (1 if (a == 1 and b == 1) else 0.5))  # 0,5 = algún empate (se devuelve)
    tk = np.array(tk)
    for D in (1.91, 1.83, 1.80):
        pn = np.where(tk == 1, D - 1, np.where(tk == 0, -1, 0)); k = len(pn)
        print(f'   {en:8s} @{D}: {k} teasers de 2 patas, ROI {100 * pn.mean():+.1f}% z {pn.mean() / pn.std(ddof=1) * math.sqrt(k):+.2f}')
