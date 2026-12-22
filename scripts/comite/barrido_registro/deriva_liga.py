"""Meta-regla del registro (#30, #32, #33, #43): ¿va la línea de total POR DETRÁS del nivel goleador de la liga?
Si en los últimos K partidos de la liga los totales reales han superado (o no llegado a) la línea de cierre de forma clara,
¿sigue pasando en los siguientes? (el mercado recalibra tarde tras un cambio de reglas, de balón o de era).
Señal: z = media(total real − línea) de los K partidos anteriores / (desv. típica/√K), con partidos ya terminados (días
anteriores). Lado «sigue» = apostar en el sentido de la deriva; «contra» = en el sentido contrario.
Datos: SBR NBA 2007-23 y NHL 2007-22 (html), MLB 2010-21 y NCAAB 2007-21 (xlsx), nflverse NFL 2006-26. Cuota real de la casa
donde la hay (NHL, MLB, NFL), si no −110. Fases por fecha dentro de cada liga: ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %.
Además (descriptivo, sin elegir nada): las 4 primeras semanas tras cambios de reglas conocidos.
Uso: python3 -I deriva_liga.py <dir sbr_html> <dir sbr xlsx> <games.csv nflverse> <dir mlb-fisico-datos>"""
import sys, os, math
import numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sobrerreaccion'))
import datos as S
HT, XL, NFLG, MLBD = sys.argv[1:5]
FAM, VAR, PASA, APR = [0], [0], [], []


def pago(q, gana, emp):
    q = np.where(np.isnan(q), -110., q); w = np.where(q < 0, 100. / -q, q / 100.)
    return np.where(emp, 0., np.where(gana, w, -1.))


def zr(x):
    x = np.asarray(x, float); x = x[~np.isnan(x)]; n = len(x)
    if n < 40: return n, float('nan'), 0.
    sd = x.std(ddof=1); return n, 100 * x.mean(), x.mean() / sd * math.sqrt(n) if sd else 0.


def t(r): return f'{r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+.2f}'


def cargar():
    L = {}
    L['nba'] = S.sbr_spread(HT, 'nba', ('1st', '2nd', '3rd', '4th'))
    L['nhl'] = S.limpiar_precios(S.sbr_nhl(HT))
    L['mlb'] = S.limpiar_precios(S.sbr_mlb(XL))
    L['ncaab'] = S.sbr_ncaab(XL)
    g = pd.read_csv(NFLG); g = g[(g.season >= 2006) & g.home_score.notna() & g.total_line.notna()]
    L['nfl'] = pd.DataFrame(dict(fecha=pd.to_datetime(g.gameday), pl=g.home_score.astype(float), pv=g.away_score.astype(float),
                                 to_c=g.total_line.astype(float), q_o=pd.to_numeric(g.over_odds, errors='coerce'), q_u=pd.to_numeric(g.under_odds, errors='coerce'))).sort_values('fecha')
    for k, D in L.items():
        D = D[D.to_c.notna()].sort_values('fecha').reset_index(drop=True)
        tot = D.pl + D.pv; D['res'] = tot - D.to_c
        qo = D.q_o.values.astype(float) if 'q_o' in D else np.full(len(D), np.nan); qu = D.q_u.values.astype(float) if 'q_u' in D else np.full(len(D), np.nan)
        D['p_O'] = pago(qo, (tot > D.to_c).values, (tot == D.to_c).values); D['p_U'] = pago(qu, (tot < D.to_c).values, (tot == D.to_c).values)
        c1, c2 = D.fecha.quantile(0.5), D.fecha.quantile(0.75)
        D['fase'] = np.where(D.fecha < c1, 'E', np.where(D.fecha < c2, 'L', 'C')); L[k] = D
    return L


K = {'nba': (50, 150, 400), 'nhl': (50, 150, 400), 'mlb': (75, 200, 500), 'ncaab': (150, 400, 1000), 'nfl': (16, 48, 96)}


def señal(D, k):
    """z de la deriva con los k partidos terminados ANTES del día del partido (nada del mismo día)."""
    res = D.res.values; fe = D.fecha.values
    cs = np.concatenate([[0], np.cumsum(res)]); cs2 = np.concatenate([[0], np.cumsum(res ** 2)])
    # índice del primer partido de cada fecha → solo se usan partidos anteriores a ese índice
    primero = pd.Series(np.arange(len(D))).groupby(fe).transform('min').values
    z = np.full(len(D), np.nan)
    for i in range(len(D)):
        j = primero[i]
        if j < k: continue
        s = cs[j] - cs[j - k]; s2 = cs2[j] - cs2[j - k]; m = s / k; sd = math.sqrt(max(s2 / k - m * m, 1e-9))
        z[i] = m / (sd / math.sqrt(k))
    return z


def familia(nombre, D, variantes):
    FAM[0] += 1; VAR[0] += len(variantes); res = []
    for et, m, col in variantes:
        p = D[col].values; r = [zr(p[m & (D.fase.values == f)]) for f in 'ELC']; res.append((et, *r))
    print(f'\n== {nombre}')
    for et, e, l, c in res: print(f'   {et:34s} ENTRENO {t(e)} | ELEGIR {t(l)} | CIEGO {t(c)}')
    ok = [x for x in res if x[1][2] > 1 and x[2][2] > 1]
    if not ok: print('   → ninguna pasa ENTRENO+ELEGIR'); return
    et, e, l, c = max(ok, key=lambda x: x[2][2]); PASA.append(nombre); a = c[1] > 0 and c[2] > 1.65 and c[0] >= 80
    print(('   ✅ APRUEBA ' if a else '   ✗ elegida, falla a ciegas: ') + f'«{et}» CIEGO {t(c)}')
    if a: APR.append((nombre, et, round(c[1], 1), c[0], round(c[2], 2)))


L = cargar()
for lg, D in L.items():
    print(f'\n######## {lg.upper()}: {len(D)} partidos con total ({D.fecha.min().date()} … {D.fecha.max().date()}) · '
          f'base más {100 * np.nanmean(D.p_O):+.1f}% menos {100 * np.nanmean(D.p_U):+.1f}% · cortes {D.fecha[D.fase == "L"].min().date()} / {D.fecha[D.fase == "C"].min().date()}')
    for k in K[lg]:
        z = señal(D, k); D[f'z{k}'] = z
        cor = np.corrcoef(np.nan_to_num(z[~np.isnan(z)]), D.res.values[~np.isnan(z)])[0, 1]
        print(f'   K={k}: corr(señal, total − línea del partido) = {cor:+.3f} (n {np.sum(~np.isnan(z))})')
    for lado in ('sigue', 'contra'):
        V = []
        for k in K[lg]:
            z = D[f'z{k}'].values
            for u in (1.5, 2.0, 2.5):
                alto, bajo = z >= u, z <= -u
                if lado == 'sigue': V.append((f'K{k} |z|≥{u} (alto→más, bajo→menos)', alto | bajo, '_s'))
                else: V.append((f'K{k} |z|≥{u} (alto→menos, bajo→más)', alto | bajo, '_c'))
                D[f'_s'] = np.where(D[f'z{k}'] >= 0, D.p_O, D.p_U); D[f'_c'] = np.where(D[f'z{k}'] >= 0, D.p_U, D.p_O)
                # columna por variante (la de arriba se sobrescribe; se guarda con nombre propio)
                D[f'_s{k}'] = D['_s']; D[f'_c{k}'] = D['_c']
                V[-1] = (V[-1][0], V[-1][1], f'_{"s" if lado == "sigue" else "c"}{k}')
        familia(f'{lg}: deriva de la liga, {lado}', D, V)

print('\n######## Descriptivo: 4 primeras semanas tras cambios de régimen (sin elegir nada)')
# NFL 2024 (patada inicial nueva) y 2025 (touchback al 35): primeras 4 semanas
g = pd.read_csv(NFLG); g = g[g.home_score.notna() & g.total_line.notna() & (g.game_type == 'REG')]
for s in (2023, 2024, 2025, 2026):
    x = g[(g.season == s) & (g.week <= 4)]; r = x.home_score + x.away_score - x.total_line
    print(f'   NFL {s} semanas 1-4: n {len(x)} · total − línea {r.mean():+.2f} · más gana {100 * (r > 0).sum() / (r != 0).sum():.1f} %')
# MLB 2023 (reloj de lanzamiento, sin shift, bases grandes): ESPN/Bet365
try:
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mlb_fisico'))
    import base_mlb as B
    e = B.espn(MLBD); e['t'] = pd.to_datetime(e.fecha_utc, utc=True)
    import gzip, json
    sc = {}
    for l in gzip.open(os.path.join(MLBD, 'espn_odds.jsonl.gz'), 'rt'):
        x = json.loads(l); sc[x['id']] = (x.get('gl'), x.get('gv'))
    e['tot'] = e.espn_id.map(lambda i: (sc.get(i) or (None, None))[0] + (sc.get(i) or (None, None))[1] if None not in (sc.get(i) or (None, None)) else np.nan)
    e = e[e.tot.notna() & (e.t.dt.month.between(3, 10))]
    for y in (2021, 2022, 2023, 2024, 2025, 2026):
        for m0, m1, et in ((3, 4, 'mar-abr'), (5, 6, 'may-jun'), (7, 10, 'jul-oct')):
            x = e[(e.t.dt.year == y) & e.t.dt.month.between(m0, m1)]
            if len(x) < 50: continue
            r = x.tot - x.espn_linea
            pm = np.where(r > 0, x.espn_c_mas - 1, np.where(r < 0, -1, 0))
            print(f'   MLB {y} {et}: n {len(x)} · total − línea {r.mean():+.2f} · más gana {100 * (r > 0).sum() / (r != 0).sum():.1f} % · ROI más {100 * pm.mean():+.1f} %')
except Exception as ex:
    print('   MLB ESPN: no disponible', ex)
print(f'\nRESUMEN: {FAM[0]} familias, {VAR[0]} variantes · pasan ENTRENO+ELEGIR {len(PASA)} (azar ~{FAM[0] * 0.16 * 0.16 * 1.5:.1f}) · '
      f'aprueban {len(APR)} (azar ~{FAM[0] * 0.16 * 0.16 * 1.5 * 0.05:.2f}): {APR or "ninguna"}')
