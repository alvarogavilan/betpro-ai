"""Motor · F1: 1) efecto físico de la lluvia (Jolpica 2000-2026 + ERA5 en el circuito a la hora de la carrera);
2) Polymarket 2024-26 (operaciones reales): ganador/podio del favorito con lluvia PREVISTA (1 día antes), con ANTELACIÓN
(previsión y precio 3 días antes, CLV frente al precio de 2 h antes) y en DIRECTO (primera operación tras empezar a llover).
Uso: python3 motor_analisis.py <dir motor> <dir poly> <f1_full_dataset_1999_2026.jsonl>"""
import sys, os, json, gzip, glob, re, unicodedata, datetime as dt, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from metodo import roi, coste_poly, fmt
DM, DP = sys.argv[1:3]
C = json.load(open(os.path.join(DM, 'f1_carreras.json'))); TI = json.load(open(os.path.join(DM, 'f1_tiempo.json')))
# resultados 1999-2025: conjunto 3amthoughts (release biblioteca-datos, f1_tenismesa_tenis__3amthoughts…); 2026 de Jolpica
if len(sys.argv) > 3:
    H = collections.defaultdict(list)
    for l in open(sys.argv[3]):
        x = json.loads(l)
        if x['season'] <= 2025:
            H[(str(x['season']), str(x['round']))].append({'position': str(x['position'] or ''), 'grid': str(x['grid'] or 0),
                                                           'status': x['status'] or '', 'Driver': {'driverId': x['driver_id']}})
    for c in C:
        if not c['res'] and (c['season'], c['round']) in H:
            c['res'] = H[(c['season'], c['round'])]


def ts(s):
    return dt.datetime.fromisoformat(s.replace('Z', '+00:00')).replace(tzinfo=None)


def hora(c):
    return ts(c['date'] + 'T' + (c.get('time') or '13:00:00Z'))


def serie(h, var, t0, t1):
    if not h or 'hourly' not in h or var not in h['hourly']:
        return None
    out = [v for t, v in zip(h['hourly']['time'], h['hourly'][var]) if v is not None and t0 <= dt.datetime.fromisoformat(t) <= t1]
    return out or None


fis = []
for c in C:
    k = f"{c['season']}-{c['round']}"; T = hora(c); t = TI.get(k) or {}
    lluv = serie(t.get('era5'), 'precipitation', T - dt.timedelta(hours=1), T + dt.timedelta(hours=2))
    if lluv is None or not c['res']:
        continue
    res = c['res']
    gan = next((r for r in res if r['position'] == '1'), None)
    if not gan:
        continue
    dnf = sum(1 for r in res if not (r['status'] == 'Finished' or r['status'].startswith('+') or 'Lap' in r['status']))
    pole = next((r for r in res if r.get('grid') == '1'), None)
    podio_grid = [int(r['grid']) for r in res if r['position'] in ('1', '2', '3')]
    fis.append(dict(k=k, anio=int(c['season']), lluvia=sum(lluv), hmax=max(lluv), con_hora=bool(c.get('time')),
                    pole_gana=int(bool(pole) and pole['position'] == '1'), grid_gan=int(gan['grid']) or 20, dnf=dnf, n=len(res),
                    podio_fuera_top3=sum(1 for g in podio_grid if g > 3 or g == 0)))
print('1) EFECTO FÍSICO F1 (ERA5 −1 h…+2 h del inicio)', len(fis), 'carreras')
grp = lambda f: [x for x in fis if f(x)]
for nom, f in (('seca (<0,1 mm)', lambda x: x['lluvia'] < 0.1), ('algo (0,1-1 mm)', lambda x: 0.1 <= x['lluvia'] < 1),
               ('mojada (≥1 mm)', lambda x: x['lluvia'] >= 1), ('muy mojada (≥3 mm)', lambda x: x['lluvia'] >= 3)):
    g = grp(f)
    if g:
        m = lambda v: sum(x[v] for x in g) / len(g)
        print(f'  {nom:20s} n {len(g):3d} · gana el de la pole {m("pole_gana") * 100:4.0f} % · parrilla media del ganador {m("grid_gan"):4.1f} · '
              f'ganador desde ≥4.º {sum(1 for x in g if x["grid_gan"] >= 4) / len(g) * 100:4.0f} % · abandonos {m("dnf"):4.1f} · podio desde fuera del top 3 {m("podio_fuera_top3"):3.2f}')
for era in ((2000, 2013), (2014, 2026)):
    s = [x for x in fis if era[0] <= x['anio'] <= era[1]]
    a = [x for x in s if x['lluvia'] >= 1]; b = [x for x in s if x['lluvia'] < 0.1]
    if a and b:
        print(f'  {era}: pole gana mojada {sum(x["pole_gana"] for x in a) / len(a) * 100:.0f} % (n {len(a)}) vs seca {sum(x["pole_gana"] for x in b) / len(b) * 100:.0f} % (n {len(b)}); '
              f'abandonos {sum(x["dnf"] for x in a) / len(a):.1f} vs {sum(x["dnf"] for x in b) / len(b):.1f}')
print('  Carreras mojadas por año (≥1 mm):', dict(collections.Counter(x['anio'] for x in fis if x['lluvia'] >= 1)))

# ---------- 2) Polymarket
sel = json.load(gzip.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'poly_sel.json.gz'), 'rt'))
OPS = {}
for f in sorted(glob.glob(os.path.join(DP, 'poly_ops_*.jsonl.gz'))):
    for l in gzip.open(f, 'rt'):
        x = json.loads(l); OPS[x['cid']] = x['t']
EV = json.load(open(os.path.join(DP, 'poly_eventos.json')))
na = lambda s: unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
carr = [(hora(c), c) for c in C if int(c['season']) >= 2024]


def carrera_de(titulo, ini):
    t = na(titulo); m = re.match(r'(?:f1[: ]*)?(?:will .*? win the \d{4} )?(.*?)(?:grand prix|gp)', t)
    clave = (m.group(1) if m else t).replace('f1', '').strip()[:4]
    if not clave:
        return None
    cand = [(T, c) for T, c in carr if T >= dt.datetime.utcfromtimestamp(ini) - dt.timedelta(days=2)
            and (na(c['raceName']).startswith(clave) or na(c['Circuit']['Location']['country']).startswith(clave)
                 or na(c['Circuit']['Location']['locality']).startswith(clave))]
    return min(cand, key=lambda x: x[0]) if cand else None


def precio_si(tr, t, ventana=12):
    """Último precio de «Sí» antes de t (dentro de ventana horas): compra de Sí a p o venta de No a q → 1−q."""
    lo = (t - dt.datetime(1970, 1, 1)).total_seconds(); best = None
    for x in tr:
        if lo - ventana * 3600 <= x[0] <= lo and (best is None or x[0] > best[0]):
            best = x
    if not best:
        return None
    return best[1] if best[4] == 0 else 1 - best[1]


mercados = collections.defaultdict(list)
for x in sel:
    if x[0] != 'motor':
        continue
    tipo = x[6] or ('f1_race_winner' if re.search(r'grand prix winner|race winner', x[2], re.I) else
                    'f1_race_podium' if 'podium' in x[2].lower() else None)
    if tipo not in ('f1_race_winner', 'f1_race_podium') or re.search(r'sprint|nascar|motogp|indy', x[2], re.I):
        continue
    mercados[(x[1], tipo)].append(x)
filas = []
for (ev, tipo), ms in mercados.items():
    cr = carrera_de(ms[0][2], ms[0][3])
    if not cr:
        continue
    T, c = cr; k = f"{c['season']}-{c['round']}"; t = TI.get(k) or {}
    era = serie(t.get('era5'), 'precipitation', T - dt.timedelta(hours=1), T + dt.timedelta(hours=2))
    pr = {i: serie(t.get('prev'), f'precipitation_previous_day{i}', T - dt.timedelta(hours=1), T + dt.timedelta(hours=2)) for i in (1, 3)}
    precios = []
    for m in ms:
        tr = OPS.get(m[4]) or []
        p2 = precio_si(tr, T - dt.timedelta(hours=2)); p72 = precio_si(tr, T - dt.timedelta(hours=72), 24)
        gana = int(m[9][0] == 1.0) if m[8][0].lower() == 'yes' else None
        if gana is None:
            continue
        # directo: primer precio tras la primera hora de lluvia ≥0,3 mm durante la carrera (ERA5)
        pd_ = None
        h = (t.get('era5') or {}).get('hourly') or {}
        for tt, v in zip(h.get('time', []), h.get('precipitation', [])):
            tt = dt.datetime.fromisoformat(tt)
            if T <= tt <= T + dt.timedelta(hours=2) and (v or 0) >= 0.3:
                ini = (tt - dt.datetime(1970, 1, 1)).total_seconds()
                sig = sorted((x for x in tr if ini <= x[0] <= ini + 1800), key=lambda x: x[0])
                pd_ = (sig[0][1] if sig[0][4] == 0 else 1 - sig[0][1]) if sig else None
                break
        precios.append(dict(nombre=m[7] or m[5], p2=p2, p72=p72, pdir=pd_, gana=gana))
    precios = [p for p in precios if p['p2'] is not None]
    if len(precios) < 3:
        continue
    fav = max(precios, key=lambda p: p['p2'])
    filas.append(dict(k=k, T=T, tipo=tipo, era5=sum(era) if era else None, prev1=sum(pr[1]) if pr[1] else None,
                      prev3=sum(pr[3]) if pr[3] else None, fav=fav, todos=precios))
print('\n2) POLYMARKET F1 (operaciones reales):', collections.Counter(f['tipo'] for f in filas))
for tipo in ('f1_race_winner', 'f1_race_podium'):
    F = sorted([f for f in filas if f['tipo'] == tipo], key=lambda f: f['T'])
    if not F:
        continue
    print(f'\n {tipo}: {len(F)} carreras {F[0]["T"]:%Y-%m}…{F[-1]["T"]:%Y-%m}; favorito gana {sum(f["fav"]["gana"] for f in F)} '
          f'(precio medio {sum(f["fav"]["p2"] for f in F) / len(F):.2f})')
    print('  lluvia prevista 1 día antes ≥0,5 mm en −1…+2 h:', sum(1 for f in F if (f['prev1'] or 0) >= 0.5),
          '· ERA5 ≥1 mm:', sum(1 for f in F if (f['era5'] or 0) >= 1))
    for nom, cond, prec in (('prevista d−1 ≥0,5', lambda f: (f['prev1'] or 0) >= 0.5, 'p2'), ('prevista d−1 ≥2', lambda f: (f['prev1'] or 0) >= 2, 'p2'),
                            ('ANTELACIÓN d−3 ≥0,5 (precio −72 h)', lambda f: (f['prev3'] or 0) >= 0.5, 'p72'),
                            ('seca prevista d−1 <0,1', lambda f: f['prev1'] is not None and f['prev1'] < 0.1, 'p2'),
                            ('DIRECTO (tras empezar a llover)', lambda f: True, 'pdir')):
        sel_ = [f for f in F if cond(f) and f['fav'].get(prec) is not None]
        no_fav = [(coste_poly(1 - f['fav'][prec]), 1 - f['fav']['gana']) for f in sel_]
        field = [(coste_poly(p[prec]), p['gana']) for f in sel_ for p in f['todos'] if p is not f['fav'] and p.get(prec) is not None and 0.03 <= p[prec] <= 0.35]
        clv = [f['fav']['p2'] - f['fav']['p72'] for f in sel_ if f['fav'].get('p72') is not None]
        print(f'  {nom:36s} carreras {len(sel_):3d} · «No» al favorito {fmt(roi(no_fav))} · «Sí» a 0,03-0,35 {fmt(roi(field))}'
              + (f' · CLV fav (p−2h − p−72h) {sum(clv) / len(clv):+.3f}' if clv else ''))
