"""Tabla de apuestas de Polymarket antes del saque (precio de compra real por lado y ventana) y evaluador común por fases."""
import re, numpy as np, pandas as pd
T1, T2 = pd.Timestamp('2026-09-15').timestamp(), pd.Timestamp('2026-11-01').timestamp()
FASES = 'ELC'


def cargar(d='.'):
    m = pd.read_pickle(f'{d}/mk.pkl').drop(columns='v'); p = pd.read_pickle(f'{d}/precios.pkl'); ev = pd.read_pickle(f'{d}/ev.pkl').drop_duplicates('ev')
    m['fin'] = m.groupby('ev').fin.transform('max')
    m = m[(m.fin - m.gi > 9000) & (m.gi > pd.Timestamp('2026-01-01').timestamp())]          # hora de inicio mal puesta → fuera
    x = p.merge(m, on='m').merge(ev, on='ev')
    x['base'] = x.t.str.replace(r' - (More Markets|Exact Score|Halftime Result|Total Corners|Player Props|First Team to Score|Second Half Result|Spreads & Totals|1st Half .*|2nd Half .*)$', '', regex=True)
    x['par'] = x.base + '|' + (x.gi // 86400).astype(str)                                       # partido (une los eventos hermanos)
    x = x[~x.base.str.contains(r'basket|Women\'s Basket', case=False, regex=True) & (x.serie != 'cwbb')]
    x['nulo'] = x.r0.between(.02, .98)
    x['gana'] = np.where(x.l == 0, x.r0, 1 - x.r0)
    x['coste'] = x.p + .01 + x.fee * x.p * (1 - x.p)
    x = x[(x.coste < .995) & (x.p > .003)]
    x['pl'] = x.gana / x.coste - 1
    x['f'] = np.where(x.gi < T1, 'E', np.where(x.gi < T2, 'L', 'C'))
    return x


def medir(x):
    """ROI con 1 unidad por partido repartida entre sus apuestas; z entre partidos."""
    r = {}
    for k, g in x.groupby('f'):
        y = g.groupby('par').pl.mean(); n = len(y)
        r['n' + k] = n; r['roi' + k] = y.mean(); r['z' + k] = y.mean() / (y.std() / n ** .5) if n > 5 and y.std() > 0 else 0.
    r['p'] = x.p.mean(); r['g'] = x.gana.mean()
    return r


def informe(filas, nombre, minn=60, ciego=True):
    o = pd.DataFrame(filas)
    for c in [a + b for a in ('n', 'roi', 'z') for b in FASES]:
        if c not in o: o[c] = np.nan
    o[['nE', 'nL', 'nC']] = o[['nE', 'nL', 'nC']].fillna(0)
    ev = o[(o.nE >= minn) & (o.nL >= minn)]
    pasa = ev[(ev.roiE > 0) & (ev.zE > 1) & (ev.roiL > 0) & (ev.zL > 1)]
    apr = pasa[(pasa.roiC > 0) & (pasa.zC > 1.645) & (pasa.nC >= minn)]
    print(f'== {nombre}: variantes {len(o)}, evaluables {len(ev)}, pasan {len(pasa)} (azar ~{len(ev)*.159**2:.1f}), aprueban {len(apr)} (azar ~{len(ev)*.159**2*.05:.2f})')
    o['pasa'] = o.index.isin(pasa.index); o['aprueba'] = o.index.isin(apr.index)
    return o
