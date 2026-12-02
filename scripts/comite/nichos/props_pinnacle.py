"""Analisis de player props Pinnacle NBA/NHL (oct-2026, 8 dias).
Uso: python3 -I props_pinnacle.py <csv>
Salida: tablas por stdout + JSON resumen en el mismo directorio.
"""
import sys, json, numpy as np, pandas as pd
from pathlib import Path
OUT = Path(__file__).parent
f = sys.argv[1] if len(sys.argv) > 1 else '/tmp/claude-0/hf/pinnacle-player-props-results-nba-nhl/pinnacle_player_props_nba_nhl_2026_10.csv'
d = pd.read_csv(f)
for c in ['opened_at', 'closed_at', 'start_time_utc']:
    d[c] = pd.to_datetime(d[c])
d['h_open'] = (d.start_time_utc - d.opened_at).dt.total_seconds() / 3600
d['moved'] = (d.opened_at != d.closed_at)
d['y_over'] = (d.result == 'over').astype(int)
M365 = 0.075  # margen estimado Bet365 props

def b365(p):  # precio con margen proporcional
    return 1 / (p * (1 + M365))

rows = []
for side in ['over', 'under']:
    t = d.copy()
    t['side'] = side
    t['win'] = t.y_over if side == 'over' else 1 - t.y_over
    t['p_close'] = t.close_fair_over if side == 'over' else 1 - t.close_fair_over
    t['p_open'] = t.open_fair_over if side == 'over' else 1 - t.open_fair_over
    t['odd_close'] = t.close_over if side == 'over' else t.close_under
    t['odd_open'] = t.open_over if side == 'over' else t.open_under
    t['odd_b365'] = b365(t.p_close)
    rows.append(t)
B = pd.concat(rows, ignore_index=True)
B['pnl_close'] = B.win * B.odd_close - 1
B['pnl_open'] = B.win * B.odd_open - 1
B['pnl_b365'] = B.win * B.odd_b365 - 1
B['line_band'] = pd.cut(B.close_line, [0, 0.6, 1.6, 3.6, 10.6, 100], labels=['0.5', '1.5', '2.5-3.5', '4.5-10.5', '>10.5'])
B['p_band'] = pd.cut(B.p_close, [0, .25, .4, .5, .6, .75, 1])
dates = sorted(d.date_utc.unique()); half = dates[:len(dates)//2]
B['fase'] = np.where(B.date_utc.isin(half), 'elige', 'ciego')

def summ(g, col='pnl_close'):
    n = len(g); r = g[col].mean(); se = g[col].std(ddof=1) / np.sqrt(n) if n > 1 else np.nan
    return pd.Series({'n': n, 'win%': g.win.mean()*100, 'p_imp%': g.p_close.mean()*100,
                      'ROI%': r*100, 'SE%': se*100, 'z': r/se if se else np.nan})

res = {}
print('=== Calibracion close (fair prob vs real) por liga/stat/lado ===')
cal = B.groupby(['league', 'stat', 'side']).apply(lambda g: pd.Series({'n': len(g), 'p_fair': g.p_close.mean(), 'real': g.win.mean(), 'ROI_pin%': g.pnl_close.mean()*100, 'ROI_b365%': g.pnl_b365.mean()*100}), include_groups=False)
print(cal.round(3).to_string())

print('\n=== Sesgos al cierre: walk-forward (elige 4 dias / ciego 4 dias) ===')
keys = ['league', 'stat', 'side', 'line_band']
sel = B[B.fase == 'elige'].groupby(keys, observed=True).apply(summ, include_groups=False)
sel = sel[(sel.n >= 30)]
cand = sel[(sel.z > 1.5)].sort_values('z', ascending=False)
print('Candidatos (fase elige, n>=30, z>1.5, cuota Pinnacle):'); print(cand.round(2).to_string())
blind = []
for k in cand.index:
    g = B[(B.fase == 'ciego')]
    for kk, v in zip(keys, k):
        g = g[g[kk] == v]
    if len(g):
        s = summ(g); s2 = summ(g, 'pnl_b365')
        blind.append(dict(zip(keys, map(str, k)), n=int(s.n), ROI_pin=round(s['ROI%'], 1), z=round(s.z, 2), ROI_b365=round(s2['ROI%'], 1)))
print('Ciego:'); print(pd.DataFrame(blind).to_string())
res['cierre_candidatos_ciego'] = blind
# reglas globales simples
print('\n=== Reglas simples globales (todo el periodo) ===')
for name, m in {'todos unders': B.side == 'under', 'todos overs': B.side == 'over',
                'under linea 0.5': (B.side == 'under') & (B.close_line == 0.5),
                'over linea 0.5': (B.side == 'over') & (B.close_line == 0.5),
                'under fav (p>0.6)': (B.side == 'under') & (B.p_close > .6),
                'over longshot (p<0.3)': (B.side == 'over') & (B.p_close < .3)}.items():
    for fase in ['elige', 'ciego']:
        g = B[m & (B.fase == fase)]
        s = summ(g); s2 = summ(g, 'pnl_b365')
        print(f'{name:24s} {fase:6s} n={int(s.n):5d} win={s["win%"]:.1f} pimp={s["p_imp%"]:.1f} ROI_pin={s["ROI%"]:+.1f} z={s.z:+.2f} ROI_b365={s2["ROI%"]:+.1f}')

print('\n=== CLV: movimiento open->close ===')
m = d[d.moved & d.open_fair_over.notna()].copy()
m['dp'] = m.close_fair_over - m.open_fair_over
m['dline'] = m.close_line - m.open_line
print(f'props con movimiento registrado: {len(m)} de {len(d)}; linea cambia en {(m.dline!=0).sum()}')
print('|dp| medio %.4f, mediana %.4f, sd %.4f' % (m.dp.abs().mean(), m.dp.abs().median(), m.dp.std()))
print(m.groupby(['league', 'stat']).dp.agg(['count', 'mean', 'std']).round(4).to_string())
m['skew'] = pd.cut(m.open_fair_over, [0, .3, .45, .55, .7, 1])
print(m.groupby('skew', observed=True).dp.agg(['count', 'mean', 'std']).round(4).to_string())
m['hband'] = pd.cut(m.h_open, [0, 6, 10, 14, 30])
print(m.groupby('hband', observed=True).dp.agg(['count', 'mean', 'std']).round(4).to_string())
# Prediccion walk-forward del signo de dp con medias por (league,stat,skew)
m['fase'] = np.where(m.date_utc.isin(half), 'elige', 'ciego')
tr = m[m.fase == 'elige']; te = m[m.fase == 'ciego'].copy()
mu = tr.groupby(['league', 'stat', 'skew'], observed=True).dp.agg(['mean', 'count', 'std'])
mu['t'] = mu['mean'] / (mu['std'] / np.sqrt(mu['count']))
te = te.join(mu[['mean', 't']], on=['league', 'stat', 'skew'])
te = te[te.t.abs() > 2]
if len(te):
    te['pred_over'] = te['mean'] > 0
    te['hit'] = np.where(te.pred_over, te.dp > 0, te.dp < 0)
    te['nz'] = te.dp != 0
    # apostar a open en la direccion predicha, precio de apertura Pinnacle
    te['pnl'] = np.where(te.pred_over, te.y_over * te.open_over - 1, (1 - te.y_over) * te.open_under - 1)
    print(f'Prediccion signo dp en ciego (celdas |t|>2): n={len(te)}, aciertos de direccion (dp!=0)={te[te.nz].hit.mean():.3f}, ROI apuesta open={te.pnl.mean()*100:+.1f}% SE={te.pnl.std()/np.sqrt(len(te))*100:.1f}')
    res['clv_pred'] = dict(n=int(len(te)), hit=float(te[te.nz].hit.mean()), roi=float(te.pnl.mean()))
# ROI apostando a open vs close (sin seleccion): valor de apostar temprano
for side in ['over', 'under']:
    g = B[(B.side == side) & B.moved & B.odd_open.notna()]
    print(f'{side}: ROI a open={g.pnl_open.mean()*100:+.2f}%  ROI a close={g.pnl_close.mean()*100:+.2f}%  n={len(g)}')
# CLV oracle: si supieras el lado que se acorta (cota superior)
g = B[B.moved & B.odd_open.notna()].copy()
g = g[g.p_close > g.p_open + 0.02]
print(f'Cota superior (oraculo: lado que se acorta >2pp, precio open): n={len(g)} ROI={g.pnl_open.mean()*100:+.1f}% SE={g.pnl_open.std()/np.sqrt(len(g))*100:.1f}')
json.dump(res, open(OUT / 'props_resumen.json', 'w'), indent=1, default=str)
print('\n=== Top 8 celdas fase elige por ROI (n>=30), y su ciego ===')
top = B[B.fase == 'elige'].groupby(keys, observed=True).apply(summ, include_groups=False)
top = top[top.n >= 30].sort_values('ROI%', ascending=False).head(8)
for k, r in top.iterrows():
    g = B[B.fase == 'ciego']
    for kk, v in zip(keys, k): g = g[g[kk] == v]
    s = summ(g) if len(g) > 1 else None
    print(k, f"elige n={int(r.n)} ROI={r['ROI%']:+.1f} z={r.z:+.2f} | ciego n={len(g)} ROI={(s['ROI%'] if s is not None else float('nan')):+.1f}")
