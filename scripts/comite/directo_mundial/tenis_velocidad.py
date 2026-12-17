"""Directo mundial · idea 3: «velocidad» real de cada torneo (calculada SOLO con ediciones anteriores) -> total de juegos.
Índices por torneo (circuito + sede de tennis-data.co.uk) y año Y, con las ediciones Y-3..Y-1:
 - G: residuo medio de juegos totales del partido frente a lo esperado por las cuotas (prob. del favorito) y la superficie;
 - T: residuo medio de tie-breaks por set (misma corrección);
 - A (si hay Sackmann del torneo): aces por punto de saque menos la media de la superficie y el año.
Lo «esperado» se ajusta solo con partidos anteriores a 2024. Sin las rondas de la edición actual (más simple y sin fugas).
Precio: Polymarket «tennis_match_totals» (O/U de juegos). Línea principal = la de precio previo más cercano a 0,5 (mediana
de -60 a 0 min); compra = ÚLTIMA compra real del lado elegido entre -60 y 0 min, precio 0,20-0,80; coste p + 0,01 + 0,05·p(1−p).
Polymarket no tiene mercado de «habrá tie-break» en tenis: el índice T se usa solo como señal para el total de juegos.
Variantes: índice (G, T, A) × (≥ p80 → más, ≥ p90 → más, ≤ p20 → menos, ≤ p10 → menos) = 12; percentiles fijados con ENTRENO.
Protocolo: ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha; pasa si z>1 en ENTRENO y ELEGIR (n≥30); aprueba CIEGO ROI>0, z>1,65.
Uso: python3 -I tenis_velocidad.py <tenis_ops.jsonl.gz> <dir sk (tennis-data td_*.xlsx y Sackmann *_matches_*.csv)> <salida.txt>"""
import sys, os, re, glob, json, gzip, math, time, unicodedata, statistics as st
from collections import Counter, defaultdict
import numpy as np, pandas as pd
IN, SK, OUT = sys.argv[1:4]
LOG = []


def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)


def nrm(x):
    return re.sub(r'[^a-z ]+', ' ', unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower()).strip()


# ------------------------------------------------------------------ tennis-data
fil = []
for f in sorted(glob.glob(os.path.join(SK, 'td_*.xlsx'))):
    tour = 'wta' if re.search(r'td_\d{4}w_', f) else 'atp'
    try: d = pd.read_excel(f)
    except Exception as ex: P('no se lee', f, ex); continue
    d['tour'] = tour; fil.append(d)
TD = pd.concat(fil, ignore_index=True)
TD['Date'] = pd.to_datetime(TD['Date'], errors='coerce'); TD = TD.dropna(subset=['Date'])
TD = TD[TD['Comment'].astype(str).str.startswith('Compl')]
g = np.zeros(len(TD)); sets = np.zeros(len(TD)); tb = np.zeros(len(TD))
for i in range(1, 6):
    w = pd.to_numeric(TD.get(f'W{i}'), errors='coerce').fillna(-1).values; l = pd.to_numeric(TD.get(f'L{i}'), errors='coerce').fillna(-1).values
    ok = (w >= 0) & (l >= 0) & ((w + l) > 0)
    g += np.where(ok, w + l, 0); sets += ok; tb += ok & (((w == 7) & (l == 6)) | ((w == 6) & (l == 7)))
TD['juegos'] = g; TD['sets'] = sets; TD['tb'] = tb
q = None
for a, b in (('PSW', 'PSL'), ('B365W', 'B365L'), ('AvgW', 'AvgL')):
    if a in TD:
        x = 1 / pd.to_numeric(TD[a], errors='coerce'); y = 1 / pd.to_numeric(TD[b], errors='coerce'); pf = np.maximum(x, y) / (x + y)
        q = pf if q is None else q.fillna(pf)
TD['pf'] = q; TD['bo'] = pd.to_numeric(TD['Best of'], errors='coerce')
TD = TD.dropna(subset=['pf', 'bo']); TD = TD[(TD.sets >= 2) & (TD.pf > 0.5)]
TD['Y'] = TD.Date.dt.year; TD['sede'] = TD.Location.map(nrm); TD['clave'] = TD.tour + '|' + TD.sede
P(f'tennis-data: {len(TD)} partidos completos {TD.Date.min().date()}..{TD.Date.max().date()} · años {sorted(TD.Y.unique())}')
# esperado (solo < 2024) por circuito, mejor de, superficie: juegos ~ pf, pf², tie-breaks por set ~ pf
TD['e_j'] = np.nan; TD['e_t'] = np.nan
for (tour, bo, sup), idx in TD.groupby(['tour', 'bo', 'Surface']).groups.items():
    d = TD.loc[idx]; ent = d[d.Date < '2024-01-01']
    if len(ent) < 200: continue
    X = np.c_[np.ones(len(ent)), ent.pf, ent.pf ** 2]
    cj = np.linalg.lstsq(X, ent.juegos, rcond=None)[0]; ct = np.linalg.lstsq(X, ent.tb / ent.sets, rcond=None)[0]
    Xa = np.c_[np.ones(len(d)), d.pf, d.pf ** 2]
    TD.loc[idx, 'e_j'] = Xa @ cj; TD.loc[idx, 'e_t'] = Xa @ ct
TD['r_j'] = TD.juegos - TD.e_j; TD['r_t'] = TD.tb / TD.sets - TD.e_t
TD = TD.dropna(subset=['r_j'])
med = TD.groupby(['clave', 'Y']).agg(rj=('r_j', 'sum'), rt=('r_t', 'sum'), n=('r_j', 'size')).reset_index()
IDX = {}
for clave, d in med.groupby('clave'):
    d = d.set_index('Y')
    for Y in range(2015, 2028):
        prev = d.loc[[y for y in (Y - 3, Y - 2, Y - 1) if y in d.index]]
        if prev.n.sum() >= 15: IDX[(clave, Y)] = dict(G=prev.rj.sum() / prev.n.sum(), T=prev.rt.sum() / prev.n.sum())
# Sackmann: aces por punto de saque, por torneo (nombre) y año
SA = {}
for f in glob.glob(os.path.join(SK, '*_matches_*.csv')):
    tour = 'wta' if 'wta_' in os.path.basename(f) else 'atp'
    try: d = pd.read_csv(f, low_memory=False)
    except Exception: continue
    d = d.dropna(subset=['w_ace', 'l_ace', 'w_svpt', 'l_svpt'])
    if not len(d): continue
    d['Y'] = (pd.to_numeric(d.tourney_date, errors='coerce') // 10000).astype('Int64')
    for (tn, Y, sup), x in d.groupby(['tourney_name', 'Y', 'surface']):
        SA[(tour, nrm(tn), int(Y))] = (float((x.w_ace + x.l_ace).sum()), float((x.w_svpt + x.l_svpt).sum()), sup)
P(f'Sackmann: {len(SA)} torneo-año con aces')
media_sup = defaultdict(lambda: [0.0, 0.0])
for (tour, tn, Y), (a, s, sup) in SA.items(): media_sup[(tour, sup, Y)][0] += a; media_sup[(tour, sup, Y)][1] += s


def idx_aces(tour, sede, torneo, Y):
    vals = []
    for y in (Y - 3, Y - 2, Y - 1):
        for (t, tn, yy), (a, s, sup) in SA.items():
            if t == tour and yy == y and (sede in tn or (torneo and nrm(torneo) in tn)) and s > 500:
                m = media_sup[(t, sup, y)]; vals.append(a / s - m[0] / m[1])
    return st.mean(vals) if vals else None


cache_a = {}
# ------------------------------------------------------------------ Polymarket
TDr = TD[TD.Date >= '2024-06-01'][['tour', 'Date', 'Winner', 'Loser', 'sede', 'clave', 'Tournament', 'Y']].copy()
TDr['w'] = TDr.Winner.map(lambda s: nrm(re.sub(r'\s+[A-Z]\.(-?[A-Z]\.)*\s*$', '', str(s)))); TDr['l'] = TDr.Loser.map(lambda s: nrm(re.sub(r'\s+[A-Z]\.(-?[A-Z]\.)*\s*$', '', str(s))))
por_ap = defaultdict(list)
for r in TDr.itertuples():
    for s in (r.w, r.l):
        if s: por_ap[s.split()[-1]].append(r)


def casar(a, b, t):
    na, nb = nrm(a), nrm(b)
    if not na or not nb: return None
    fecha = pd.Timestamp(t, unit='s')
    for r in por_ap.get(na.split()[-1], []):
        if abs((r.Date - fecha).days) > 3: continue
        if (na.endswith(r.w) and nb.endswith(r.l)) or (na.endswith(r.l) and nb.endswith(r.w)): return r
    return None


coste = lambda p, s=0.01: p + s + 0.05 * p * (1 - p)
chk = Counter(); FILAS = []
for l in gzip.open(IN, 'rt'):
    e = json.loads(l); chk['partidos'] += 1
    ml = [m for m in e['mercados'] if m['tipo'] == 'moneyline']
    tots = [m for m in e['mercados'] if m['tipo'] == 'tennis_match_totals']
    if len(ml) != 1 or not tots: chk['sin totales'] += 1; continue
    jug = ml[0]['lados']
    if len(jug) != 2: continue
    r = casar(jug[0], jug[1], e['inicio'])
    if r is None: chk['sin tennis-data'] += 1; continue
    ix = IDX.get((r.clave, int(r.Y)))
    if ix is None: chk['torneo sin ediciones previas'] += 1; continue
    k = (r.tour, r.sede, r.Tournament, int(r.Y))
    if k not in cache_a: cache_a[k] = idx_aces(*k)
    # línea principal
    mejor = None
    for m in tots:
        if [str(x).lower() for x in m['lados']] != ['over', 'under']: continue
        try: fin = [float(x) for x in m['final']]
        except Exception: continue
        if max(fin) < 0.98: continue
        pre = [o[2] if o[1] == 0 else 1 - o[2] for o in m['ops'] if -60 <= o[0] <= 0]
        if len(pre) < 2: continue
        pm = st.median(pre)
        if mejor is None or abs(pm - 0.5) < abs(mejor[1] - 0.5): mejor = (m, pm, fin)
    if not mejor: chk['sin línea con precio previo'] += 1; continue
    m, pm, fin = mejor
    precios = {}
    for lado in (0, 1):
        c = [o for o in sorted(m['ops']) if -60 <= o[0] <= 0 and o[1] == lado and 0.2 <= o[2] <= 0.8]
        if c: precios[lado] = c[-1][2]
    chk['con línea, índice y precio'] += 1
    FILAS.append(dict(t=e['inicio'], G=ix['G'], T=ix['T'], A=cache_a[k], precios=precios, mas=fin[0] > 0.5, linea=m.get('linea'), tour=r.tour))
P('Control:', dict(chk))
FILAS.sort(key=lambda x: x['t']); n = len(FILAS)
if n < 50: P('muy pocos partidos'); open(OUT, 'w').write('\n'.join(LOG)); sys.exit()
c1, c2 = FILAS[n // 2]['t'], FILAS[3 * n // 4]['t']
P(f'Partidos {n} · ENTRENO < {time.strftime("%Y-%m-%d", time.gmtime(c1))} ≤ ELEGIR < {time.strftime("%Y-%m-%d", time.gmtime(c2))} ≤ CIEGO · «más» gana {100 * st.mean(x["mas"] for x in FILAS):.1f} %')
for k in ('G', 'T', 'A'):
    v = [(x[k], x['mas']) for x in FILAS if x[k] is not None]
    if len(v) > 30:
        hi = [m for i, m in v if i >= np.percentile([i for i, _ in v], 80)]; lo = [m for i, m in v if i <= np.percentile([i for i, _ in v], 20)]
        P(f'  índice {k}: n {len(v)} · «más» gana en el 20 % más alto {100 * st.mean(hi):.1f} % · en el 20 % más bajo {100 * st.mean(lo):.1f} %')


def stats(xs):
    n = len(xs)
    if n < 2: return dict(n=n, roi=0.0, z=0.0)
    m = sum(xs) / n; sd = math.sqrt(sum((x - m) ** 2 for x in xs) / (n - 1)) or 1
    return dict(n=n, roi=100 * m, z=m / (sd / math.sqrt(n)))


SEL, APR, zc, NV = [], [], 0, 0
for k in ('G', 'T', 'A'):
    ent = [x[k] for x in FILAS if x['t'] < c1 and x[k] is not None]
    if len(ent) < 30: P(f'  índice {k}: sin datos suficientes'); continue
    for pc, lado in ((80, 0), (90, 0), (20, 1), (10, 1)):
        NV += 1; u = np.percentile(ent, pc)
        tr = {'E': [], 'L': [], 'C': []}
        for x in FILAS:
            if x[k] is None or lado not in x['precios']: continue
            if (lado == 0 and x[k] < u) or (lado == 1 and x[k] > u): continue
            p = x['precios'][lado]; c = coste(p); gana = x['mas'] if lado == 0 else not x['mas']
            tr['E' if x['t'] < c1 else 'L' if x['t'] < c2 else 'C'].append((1 - c) / c if gana else -1.0)
        e, l_, c = stats(tr['E']), stats(tr['L']), stats(tr['C'])
        pasa = e['n'] >= 30 and l_['n'] >= 30 and e['z'] > 1 and l_['z'] > 1
        ap = pasa and c['n'] >= 30 and c['roi'] > 0 and c['z'] > 1.65
        zc += c['z'] > 1.65; SEL += [k] if pasa else []; APR += [f'{k} p{pc}'] if ap else []
        P(f'  {k} {"≥" if lado == 0 else "≤"}p{pc} → {"más" if lado == 0 else "menos"} | ENTRENO n {e["n"]:4d} ROI {e["roi"]:+6.1f} z {e["z"]:+5.2f} | ELEGIR n {l_["n"]:4d} ROI {l_["roi"]:+6.1f} z {l_["z"]:+5.2f}'
          f' | CIEGO n {c["n"]:4d} ROI {c["roi"]:+6.1f} z {c["z"]:+5.2f}' + ('  ← pasa' if pasa else '') + ('  ** APRUEBA' if ap else ''))
P(f'Variantes: {NV}. Pasan ENTRENO+ELEGIR: {len(SEL)} (azar ~{NV * 0.159 ** 2:.2f}). Aprueban: {len(APR)} (azar ~{NV * 0.159 ** 2 * 0.05:.3f}) {APR or "ninguna"}')
P(f'Todas en el ciego sin selección: {zc} con z>1,65 de {NV} (azar ~{0.05 * NV:.1f}).')
open(OUT, 'w').write('\n'.join(LOG) + '\n')
