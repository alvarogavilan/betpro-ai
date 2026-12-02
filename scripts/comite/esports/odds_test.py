"""Odds tests on the only free esports odds history found (Polymarket esports 30d, HF aidancoit9203,
vendor sample 2026-11-02..2026-12-02). Cleans in-play contamination, joins Elo ratings
(from ratings_elo.py, updated sequentially with this file's results), and tests:
fav/longshot by price bucket, favourite at open/close, Bo1 vs Bo3/Bo5, model-vs-price value,
open->close (CLV) prediction. Chronological split: 40% train / 30% select / 30% blind test.
Usage: python3 -I odds_test.py <poly dir> <ratings dir(out of ratings_elo.py)> <outdir>
"""
import sys, re, json, math
import numpy as np, pandas as pd

PD, RD, OUT = sys.argv[1:4]
L = []
def P(*a):
    s = ' '.join(str(x) for x in a); L.append(s); print(s, flush=True)

m = pd.read_csv(f'{PD}/polymarket_esports_markets_30d.csv')
t = pd.read_csv(f'{PD}/polymarket_esports_price_ticks_30d.csv')
h = m[(m.market == 'h2h') & (m.match_status == 'completed') & m.winner_side.isin(['team1', 'team2'])].copy()
for c in ['starts_at', 'first_seen_at', 'close_timestamp']:
    h[c] = pd.to_datetime(h[c], utc=True, format='mixed')
t = t[(t.market == 'h2h')].copy(); t['captured_at'] = pd.to_datetime(t.captured_at, utc=True, format='mixed')
t = t.sort_values('captured_at')
h['y'] = (h.winner_side == 'team1').astype(int)
h['match_id'] = h.game + ':' + h.match_id.astype(str); t['match_id'] = t.game + ':' + t.match_id.astype(str)
h = h.drop_duplicates('match_id', keep='last')
st = h.set_index('match_id').starts_at
t['st'] = t.match_id.map(st)
tp = t[(t.in_play == 'f') & (t.captured_at < t.st) & t.team1_implied_prob.between(0.01, 0.99)]
tick_close = tp.groupby('match_id').last()
tick_open = tp.groupby('match_id').first()

def fairp(o1, o2):
    a, b = 1 / o1, 1 / o2
    return a / (a + b)

rows = []
for _, r in h.iterrows():
    mid = r.match_id
    # pre-match close
    pc = np.nan; src = ''
    if pd.notna(r.close_timestamp) and r.close_timestamp <= r.starts_at and pd.notna(r.close_team1_odds) and r.close_team1_odds < 50 and r.close_team2_odds < 50:
        pc = fairp(r.close_team1_odds, r.close_team2_odds); src = 'file'
    elif mid in tick_close.index:
        x = tick_close.loc[mid]; pc = fairp(x.team1_odds, x.team2_odds); src = 'ticks'
    # open: drop 2.0/2.0 placeholders
    po = np.nan
    if pd.notna(r.open_team1_odds) and not (abs(r.open_team1_odds - 2) < 1e-9 and abs(r.open_team2_odds - 2) < 1e-9) and r.first_seen_at < r.starts_at:
        po = fairp(r.open_team1_odds, r.open_team2_odds)
    elif mid in tick_open.index:
        x = tick_open.loc[mid]
        if not (abs(x.team1_odds - 2) < 1e-9 and abs(x.team2_odds - 2) < 1e-9): po = fairp(x.team1_odds, x.team2_odds)
    s1, s2 = r.team1_score, r.team2_score
    mx = np.nanmax([s1, s2]) if pd.notna(s1) else np.nan
    bo = {1: 'Bo1', 2: 'Bo3', 3: 'Bo5'}.get(int(mx), 'other') if pd.notna(mx) else 'na'
    rows.append(dict(match_id=mid, game=r.game, event=r.event_name, start=r.starts_at, t1=r.team1_name, t2=r.team2_name,
                     po=po, pc=pc, src=src, y=r.y, bo=bo))
d = pd.DataFrame(rows).sort_values('start').reset_index(drop=True)
P('Partidos h2h completados:', len(h), '| con cierre pre-partido limpio:', d.pc.notna().sum(), d.src.value_counts().to_dict(),
  '| con apertura real (no 2.0/2.0):', d.po.notna().sum())
P('Bo detectado por marcador:', d.bo.value_counts().to_dict(), '| por juego:', d.game.value_counts().to_dict())
d = d[d.pc.notna() & d.pc.between(0.02, 0.98)].reset_index(drop=True)
br = np.mean((d.pc - d.y) ** 2); P(f'Brier cierre pre-partido limpio: {br:.4f} (n={len(d)}); vendor anunciaba 0.161 mezclando precios in-play')

# ---------- Elo join ----------
params = json.load(open(f'{RD}/elo_params.json'))
gmap = {'cs2': 'counterstrike', 'dota2': 'dota2', 'lol': 'league_of_legends', 'valorant': 'valorant'}
STOP = {'team', 'esports', 'esport', 'gaming', 'gg', 'club', 'e-sports', 'the', 'academy_'}
def norm(s):
    s = str(s).lower().replace('&', 'and')
    s = re.sub(r'[^a-z0-9 ]', ' ', s)
    w = [x for x in s.split() if x not in STOP]
    return ''.join(w)
RAT = {}
for g, gb in gmap.items():
    rr = pd.read_csv(f'{RD}/ratings_final_{gb}.csv')
    rr = rr.sort_values(['n'], ascending=False)
    dd = {}
    for _, x in rr.iterrows():
        k = norm(x.team)
        if k and k not in dd: dd[k] = [x.rating, x.n]
    RAT[g] = dd
pe, matched = [], []
for _, r in d.iterrows():
    g = r.game; pr = params[gmap[g]]; dd = RAT[g]
    k1, k2 = norm(r.t1), norm(r.t2)
    ok = k1 in dd and k2 in dd and dd[k1][1] >= 10 and dd[k2][1] >= 10
    if k1 not in dd: dd[k1] = [pr['init'], 0]
    if k2 not in dd: dd[k2] = [pr['init'], 0]
    R1, R2 = dd[k1][0], dd[k2][0]
    p = 1 / (1 + 10 ** (-(R1 - R2) / 400)); lg = math.log(p / (1 - p)); pcal = 1 / (1 + math.exp(-pr['calib_a'] * lg))
    pe.append(pcal if ok else np.nan); matched.append(ok)
    # sequential update with result (match is in the past for the next rows)
    e = r.y - p; K = pr['K']
    dd[k1][0] += K * (1 + pr['boost'] * math.exp(-dd[k1][1] / 15)) * e; dd[k2][0] -= K * (1 + pr['boost'] * math.exp(-dd[k2][1] / 15)) * e
    dd[k1][1] += 1; dd[k2][1] += 1
d['pe'] = pe
P('Elo emparejado (ambos equipos >=10 partidos historicos):', int(np.sum(matched)), 'de', len(d), d[d.pe.notna()].game.value_counts().to_dict())
de = d[d.pe.notna()]
P(f'  Brier Elo={np.mean((de.pe-de.y)**2):.4f}  Brier cierre={np.mean((de.pc-de.y)**2):.4f}  Brier apertura={np.mean((de.po-de.y)**2) if de.po.notna().any() else np.nan:.4f} (n={len(de)}, apertura n={de.po.notna().sum()})')
P(f'  corr(Elo, cierre)={np.corrcoef(de.pe, de.pc)[0,1]:.3f}')

# ---------- betting helpers ----------
MARGIN = 0.07  # assumed Bet365 esports 2-way overround (approx. 106-108%)
def settle(df, side_p_col, price_p_col, margin=0.0):
    """side: +1 back team1, -1 back team2 (col 'side'). price from fair prob in price_p_col with margin applied."""
    p_t1 = df[price_p_col].values; side = df.side.values
    p_side = np.where(side == 1, p_t1, 1 - p_t1)
    odds = 1 / (p_side * (1 + margin))
    win = np.where(side == 1, df.y.values == 1, df.y.values == 0)
    return np.where(win, odds - 1, -1.0)

def summ(name, df, prof):
    n = len(prof)
    if n == 0: P(f'{name:58s} n=0'); return
    roi = prof.mean(); se = prof.std(ddof=1) / math.sqrt(n) if n > 1 else np.nan
    days = df.start.dt.date; nd = days.nunique(); tot_days = 31
    wk = pd.Series(prof, index=df.start.dt.isocalendar().week.values).groupby(level=0).sum()
    P(f'{name:58s} n={n:4d} ROI={roi*100:+6.1f}% SE={se*100:5.1f} z={roi/se if se else 0:+.2f} | apuestas/dia={n/tot_days:.1f} dias_con_apuesta={nd/tot_days*100:.0f}% semanas_verdes={int((wk>0).sum())}/{len(wk)}')

P('\n=== 1) Favorito / underdog a precio justo (margen 0) y con margen tipo Bet365 7% ===')
for col, lab in [('po', 'apertura'), ('pc', 'cierre')]:
    x = d[d[col].notna()].copy()
    x['side'] = np.where(x[col] >= .5, 1, -1)
    summ(f'Favorito a {lab} (justo)', x, settle(x, 'side', col))
    summ(f'Favorito a {lab} (margen 7%)', x, settle(x, 'side', col, MARGIN))
    x['side'] = -x['side']
    summ(f'Underdog a {lab} (justo)', x, settle(x, 'side', col))

P('\n=== 2) Sesgo favorito-longshot: ROI justo por tramo de prob. de cierre (lado respaldado) ===')
x = pd.concat([d.assign(side=1, pside=d.pc), d.assign(side=-1, pside=1 - d.pc)])
x['bin'] = pd.cut(x.pside, [0, .2, .35, .5, .65, .8, 1.0])
for b, g in x.groupby('bin', observed=True):
    summ(f'  prob cierre {b}', g, settle(g, 'side', 'pc'))

P('\n=== 3) Por juego y formato (favorito a cierre, justo) ===')
x = d.copy(); x['side'] = np.where(x.pc >= .5, 1, -1)
for k, g in x.groupby('game'):
    summ(f'  fav cierre {k}', g, settle(g, 'side', 'pc'))
for k, g in x.groupby('bo'):
    summ(f'  fav cierre {k}', g, settle(g, 'side', 'pc'))
x = d[d.po.notna()].copy(); x['side'] = np.where(x.po >= .5, 1, -1)
for k, g in x.groupby('bo'):
    summ(f'  fav apertura {k}', g, settle(g, 'side', 'po'))
for k, g in x.groupby('game'):
    summ(f'  fav apertura {k}', g, settle(g, 'side', 'po'))

P('\n=== 4) Walk-forward Elo vs precio (40% train / 30% seleccion / 30% test ciego, cronologico) ===')
de = d[d.pe.notna()].reset_index(drop=True)
n = len(de); i1, i2 = int(n * .4), int(n * .7)
parts = {'train': de.iloc[:i1], 'sel': de.iloc[i1:i2], 'test': de.iloc[i2:]}
P('  fechas:', {k: (str(v.start.min().date()), str(v.start.max().date()), len(v)) for k, v in parts.items()})
def rule(df, pricecol, thr, maxp=1.0):
    e = df.pe - df[pricecol]
    s = np.where(e > thr, 1, np.where(-e > thr, -1, 0))
    out = df.assign(side=s); out = out[out.side != 0]
    pside = np.where(out.side == 1, out[pricecol], 1 - out[pricecol])
    return out[pside <= maxp]
grid = []
for pricecol in ['pc', 'po']:
    for thr in [0.03, 0.05, 0.08, 0.12]:
        for maxp in [1.0, 0.6]:
            row = dict(price=pricecol, thr=thr, maxp=maxp)
            for k in ['train', 'sel']:
                base = parts[k][parts[k][pricecol].notna()]
                b = rule(base, pricecol, thr, maxp); pr = settle(b, 'side', pricecol) if len(b) else np.array([])
                row[k + '_n'] = len(b); row[k + '_roi'] = round(pr.mean() * 100, 1) if len(b) else np.nan
            grid.append(row)
G = pd.DataFrame(grid); P(G.to_string(index=False))
G['score'] = G[['train_roi', 'sel_roi']].min(axis=1)
best = G[(G.train_n >= 20) & (G.sel_n >= 15)].sort_values('score', ascending=False).head(1)
if len(best):
    b = best.iloc[0]; P('  Config elegida (mejor min(train,sel)):', b[['price', 'thr', 'maxp']].to_dict())
    base = parts['test'][parts['test'][b.price].notna()]
    bt = rule(base, b.price, b.thr, b.maxp)
    if len(bt):
        summ('  TEST ciego Elo-value (justo)', bt, settle(bt, 'side', b.price))
        summ('  TEST ciego Elo-value (margen 7%)', bt, settle(bt, 'side', b.price, MARGIN))

P('\n=== 5) CLV: predice el Elo el movimiento apertura->cierre? ===')
x = d[d.po.notna() & d.pe.notna()].copy()
x['mov'] = x.pc - x.po; x['edge_open'] = x.pe - x.po
P(f'  n={len(x)} corr(Elo-apertura, cierre-apertura)={np.corrcoef(x.edge_open, x.mov)[0,1]:.3f}')
for thr in [0.05, 0.1]:
    s = x[(x.edge_open.abs() > thr)]
    clv = np.where(s.edge_open > 0, s.mov, -s.mov)
    P(f'  |Elo-apertura|>{thr}: n={len(s)} CLV medio en prob={clv.mean()*100:+.2f}pp SE={clv.std(ddof=1)/math.sqrt(len(s))*100:.2f}pp  %positivo={np.mean(clv>0)*100:.0f}%')
x2 = d[d.po.notna()].copy(); x2['mov'] = x2.pc - x2.po
fav = np.where(x2.po >= .5, 1, -1); clvf = fav * x2.mov
P(f'  Favorito de apertura: CLV medio={clvf.mean()*100:+.2f}pp SE={clvf.std(ddof=1)/math.sqrt(len(x2))*100:.2f}pp n={len(x2)} (positivo => el mercado acorta al favorito)')

d.to_csv(f'{OUT}/poly_h2h_clean.csv', index=False)
open(f'{OUT}/odds_salida.txt', 'w').write('\n'.join(L))

P('\n=== 6) Estabilidad del CLV Elo-vs-apertura por tercios cronologicos (regla fija |Elo-apertura|>0.05, sin optimizar) ===')
x = d[d.po.notna() & d.pe.notna()].sort_values('start').reset_index(drop=True)
x['mov'] = x.pc - x.po; x['e'] = x.pe - x.po
s = x[x.e.abs() > 0.05].copy(); s['side'] = np.where(s.e > 0, 1, -1); s['clv'] = s.side * s.mov
for k, idx in enumerate(np.array_split(np.arange(len(s)), 3)):
    g = s.iloc[idx]
    pr = settle(g, 'side', 'po'); pr7 = settle(g, 'side', 'po', MARGIN)
    P(f'  tercio {k+1} {g.start.min().date()}..{g.start.max().date()} n={len(g)} CLV={g.clv.mean()*100:+.2f}pp (SE {g.clv.std(ddof=1)/math.sqrt(len(g))*100:.2f}) ROI justo={pr.mean()*100:+.1f}% ROI m7%={pr7.mean()*100:+.1f}%')
for k, g in s.groupby('game'):
    P(f'  {k}: n={len(g)} CLV={g.clv.mean()*100:+.2f}pp SE={g.clv.std(ddof=1)/math.sqrt(len(g))*100:.2f}')
# ROI si se apostara con precio de cierre para el mismo lado (estimacion conservadora: sin ventaja de apertura)
pr = settle(s, 'side', 'pc'); P(f'  Mismo lado pero a precio de CIERRE: n={len(s)} ROI={pr.mean()*100:+.1f}% SE={pr.std(ddof=1)/math.sqrt(len(s))*100:.1f}')
pr = settle(s, 'side', 'po'); P(f'  A precio de APERTURA (justo): ROI={pr.mean()*100:+.1f}% SE={pr.std(ddof=1)/math.sqrt(len(s))*100:.1f}; m7%: {settle(s,"side","po",MARGIN).mean()*100:+.1f}%')
summ('  Regla Elo-apertura>0.05 (m7%)', s, settle(s, 'side', 'po', MARGIN))
open(f'{OUT}/odds_salida.txt', 'w').write('\n'.join(L))
