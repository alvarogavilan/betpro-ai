import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import runpy, io, contextlib, numpy as np, pandas as pd
sys.argv = ['x', '../../ncaaf_hist', '../../cfb/betting/csv/cfb_line_odds.csv.gz']
with contextlib.redirect_stdout(io.StringIO()):
    ns = runpy.run_path('ncaaf_b365_pin.py')
D = ns['D']; D['v'] = D.dec * D.fair - 1
D.to_parquet('ncaaf_apuestas.parquet')
m = D[(D.mk == 'money_line') & (D.v >= 0)].copy()
m['b'] = pd.cut(m.dec, [1, 1.5, 2.2, 3.5, 6, 1000])
print(m.groupby('b').agg(n=('pnl', 'size'), roi=('pnl', 'mean'), v=('v', 'mean'), ganadas=('pnl', lambda s: (s > 0).mean())).to_string())
print(m.v.describe())
print(m.sort_values('pnl').tail(10)[['t', 'dec', 'fair', 'med', 'pnl', 'v']].to_string())
# calibración general ML: B365 todos
a = D[D.mk == 'money_line'].copy(); a['b'] = pd.cut(a.dec, [1, 1.5, 2.2, 3.5, 6, 11, 1000])
print(a.groupby('b').agg(n=('pnl', 'size'), roi=('pnl', 'mean')).to_string())
