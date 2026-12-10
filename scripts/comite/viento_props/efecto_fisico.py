"""Efecto FÍSICO del viento en props NFL, sin cuotas (nflverse 1999-2026).
Para cada QB titular (home_qb_id/away_qb_id de games.csv: no depende del resultado), WR, RB y pateador compara lo que hizo
con su media previa (últimos 16 partidos, mínimo 4) y, aparte, con lo que ya descuenta el mercado de cierre (regresión con
el total del equipo implícito en total_line y spread_line). Viento = el MEDIDO en games.csv (estadios al aire libre/techo
abierto); los cubiertos sirven de referencia.
Uso: python3 -I efecto_fisico.py games.csv <dir con stats_player_week_AAAA.csv> """
import csv, sys, os, glob, math
from collections import defaultdict, deque
import numpy as np

G = {}
for r in csv.DictReader(open(sys.argv[1])):
    if not r['home_score']:
        continue
    f = lambda k: float(r[k]) if r[k] not in ('', 'NA') else None
    roof = r['roof']
    w = f('wind')
    if roof in ('dome', 'closed'):
        banda = 'cubierto'
    elif w is None:
        banda = None
    else:
        banda = '0-4' if w < 5 else '5-9' if w < 10 else '10-14' if w < 15 else '15-19' if w < 20 else '20+'
    tl, sl = f('total_line'), f('spread_line')
    G[r['game_id']] = dict(season=int(r['season']), fecha=r['gameday'], banda=banda, wind=w, cub=banda == 'cubierto',
                           total=f('total'), tl=tl, sl=sl, home=r['home_team'], away=r['away_team'],
                           qbs={r['home_qb_id'], r['away_qb_id']},
                           imp={r['home_team']: (tl + sl) / 2 if tl is not None and sl is not None else None,
                                r['away_team']: (tl - sl) / 2 if tl is not None and sl is not None else None})
BANDAS = ['cubierto', '0-4', '5-9', '10-14', '15-19', '20+']

filas = []
for fn in sorted(glob.glob(os.path.join(sys.argv[2], '*.csv'))):
    for r in csv.DictReader(open(fn)):
        if r['game_id'] in G:
            filas.append(r)
print(f'filas jugador-partido: {len(filas)} · partidos: {len(G)}')
num = lambda x: float(x) if x not in ('', 'NA', None) else 0.0
filas.sort(key=lambda r: (G[r['game_id']]['fecha'], r['game_id']))


def con_previa(sel, campo, minimo_prev=4, n_prev=16):
    """[(partido, equipo, valor, media_previa)] para las filas que cumplen sel; la media previa usa los partidos previos
    del jugador que cumplen sel (mismo rol)."""
    hist = defaultdict(lambda: deque(maxlen=n_prev))
    out = []
    for r in filas:
        if not sel(r):
            continue
        v = num(r[campo])
        h = hist[r['player_id']]
        if len(h) >= minimo_prev:
            out.append((G[r['game_id']], r['team'], v, sum(h) / len(h)))
        h.append(v)
    return out


def tabla(nombre, datos, umbral_prev=None):
    if umbral_prev:
        datos = [d for d in datos if d[3] >= umbral_prev]
    print(f'\n### {nombre} (n {len(datos)})')
    print('  banda viento  n      real   previa   dif     dif%   %bajo_previa')
    base = None
    res = {}
    for b in BANDAS:
        x = [d for d in datos if d[0]['banda'] == b]
        if not x:
            continue
        dif = np.array([v - p for _, _, v, p in x])
        rel = np.array([v / p - 1 for _, _, v, p in x if p > 0])
        bajo = np.mean([v < p for _, _, v, p in x])
        res[b] = (len(x), dif.mean(), dif.std() / math.sqrt(len(x)), rel.mean())
        print(f'  {b:10s} {len(x):6d} {np.mean([d[2] for d in x]):8.1f} {np.mean([d[3] for d in x]):7.1f} {dif.mean():+6.1f}±{dif.std() / math.sqrt(len(x)):.1f} '
              f'{100 * rel.mean():+6.1f} % {100 * bajo:6.1f} %')
    # regresión: valor ~ previa + total implícito del equipo + bandas de viento (referencia: aire libre 0-4)
    X, y = [], []
    for g, eq, v, p in datos:
        if g['banda'] is None or g['imp'].get(eq) is None:
            continue
        X.append([1, p, g['imp'][eq]] + [g['banda'] == b for b in BANDAS if b != '0-4'])
        y.append(v)
    X, y = np.array(X, float), np.array(y, float)
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    e = y - X @ beta
    cov = np.linalg.inv(X.T @ X) * (e @ e) / (len(y) - X.shape[1])
    se = np.sqrt(np.diag(cov))
    nombres = ['const', 'previa', 'total_equipo'] + [b for b in BANDAS if b != '0-4']
    print('  Efecto del viento DESCONTANDO el mercado de cierre (total implícito del equipo) y la media previa, vs aire libre 0-4 mph:')
    print('   ' + ' · '.join(f'{k} {b:+.2f}±{s:.2f}' for k, b, s in zip(nombres, beta, se) if k not in ('const',)))
    return res


def por_era(nombre, datos, umbral_prev=None):
    if umbral_prev:
        datos = [d for d in datos if d[3] >= umbral_prev]
    lin = []
    for era, a, b in (('1999-2012', 1999, 2012), ('2013-2019', 2013, 2019), ('2020-2026', 2020, 2026)):
        x = [d for d in datos if a <= d[0]['season'] <= b]
        r = []
        for band in ('0-4', '10-14', '15-19', '20+'):
            z = [v / p - 1 for g, _, v, p in x if g['banda'] == band and p > 0]
            r.append(f'{band}: {100 * np.mean(z):+5.1f} % (n {len(z)})' if z else f'{band}: -')
        lin.append(f'  {era}: ' + ' · '.join(r))
    print(f'  por era ({nombre}, dif % frente a su media previa):')
    print('\n'.join(lin))


qb = con_previa(lambda r: r['player_id'] in G[r['game_id']]['qbs'] and r['position'] == 'QB', 'passing_yards')
tabla('QB titular · yardas de pase', qb); por_era('QB yardas', qb)
qbc = con_previa(lambda r: r['player_id'] in G[r['game_id']]['qbs'] and r['position'] == 'QB', 'completions')
tabla('QB titular · pases completados', qbc); por_era('QB completados', qbc)
qba = con_previa(lambda r: r['player_id'] in G[r['game_id']]['qbs'] and r['position'] == 'QB', 'attempts')
tabla('QB titular · intentos de pase', qba)
wr = con_previa(lambda r: r['position'] == 'WR', 'receiving_yards')
tabla('WR · yardas de recepción (media previa ≥ 40)', wr, 40); por_era('WR ≥40', wr, 40)
te = con_previa(lambda r: r['position'] == 'TE', 'receiving_yards')
tabla('TE · yardas de recepción (media previa ≥ 30)', te, 30)
rb = con_previa(lambda r: r['position'] == 'RB', 'rushing_yards')
tabla('RB · yardas de carrera (media previa ≥ 40) — contraste', rb, 40)

# ---------------- pateo: por equipo-partido (los equipos sin intentos cuentan con 0)
K = defaultdict(lambda: defaultdict(float))
for r in filas:
    if num(r['fg_att']) > 0 or num(r['fg_made']) > 0:
        k = K[(r['game_id'], r['team'])]
        for c in ('fg_made', 'fg_att', 'fg_made_0_19', 'fg_made_20_29', 'fg_made_30_39', 'fg_made_40_49', 'fg_made_50_59', 'fg_made_60_',
                  'fg_missed_0_19', 'fg_missed_20_29', 'fg_missed_30_39', 'fg_missed_40_49', 'fg_missed_50_59', 'fg_missed_60_'):
            k[c] += num(r[c])
        k['fg_long'] = max(k['fg_long'], num(r['fg_long']))
print('\n### Field goals por banda de viento (equipo-partido; incluye los partidos sin intentos)')
print('  banda       partidos  FGA/eq  FGM/eq  FG%   %20-29 %30-39 %40-49 %50+  FGA50+/eq  P(FG≥50 hecho, partido)  FG más largo (partido)  puntos-total_line')
TRAMOS = [('20-29', ['0_19', '20_29']), ('30-39', ['30_39']), ('40-49', ['40_49']), ('50+', ['50_59', '60_'])]
for b in BANDAS:
    gs = [(gid, g) for gid, g in G.items() if g['banda'] == b]
    if not gs:
        continue
    eqs = [K.get((gid, t), {}) for gid, g in gs for t in (g['home'], g['away'])]
    fga = np.mean([e.get('fg_att', 0) for e in eqs]); fgm = np.mean([e.get('fg_made', 0) for e in eqs])
    pct = []
    for _, cs in TRAMOS:
        m = sum(e.get('fg_made_' + c, 0) for e in eqs for c in cs); f_ = sum(e.get('fg_missed_' + c, 0) for e in eqs for c in cs)
        pct.append((m / (m + f_) if m + f_ else float('nan'), m + f_))
    a50 = np.mean([e.get('fg_made_50_59', 0) + e.get('fg_missed_50_59', 0) + e.get('fg_made_60_', 0) + e.get('fg_missed_60_', 0) for e in eqs])
    p50 = np.mean([(K.get((gid, g['home']), {}).get('fg_made_50_59', 0) + K.get((gid, g['home']), {}).get('fg_made_60_', 0) +
                    K.get((gid, g['away']), {}).get('fg_made_50_59', 0) + K.get((gid, g['away']), {}).get('fg_made_60_', 0)) > 0 for gid, g in gs])
    lg = np.mean([max(K.get((gid, g['home']), {}).get('fg_long', 0), K.get((gid, g['away']), {}).get('fg_long', 0)) for gid, g in gs])
    pts = [g['total'] - g['tl'] for _, g in gs if g['tl'] is not None]
    allpct = sum(e.get('fg_made', 0) for e in eqs) / max(1, sum(e.get('fg_att', 0) for e in eqs))
    print(f'  {b:10s} {len(gs):6d} {fga:7.2f} {fgm:7.2f} {100 * allpct:5.1f} ' + ' '.join(f'{100 * p:5.1f}' for p, _ in pct) +
          f'  {a50:8.2f}   {100 * p50:6.1f} %   {lg:6.1f}   {np.mean(pts):+5.2f} (n {len(pts)})  [intentos por tramo: {", ".join(str(int(n)) for _, n in pct)}]')

# FG% por tramo controlado por era (los pateadores mejoran con los años): diferencia frente a 0-4 mph de la MISMA temporada
print('\n  FG% por tramo frente al aire libre 0-4 mph de la misma temporada (puntos porcentuales; media ponderada por intentos):')
acc = defaultdict(lambda: defaultdict(lambda: [0, 0]))   # (banda, tramo) -> season -> [made, att]
for gid, g in G.items():
    if g['banda'] is None:
        continue
    for t in (g['home'], g['away']):
        e = K.get((gid, t), {})
        for tr, cs in TRAMOS:
            m = sum(e.get('fg_made_' + c, 0) for c in cs); f_ = sum(e.get('fg_missed_' + c, 0) for c in cs)
            acc[(g['banda'], tr)][g['season']][0] += m; acc[(g['banda'], tr)][g['season']][1] += m + f_
for b in BANDAS:
    if b == '0-4':
        continue
    parts = []
    for tr, _ in TRAMOS:
        num_, den = 0.0, 0.0
        for s, (m, a) in acc[(b, tr)].items():
            m0, a0 = acc[('0-4', tr)][s]
            if a and a0:
                num_ += a * (m / a - m0 / a0); den += a
        parts.append(f'{tr}: {100 * num_ / den:+5.1f} pp (n {int(den)})' if den else f'{tr}: -')
    print(f'   {b:10s} ' + ' · '.join(parts))

# FGA y FGM por equipo descontando el total implícito
X, y1, y2, y3 = [], [], [], []
for gid, g in G.items():
    if g['banda'] is None:
        continue
    for t in (g['home'], g['away']):
        if g['imp'].get(t) is None:
            continue
        e = K.get((gid, t), {})
        X.append([1, g['imp'][t], g['season'] - 2012] + [g['banda'] == b for b in BANDAS if b != '0-4'])
        y1.append(e.get('fg_att', 0)); y2.append(e.get('fg_made', 0))
        y3.append(e.get('fg_made_50_59', 0) + e.get('fg_made_60_', 0))
X = np.array(X, float)
for nom, y in (('FGA por equipo', y1), ('FGM por equipo', y2), ('FG 50+ hechos por equipo', y3)):
    y = np.array(y, float)
    beta, *_ = np.linalg.lstsq(X, y, rcond=None); e = y - X @ beta
    se = np.sqrt(np.diag(np.linalg.inv(X.T @ X) * (e @ e) / (len(y) - X.shape[1])))
    print(f'  {nom} descontando total implícito y temporada (vs 0-4 mph): ' +
          ' · '.join(f'{b} {beta[3 + i]:+.3f}±{se[3 + i]:.3f}' for i, b in enumerate([b for b in BANDAS if b != '0-4'])))

# referencia: el total del partido
print('\n### Total de puntos del partido (contraste)')
for b in BANDAS:
    gs = [g for g in G.values() if g['banda'] == b and g['tl'] is not None]
    if gs:
        d = np.array([g['total'] - g['tl'] for g in gs]); r = np.array([g['total'] / g['tl'] - 1 for g in gs])
        print(f'  {b:10s} n {len(gs):5d} · total − línea de cierre {d.mean():+5.2f}±{d.std() / math.sqrt(len(d)):.2f} ({100 * r.mean():+5.1f} %) · '
              f'menos {100 * np.mean(d < 0):.1f} % · línea media {np.mean([g["tl"] for g in gs]):.1f}')


# ---------------- ¿cuánto ganaría el «menos» contra una línea que NO mire el viento?
# Línea ciega al viento = mediana condicional de un modelo (media previa + total implícito del equipo) ajustado SOLO con
# partidos cubiertos o de aire libre < 10 mph; se centra en la mediana de sus residuos (las líneas de props van a la mediana).
print('\n### «Menos» contra una línea ciega al viento (modelo con media previa + total implícito; % de veces por debajo)')
print('    52,4 % = equilibrio a −110. Es un techo: las casas sí miran el viento en parte.')
for nombre, datos, umbral in (('QB yardas de pase', qb, None), ('QB completados', qbc, None), ('WR yardas (previa ≥40)', wr, 40),
                              ('TE yardas (previa ≥30)', te, 30), ('RB yardas de carrera (contraste)', rb, 40)):
    ds = [d for d in datos if (umbral is None or d[3] >= umbral) and d[0]['banda'] is not None and d[0]['imp'].get(d[1]) is not None]
    base = [d for d in ds if d[0]['banda'] in ('cubierto', '0-4', '5-9')]
    X = np.array([[1, d[3], d[0]['imp'][d[1]]] for d in base]); y = np.array([d[2] for d in base])
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    med = np.median(y - X @ beta)
    lin = []
    for b in ('5-9', '10-14', '15-19', '20+'):
        x = [d for d in ds if d[0]['banda'] == b]
        pr = np.array([[1, d[3], d[0]['imp'][d[1]]] for d in x]) @ beta + med
        real = np.array([d[2] for d in x])
        lin.append(f'{b}: {100 * np.mean(real < pr):.1f} % (n {len(x)})')
    xs = [d for d in ds if d[0]['banda'] in ('10-14', '15-19', '20+')]
    pr = np.array([[1, d[3], d[0]['imp'][d[1]]] for d in xs]) @ beta + med
    lin.append(f'≥10: {100 * np.mean(np.array([d[2] for d in xs]) < pr):.1f} % (n {len(xs)})')
    print(f'  {nombre:32s} ' + ' · '.join(lin))
