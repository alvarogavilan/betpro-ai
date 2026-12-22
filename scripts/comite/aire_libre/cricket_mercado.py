"""Cricket · Polymarket 2025-26 con operaciones reales y lluvia PREVISTA en la sede (Open-Meteo previous-runs, 1 y 3 días antes).
Mercados: «Completed match?» (No), empate en Test («Will the match end in a draw?» Sí), «match to go till» (Sí) y ganador
(«No» al favorito). Momentos: −2 h (previsión d−1), ANTELACIÓN −72 h (previsión d−3, CLV frente a −2 h) y DIRECTO (primera
operación tras la primera hora con ≥0,5 mm durante el partido). ENTRENO 50 % / ELEGIR 25 % / CIEGO 25 % por fecha.
Uso: python3 cricket_mercado.py <dir cricket> <dir poly>"""
import sys, os, json, gzip, glob, re, unicodedata, datetime as dt, collections
import pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from metodo import roi, coste_poly, fmt, fases
DC, DP = sys.argv[1:3]
c = pd.read_csv(os.path.join(DC, 'cric.csv'))
prev = json.load(gzip.open(os.path.join(DC, 'cric_prev.json.gz'), 'rt'))
sel = [x for x in json.load(gzip.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'poly_sel.json.gz'), 'rt')) if x[0] == 'cric']
EV = json.load(open(os.path.join(DP, 'poly_eventos.json')))
OPS = {}
for f in sorted(glob.glob(os.path.join(DP, 'poly_ops_*.jsonl.gz'))):
    for l in gzip.open(f, 'rt'):
        x = json.loads(l)
        if x['t']:
            OPS[x['cid']] = x['t']
na = lambda s: re.sub(r'[^a-z ]', '', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).strip()
ALIAS = {'uae': 'united arab emirates', 'usa': 'united states of america', 'png': 'papua new guinea', 'rsa': 'south africa'}
norm = lambda s: ALIAS.get(na(s), na(s))
idx = collections.defaultdict(list)
for r in c[c.fecha >= '2024-06-01'].itertuples():
    idx[r.fecha].append(r)


def equipos(t):
    t = re.sub(r'^.*?:\s*', '', t); t = re.split(r'\s+-\s+', t)[0]; t = re.sub(r'\(.*?\)', '', t)
    p = re.split(r'\s+vs\.?\s+', t)
    return [norm(x) for x in p] if len(p) == 2 else None


def partido(ev, titulo):
    e = EV.get(str(ev)) or {}
    s = e.get('gst') or e.get('startTime') or e.get('eventDate')
    if not s:
        return None, None
    try:
        T = dt.datetime.fromisoformat(s.replace('Z', '+00:00').replace(' ', 'T')).replace(tzinfo=None)
    except Exception:
        return None, None
    eq = equipos(titulo)
    if not eq:
        return None, T
    for dd in (0, -1, 1):
        for r in idx.get((T.date() + dt.timedelta(days=dd)).isoformat(), []):
            a, b = norm(r.eq1), norm(r.eq2)
            if {a, b} == set(eq) or (eq[0] in (a, b) and eq[1] in (a, b)) or ({a.split()[0], b.split()[0]} == {eq[0].split()[0], eq[1].split()[0]}):
                return r, T
    return None, T


def lluvia(h, var, t0, t1):
    if not h or 'hourly' not in h or var not in h['hourly']:
        return None
    v = [x for t, x in zip(h['hourly']['time'], h['hourly'][var]) if x is not None and t0 <= dt.datetime.fromisoformat(t) <= t1]
    return sum(v) if v else None


def precio(tr, lado, t, ventana_h=12):
    lo = (t - dt.datetime(1970, 1, 1)).total_seconds(); b = None
    for x in tr:
        if lo - ventana_h * 3600 <= x[0] <= lo and (b is None or x[0] > b[0]):
            b = x
    if not b:
        return None
    return b[1] if b[4] == lado else 1 - b[1]


DUR = {'T20': 4, 'IT20': 4, 'ODI': 8, 'ODM': 8}
filas, sin = [], collections.Counter()
for m in sel:
    mt = m[6]; q = m[5]
    if mt == 'cricket_completed_match':
        tipo, lado = 'completo_NO', 1
    elif 'draw' in q.lower():
        tipo, lado = 'empate_SI', 0
    elif mt == 'cricket_match_to_go_till':
        tipo, lado = 'hasta_dia_SI', 0
    elif mt == 'moneyline' or mt is None:
        tipo, lado = 'ganador', None
    else:
        continue
    tr = OPS.get(m[4])
    if not tr:
        sin['sin operaciones'] += 1; continue
    r, T = partido(m[1], m[2])
    if r is None:
        sin['sin partido cricsheet'] += 1; continue
    h = prev.get(r.id)
    dur = DUR.get(r.tipo, 8) if r.tipo in DUR else 24 * r.ndias
    t1 = T + dt.timedelta(hours=dur)
    p1 = lluvia(h, 'precipitation_previous_day1', T, t1); p3 = lluvia(h, 'precipitation_previous_day3', T, t1)
    obs = lluvia(h, 'precipitation', T, t1)
    lados = m[8]
    if tipo == 'ganador':
        if len(lados) != 2 or lados[0].lower() in ('yes', 'no'):
            continue
        p0 = precio(tr, 0, T - dt.timedelta(hours=2))
        if p0 is None:
            continue
        lado = 1 if p0 >= 0.5 else 0   # «No» al favorito = comprar al no favorito
    gana = float(m[9][lado])   # cobro por acción: 1, 0 o 0,5 si el partido acaba sin resultado (Polymarket reparte 50/50)
    pdir = None
    hh = (h or {}).get('hourly') or {}
    for tt, v in zip(hh.get('time', []), hh.get('precipitation', [])):
        tt = dt.datetime.fromisoformat(tt)
        if T <= tt <= t1 and (v or 0) >= 0.5:
            ini = (tt - dt.datetime(1970, 1, 1)).total_seconds()
            s = sorted((x for x in tr if ini <= x[0] <= ini + 3600), key=lambda x: x[0])
            if s:
                pdir = s[0][1] if s[0][4] == lado else 1 - s[0][1]
            break
    filas.append(dict(id=r.id, tipo=tipo, fecha=T, formato=r.tipo, p2=precio(tr, lado, T - dt.timedelta(hours=2)),
                      p72=precio(tr, lado, T - dt.timedelta(hours=72), 24), pdir=pdir, gana=gana, prev1=p1, prev3=p3, obs=obs,
                      res=r.resultado, metodo=r.metodo))
print('mercados de cricket con partido y operaciones:', collections.Counter(f['tipo'] for f in filas), dict(sin))
F = pd.DataFrame(filas)
ct = os.path.join(DC, 'cric_tiempo.csv')
if os.path.exists(ct):
    F = F.merge(pd.read_csv(ct, usecols=['id', 'lluvia_d1', 'lluvia_tot']), on='id', how='left')
    print('\nContraste a posteriori (lluvia OBSERVADA el día, NASA POWER; no es una regla apostable): precio −2 h frente a cobro real')
    for tipo in ('completo_NO', 'empate_SI', 'ganador'):
        g = F[(F.tipo == tipo) & F.p2.notna()]
        col = 'lluvia_tot' if tipo == 'empate_SI' else 'lluvia_d1'
        g = g.assign(b=pd.cut(g[col], [-1, 0.5, 2, 5, 10, 999], labels=['<0,5', '0,5-2', '2-5', '5-10', '≥10']))
        t = g.groupby('b', observed=True).agg(n=('gana', 'size'), precio=('p2', 'mean'), cobro=('gana', 'mean'))
        t['ROI_compra'] = [roi([(coste_poly(p), w) for p, w in zip(x.p2, x.gana)])[1] for _, x in g.groupby('b', observed=True)]
        print(f' {tipo} ({col}):'); print(t.round(3).to_string())
F.to_csv(os.path.join(DP, 'cric_mercado.csv'), index=False)
# calibración: ¿el precio de «No completo» sube con la lluvia prevista?
cm = F[F.tipo == 'completo_NO']
if len(cm):
    cm = cm.assign(b=pd.cut(cm.prev1.fillna(-1), [-2, -0.5, 0.5, 2, 5, 999], labels=['sin prev', '<0,5', '0,5-2', '2-5', '≥5']))
    print('\nCalibración «Completed match? No» (precio −2 h frente a frecuencia real):')
    print(cm.groupby('b', observed=True).agg(n=('gana', 'size'), precio=('p2', 'mean'), real=('gana', 'mean')).round(3).to_string())
c1, c2 = fases(list(F.fecha))
print(f'\nCortes por fecha: ENTRENO < {c1:%Y-%m-%d} ≤ ELEGIR < {c2:%Y-%m-%d} ≤ CIEGO')
VAR = []
for tipo in ('completo_NO', 'empate_SI', 'hasta_dia_SI', 'ganador'):
    for mom, pcol, fcol in (('−2 h, prev d−1', 'p2', 'prev1'), ('ANTELACIÓN −72 h, prev d−3', 'p72', 'prev3'), ('DIRECTO tras lluvia', 'pdir', 'obs')):
        for u in (0.5, 2, 5, 10):
            VAR.append((tipo, mom, pcol, fcol, u))
apr, pasan = [], 0
print('\nVariante | ENTRENO | ELEGIR | CIEGO')
for tipo, mom, pcol, fcol, u in VAR:
    g = F[(F.tipo == tipo) & F[pcol].notna() & (F[fcol].fillna(-1) >= u) & (F[pcol] >= 0.03) & (F[pcol] <= 0.97)]
    if mom.startswith('DIRECTO') and u > 2:
        continue
    ap = lambda s: [(coste_poly(p), w) for p, w in zip(s[pcol], s.gana)]
    e, el, ci = roi(ap(g[g.fecha < c1])), roi(ap(g[(g.fecha >= c1) & (g.fecha < c2)])), roi(ap(g[g.fecha >= c2]))
    ok = e[0] >= 10 and el[0] >= 5 and e[2] > 1 and el[2] > 1
    pasan += ok
    a = ok and ci[1] > 0 and ci[2] > 1.65
    if a:
        apr.append((tipo, mom, u, ci))
    clv = ''
    if pcol == 'p72':
        gg = g[g.p2.notna()]
        if len(gg):
            clv = f' · CLV medio {(gg.p2 - gg.p72).mean():+.3f}'
    print(f'{tipo:12s} {mom:27s} ≥{u:>4} mm | {fmt(e)} | {fmt(el)} | {fmt(ci)}{" ← pasa E+E" if ok else ""}{" ✅" if a else ""}{clv}')
print(f'\nVariantes {len(VAR)} · pasan ENTRENO+ELEGIR {pasan} · aprueban {len(apr)} · por azar ≈ {len(VAR) * 0.05 * 0.05 * 0.05 + pasan * 0.05:.2f}')
