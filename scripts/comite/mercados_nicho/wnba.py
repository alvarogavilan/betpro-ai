"""WNBA: cansancio y viajes (back-to-back, descanso, km, husos, 3 en 4 días, giras) contra la línea de ESPN (hándicap y total).
Todas las variables se conocen antes del partido (calendario). Precio = cuota real de la línea de cierre (o apertura) del
proveedor de ESPN; si falta la cuota, −110. Uso: python3 -I wnba.py <datos_dir> > salida_wnba.txt
"""
import sys, os, json, gzip, math, collections
from datetime import datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import dec, km, cortes, evaluar, informe

DIR = sys.argv[1]
# sede del equipo local (por nombre; los traslados de franquicia van por nombre)
SEDES = {'Atlanta Dream': (33.65, -84.45), 'Chicago Sky': (41.87, -87.67), 'Connecticut Sun': (41.49, -72.09),
         'Dallas Wings': (32.73, -97.11), 'Tulsa Shock': (36.15, -95.99), 'Indiana Fever': (39.76, -86.16),
         'Las Vegas Aces': (36.10, -115.18), 'San Antonio Stars': (29.43, -98.44), 'San Antonio Silver Stars': (29.43, -98.44),
         'Los Angeles Sparks': (34.04, -118.27), 'Minnesota Lynx': (44.98, -93.28), 'New York Liberty': (40.68, -73.97),
         'Phoenix Mercury': (33.45, -112.07), 'Seattle Storm': (47.62, -122.35), 'Washington Mystics': (38.87, -76.99),
         'Golden State Valkyries': (37.77, -122.39), 'Toronto Tempo': (43.64, -79.38), 'Portland Fire': (45.53, -122.67)}


def huso(lon): return round(lon / 15)


def val(x):
    if isinstance(x, dict):
        for k in ('american', 'alternateDisplayValue', 'value', 'displayValue'):
            if x.get(k) not in (None, ''): return x[k]
    return x


def num(x):
    try: return float(str(val(x)).replace('+', '').replace('o', '').replace('u', '').replace('PK', '0'))
    except Exception: return None


def lineas(p):
    """→ dict con tot_c, ov_c, un_c, spr_c (hándicap del local), sh_c, sa_c (cuotas hándicap) y lo mismo _a (apertura)."""
    its = p.get('odds') or []
    its = sorted(its, key=lambda it: ((it.get('provider') or {}).get('priority') or 99))
    out = {}
    for it in its:
        for f, suf in (('close', '_c'), ('open', '_a'), ('current', '_c')):
            g = it.get(f) or {}
            t = num((g.get('total') or {})) if g.get('total') is not None else None
            if t and 'tot' + suf not in out:
                out['tot' + suf] = t
                out['ov' + suf] = dec(val(g.get('over'))) if g.get('over') is not None else None
                out['un' + suf] = dec(val(g.get('under'))) if g.get('under') is not None else None
            h = ((it.get('homeTeamOdds') or {}).get(f) or {})
            a = ((it.get('awayTeamOdds') or {}).get(f) or {})
            s = num(h.get('pointSpread')) if h.get('pointSpread') is not None else None
            if s is not None and 'spr' + suf not in out:
                out['spr' + suf] = s
                out['sh' + suf] = dec(val(h.get('spread'))) if h.get('spread') is not None else None
                out['sa' + suf] = dec(val(a.get('spread'))) if a.get('spread') is not None else None
        if 'tot_c' not in out and it.get('overUnder'):
            out['tot_c'] = float(it['overUnder']); out['ov_c'] = dec(it.get('overOdds')); out['un_c'] = dec(it.get('underOdds'))
        if 'spr_c' not in out and it.get('spread') is not None:
            out['spr_c'] = float(it['spread'])
            out['sh_c'] = dec((it.get('homeTeamOdds') or {}).get('spreadOdds')); out['sa_c'] = dec((it.get('awayTeamOdds') or {}).get('spreadOdds'))
    for pk in p.get('pick') or []:
        if 'tot_c' not in out and pk.get('tot'): out['tot_c'] = float(pk['tot']); out['ov_c'] = dec(pk.get('ovo')); out['un_c'] = dec(pk.get('uno'))
        if 'spr_c' not in out and pk.get('spr') is not None: out['spr_c'] = float(pk['spr'])
    return out


ps = [json.loads(l) for l in gzip.open(os.path.join(DIR, 'wnba_partidos.jsonl.gz'), 'rt')]
ps = [p for p in ps if p.get('estado') == 'STATUS_FINAL' and p['home'].get('pts') not in (None, '') and p['home'].get('nom') in SEDES
      and p['away'].get('nom') in SEDES and p.get('tipo') in (2, 3)]
for p in ps: p['t'] = datetime.fromisoformat(p['fecha'].replace('Z', '+00:00'))
ps.sort(key=lambda p: p['t'])
print(f'Partidos WNBA terminados: {len(ps)} ({ps[0]["t"].date()} → {ps[-1]["t"].date()})')

ult = {}            # equipo → (t, lugar, en_casa)
hist = collections.defaultdict(list)
fil = []
for p in ps:
    lugar = SEDES[p['home']['nom']]
    f = dict(t=p['t'], id=p['id'], ptsh=float(p['home']['pts']), ptsa=float(p['away']['pts']), temporada=p['t'].year)
    for lado in ('home', 'away'):
        e = p[lado]['nom']
        prev = ult.get(e)
        if prev and (p['t'] - prev[0]).days < 30:
            f[lado + '_desc'] = (p['t'].date() - prev[0].date()).days - 1
            f[lado + '_km'] = km(prev[1], lugar)
            f[lado + '_husos'] = huso(lugar[1]) - huso(prev[1][1])          # >0: viaja al este
        else:
            f[lado + '_desc'] = None; f[lado + '_km'] = None; f[lado + '_husos'] = None
        h = [x for x in hist[e] if (p['t'] - x[0]).days <= 4]
        f[lado + '_3en5'] = len(h) >= 2                                   # 3.er partido en 5 días (contando hoy)
        racha = 0
        for x in reversed(hist[e]):
            if x[2] == (lado == 'home'): racha += 1
            else: break
        f[lado + '_racha_misma'] = racha                                  # partidos seguidos en casa/fuera antes de hoy
        f[lado + '_gira_previa'] = 0
        if lado == 'home':
            g = 0
            for x in reversed(hist[e]):
                if not x[2]: g += 1
                else: break
            f['home_vuelve_gira'] = g
    hl = huso(lugar[1])
    f['hora_local'] = (p['t'].hour + hl * 1 + 24) % 24     # aproximado con huso solar (sin horario de verano: +1 en verano)
    f['hora_local'] = (f['hora_local'] + 1) % 24
    f.update(lineas(p))
    fil.append(f)
    for lado in ('home', 'away'):
        e = p[lado]['nom']; ult[e] = (p['t'], lugar, lado == 'home'); hist[e].append((p['t'], lugar, lado == 'home'))

con_tot = [f for f in fil if f.get('tot_c')]
con_spr = [f for f in fil if f.get('spr_c') is not None]
print(f'con total de cierre: {len(con_tot)} · con hándicap: {len(con_spr)} · con apertura total: {sum(1 for f in fil if f.get("tot_a"))}')
por_año = collections.Counter(f['temporada'] for f in con_tot)
print('total por temporada:', dict(sorted(por_año.items())))
c1, c2 = cortes([f['t'] for f in fil if f.get('tot_c') or f.get('spr_c') is not None])
print('cortes ENTRENO <', c1.date(), '≤ ELEGIR <', c2.date(), '≤ CIEGO')
# calibración básica
import numpy as np
dif = [f['ptsh'] + f['ptsa'] - f['tot_c'] for f in con_tot]
print(f'total real − línea: media {np.mean(dif):+.2f} · más gana {np.mean([d > 0 for d in dif if d != 0]):.3f}')

D110 = 1 + 100 / 110


def apuesta_total(f, lado, suf='_c'):
    t = f.get('tot' + suf)
    if not t: return None
    r = f['ptsh'] + f['ptsa'] - t
    if r == 0: return None
    c = f.get(('un' if lado == 'menos' else 'ov') + suf) or D110
    return (1.0 if (r < 0) == (lado == 'menos') else 0.0), c


def apuesta_spr(f, quien, suf='_c'):
    s = f.get('spr' + suf)
    if s is None: return None
    m = f['ptsh'] + s - f['ptsa']       # margen del local con su hándicap
    if m == 0: return None
    c = f.get(('sh' if quien == 'home' else 'sa') + suf) or D110
    return (1.0 if (m > 0) == (quien == 'home') else 0.0), c


def otro(l): return 'away' if l == 'home' else 'home'


# Familias (fijadas antes de mirar resultados). Cada condición devuelve el lado "cansado" o None.
def b2b(f, l): return f[l + '_desc'] == 0
def b2b_rival_fresco(f, l): return f[l + '_desc'] == 0 and (f[otro(l) + '_desc'] or 0) >= 1
def desc_ventaja(k): return lambda f, l: f[l + '_desc'] is not None and f[otro(l) + '_desc'] is not None and f[otro(l) + '_desc'] - f[l + '_desc'] >= k
def viaje(kmin, desc_max): return lambda f, l: (f[l + '_km'] or 0) >= kmin and f[l + '_desc'] is not None and f[l + '_desc'] <= desc_max
def este(h): return lambda f, l: (f[l + '_husos'] or 0) >= h and f[l + '_desc'] is not None and f[l + '_desc'] <= 1
def oeste(h): return lambda f, l: (f[l + '_husos'] or 0) <= -h and f[l + '_desc'] is not None and f[l + '_desc'] <= 1
def tres5(f, l): return f[l + '_3en5']
def gira(k): return lambda f, l: l == 'away' and f['away_racha_misma'] >= k
def este_temprano(f, l): return (f[l + '_husos'] or 0) >= 2 and f['hora_local'] < 16
def vuelve(k): return lambda f, l: l == 'home' and f.get('home_vuelve_gira', 0) >= k

FAM = {'back-to-back': b2b, 'b2b contra descansado': b2b_rival_fresco, 'descanso −2 días': desc_ventaja(2), 'descanso −3 días': desc_ventaja(3),
       'viaje ≥1500 km y ≤1 día': viaje(1500, 1), 'viaje ≥2500 km y ≤1 día': viaje(2500, 1), 'viaje ≥1500 km b2b': viaje(1500, 0),
       'al este ≥2 husos ≤1 día': este(2), 'al oeste ≥2 husos ≤1 día': oeste(2), '3 partidos en 5 días': tres5,
       'visitante 3.ª+ fuera seguida': gira(2), 'visitante 4.ª+ fuera seguida': gira(3), 'al este y temprano (<16 h)': este_temprano,
       'local que vuelve de gira ≥3': vuelve(3)}

filas = []
for era, filtro in (('todas', lambda f: True),):
    for nom, cond in FAM.items():
        for suf, precio in (('_c', 'cierre'), ('_a', 'apertura')):
            # 1) hándicap: contra el cansado
            ap = [(f['t'],) + r for f in fil if filtro(f) for l in ('home', 'away') if cond(f, l) and not cond(f, otro(l))
                  for r in [apuesta_spr(f, otro(l), suf)] if r]
            if ap: filas.append(dict(familia=nom, variante=f'hándicap contra el cansado ({precio})', **evaluar(*zip(*ap), c1, c2)))
            # 2) total menos / más si alguno está cansado
            for lado in ('menos', 'más'):
                ap = [(f['t'],) + r for f in fil if filtro(f) and (cond(f, 'home') or cond(f, 'away')) for r in [apuesta_total(f, lado, suf)] if r]
                if ap: filas.append(dict(familia=nom, variante=f'total {lado} ({precio})', **evaluar(*zip(*ap), c1, c2)))
d = informe(filas, 'WNBA cansancio y viajes contra la línea de ESPN')
if len(d):
    import pandas as pd
    d.to_csv(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'resultados_wnba.csv'), index=False)

# efecto físico bruto (sin línea): margen ajustado del cansado contra el hándicap
print('\nEfecto bruto contra la línea de cierre (puntos, + = el cansado rinde mejor que la línea):')
for nom, cond in FAM.items():
    xs = []
    for f in fil:
        if f.get('spr_c') is None: continue
        for l in ('home', 'away'):
            if cond(f, l) and not cond(f, otro(l)):
                m = f['ptsh'] + f['spr_c'] - f['ptsa']
                xs.append(m if l == 'home' else -m)
    if len(xs) > 20: print(f'  {nom:32s} n {len(xs):5d}  {np.mean(xs):+.2f} ± {np.std(xs) / math.sqrt(len(xs)):.2f}')

# ---------------------------------------------------------------- Polymarket (precio REAL de tomador, 2025-26)
from poly_precios import cargar
from datetime import timezone
M = cargar(DIR)
apodo = lambda nom: nom.split()[-1].lower()
por_dia = collections.defaultdict(list)
for f, p in zip(fil, ps): por_dia[p['t'].date()].append((f, p))
apu = collections.defaultdict(list)     # (familia, mercado) → [(t, gana, cuota)]
emp = 0
principal = {}
for mid, mk in M.items():      # solo la línea principal (más volumen antes del inicio) de cada evento y tipo
    k = (mk['ev'], mk['mt'])
    if k not in principal or mk['vol_pre'] > M[principal[k]]['vol_pre']: principal[k] = mid
for mid, mk in M.items():
    if principal.get((mk['ev'], mk['mt'])) != mid: continue
    if mk['fam'] != 'wnba' or mk['mt'] not in ('totals', 'spreads', 'moneyline') or not mk['gi']: continue
    t = datetime.fromtimestamp(mk['gi'], timezone.utc)
    lados = [str(x).lower() for x in mk['lados']]
    cand = [(f, p) for d in (t.date(),) for (f, p) in por_dia.get(d, [])
            if apodo(p['home']['nom']) in mk['t'].lower() and apodo(p['away']['nom']) in mk['t'].lower()]
    if not cand: continue
    f, p = cand[0]; emp += 1
    for nom, cond in FAM.items():
        for l in ('home', 'away'):
            if not cond(f, l) or cond(f, otro(l)): continue
            fresco = apodo(p[otro(l)]['nom'])
            if mk['mt'] == 'totals':
                o = lados.index('under') if 'under' in lados else None
                if o is not None and mk['cuota'][o] and mk['res'][o] in (0.0, 1.0): apu[(nom, 'total menos')].append((t, mk['res'][o], mk['cuota'][o]))
            else:
                o = next((i for i, x in enumerate(lados) if fresco in x), None)
                if o is not None and mk['cuota'][o] and mk['res'][o] in (0.0, 1.0): apu[(nom, ('hándicap' if mk['mt'] == 'spreads' else 'ganador') + ' del descansado')].append((t, mk['res'][o], mk['cuota'][o]))
print(f'\nPolymarket WNBA: mercados emparejados {emp}')
todas = [x[0] for v in apu.values() for x in v]
if todas:
    k1, k2 = cortes(todas)
    filas = [dict(familia=a, variante=b, **evaluar(*zip(*v), k1, k2, n_min=60)) for (a, b), v in apu.items() if len(v) >= 40]
    informe(filas, 'WNBA cansancio con el precio real de Polymarket 2025-26')
