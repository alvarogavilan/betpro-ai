"""NHL, dos ideas del barrido (22/12/2026), con el cierre de SBR 2010-2022 (cuota real de dinero, total y puck line):
 1) Registro #35: entrenadores que retiran antes al portero → más goles a puerta vacía y con 6 contra 5 al final.
    Tasa previa de «goles de caos» (puerta vacía + con el portero propio fuera) en los partidos de cada equipo (últimos 82,
    encogida k = 20, solo partidos ANTERIORES; NHL api-web landing). Señal = suma de los dos equipos; umbral = percentil del
    ENTRENO. Apuestas: «Más» del total y favorito −1,5 (puck line).
 2) Idea nueva: visitante del Oeste (≥2 o ≥3 husos) en partido TEMPRANO en el Este/Centro (hora local ≤13:30 / ≤15:00,
    reloj del cuerpo ~10-11 h) → local (dinero) y «Menos». Hora oficial: NHL stats REST /game (easternStartTime).
Cruce SBR ↔ NHL por fecha y marcador. Fases por fecha (50/25/25) dentro de cada familia.
Uso: python3 -I nhl_barrido.py <dir sbr_html> <nhl_juegos.json.gz> <nhl_goles.jsonl.gz>"""
import sys, os, re, glob, gzip, json, math
from collections import defaultdict, deque
import numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sobrerreaccion'))
import datos as S
HT, JG, GL = sys.argv[1:4]
TZ = {1: -5, 2: -5, 3: -5, 4: -5, 5: -5, 6: -5, 7: -5, 8: -5, 9: -5, 10: -5, 11: -5, 12: -5, 13: -5, 14: -5, 15: -5, 17: -5, 29: -5,
      16: -6, 18: -6, 19: -6, 25: -6, 30: -6, 52: -6, 20: -7, 21: -7, 22: -7, 27: -7, 53: -7, 59: -7, 23: -8, 24: -8, 26: -8, 28: -8, 54: -8, 55: -8}
FAM, VAR, PASA, APR = [0], [0], [], []


def zr(x):
    x = np.asarray(x, float); x = x[~np.isnan(x)]; n = len(x)
    if n < 30: return n, float('nan'), 0.
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)


t = lambda r: f'{r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+.2f}'


def familia(nombre, D, variantes):
    FAM[0] += 1; VAR[0] += len(variantes); res = []
    for et, m, col in variantes:
        res.append((et, *[zr(D[col].values[m & (D.fase.values == k)]) for k in 'ELC']))
    print(f'\n== {nombre}')
    for et, e, l, c in res: print(f'   {et:40s} ENTRENO {t(e)} | ELEGIR {t(l)} | CIEGO {t(c)}')
    ok = [x for x in res if x[1][2] > 1 and x[2][2] > 1]
    if not ok: print('   → ninguna pasa ENTRENO+ELEGIR'); return
    et, e, l, c = max(ok, key=lambda x: x[2][2]); PASA.append(nombre); a = c[1] > 0 and c[2] > 1.65 and c[0] >= 80
    print(('   ✅ APRUEBA ' if a else '   ✗ elegida, falla a ciegas: ') + f'«{et}» CIEGO {t(c)}')
    if a: APR.append((nombre, et, round(c[1], 1), c[0], round(c[2], 2)))


def pago(q, g, e=None):
    q = np.where(np.isnan(q), -110., q); w = np.where(q < 0, 100. / -q, q / 100.)
    r = np.where(g, w, -1.)
    return np.where(e, 0., r) if e is not None else r


# ---- SBR con puck line
D = S.limpiar_precios(S.sbr_nhl(HT))
PLx = []
for f in sorted(glob.glob(os.path.join(HT, 'nhl-odds-*.html'))):
    y0, un = S._temp_de(f); x = S._tabla_html(f); x['fe'] = S.fechas(x.Date, y0, un); c = list(x.columns)
    if 'PuckLine' not in c: continue
    k = c.index('PuckLine')
    for a, b in S.pares(x):
        if a.VH != 'V' or b.VH != 'H': continue
        PLx.append(dict(fecha=a.fe, vis=S.norm(a.Team), loc=S.norm(b.Team), plv=S.num(a.iloc[k]), plv_q=S.num(a.iloc[k + 1]), pll=S.num(b.iloc[k]), pll_q=S.num(b.iloc[k + 1])))
# OJO: cruzar por equipos, nunca por marcador (descartar marcadores repetidos el mismo día quita sobre todo victorias por 1 gol
# y fabrica una «ventaja» del favorito −1,5)
PLx = pd.DataFrame(PLx).drop_duplicates(['fecha', 'vis', 'loc'], keep=False)
D = D.merge(PLx, on=['fecha', 'vis', 'loc'], how='left')
# ---- NHL oficial: hora y equipos
J = pd.DataFrame(json.load(gzip.open(JG, 'rt')))
J = J[J.gameType.isin([2, 3]) & J.homeScore.notna()].copy()
J['fecha'] = pd.to_datetime(J.gameDate.str[:10]); J['pl'] = J.homeScore.astype(float); J['pv'] = J.visitingScore.astype(float)
# nombre SBR → id NHL aprendido con los cruces por fecha y marcador que son únicos; luego se cruza por fecha y equipos
Ju = J.drop_duplicates(['fecha', 'pl', 'pv'], keep=False)
Du = D.drop_duplicates(['fecha', 'pl', 'pv'], keep=False).merge(Ju[['fecha', 'pl', 'pv', 'homeTeamId', 'visitingTeamId']], on=['fecha', 'pl', 'pv'])
MAP = {}
for nom, g in pd.concat([Du[['loc', 'homeTeamId']].set_axis(['n', 'i'], axis=1), Du[['vis', 'visitingTeamId']].set_axis(['n', 'i'], axis=1)]).groupby('n'):
    MAP[nom] = int(g.i.mode().iloc[0])
D['homeTeamId'] = D['loc'].map(MAP); D['visitingTeamId'] = D['vis'].map(MAP)
J = J.drop_duplicates(['fecha', 'homeTeamId', 'visitingTeamId'], keep=False)
if 'easternStartTime' not in J: J['easternStartTime'] = None
if 'startTimeUTC' in J:
    et = pd.to_datetime(J.startTimeUTC, utc=True, errors='coerce').dt.tz_convert('America/New_York').dt.tz_localize(None).astype(str)
    J['easternStartTime'] = J.easternStartTime.where(J.easternStartTime.notna(), et)
D = D.merge(J[['fecha', 'homeTeamId', 'visitingTeamId', 'id', 'easternStartTime', 'pl', 'pv']].rename(columns={'pl': 'pl_nhl', 'pv': 'pv_nhl'}),
            on=['fecha', 'homeTeamId', 'visitingTeamId'], how='left')
print('marcador SBR = NHL en', round(100 * ((D.pl == D.pl_nhl) & (D.pv == D.pv_nhl))[D.id.notna()].mean(), 1), '% de los cruzados')
print(f'SBR NHL {len(D)} partidos · cruzados con la NHL {D.id.notna().sum()} · con puck line {D.pll.notna().sum()}')
D = D[D.id.notna()].copy(); D['id'] = D.id.astype(int)
# ---- goles de caos por partido y equipo
CA = {}
for l in gzip.open(GL, 'rt'):
    x = json.loads(l); h = 0
    for per, tip, sc, strength, mod, is_home, hs, as_ in x['g']:
        sc = str(sc or '')
        if len(sc) != 4: continue
        ag, hg = sc[0] == '0', sc[3] == '0'
        caos = (mod == 'empty-net') or ag or hg   # algún portero fuera: puerta vacía o 6 contra 5
        if caos and per is not None and per >= 3: h += 1
    CA[x['id']] = h
D['caos'] = D.id.map(CA)
print('partidos con goles descargados', D.caos.notna().sum(), '· media de goles de caos por partido', round(D.caos.mean(), 3))
D = D.sort_values('fecha').reset_index(drop=True)
hist = defaultdict(lambda: deque(maxlen=82)); tasa_l, tasa_v = [], []
mu = D.caos.mean()
pend = []
for fe, g in D.groupby('fecha', sort=True):
    for r in g.itertuples():
        for eq, lst in ((r.homeTeamId, tasa_l), (r.visitingTeamId, tasa_v)):
            hq = hist[eq]; lst.append((sum(hq) + 20 * mu) / (len(hq) + 20) if hq else np.nan)
    for r in g.itertuples():
        if not np.isnan(r.caos): hist[r.homeTeamId].append(r.caos); hist[r.visitingTeamId].append(r.caos)
D['tasa'] = np.array(tasa_l) + np.array(tasa_v)
c1, c2 = D.fecha.quantile(.5), D.fecha.quantile(.75)
D['fase'] = np.where(D.fecha < c1, 'E', np.where(D.fecha < c2, 'L', 'C'))
tot = D.pl + D.pv
D['p_mas'] = pago(D.q_o.values.astype(float), (tot > D.to_c).values, (tot == D.to_c).values)
D['p_menos'] = pago(D.q_u.values.astype(float), (tot < D.to_c).values, (tot == D.to_c).values)
D.loc[D.to_c.isna(), ['p_mas', 'p_menos']] = np.nan
fav_l = D.pll < 0
marg = np.where(fav_l, D.pl - D.pv, D.pv - D.pl)
D['p_pl_fav'] = np.where(D.pll.abs() == 1.5, pago(np.where(fav_l, D.pll_q, D.plv_q).astype(float), marg >= 2), np.nan)
D['p_ml_l'] = pago(D.ml_l.values.astype(float), (D.pl > D.pv).values); D.loc[D.ml_l.isna(), 'p_ml_l'] = np.nan
print(f'cortes {D.fecha[D.fase == "L"].min().date()} / {D.fecha[D.fase == "C"].min().date()} · base más {100 * np.nanmean(D.p_mas):+.1f}% · favorito −1,5 {100 * np.nanmean(D.p_pl_fav):+.1f}% · local {100 * np.nanmean(D.p_ml_l):+.1f}%')
ent = D.tasa[D.fase == 'E'].dropna()
cor = D[['tasa', 'caos']].dropna(); print(f'corr(tasa previa, goles de caos del partido) = {np.corrcoef(cor.tasa, cor.caos)[0, 1]:+.3f}; corr(tasa, total − línea) = {np.corrcoef(D.tasa.fillna(D.tasa.mean()), (tot - D.to_c).fillna(0))[0, 1]:+.3f}')
for q in (0.8, 0.9):
    u = ent.quantile(q); m = (D.tasa >= u).values
    x = D[m]; print(f'   tasa ≥ p{int(q * 100)} ({u:.3f}): n {m.sum()} · caos {x.caos.mean():.3f} (resto {D.caos[~m].mean():.3f}) · total − línea {(x.pl + x.pv - x.to_c).mean():+.2f} · fav. gana por 2+ {np.nanmean(np.where(x.pll < 0, x.pl - x.pv, x.pv - x.pl) >= 2) * 100:.1f} %')
V = [(f'tasa ≥ p{int(q * 100)} → más', (D.tasa >= ent.quantile(q)).values, 'p_mas') for q in (0.7, 0.8, 0.9)]
familia('NHL entrenadores agresivos (portero fuera) → más', D, V)
V = [(f'tasa ≥ p{int(q * 100)} → favorito −1,5', (D.tasa >= ent.quantile(q)).values, 'p_pl_fav') for q in (0.7, 0.8, 0.9)]
familia('NHL entrenadores agresivos → favorito −1,5 (puck line)', D, V)
V = [(f'tasa ≤ p{int(q * 100)} → menos', (D.tasa <= ent.quantile(q)).values, 'p_menos') for q in (0.1, 0.2, 0.3)]
familia('NHL entrenadores conservadores → menos', D, V)
# ---- 2) visitante del Oeste en partido temprano
ini = pd.to_datetime(D.easternStartTime, errors='coerce')
tzh = D.homeTeamId.map(TZ); tzv = D.visitingTeamId.map(TZ)
hl = ini.dt.hour + ini.dt.minute / 60 + (tzh + 5)       # hora local del estadio (aprox., sin horario de verano distinto)
dif = tzh - tzv                                           # >0: el visitante viene del Oeste
print(f'\nhora local conocida {hl.notna().sum()} · visitante ≥2 husos al oeste {(dif >= 2).sum()} · de ellos con inicio ≤15:00 local {((dif >= 2) & (hl <= 15)).sum()}')
for u, h in ((2, 15), (3, 15), (2, 13.5), (3, 13.5)):
    m = (dif >= u) & (hl <= h); x = D[m]
    imp = np.where(x.ml_l < 0, -x.ml_l / (-x.ml_l + 100), 100 / (x.ml_l + 100)) if len(x) else []
    if len(x): print(f'   ≥{u} husos, ≤{h} h: n {len(x)} · local gana {100 * (x.pl > x.pv).mean():.1f} % (implícita {100 * np.nanmean(imp):.1f} %) · total − línea {(x.pl + x.pv - x.to_c).mean():+.2f}')
V = [(f'≥{u} husos y ≤{h} h local → local', ((dif >= u) & (hl <= h)).values, 'p_ml_l') for u in (2, 3) for h in (13.5, 15)]
familia('NHL visitante del Oeste en partido temprano → local', D, V)
V = [(f'≥{u} husos y ≤{h} h local → menos', ((dif >= u) & (hl <= h)).values, 'p_menos') for u in (2, 3) for h in (13.5, 15)]
familia('NHL visitante del Oeste en partido temprano → menos', D, V)
print(f'\nRESUMEN: {FAM[0]} familias, {VAR[0]} variantes · pasan ENTRENO+ELEGIR {len(PASA)} (azar ~{FAM[0] * 0.16 * 0.16 * 1.5:.1f}) · '
      f'aprueban {len(APR)} (azar ~{FAM[0] * 0.16 * 0.16 * 1.5 * 0.05:.2f}): {APR or "ninguna"}')
