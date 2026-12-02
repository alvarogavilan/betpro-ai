"""Descripcion esports odds30d (120 partidos): margenes, CLV, calibracion, ROI simple."""
import sys, numpy as np, pandas as pd
f = sys.argv[1] if len(sys.argv) > 1 else '/tmp/claude-0/hf/esports/odds30d.csv'
d = pd.read_csv(f)
print(d.groupby('esport').agg(n=('match_id', 'size'), desde=('starts_at_utc', 'min'), hasta=('starts_at_utc', 'max')))
print(d.market.value_counts(), d.best_of.value_counts())
d['or_open'] = (1/d.open_team1_decimal + 1/d.open_team2_decimal - 1)*100
d['or_close'] = (1/d.close_team1_decimal + 1/d.close_team2_decimal - 1)*100
print('Overround open/close:', d.or_open.describe().round(2).to_dict(), d.or_close.describe().round(2).to_dict())
print('CLV shift |dp|:', d.team1_clv_prob_shift.abs().describe().round(3).to_dict())
print(d.groupby('esport').team1_clv_prob_shift.agg(lambda x: x.abs().mean()).round(3))
# Brier open vs close
for c in ['open_team1_vigfree_prob', 'close_team1_vigfree_prob']:
    print(c, 'Brier', round(((d[c]-d.team1_won)**2).mean(), 4))
# Estrategias: (a) apostar a open al lado que luego se acorta (oraculo) ; (b) favorito open ; (c) favorito close; (d) seguir momentum no es posible pre-match
def roi(mask, price, won):
    p = (won[mask]*price[mask]-1)
    return len(p), p.mean()*100, p.std()/np.sqrt(len(p))*100
t1 = d.team1_won.values; t2 = 1-t1
o1, o2, c1, c2 = d.open_team1_decimal.values, d.open_team2_decimal.values, d.close_team1_decimal.values, d.close_team2_decimal.values
sh = d.team1_clv_prob_shift.values
won_short = np.where(sh > 0, t1, t2); price_open_short = np.where(sh > 0, o1, o2)
m = np.abs(sh) > 0.02
print('Oraculo CLV (lado que se acorta, precio open): n=%d ROI=%+.1f%% SE=%.1f' % roi(m, price_open_short, won_short))
favo = o1 < o2
print('Favorito a open: n=%d ROI=%+.1f%% SE=%.1f' % roi(np.ones(len(d), bool), np.where(favo, o1, o2), np.where(favo, t1, t2)))
favc = c1 < c2
print('Favorito a close: n=%d ROI=%+.1f%% SE=%.1f' % roi(np.ones(len(d), bool), np.where(favc, c1, c2), np.where(favc, t1, t2)))
print('Underdog a close: n=%d ROI=%+.1f%% SE=%.1f' % roi(np.ones(len(d), bool), np.where(favc, c2, c1), np.where(favc, t2, t1)))
# ¿el movimiento open->close tiene informacion? ganador del lado que se acorta
print('Lado que se acorta gana: %.3f (n=%d) vs prob close media de ese lado %.3f' % (won_short[m].mean(), m.sum(), np.where(sh > 0, d.close_team1_vigfree_prob, d.close_team2_vigfree_prob)[m].mean()))
print('Overround negativo (datos sospechosos):', (d.or_close < 0).sum(), 'de', len(d))
