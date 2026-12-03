"""Prueba a ciegas de la regla de esports (Elo vs precio) con TODO el historial de Polymarket.
Elo walk-forward: EsportsBench (resultados hasta sep-2026) + resultados de Polymarket después; cada partido se predice
solo con resultados de días anteriores. Precio: Polymarket antes del partido (apertura, 6 h, 1 h, cierre).
Mitad cronológica 1 = elegir ajustes; mitad 2 = prueba ciega (se mira una vez).
Uso: python3 -I historial_test.py <dir esportsbench> <historial.jsonl> <elo_params.json> <salida.json>
"""
import sys, json, math, re, unicodedata, itertools
import numpy as np, pandas as pd

EB, HIST, PAR, OUT = sys.argv[1:5]
GAMES = {'cs2': 'counterstrike', 'dota2': 'dota2', 'lol': 'league_of_legends', 'val': 'valorant'}
params = json.load(open(PAR))['params']
L = []
def P(*a):
    s = ' '.join(str(x) for x in a); L.append(s); print(s, flush=True)

def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')); s = ''.join(c for c in s if unicodedata.category(c) != 'Mn').lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()
SUF = re.compile(r'\b(team|esports|esport|e sports|gaming|club|gg|org)\b')
def pel(k): return re.sub(r'\s+', ' ', SUF.sub(' ', k)).strip()

H = [json.loads(l) for l in open(HIST) if l.strip()]
H = [h for h in H if h.get('precio_eq1') and h['ganador'] in (0, 1)]
P('Partidos de Polymarket con precio y resultado:', len(H), '| por juego:', pd.Series([h['juego'] for h in H]).value_counts().to_dict())
P('Desde', min(h['inicio'] for h in H)[:10], 'hasta', max(h['inicio'] for h in H)[:10])

rows = []
for j, g in GAMES.items():
    pr = params[j]; K, boost, init, a = pr['K'], pr['boost'], pr['init'], pr['calib_a']
    eb = pd.read_parquet(f'{EB}/{g}.parquet')
    eb = eb[eb.outcome.isin([0, 1, 0.5])]
    ev = [(str(r.date)[:10], norm(r.competitor_1), norm(r.competitor_2), float(r.outcome), None) for r in eb.itertuples()]
    fin_eb = max(e[0] for e in ev)
    hj = [h for h in H if h['juego'] == j]
    # resultados de Polymarket posteriores a EsportsBench también alimentan el Elo
    for h in hj:
        d = h['inicio'][:10]
        ev.append((d, norm(h['equipos'][0]), norm(h['equipos'][1]), 1.0 if h['ganador'] == 0 else 0.0, h if d > fin_eb else None))
        if d <= fin_eb: ev.append((d, None, None, None, h))  # solo predicción (el resultado ya viene en EsportsBench)
    ev.sort(key=lambda e: (e[0], e[1] is None))
    R, N, LAST = {}, {}, {}
    ix = {}
    def key(n):
        if n in R: return n
        for c in (f'team {n}', re.sub(r'^team ', '', n)):
            if c in R: return c
        return ix.get(pel(n))
    i = 0
    while i < len(ev):
        d = ev[i][0]; k2 = i
        while k2 < len(ev) and ev[k2][0] == d: k2 += 1
        # predicciones del día con ratings de días anteriores
        for e in ev[i:k2]:
            h = e[4]
            if h is None: continue
            if e[1] is not None and d <= fin_eb: continue
            ka, kb = key(norm(h['equipos'][0])), key(norm(h['equipos'][1]))
            if not ka or not kb or ka == kb: continue
            p = 1 / (1 + 10 ** (-(R[ka] - R[kb]) / 400)); x = math.log(p / (1 - p)); pe = 1 / (1 + math.exp(-a * x))
            pc = h['precio_eq1']
            rows.append(dict(id=h['id'], juego=j, fecha=d, bo=h.get('bo'), pe=pe, na=N[ka], nb=N[kb],
                             dias=max((pd.Timestamp(d) - pd.Timestamp(LAST[ka])).days, (pd.Timestamp(d) - pd.Timestamp(LAST[kb])).days),
                             y=1 - h['ganador'], vol=h.get('volumen') or 0,
                             **{f'p_{c}': pc.get(c) for c in ('apertura', 'p24', 'p6', 'p1', 'cierre')}))
        upd = []
        for e in ev[i:k2]:
            if e[1] is None: continue
            t1, t2 = e[1], e[2]
            k1, k2_ = key(t1) or t1, key(t2) or t2
            for t in (k1, k2_):
                if t not in R: R[t] = init; N[t] = 0; LAST[t] = d; ix.setdefault(pel(t), t)
            p = 1 / (1 + 10 ** (-(R[k1] - R[k2_]) / 400))
            upd.append((k1, k2_, e[3] - p))
        for t1, t2, er in upd:
            kk = lambda n: K * (1 + boost * math.exp(-n / 15))
            R[t1] += kk(N[t1]) * er; R[t2] -= kk(N[t2]) * er
            N[t1] += 1; N[t2] += 1; LAST[t1] = LAST[t2] = d
            for t in (t1, t2):
                if N[t] > N.get(ix.get(pel(t)), -1): ix[pel(t)] = t
        i = k2
D = pd.DataFrame(rows).sort_values('fecha').reset_index(drop=True)
P('Partidos con Elo de ambos equipos:', len(D), D.juego.value_counts().to_dict())
D.to_pickle(OUT + '.pkl')

def apuestas(d, precio, thr, maxd=0.25, minn=5, maxdias=120, margen=0.0, mezcla=True):
    pm = d[f'p_{precio}']
    ok = pm.between(0.03, 0.97) & (d.na >= minn) & (d.nb >= minn) & (d.dias <= maxdias)
    pe = d.pe
    dif1 = pe - pm; dif2 = (1 - pe) - (1 - pm)  # = -dif1
    lado1 = dif1 >= 0
    dif = dif1.abs()
    sel = ok & (dif >= thr) & (dif <= maxd)
    p_lado = np.where(lado1, pm, 1 - pm)
    gana = np.where(lado1, d.y == 1, d.y == 0)
    cuota = (1 / p_lado) * (1 - margen)
    pj = (np.where(lado1, pe, 1 - pe) + p_lado) / 2
    if mezcla:
        sel = sel & (cuota >= 1.02 / pj)
    r = np.where(gana, cuota - 1, -1.0)
    return d[sel].assign(r=r[sel], cuota=cuota[sel])

def resumen(b, nombre):
    if len(b) == 0: P(f'  {nombre}: sin apuestas'); return {}
    roi = b.r.mean(); se = b.r.std(ddof=1) / math.sqrt(len(b)) if len(b) > 1 else float('nan')
    dias = b.groupby('fecha').r.sum(); verdes = (dias > 0).mean()
    meses = b.assign(m=b.fecha.str[:7]).groupby('m').r.sum()
    P(f'  {nombre}: n={len(b)} acierto={(b.r>0).mean():.1%} ROI={roi:+.1%} (SE {se:.1%}, z={roi/se:+.2f}) cuota media={b.cuota.mean():.2f} '
      f'días verdes={verdes:.0%} meses verdes={(meses>0).sum()}/{len(meses)}')
    return dict(n=len(b), roi=round(roi, 4), se=round(se, 4), acierto=round((b.r > 0).mean(), 4), dias_verdes=round(verdes, 3),
                meses_verdes=f'{(meses>0).sum()}/{len(meses)}')

corte = D.fecha.iloc[len(D) // 2]
A, B = D[D.fecha < corte], D[D.fecha >= corte]
P(f'\nMitad 1 (elegir): {A.fecha.min()}..{A.fecha.max()} n={len(A)} | Mitad 2 (ciega): {B.fecha.min()}..{B.fecha.max()} n={len(B)}')

P('\n=== Regla ACTUAL (sin tocar): dif ≥ 0,05, precio 1 h antes, margen Bet365 ~5 % ===')
res = {}
for nm, d in (('mitad 1', A), ('mitad 2 ciega', B), ('todo', D)):
    res[f'actual_{nm}'] = resumen(apuestas(d, 'p1', 0.05, margen=0.05), nm)
P('  (a precio justo de Polymarket, sin margen):'); resumen(apuestas(D, 'p1', 0.05), 'todo')
P('\nPor juego (todo, margen 5 %):')
for j in GAMES:
    resumen(apuestas(D[D.juego == j], 'p1', 0.05, margen=0.05), j)
P('\nPor al mejor de (todo, margen 5 %):')
for bo in (1, 3, 5):
    resumen(apuestas(D[D.bo == bo], 'p1', 0.05, margen=0.05), f'Bo{bo}')

P('\n=== Búsqueda de ajustes SOLO en la mitad 1 ===')
grid = []
for precio, thr, maxd, juegos, bos in itertools.product(['apertura', 'p6', 'p1'], [0.03, 0.05, 0.08, 0.12], [0.15, 0.25],
                                                       ['todos', 'sin_val', 'cs2'], ['todos', 'bo3+']):
    def filt(d):
        if juegos == 'sin_val': d = d[d.juego != 'val']
        if juegos == 'cs2': d = d[d.juego == 'cs2']
        if bos == 'bo3+': d = d[d.bo.fillna(3) >= 3]
        return d
    b = apuestas(filt(A), precio, thr, maxd, margen=0.05)
    if len(b) < 60: continue
    se = b.r.std(ddof=1) / math.sqrt(len(b))
    grid.append(dict(precio=precio, thr=thr, maxd=maxd, juegos=juegos, bos=bos, n=len(b), roi=b.r.mean(), z=b.r.mean() / se, filt=filt))
grid.sort(key=lambda g: -g['z'])
for g in grid[:8]:
    P(f"  {g['precio']:8s} thr={g['thr']:.2f} maxd={g['maxd']:.2f} {g['juegos']:7s} {g['bos']:5s} n={g['n']} ROI={g['roi']:+.1%} z={g['z']:+.2f}")
best = grid[0]
P(f"\nElegida en mitad 1: {best['precio']} thr={best['thr']} maxd={best['maxd']} {best['juegos']} {best['bos']}")
P('=== PRUEBA CIEGA de la elegida en la mitad 2 ===')
res['elegida'] = {k: best[k] for k in ('precio', 'thr', 'maxd', 'juegos', 'bos')}
res['elegida_ciega'] = resumen(apuestas(best['filt'](B), best['precio'], best['thr'], best['maxd'], margen=0.05), 'mitad 2 ciega (margen 5 %)')
resumen(apuestas(best['filt'](B), best['precio'], best['thr'], best['maxd'], margen=0.0), 'mitad 2 ciega (precio justo)')
# robustez: cómo de bien predice la mitad 1 a la mitad 2 en toda la rejilla
r1 = [g['roi'] for g in grid]; r2 = []
for g in grid:
    b = apuestas(g['filt'](B), g['precio'], g['thr'], g['maxd'], margen=0.05); r2.append(b.r.mean() if len(b) else np.nan)
ok = ~np.isnan(r2)
P(f"Correlación ROI mitad1→mitad2 en {ok.sum()} reglas: {np.corrcoef(np.array(r1)[ok], np.array(r2)[ok])[0,1]:+.2f}; "
  f"reglas con ROI>0 en mitad 2: {(np.array(r2)[ok] > 0).mean():.0%}")
res['corte'] = corte; res['n_partidos'] = len(D)
json.dump(dict(resultados=res, salida=L), open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
