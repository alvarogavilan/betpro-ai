"""Última compra ejecutable antes del saque por mercado, lado y ventana, a partir de las operaciones reales de Polymarket.
Venta de un tomador del lado x a p = compra posible del lado 1−x a 1−p. Entrada: ops/*.gz (mercado, seg. hasta el saque, lado, B/S, precio,
acciones). Salida: precios.pkl con (m, lado, vent, d, p, usd, n)."""
import glob, sys, pandas as pd, numpy as np
R = []; tot = 0
for f in sorted(glob.glob(sys.argv[1] + '/*.gz')):
    try: x = pd.read_csv(f, sep='\t', header=None, names=['m', 'd', 'l', 'o', 'p', 'a'], dtype={'m': 'int64', 'd': 'int32', 'l': 'int8', 'o': 'category', 'p': 'float32', 'a': 'float32'})
    except pd.errors.EmptyDataError: continue
    x = x[x.d >= 0]; tot += len(x)
    v = (x.o == 'S').values
    x['l'] = np.where(v, 1 - x.l, x.l); x['p'] = np.where(v, 1 - x.p, x.p)
    x['v'] = np.where(x.d <= 7200, 1, 0).astype('int8'); x['usd'] = x.p * x.a
    x = x.sort_values('d', kind='stable'); g = x.groupby(['m', 'l', 'v'], sort=False)
    y = g.agg(d=('d', 'first'), p=('p', 'first'), usd=('usd', 'sum'), u1=('usd', 'first'), n=('p', 'size')).reset_index(); R.append(y)
y = pd.concat(R).sort_values('d', kind='stable')
y = y.groupby(['m', 'l', 'v'], sort=False).agg(d=('d', 'first'), p=('p', 'first'), usd=('usd', 'sum'), u1=('u1', 'first'), n=('n', 'sum')).reset_index()
y.to_pickle(sys.argv[2]); print(tot, len(y), y.m.nunique()); print(y.groupby(['v', 'l']).agg(n=('m', 'size'), usd=('usd', 'median'), ops=('n', 'median')))
