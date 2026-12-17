"""Descarga TODAS las operaciones (data-api v2 /trades, taker_only=false: la fila del tomador y las de cada creador) de los
eventos del catálogo que aún no estén en «hechos», en orden aleatorio (si se acaba el tiempo, lo descargado sigue
repartido por todo el periodo). Cada lote de eventos se escribe solo cuando está completo.

Formato de salida (TSV comprimido, una fila por lado de cada operación), <dir>/ops_<AAAA-MM>.tsv.gz por mes de inicio
del evento:
  t  mercado  lado  op  precio  acciones  cartera  rol
  t        unix (s) de la operación
  mercado  id gamma del mercado (catálogo: liquidación, tipo, deporte, comisión)
  lado     0/1 (outcome_index: el resultado comprado o vendido)
  op       B compra / S venta
  precio   precio por acción (0-1) del lado operado
  acciones tamaño en acciones (USDC = precio · acciones)
  cartera  seudónimo (comun.hc); nunca la dirección
  rol      T tomador (la orden que cruza) / M creador (la orden que estaba en el libro)
El rol sale del orden de la API: en cada transacción la fila del tomador va primero y le siguen las de los creadores.

Uso: python3 operaciones.py <catalogo.jsonl.gz> <hechos.txt> <dir_salida> [muestra_N]   (env MINUTOS, HILOS)
"""
import sys, os, json, gzip, time, random, threading, collections, urllib.parse, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import D, http, hc, mes

CAT, HECHOS, DIR = sys.argv[1], sys.argv[2], sys.argv[3]
MUESTRA = int(sys.argv[4]) if len(sys.argv) > 4 else 0
T0 = time.time(); LIMITE = T0 + 60 * min(float(os.environ.get('MINUTOS', '140')), 160)   # tope duro: siempre queda tiempo para subir
HILOS = int(os.environ.get('HILOS', '12'))
os.makedirs(DIR, exist_ok=True); os.makedirs(os.path.join(DIR, 'tmp'), exist_ok=True)

hechos = set()
if os.path.exists(HECHOS):
    hechos = {int(x) for x in open(HECHOS).read().split() if x.strip().isdigit()}
evs = [json.loads(l) for l in gzip.open(CAT, 'rt')]
cid2 = {}
for e in evs:
    for m in e['m']: cid2[m['cid'].lower()] = m['id']
pend = [e for e in evs if e['ev'] not in hechos and sum(m['v'] for m in e['m']) > 0]
random.seed(int(os.environ.get('SEMILLA', '11'))); random.shuffle(pend)
pend.sort(key=lambda e: not e['partido'])           # partidos primero, futuros después (cada grupo en orden aleatorio)
if MUESTRA: pend = pend[:MUESTRA]
print(f'catálogo {len(evs)} eventos · hechos {len(hechos)} · pendientes {len(pend)} (partidos {sum(e["partido"] for e in pend)})', flush=True)

# lotes: hasta 20 eventos por consulta mientras el volumen del lote sea pequeño
lotes, cur, vol = [], [], 0
for e in pend:
    v = sum(m['v'] for m in e['m'])
    if v > 300_000:
        lotes.append([e]); continue
    if cur and (len(cur) >= 20 or vol + v > 300_000):
        lotes.append(cur); cur, vol = [], 0
    cur.append(e); vol += v
if cur: lotes.append(cur)

lock = threading.Lock()
salidas = {}
stats = collections.Counter()
nuevos_hechos = []
medida = []   # (mes, volumen, filas, páginas) para estimar el total


def escribir(mes_, ruta_tmp):
    with lock:
        f = salidas.get(mes_)
        if f is None:
            f = salidas[mes_] = open(os.path.join(DIR, f'ops_{mes_}.tsv.gz'), 'ab')
        with open(ruta_tmp, 'rb') as g:
            while True:
                b = g.read(1 << 20)
                if not b: break
                f.write(b)
    os.remove(ruta_tmp)


def bajar(lote):
    if time.time() > LIMITE: return 'tiempo'
    ids = ','.join(str(e['ev']) for e in lote)
    mes_de = {m['id']: mes(e['ini'] or e['fin']) for e in lote for m in e['m']}
    tmp = {}
    cursor, pags, filas, ultimo_tx, fuera = None, 0, 0, None, 0
    try:
        while True:
            if time.time() > LIMITE + 600: raise TimeoutError
            q = dict(event_id=ids, limit=1000, taker_only='false')
            if cursor: q['cursor'] = cursor
            js = http(f'{D}/v2/trades?' + urllib.parse.urlencode(q))
            if js is None: raise IOError('http')
            pags += 1
            for r in js.get('data') or []:
                tx = r.get('transaction_hash')
                rol = 'M' if tx == ultimo_tx else 'T'
                ultimo_tx = tx
                mid = cid2.get(str(r.get('condition_id')).lower())
                if mid is None or mid not in mes_de: fuera += 1; continue
                ms = mes_de[mid]
                f = tmp.get(ms)
                if f is None:
                    f = tmp[ms] = gzip.open(os.path.join(DIR, 'tmp', f'{lote[0]["ev"]}_{ms}.gz'), 'wt', compresslevel=6)
                f.write(f"{r['timestamp']}\t{mid}\t{r.get('outcome_index')}\t{'B' if r.get('side') == 'BUY' else 'S'}\t{r['price']}\t{r['size']}\t{hc(r.get('proxy_wallet'))}\t{rol}\n")
                filas += 1
            cursor = (js.get('pagination') or {}).get('next_cursor')
            if not cursor: break
    except Exception as ex:
        for ms, f in tmp.items():
            f.close(); os.remove(f.name)
        stats['lotes_fallidos'] += 1
        return 'fallo'
    for ms, f in tmp.items():
        f.close(); escribir(ms, f.name)
    with lock:
        stats['filas'] += filas; stats['paginas'] += pags; stats['fuera_catalogo'] += fuera; stats['eventos'] += len(lote)
        nuevos_hechos.extend(e['ev'] for e in lote)
        medida.append((mes(lote[0]['ini'] or lote[0]['fin']), sum(m['v'] for e in lote for m in e['m']), filas, pags, lote[0]['partido']))
    return 'ok'


ult = time.time()
with cf.ThreadPoolExecutor(HILOS) as ex:
    futs = [ex.submit(bajar, l) for l in lotes]
    for i, fu in enumerate(cf.as_completed(futs)):
        fu.result()
        if time.time() - ult > 300:
            ult = time.time()
            print(f'{(time.time()-T0)/60:5.1f} min · lotes {i+1}/{len(lotes)} · {dict(stats)}', flush=True)
for f in salidas.values(): f.close()
with open(HECHOS, 'a') as f:
    for x in nuevos_hechos: f.write(f'{x}\n')
_nh = set(nuevos_hechos)
json.dump(dict(stats, quedan=sum(1 for e in pend if e['ev'] not in _nh)), open(os.path.join(DIR, 'stats.json'), 'w'))
print(f'FIN {(time.time()-T0)/60:.1f} min · {dict(stats)} · eventos hechos ahora {len(hechos) + len(nuevos_hechos)} de {len(evs)}', flush=True)

# estimación del total (filas por $ de volumen, por mes y tipo)
if medida and MUESTRA:
    pm = collections.defaultdict(lambda: [0.0, 0])
    for m_, v, fi, pg, pa in medida: pm[(m_[:4], pa)][0] += v; pm[(m_[:4], pa)][1] += fi
    vol_tot = collections.defaultdict(float)
    for e in evs:
        if e['ev'] in hechos: continue
        vol_tot[(mes(e['ini'] or e['fin'])[:4], e['partido'])] += sum(m['v'] for m in e['m'])
    est = 0
    for k in sorted(vol_tot):
        v, fi = pm.get(k, [0, 0])
        r = fi / v if v else None
        e_ = (r or 0) * vol_tot[k]; est += e_
        print(f'  {k}: filas/$ {r if r is None else round(r, 4)} · volumen total {vol_tot[k]/1e6:.0f} M$ → filas estimadas {e_/1e6:.1f} M', flush=True)
    print(f'filas estimadas para todo el catálogo: {est/1e6:.0f} M · páginas ≈ {est/1000/1e6:.2f} M', flush=True)
_nh = set(nuevos_hechos)
quedan = sum(1 for e in pend if e['ev'] not in _nh)
print('eventos pendientes tras este run:', quedan, flush=True)
json.dump(dict(stats, quedan=quedan), open(os.path.join(DIR, 'stats.json'), 'w'))
