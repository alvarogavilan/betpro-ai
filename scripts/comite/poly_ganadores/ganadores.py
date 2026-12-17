"""Paso 2: ganadores SIN trampas.

Entrada: catálogo + posiciones (pos_*.tsv.gz de posiciones.py). Todo por tiempo de inicio del evento:
  ENTRENO = primer 50 % del capital arriesgado (orden cronológico), ELEGIR = siguiente 25 %, CIEGO = último 25 %.

1) Resultado de cada posición con la liquidación oficial y la comisión del tomador: pnl = cash − fees + h·res.
2) Creadores de mercado (MM): carteras con ≥ 50 % de su volumen como creador en ENTRENO → aparte (su beneficio es el
   diferencial, no la predicción).
3) Variantes de selección (fijadas antes de mirar nada; cuentan como familias): con datos SOLO de ENTRENO.
4) Azar: cada posición se vuelve a jugar 20 veces con el resultado sorteado al precio de su propia entrada
   (P(gana su lado principal) = precio medio pagado): cuántas carteras pasarían cada filtro por pura suerte.
5) Persistencia: ROI de los elegidos en ELEGIR y CIEGO frente al conjunto de carteras comparables.
6) Escribe las señales (primera compra de cada lado) de los elegidos en ELEGIR/CIEGO para copiar.py.
Uso: python3 ganadores.py <catalogo.jsonl.gz> <dir_pos> <dir_salida>
"""
import sys, os, json, gzip, glob, math, random, collections
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import mes

CAT, DPOS, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
MKT = {}
for l in gzip.open(CAT, 'rt'):
    e = json.loads(l)
    for m in e['m']:
        if m['v'] <= 0: continue
        MKT[m['id']] = (e['ini'] or e['fin'], m['res'], e['dep'] if e['partido'] else 'futuros', m['mt'] or '-', e['partido'], m['gi'] or e['ini'], m['lados'])
FICH = sorted(glob.glob(os.path.join(DPOS, 'pos_*.tsv.gz')))
print('ficheros de posiciones:', len(FICH), '· mercados en catálogo:', len(MKT), flush=True)


def posiciones():
    for f in FICH:
        for l in gzip.open(f, 'rt'):
            c = l.rstrip('\n').split('\t')
            mid = int(c[1]); mk = MKT.get(mid)
            if not mk: continue
            cash, fees, stake, h0, h1 = map(float, c[2:7])
            if stake <= 0.5: continue          # posiciones de menos de 0,5 $ (ruido, polvo)
            res = mk[1]
            pnl = cash - fees + h0 * res[0] + h1 * res[1]
            yield c, mid, mk, pnl, stake


# ---------------------------------------------------------------- cortes temporales por capital
dia = collections.Counter()
for c, mid, mk, pnl, stake in posiciones(): dia[mk[0] // 86400] += stake
tot, acc, C1, C2 = sum(dia.values()), 0, None, None
for d in sorted(dia):
    acc += dia[d]
    if C1 is None and acc >= 0.5 * tot: C1 = (d + 1) * 86400
    if C2 is None and acc >= 0.75 * tot: C2 = (d + 1) * 86400
per = lambda t: 0 if t < C1 else (1 if t < C2 else 2)
NOM = ['ENTRENO', 'ELEGIR', 'CIEGO']
fmt = lambda t: __import__('datetime').datetime.fromtimestamp(t, __import__('datetime').timezone.utc).strftime('%Y-%m-%d')
print(f'capital total {tot/1e6:.0f} M$ · ENTRENO hasta {fmt(C1)} · ELEGIR hasta {fmt(C2)} · CIEGO hasta el final', flush=True)

# ---------------------------------------------------------------- estadísticas por cartera y periodo
# W[w][p] = [n, Σpnl, Σstake, Σpnl², Σpnl·stake, Σstake², tn, mn]
W = collections.defaultdict(lambda: [[0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0] for _ in range(3)])
glob_p = [[0, 0.0, 0.0] for _ in range(3)]
for c, mid, mk, pnl, stake in posiciones():
    p = per(mk[0]); a = W[c[0]][p]
    a[0] += 1; a[1] += pnl; a[2] += stake; a[3] += pnl * pnl; a[4] += pnl * stake; a[5] += stake * stake
    a[6] += float(c[8]); a[7] += float(c[9])
    g = glob_p[p]; g[0] += 1; g[1] += pnl; g[2] += stake
print('carteras:', len(W), flush=True)
for p in range(3): print(f'  {NOM[p]}: {glob_p[p][0]} posiciones · ROI global {100*glob_p[p][1]/glob_p[p][2]:+.2f} % (todas las carteras juntas: ≈ −comisiones)', flush=True)


def st(a):
    n, sp, ss, sp2, sps, ss2 = a[:6]
    if n == 0 or ss <= 0: return n, 0.0, 0.0
    roi = sp / ss
    var = max(sp2 - 2 * roi * sps + roi * roi * ss2, 1e-9)
    return n, roi, sp / math.sqrt(var)


def es_mm(w, ps=(0,)):
    tn = sum(W[w][p][6] for p in ps); mn = sum(W[w][p][7] for p in ps)
    return mn >= 0.5 * (tn + mn) if tn + mn > 0 else False


VARIANTES = {'V1 n≥30 ROI≥5% z≥2': (30, 0.05, 2.0), 'V2 n≥50 ROI≥3% z≥3': (50, 0.03, 3.0),
             'V3 n≥100 ROI≥2% z≥4': (100, 0.02, 4.0), 'V4 top100 pnl n≥30': None}


def elegir(ps, var):
    cand = []
    for w, A in W.items():
        a = [sum(A[p][i] for p in ps) for i in range(8)]
        n, roi, z = st(a)
        if n < 30 or es_mm(w, ps): continue
        cand.append((w, n, roi, z, a[1]))
    regla = VARIANTES[var]
    if regla is None:
        return {x[0] for x in sorted(cand, key=lambda x: -x[4])[:100]}
    nn, r, zz = regla
    return {x[0] for x in cand if x[1] >= nn and x[2] >= r and x[3] >= zz}


base = [w for w, A in W.items() if A[0][0] >= 30]
mm = {w for w in base if es_mm(w)}
print(f'\ncarteras con ≥30 posiciones en ENTRENO: {len(base)} · creadores de mercado (≥50 % creador): {len(mm)}', flush=True)


def pool(ws, p):
    n = sum(W[w][p][0] for w in ws); s = sum(W[w][p][1] for w in ws); k = sum(W[w][p][2] for w in ws)
    pos = sum(1 for w in ws if W[w][p][0] and W[w][p][1] > 0); act = sum(1 for w in ws if W[w][p][0])
    return n, (100 * s / k if k else float('nan')), pos, act, s


SEL = {v: elegir((0,), v) for v in VARIANTES}

# ---------------------------------------------------------------- azar: 20 repeticiones con resultados sorteados
cand = [w for w in base if w not in mm]
idx = {w: i for i, w in enumerate(cand)}
R = 20
rng = np.random.default_rng(7)
S = np.zeros((len(cand), R, 6))
for c, mid, mk, pnl, stake in posiciones():
    if per(mk[0]) != 0: continue
    i = idx.get(c[0])
    if i is None: continue
    cash, fees, h0, h1 = float(c[2]), float(c[3]), float(c[5]), float(c[6])
    pb0, bq0, pb1, bq1 = float(c[11]), float(c[12]), float(c[14]), float(c[15])
    if bq0 * pb0 >= bq1 * pb1 and bq0 > 0: q0 = pb0                 # lado principal 0 → P(gana 0) = su precio
    elif bq1 > 0: q0 = 1 - pb1
    else: q0 = 0.5 if not mk[1] else mk[1][0]
    gana0 = rng.random(R) < q0
    ps = cash - fees + np.where(gana0, h0, h1)
    S[i, :, 0] += 1; S[i, :, 1] += ps; S[i, :, 2] += stake; S[i, :, 3] += ps * ps; S[i, :, 4] += ps * stake; S[i, :, 5] += stake * stake
print('\nAZAR (mismas posiciones, resultado sorteado al precio de entrada; media de 20 repeticiones) vs REAL en ENTRENO:', flush=True)
roi_s = S[:, :, 1] / np.maximum(S[:, :, 2], 1e-9)
var_s = np.maximum(S[:, :, 3] - 2 * roi_s * S[:, :, 4] + roi_s ** 2 * S[:, :, 5], 1e-9)
z_s = S[:, :, 1] / np.sqrt(var_s)
for v, regla in VARIANTES.items():
    if regla is None: continue
    nn, r, zz = regla
    azar = ((S[:, :, 0] >= nn) & (roi_s >= r) & (z_s >= zz)).sum(0)
    print(f'  {v:24s} real {len(SEL[v]):6d} · por azar {azar.mean():8.1f} (p95 {np.percentile(azar, 95):.0f}) · de {len(cand)} carteras', flush=True)
for zz in (2, 3, 4, 5):
    real = sum(1 for w in cand if st(W[w][0])[2] >= zz)
    print(f'  z≥{zz}: real {real} · azar {(z_s >= zz).sum(0).mean():.1f}', flush=True)

# ---------------------------------------------------------------- persistencia
print('\nPERSISTENCIA (elegidos con ENTRENO → resultado en ELEGIR y CIEGO; ROI agrupado = Σpnl/Σstake):', flush=True)
ref = [w for w in cand]
for nombre, ws in [('referencia: todas las no-MM con ≥30 en ENTRENO', ref), ('creadores de mercado', list(mm))] + [(v, list(SEL[v])) for v in VARIANTES]:
    linea = f'  {nombre:46s} carteras {len(ws):6d}'
    for p in range(3):
        n, roi, pos, act, s = pool(ws, p)
        linea += f' | {NOM[p]} n {n:8d} ROI {roi:+6.2f} % gana {pos}/{act} pnl {s/1e3:+9.0f} k$'
    print(linea, flush=True)

# elegidos para el CIEGO: con ENTRENO+ELEGIR (información anterior al CIEGO)
SEL2 = {v: elegir((0, 1), v) for v in VARIANTES}
print('\nelegidos con ENTRENO+ELEGIR → CIEGO:', flush=True)
for v in VARIANTES:
    n, roi, pos, act, s = pool(list(SEL2[v]), 2)
    print(f'  {v:24s} carteras {len(SEL2[v]):5d} · CIEGO n {n} ROI {roi:+.2f} % gana {pos}/{act}', flush=True)
n, roi, pos, act, s = pool([w for w, A in W.items() if sum(A[p][0] for p in (0, 1)) >= 30 and not es_mm(w, (0, 1))], 2)
print(f'  referencia no-MM ≥30 (ENT+ELE) → CIEGO n {n} ROI {roi:+.2f} % gana {pos}/{act}', flush=True)

# persistentes = elegidos (V2 o V1) en ENTRENO con pnl > 0 en ELEGIR
pers = {w for v in VARIANTES if VARIANTES[v] for w in SEL[v] if W[w][1][0] >= 5 and W[w][1][1] > 0}
json.dump(dict(C1=C1, C2=C2, SEL={v: sorted(s) for v, s in SEL.items()}, SEL2={v: sorted(s) for v, s in SEL2.items()},
               MM=sorted(mm)[:20000], PERS=sorted(pers),
               W={w: W[w] for w in set().union(*SEL.values(), *SEL2.values(), pers)}),
          open(os.path.join(OUT, 'seleccion.json'), 'w'))

# ---------------------------------------------------------------- señales para copiar (primera compra de cada lado)
todos = set().union(*SEL.values(), *SEL2.values(), pers)
ns, nb, objetivo = 0, 0, set()
with gzip.open(os.path.join(OUT, 'senales.tsv.gz'), 'wt') as f:
    for c, mid, mk, pnl, stake in posiciones():
        if c[0] not in todos or per(mk[0]) == 0: continue
        for o, (tfb, pb, bq) in enumerate([(c[10], c[11], c[12]), (c[13], c[14], c[15])]):
            if tfb and float(bq) > 0:
                f.write(f'{c[0]}\t{mid}\t{o}\t{tfb}\t{pb}\t{float(bq)*float(pb):.2f}\t{per(mk[0])}\tS\n'); ns += 1; objetivo.add(mid)
    # muestra del resto (3 % de las posiciones no-MM de esos mismos mercados) para comparar el CLV
    for c, mid, mk, pnl, stake in posiciones():
        if mid not in objetivo or c[0] in todos or c[0] in mm or hash(c[0]) % 33: continue
        for o, (tfb, pb, bq) in enumerate([(c[10], c[11], c[12]), (c[13], c[14], c[15])]):
            if tfb and float(bq) > 0:
                f.write(f'{c[0]}\t{mid}\t{o}\t{tfb}\t{pb}\t{float(bq)*float(pb):.2f}\t{per(mk[0])}\tB\n'); nb += 1
open(os.path.join(OUT, 'mercados_objetivo.txt'), 'w').write('\n'.join(map(str, sorted(objetivo))) + '\n')
print('muestra de comparación:', nb, '· mercados objetivo:', len(objetivo), flush=True)
print('señales escritas:', ns, flush=True)

# ---------------------------------------------------------------- qué hacen (persistentes vs resto)
def perfil(ws, titulo):
    ws = set(ws)
    dep, tip, prc, cuando, lado_tot = collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter()
    pnl_dep = collections.defaultdict(lambda: [0.0, 0.0])
    tam = []
    for c, mid, mk, pnl, stake in posiciones():
        if c[0] not in ws: continue
        dep[mk[2]] += stake; tip[mk[3]] += stake
        pnl_dep[mk[2]][0] += pnl; pnl_dep[mk[2]][1] += stake
        bq0, bq1 = float(c[12]), float(c[15])
        o = 0 if bq0 * float(c[11]) >= bq1 * float(c[14]) else 1
        pb = float(c[11 + 3 * o]); tfb = c[10 + 3 * o]
        if pb > 0: prc[min(int(pb * 10), 9)] += stake
        if tfb and mk[5]:
            h = (mk[5] - int(tfb)) / 3600
            cuando['directo' if h < 0 else ('<1 h' if h < 1 else ('1-6 h' if h < 6 else ('6-24 h' if h < 24 else '>24 h')))] += stake
        if mk[3] in ('totals', 'first_half_totals') and len(mk[6]) == 2: lado_tot[f'{mk[2]}:{mk[6][o]}'] += 1
        tam.append(stake)
    T = sum(dep.values()) or 1
    print(f'\n--- {titulo}: carteras {len(ws)} · posiciones {len(tam)} · stake mediano {np.median(tam) if tam else 0:.0f} $ · medio {np.mean(tam) if tam else 0:.0f} $', flush=True)
    print('  deporte (% stake, ROI):', ', '.join(f'{k} {100*v/T:.0f}% ({100*pnl_dep[k][0]/max(pnl_dep[k][1],1):+.1f}%)' for k, v in dep.most_common(12)), flush=True)
    print('  mercado:', ', '.join(f'{k} {100*v/T:.0f}%' for k, v in tip.most_common(10)), flush=True)
    print('  precio de entrada (lado principal):', ', '.join(f'{k/10:.1f}-{(k+1)/10:.1f} {100*prc[k]/T:.0f}%' for k in range(10)), flush=True)
    print('  cuándo entran:', ', '.join(f'{k} {100*v/T:.0f}%' for k, v in cuando.most_common()), flush=True)
    print('  totales (más/menos):', lado_tot.most_common(16), flush=True)


perfil(pers, 'PERSISTENTES (elegidos en ENTRENO y ganando en ELEGIR)')
perfil(mm, 'CREADORES DE MERCADO')
perfil(random.Random(3).sample(cand, min(5000, len(cand))), 'MUESTRA de 5.000 carteras no-MM con ≥30 posiciones')

# ---------------------------------------------------------------- la clasificación pública frente a nuestro análisis
LB = os.path.join(OUT, 'leaderboard.json')
if os.path.exists(LB):
    lb = json.load(open(LB))
    for orden, filas in lb.items():
        for tope in (100, 1000):
            ws = [x[0] for x in filas[:tope] if x[0] in W]
            linea = f'  clasificación {orden} top {tope}: en nuestros datos {len(ws)} · MM {sum(1 for w in ws if es_mm(w, (0, 1, 2)))}'
            for p in range(3):
                n, roi, pos, act, s = pool(ws, p)
                linea += f' | {NOM[p]} ROI {roi:+.2f} % gana {pos}/{act}'
            print(linea, flush=True)
        sel_todos = set().union(*SEL.values())
        print(f'  de los elegidos (cualquier variante, {len(sel_todos)}) están en el top {len(filas)} por {orden}: {len(sel_todos & {x[0] for x in filas})}', flush=True)
