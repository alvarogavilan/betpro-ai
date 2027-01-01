"""Comité vigilante de los partidos virtuales (esoccer). Une las fotos de antes del saque (vigia.py) con los resultados,
liquida cada regla en PAPEL y decide:
  · reglas fijas (hipótesis de los investigadores + controles) → cuentan solo los partidos desde que se empezó a registrar;
  · exploración: cada día busca reglas nuevas en una rejilla con TRAIN/CHOOSE/BLIND cronológico; las que pasan se
    REGISTRAN con fecha y desde ese día tienen que demostrarlo en partidos futuros (nunca cuenta lo ya visto).
  · APROBADA = en partidos posteriores a su registro: n ≥ 80, ROI > 0 y z > 1,65.
Uso: python3 comite_virtuales.py <dir_registro>  → <dir>/informe.md, <dir>/estado_comite.json, <dir>/reglas_auto.json, <dir>/mensaje.txt (si hay aviso)"""
import sys, os, json, math, time, itertools
from collections import defaultdict
D = sys.argv[1]
ahora = time.time()
jl = lambda f: [json.loads(l) for l in open(os.path.join(D, f))] if os.path.exists(os.path.join(D, f)) else []
EV, RES = jl('eventos.jsonl'), jl('resultados.jsonl')
# Hasta el 1/01/2027 el grabador guardaba el orden al revés cuando entraban varios resultados a la vez (filas sin «v»): se invierte aquí
_g = defaultdict(list)
for r in RES:
    if 'v' not in r: _g[(r['k'], r['fecha_ultimo'], r['visto'])].append(r)
for v in _g.values():
    for r in v: r['orden'] = len(v) - 1 - r['orden']
clave = lambda e: '|'.join([e['src']] + sorted([e['h'].lower(), e['a'].lower()]))

# ---------------------------------------------------------------- unir resultados
porpar = defaultdict(list)
for e in EV: porpar[clave(e)].append(e)
for v in porpar.values(): v.sort(key=lambda e: e['t'])
res_par = defaultdict(list)
for r in RES: res_par[r['k']].append(r)
for k, rs in res_par.items():
    evs = porpar.get(k, [])
    for r in rs:
        if r['orden'] == 0:
            cand = [e for e in evs if abs(e['t'] - r['fecha_ultimo']) <= 180 and 'ft_res' not in e]
        else:   # partido intermedio: el n-ésimo anterior sin resultado
            antes = [e for e in evs if e['t'] < r['fecha_ultimo'] - 60 and 'ft_res' not in e]
            cand = antes[-r['orden']:][:1] if len(antes) >= r['orden'] else []
        if cand: cand[0]['ft_res'], cand[0]['ht_res'] = r['ft'], r['ht']
L = sorted([e for e in EV if 'ft_res' in e], key=lambda e: e['t'])

def liquida(total, linea, cuota, lado):
    """Ganancia por 1 € (líneas .25/.75 se reparten en dos medias apuestas)."""
    if total is None or linea is None or not cuota: return None
    partes = [linea - 0.25, linea + 0.25] if abs(linea * 4 - round(linea * 4)) < 1e-9 and round(linea * 4) % 2 == 1 else [linea]
    g = 0
    for p in partes:
        d = (total - p) if lado == 'over' else (p - total)
        g += (cuota - 1 if d > 0 else (0 if d == 0 else -1)) / len(partes)
    return g
media = lambda x: sum(x) / len(x) if x else None
SEIS = {'r0ge', 'space', 'linox', 'lumix', 'kavviro', 'kivu17'}
def rasgos(e):
    ft, ht = (e.get('ft') or [None])[0], (e.get('ht') or [None])[0]
    f = [x for x in (e.get('f') or []) if x is not None and x >= 0]; hz = [x for x in (e.get('hz') or []) if x is not None and x >= 0]
    return dict(ft=ft, ht=ht, f=f, hz=hz, mf=media(f), mh=media(hz), m3=media(f[-3:]) if len(f) >= 3 else None, ult=f[-1] if f else None, mh3=media(hz[-3:]) if len(hz) >= 3 else None, ulth=hz[-1] if hz else None,
                jug={e['h'].lower(), e['a'].lower()})
# ---------------------------------------------------------------- reglas fijas: devuelven (mercado, lado) o None
def R(fn):
    def g(e):
        try: return fn(e, rasgos(e))
        except Exception: return None
    return g
FIJAS = {
    'CONTROL más goles (partido)': R(lambda e, r: ('ft', 'over') if r['ft'] else None),
    'CONTROL menos goles (partido)': R(lambda e, r: ('ft', 'under') if r['ft'] else None),
    'CONTROL más goles (1.ª parte)': R(lambda e, r: ('ht', 'over') if r['ht'] else None),
    'CONTROL menos goles (1.ª parte)': R(lambda e, r: ('ht', 'under') if r['ht'] else None),
    'Cara a cara alto → más (media ≥ línea+1,5)': R(lambda e, r: ('ft', 'over') if r['ft'] and len(r['f']) >= 6 and r['mf'] >= r['ft'][0] + 1.5 else None),
    'Cara a cara bajo → menos (media ≤ línea−1,5)': R(lambda e, r: ('ft', 'under') if r['ft'] and len(r['f']) >= 6 and r['mf'] <= r['ft'][0] - 1.5 else None),
    '1.ª parte: cara a cara bajo → menos (media ≤ línea−1)': R(lambda e, r: ('ht', 'under') if r['ht'] and len(r['hz']) >= 6 and r['mh'] <= r['ht'][0] - 1 else None),
    '1.ª parte menos de 2,5 con los seis jugadores': R(lambda e, r: ('ht', 'under') if r['ht'] and r['ht'][0] == 2.5 and r['jug'] & SEIS else None),
    'Inercia: último partido ≥ línea+3 → más': R(lambda e, r: ('ft', 'over') if r['ft'] and r['ult'] is not None and r['ult'] >= r['ft'][0] + 3 else None),
    'Rebote: último partido ≤ línea−3 → más': R(lambda e, r: ('ft', 'over') if r['ft'] and r['ult'] is not None and r['ult'] <= r['ft'][0] - 3 else None),
    'Inercia baja: último partido ≤ línea−3 → menos': R(lambda e, r: ('ft', 'under') if r['ft'] and r['ult'] is not None and r['ult'] <= r['ft'][0] - 3 else None),
    'Tendencia: media de los 3 últimos ≥ línea+1,5 → más': R(lambda e, r: ('ft', 'over') if r['ft'] and r['m3'] is not None and r['m3'] >= r['ft'][0] + 1.5 else None),
    'Tendencia: media de los 3 últimos ≤ línea−1,5 → menos': R(lambda e, r: ('ft', 'under') if r['ft'] and r['m3'] is not None and r['m3'] <= r['ft'][0] - 1.5 else None),
}
def apuesta(e, mercado, lado):
    l = (e.get(mercado) or [None])[0]
    if not l: return None
    cuota = l[1] if lado == 'over' else l[2]
    return liquida(e['ft_res'] if mercado == 'ft' else e.get('ht_res'), l[0], cuota, lado), cuota
def stats(g):
    if len(g) < 2: return dict(n=len(g), roi=None, z=None)
    m = sum(g) / len(g); sd = math.sqrt(sum((x - m) ** 2 for x in g) / (len(g) - 1)) or 1e-9
    return dict(n=len(g), roi=round(100 * m, 1), z=round(m / (sd / math.sqrt(len(g))), 2))
def evalua(fn, evs):
    g = []
    for e in evs:
        s = fn(e)
        if not s: continue
        a = apuesta(e, *s)
        if a and a[0] is not None: g.append(a[0])
    return g
# ---------------------------------------------------------------- exploración (rejilla) → registro de reglas nuevas
def rejilla():
    out = {}
    for src in [None, 'esportsbattle', 'valkyrie', 'valhalla']:
        for merc, lado in itertools.product(['ft', 'ht'], ['over', 'under']):
            for feat, umbrales in [('mf', [-2, -1.5, -1, 1, 1.5, 2]), ('m3', [-2, -1.5, 1.5, 2]), ('ult', [-3, -2, 2, 3]), ('cuota', [1.5, 1.7, 2.0, 2.2])]:
                for u in umbrales:
                    nombre = f"auto · {src or 'todas'} · {'partido' if merc == 'ft' else '1.ª parte'} · {'más' if lado == 'over' else 'menos'} · {feat} {'≥' if u > 0 else '≤'} {abs(u)}"
                    def fn(e, src=src, merc=merc, lado=lado, feat=feat, u=u):
                        if src and e['src'] != src: return None
                        r = rasgos(e); l = r[merc]
                        if not l: return None
                        if feat == 'cuota':
                            c = l[1] if lado == 'over' else l[2]; ok = c is not None and (c >= u)
                        else:
                            ht = merc == 'ht'
                            base = {'mf': r['mh'] if ht else r['mf'], 'm3': r['mh3'] if ht else r['m3'], 'ult': r['ulth'] if ht else r['ult']}[feat]
                            if base is None: return None
                            dif = base - l[0]; ok = dif >= u if u > 0 else dif <= u
                        return (merc, lado) if ok else None
                    out[nombre] = fn
    return out
GRID = rejilla()
fa = os.path.join(D, 'reglas_auto.json'); AUTO = json.load(open(fa)) if os.path.exists(fa) else {}
nuevas_auto = []
if len(L) >= 800:
    n = len(L); tr, ch, bl = L[:n // 2], L[n // 2:3 * n // 4], L[3 * n // 4:]
    for nom, fn in GRID.items():
        if nom in AUTO: continue
        a, b, c = stats(evalua(fn, tr)), stats(evalua(fn, ch)), stats(evalua(fn, bl))
        if a['n'] >= 30 and b['n'] >= 15 and (a['z'] or 0) > 1 and (b['z'] or 0) > 1 and c['n'] >= 15 and (c['roi'] or 0) > 0 and (c['z'] or 0) > 1:
            AUTO[nom] = dict(registro=ahora, hallazgo=dict(train=a, choose=b, blind=c)); nuevas_auto.append(nom)
json.dump(AUTO, open(fa, 'w'), ensure_ascii=False, indent=1)
# ---------------------------------------------------------------- veredictos (solo partidos futuros a cada registro)
inicio = min((e['foto'] for e in EV), default=ahora)
fe = os.path.join(D, 'estado_comite.json'); ANT = json.load(open(fe)) if os.path.exists(fe) else {}
filas, avisos = [], []
todas = [(n, f, inicio, 'fija') for n, f in FIJAS.items()] + [(n, GRID[n], v['registro'], 'aprendida') for n, v in AUTO.items() if n in GRID]
for nom, fn, reg, tipo in todas:
    s = stats(evalua(fn, [e for e in L if e['foto'] >= reg]))
    estado = 'APROBADA' if s['n'] >= 80 and (s['roi'] or 0) > 0 and (s['z'] or 0) > 1.65 else ('descartada' if s['n'] >= 300 and (s['roi'] or 0) < 0 else 'vigilando')
    if nom.startswith('CONTROL'): estado = 'control'
    filas.append(dict(regla=nom, tipo=tipo, desde=time.strftime('%d/%m', time.gmtime(reg)), **s, estado=estado))
    if estado == 'APROBADA' and (ANT.get(nom) or {}).get('estado') != 'APROBADA':
        avisos.append(f"✅ <b>Virtuales: regla APROBADA</b>\n{nom}\nEn partidos futuros: n {s['n']}, ROI {s['roi']} %, z {s['z']}")
json.dump({f['regla']: f for f in filas}, open(fe, 'w'), ensure_ascii=False, indent=1)
for nom in nuevas_auto:
    h = AUTO[nom]['hallazgo']; avisos.append(f"🔎 <b>Virtuales: regla nueva en vigilancia</b>\n{nom}\nHistórico: ciego ROI {h['blind']['roi']} % (n {h['blind']['n']}). Desde hoy tiene que demostrarlo en partidos futuros.")
# ---------------------------------------------------------------- informe
txt = [f"# Comité de virtuales · {time.strftime('%d/%m/%Y %H:%M UTC', time.gmtime(ahora))}",
       f"Fotos registradas: {len(EV)} · liquidadas: {len(L)} · desde {time.strftime('%d/%m/%Y', time.gmtime(inicio))}",
       "", "| Regla | Tipo | Desde | n | ROI % | z | Estado |", "|---|---|---|---|---|---|---|"]
for f in sorted(filas, key=lambda f: (f['estado'] != 'APROBADA', f['tipo'], -(f['z'] or -99))):
    txt.append(f"| {f['regla']} | {f['tipo']} | {f['desde']} | {f['n']} | {f['roi']} | {f['z']} | {f['estado']} |")
open(os.path.join(D, 'informe.md'), 'w').write('\n'.join(txt) + '\n')
semanal = time.gmtime(ahora).tm_wday == 0 and not os.environ.get('SIN_SEMANAL')
if semanal and filas:
    top = sorted([f for f in filas if f['estado'] != 'control' and f['n'] >= 20], key=lambda f: -(f['z'] or -99))[:3]
    avisos.append("📊 <b>Virtuales: resumen semanal</b>\n" + f"{len(L)} partidos liquidados en papel. Aprobadas: {sum(f['estado'] == 'APROBADA' for f in filas)}.\n"
                  + '\n'.join(f"· {f['regla']}: n {f['n']}, ROI {f['roi']} %, z {f['z']}" for f in top))
mp = os.path.join(D, 'mensaje.txt')
if avisos: open(mp, 'w').write('\n\n'.join(avisos))
elif os.path.exists(mp): os.remove(mp)
print('\n'.join(txt)); print('avisos:', len(avisos))
