"""Paso 1 del análisis: de las operaciones (ops_*.tsv.gz, ordenadas por cartera y mercado con `sort`) a una fila por
POSICIÓN (cartera × mercado) con todo lo necesario para calcular su resultado con la liquidación oficial.

Entrada por stdin: filas de operaciones ya ordenadas por cartera (col 7) y mercado (col 2).
Salida (stdout, TSV): w mid cash fees stake h0 h1 n tn mn tfb0 pb0 bq0 tfb1 pb1 bq1 t0
  cash   −Σ compras + Σ ventas (USDC)            fees  comisión de tomador pagada (USDC, fórmula sports_fees_v2)
  h0,h1  acciones netas al final de cada lado    pnl = cash − fees + h0·res0 + h1·res1  (vale aunque haya split/merge)
  stake  capital arriesgado = Σ compras + acciones vendidas en corto (sin tenerlas: split) · (1 − precio medio de venta)
  n      filas · tn/mn USDC como tomador/creador · tfbX/pbX/bqX primera compra, precio medio y acciones compradas del lado X
  t0     primera operación
Uso: LC_ALL=C sort ... | python3 posiciones.py <catalogo.jsonl.gz> > pos.tsv
"""
import sys, os, json, gzip
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import comision

fee = {}
for l in gzip.open(sys.argv[1], 'rt'):
    e = json.loads(l)
    for m in e['m']:
        if m['fee']: fee[str(m['id'])] = m['fee']
out = sys.stdout
clave, A = None, None


def volcar(clave, A):
    w, mid = clave
    cash, fees, n, tn, mn, t0, bq, bn, sq, sn, tfb = A
    h = [bq[i] - sq[i] for i in (0, 1)]
    stake = bn[0] + bn[1]
    for i in (0, 1):
        if h[i] < 0 and sq[i] > 0: stake += -h[i] * (1 - sn[i] / sq[i])
    pb = [bn[i] / bq[i] if bq[i] else 0 for i in (0, 1)]
    out.write(f'{w}\t{mid}\t{cash:.4f}\t{fees:.4f}\t{stake:.4f}\t{h[0]:.4f}\t{h[1]:.4f}\t{n}\t{tn:.2f}\t{mn:.2f}\t'
              f'{tfb[0] or ""}\t{pb[0]:.4f}\t{bq[0]:.4f}\t{tfb[1] or ""}\t{pb[1]:.4f}\t{bq[1]:.4f}\t{t0}\n')


for l in sys.stdin:
    c = l.rstrip('\n').split('\t')
    if len(c) < 8: continue
    k = (c[6], c[1])
    if k != clave:
        if clave: volcar(clave, A)
        clave = k
        A = [0.0, 0.0, 0, 0.0, 0.0, 10 ** 12, [0.0, 0.0], [0.0, 0.0], [0.0, 0.0], [0.0, 0.0], [None, None]]
    t, o, p, s = int(c[0]), int(c[2]), float(c[4]), float(c[5])
    if o not in (0, 1): continue
    usd = p * s
    if c[3] == 'B':
        A[0] -= usd; A[6][o] += s; A[7][o] += usd
        if A[10][o] is None or t < A[10][o]: A[10][o] = t
    else:
        A[0] += usd; A[8][o] += s; A[9][o] += usd
    if c[7] == 'T':
        A[3] += usd; A[1] += s * comision(p, fee.get(c[1]))
    else:
        A[4] += usd
    A[2] += 1
    if t < A[5]: A[5] = t
if clave: volcar(clave, A)
