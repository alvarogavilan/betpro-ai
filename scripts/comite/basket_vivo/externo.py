"""Predicción del trío (regla afinada) y memoria de la pista neutral por partido, sin reajustar. Uso: python3 -I externo.py <espn> <ncaab.pkl> <papel> <salida.pkl>"""
import sys, os, io, contextlib
a = os.path.dirname(os.path.abspath(__file__)); G = {'__name__': 'x', '__file__': os.path.join(a, '../ncaab_arbitros/afinado.py')}
exec(compile(open(G['__file__']).read(), 'af', 'exec'), G); A, B = G['A'], G['B']; import pandas as pd
tr = pd.concat([A, B])[['id', 'p']].rename(columns={'p': 'trio'}); tr['id'] = tr.id.astype(int)
sys.argv = ['x', sys.argv[2], *sys.argv[3:]]; M = {'__name__': 'x', '__file__': os.path.join(a, '../ncaab_memoria/memoria.py')}; exec(compile(open(M['__file__']).read(), 'me', 'exec'), M); D = M['D']; D['pista'] = M['memo'](M['s']('sede').where(D.neu), 730, 10)
D['id'] = D.id.astype(int); O = D[['id', 'pista']].merge(tr, on='id', how='outer').drop_duplicates('id'); pd.to_pickle(dict(t=O, bajo=float(G['u']), alto=float(G['up'])), sys.argv[3]); print('trío', O.trio.notna().sum(), 'cortes', G['u'], G['up'], 'pista', O.pista.notna().sum(), (O.pista <= -3.19).sum())
