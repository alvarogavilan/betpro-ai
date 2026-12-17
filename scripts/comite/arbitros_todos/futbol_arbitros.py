"""Fútbol (Inglaterra E0-E3, EC; Escocia SC0-SC3): el árbitro (columna Referee de football-data) → tarjetas / faltas / goles
frente al más/menos 2,5 y al hándicap asiático.
Tendencia del árbitro SOLO con partidos de días anteriores (todas las ligas juntas por nombre; encogida k, «carrera» y «reciente»),
percentil frente a los 3.000 partidos previos. Métricas:
  r_gol  = goles − goles esperados por el mercado (λ Poisson que iguala la prob. justa del más 2,5 de Pinnacle/media/Bet365)
  r_tar  = puntos de tarjeta (amarilla 1, roja 2) − media móvil de la liga; r_fal = faltas − media móvil
  r_hb   = (tarjetas visitante − local) − media (sesgo a favor del local); r_ah = margen local + línea AH (cubre el local)
Precio: cuota de Bet365 al CIERRE (B365C>2,5, B365CAHH) desde 2019-20; antes la de Bet365 publicada antes del partido
(viernes; el árbitro ya se conoce). Contraste con Pinnacle cierre (PC>2,5). Uso: python3 -I futbol_arbitros.py <dir_fd>"""
import glob, os, sys
import numpy as np, pandas as pd
from scipy.stats import poisson
from scipy.optimize import brentq
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import Comite, etapas, tendencias, percentil_previo, media_movil_previa, corr_etapas, quintiles

DIR = sys.argv[1]
L = []
for f in sorted(glob.glob(os.path.join(DIR, '*.csv'))):
    liga, temp = os.path.basename(f)[:-4].split('_')
    try:
        d = pd.read_csv(f, encoding='latin1', on_bad_lines='skip')
    except Exception:
        continue
    if 'Referee' not in d.columns or 'FTHG' not in d.columns: continue
    d = d.assign(liga=liga, ts=temp)
    L.append(d)
D = pd.concat(L, ignore_index=True)
D = D[D.FTHG.notna() & D.FTAG.notna() & D.Referee.notna() & (D.Referee.astype(str).str.strip() != '')].copy()
D['fecha'] = pd.to_datetime(D.Date, dayfirst=True, errors='coerce', format='mixed')
D = D[D.fecha.notna()].sort_values(['fecha', 'liga']).reset_index(drop=True)
D['ofic_s'] = D.Referee.astype(str).str.strip().str.replace(r'\s+', ' ', regex=True).str.lower()
print(f'Fútbol con árbitro: {len(D)} partidos, {D.ofic_s.nunique()} árbitros, {D.fecha.min().date()} … {D.fecha.max().date()}')
print(D.groupby('liga').ts.agg(['min', 'max', 'count']).to_string())

c = lambda k: pd.to_numeric(D[k], errors='coerce') if k in D.columns else pd.Series(np.nan, index=D.index)
D['goles'] = D.FTHG + D.FTAG
# precio de apuesta Bet365: cierre si existe, si no el previo
D['b_o'] = c('B365C>2.5').fillna(c('B365>2.5')); D['b_u'] = c('B365C<2.5').fillna(c('B365<2.5'))
D['b_cierre'] = c('B365C>2.5').notna()
D['p_o'] = c('PC>2.5').fillna(c('P>2.5')); D['p_u'] = c('PC<2.5').fillna(c('P<2.5'))
# probabilidad justa del más: Pinnacle; si falta, media; si falta, Bet365
for a, b in (('p_o', 'p_u'), ('AvgC>2.5', 'AvgC<2.5'), ('Avg>2.5', 'Avg<2.5'), ('BbAv>2.5', 'BbAv<2.5'), ('b_o', 'b_u')):
    x, y = (D[a], D[b]) if a in ('p_o', 'b_o') else (c(a), c(b))
    pj = (1 / x) / (1 / x + 1 / y)
    D['pj'] = D['pj'].fillna(pj) if 'pj' in D else pj
cache = {}
def lam(p):
    if not (0.05 < p < 0.95): return np.nan
    k = round(p, 3)
    if k not in cache: cache[k] = brentq(lambda l: 1 - poisson.cdf(2, l) - k, 0.2, 8)
    return cache[k]
D['lam'] = [lam(p) for p in D.pj.values]
D['r_gol'] = D.goles - D.lam
fe = D.fecha.values
D['tarj'] = c('HY') + c('AY') + 2 * (c('HR') + c('AR')); D['fal'] = c('HF') + c('AF')
D['hb'] = (c('AY') + 2 * c('AR')) - (c('HY') + 2 * c('HR'))
for col, r in (('tarj', 'r_tar'), ('fal', 'r_fal'), ('hb', 'r_hb')):
    D[r] = np.nan
    for lg, idx in D.groupby('liga').groups.items():
        sub = D.loc[idx]
        D.loc[idx, r] = sub[col].values - media_movil_previa(sub[col].values, sub.fecha.values, 300)
# hándicap asiático: línea de cierre si existe, si no la previa; cuotas Bet365 (cierre o previa)
D['ahl'] = c('AHCh').fillna(c('AHh')).fillna(c('BbAHh'))
D['ah_h'] = c('B365CAHH').fillna(c('B365AHH')); D['ah_a'] = c('B365CAHA').fillna(c('B365AHA'))
D['mar'] = D.FTHG - D.FTAG
D['r_ah'] = D.mar + D.ahl


def liq_ah(x, q):
    """liquidación AH con líneas de cuarto: x = margen + línea desde el lado apostado; q cuota decimal."""
    def una(v):
        return np.where(v > 0, q - 1, np.where(v < 0, -1.0, 0.0))
    frac = np.abs((x * 4) % 2) == 1   # línea de cuarto (x termina en .25/.75)
    r = una(x)
    r_q = 0.5 * una(x - 0.25) + 0.5 * una(x + 0.25)
    return np.where(frac, r_q, r)


def liq_ou(goles, qo, qu):
    o = np.where(goles >= 3, qo - 1, -1.0); u = np.where(goles <= 2, qu - 1, -1.0)
    bad = np.isnan(qo) | np.isnan(qu) | (qo < 1.01) | (qu < 1.01); o[bad] = np.nan; u[bad] = np.nan
    return o, u


oc, uc = liq_ou(D.goles.values, D.b_o.values, D.b_u.values)
op_, up_ = liq_ou(D.goles.values, c('PC>2.5').values, c('PC<2.5').values)
ahh = liq_ah(D.r_ah.values, D.ah_h.values); aha = liq_ah(-D.r_ah.values, D.ah_a.values)
bad = D.ahl.isna().values | D.ah_h.isna().values | D.ah_a.isna().values; ahh[bad] = np.nan; aha[bad] = np.nan

T = tendencias(D, ['r_gol', 'r_tar', 'r_fal', 'r_hb', 'r_ah'], k=20.0, lam=0.98)
D = pd.concat([D, T], axis=1)
NMIN = 20
base_exp = (D.r_tar_nmin >= NMIN).values
PC = {col: percentil_previo(D[col].where(D.r_tar_nmin >= NMIN).values, fe, w=3000, minimo=500) for col in T.columns if not col.endswith('nmin')}
ok = base_exp & ~np.isnan(oc) & ~np.isnan(PC['r_tar_car'])
et, c1, c2 = etapas(D.fecha.values, ok)
print(f'Evaluables (árbitro ≥{NMIN} partidos previos y cuota B365 más/menos): {ok.sum()} · ENTRENO < {str(c1)[:10]} ≤ ELEGIR < {str(c2)[:10]} ≤ CIEGO')
print(f'Control: más {np.nanmean(oc[ok]) * 100:+.1f}% · menos {np.nanmean(uc[ok]) * 100:+.1f}% · AH local {np.nanmean(ahh[ok]) * 100:+.1f}% · visitante {np.nanmean(aha[ok]) * 100:+.1f}%'
      f' · % cierre B365 {D.b_cierre[ok].mean() * 100:.0f}%')

print('\nDiagnóstico (correlación ENTRENO | ELEGIR | CIEGO):')
for s in ('car', 'rec'):
    for m, y, nom in (('r_tar', 'r_tar', 'tarjetas − media'), ('r_fal', 'r_fal', 'faltas − media'), ('r_tar', 'r_gol', 'goles − mercado'),
                      ('r_fal', 'r_gol', 'goles − mercado'), ('r_gol', 'r_gol', 'goles − mercado'), ('r_hb', 'r_hb', 'tarj. pro-local'),
                      ('r_hb', 'r_ah', 'AH local'), ('r_ah', 'r_ah', 'AH local')):
        print(f'   {m}_{s:3s} → {nom:17s}: ' + corr_etapas(D, f'{m}_{s}', y, et, ok))
quintiles(D, PC['r_tar_car'], 'r_tar', et, nombre='Árbitro por tarjetas (carrera) → tarjetas')
quintiles(D, PC['r_tar_car'], 'r_gol', et, nombre='Árbitro por tarjetas (carrera) → goles − mercado')
quintiles(D, PC['r_gol_car'], 'r_gol', et, nombre='Árbitro por goles − mercado (carrera) → goles − mercado')

C = Comite('Fútbol árbitros', ex_en_ciego=True, ex_nombre='Pinnacle cierre')
for s, sn in (('car', 'carrera'), ('rec', 'reciente')):
    for m, mn in (('r_tar', 'tarjetas'), ('r_fal', 'faltas'), ('r_gol', 'goles−mercado')):
        sc = PC[f'{m}_{s}']; base = ok & ~np.isnan(sc)
        for q in (0.10, 0.20, 0.33):
            C.var(f'F1 Árbitro → más/menos 2,5 ({mn}, {sn})', f'top {int(q * 100)}% → más', oc, base & (sc >= 1 - q), et, ~np.isnan(op_))
            C.var(f'F1 Árbitro → más/menos 2,5 ({mn}, {sn})', f'bottom {int(q * 100)}% → menos', uc, base & (sc <= q), et, ~np.isnan(up_))
    for m, mn in (('r_hb', 'tarjetas pro-local'), ('r_ah', 'AH local')):
        sc = PC[f'{m}_{s}']; base = ok & ~np.isnan(sc)
        for q in (0.10, 0.20):
            C.var(f'F2 Árbitro → hándicap asiático ({mn}, {sn})', f'top {int(q * 100)}% → local', ahh, base & (sc >= 1 - q), et)
            C.var(f'F2 Árbitro → hándicap asiático ({mn}, {sn})', f'bottom {int(q * 100)}% → visitante', aha, base & (sc <= q), et)
C.resumen()

# --- 2.ª pasada: historia larga 2005-27. Antes de 2019-20 football-data no trae Bet365 más/menos: se usa la cuota MEDIA del
# mercado (BbAv>2,5, una cuota que daba una casa típica; más baja que la mejor) y para el AH la media BbAvAHH/BbAvAHA.
print('\n' + '=' * 100 + '\nSEGUNDA PASADA 2005-27: Bet365 desde 2019-20; antes cuota media del mercado (BbAv)')
o2, u2 = liq_ou(D.goles.values, D.b_o.fillna(c('BbAv>2.5')).values, D.b_u.fillna(c('BbAv<2.5')).values)
h2 = liq_ah(D.r_ah.values, D.ah_h.fillna(c('BbAvAHH')).values); a2 = liq_ah(-D.r_ah.values, D.ah_a.fillna(c('BbAvAHA')).values)
bad2 = D.ahl.isna().values | np.isnan(h2) | np.isnan(a2); h2[bad2] = np.nan; a2[bad2] = np.nan
ok2 = base_exp & ~np.isnan(o2) & ~np.isnan(PC['r_tar_car'])
et2, d1, d2 = etapas(D.fecha.values, ok2)
print(f'Evaluables {ok2.sum()} · ENTRENO < {str(d1)[:10]} ≤ ELEGIR < {str(d2)[:10]} ≤ CIEGO · control más {np.nanmean(o2[ok2]) * 100:+.1f}% menos {np.nanmean(u2[ok2]) * 100:+.1f}%')
for s, sn in (('car', 'carrera'), ('rec', 'reciente')):
    print(f'   corr r_tar_{s} → goles − mercado: ' + corr_etapas(D, f'r_tar_{s}', 'r_gol', et2, ok2) + f' · r_fal_{s}: ' + corr_etapas(D, f'r_fal_{s}', 'r_gol', et2, ok2))
C2 = Comite('Fútbol árbitros 2005-27', ex_en_ciego=True, ex_nombre='solo Bet365 real')
B365 = D.b_o.notna().values
for s, sn in (('car', 'carrera'), ('rec', 'reciente')):
    for m, mn in (('r_tar', 'tarjetas'), ('r_fal', 'faltas'), ('r_gol', 'goles−mercado')):
        sc = PC[f'{m}_{s}']; base = ok2 & ~np.isnan(sc)
        for q in (0.10, 0.20, 0.33):
            C2.var(f'F1 Árbitro → más/menos 2,5 ({mn}, {sn})', f'top {int(q * 100)}% → más', o2, base & (sc >= 1 - q), et2, B365)
            C2.var(f'F1 Árbitro → más/menos 2,5 ({mn}, {sn})', f'bottom {int(q * 100)}% → menos', u2, base & (sc <= q), et2, B365)
    for m, mn in (('r_hb', 'tarjetas pro-local'), ('r_ah', 'AH local')):
        sc = PC[f'{m}_{s}']; base = ok2 & ~np.isnan(sc)
        for q in (0.10, 0.20):
            C2.var(f'F2 Árbitro → hándicap asiático ({mn}, {sn})', f'top {int(q * 100)}% → local', h2, base & (sc >= 1 - q), et2, B365)
            C2.var(f'F2 Árbitro → hándicap asiático ({mn}, {sn})', f'bottom {int(q * 100)}% → visitante', a2, base & (sc <= q), et2, B365)
C2.resumen()
