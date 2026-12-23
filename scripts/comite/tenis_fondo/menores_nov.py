"""Tenis a fondo · casas de apuestas en Challenger, ITF y WTA 125 (Cito API, CC BY 4.0, un solo mes): foto DESCRIPTIVA, sin fases; no puede aprobar nada.
Uso: python3 -I menores_nov.py <carpeta_cito> <repo> <salida.txt>"""
import sys, os
import numpy as np, pandas as pd
D, REPO, OUT = sys.argv[1:4]; LOG = open(OUT, 'w')
def P(*a): s = ' '.join(map(str, a)); print(s); LOG.write(s + '\n')
def r(y, cu):
    g = y * cu - 1; n = len(g); return f'n {n:5d} ROI {100 * g.mean():+6.1f} % z {g.mean() / g.std() * n ** .5:+5.2f}' if n > 20 else f'n {n}'
h = pd.read_parquet(f'{D}/tennis_h2h_closing_lines_30d.parquet'); h['g'] = np.where(h.tier.str.contains('ITF', na=False), 'ITF', np.where(h.tier.str.contains('Chall|125', na=False), 'Challenger/125', 'principal'))
P('partidos', len(h), h.match_date.min(), h.match_date.max(), h.g.value_counts().to_dict(), 'retirados en el marcador', h.score_raw.astype(str).str.contains('RET|W/O|ret', regex=True).sum())
L = pd.concat([pd.DataFrame(dict(id=h.match_id, g=h.g, y=(h.player1_won == (1 if s == 1 else 0)).astype(float), po=h.open_p1_novig_prob if s == 1 else 1 - h.open_p1_novig_prob, pc=h.close_p1_novig_prob if s == 1 else 1 - h.close_p1_novig_prob,
     om=h[f'open_p{s}_odds_mean'], ob=h[f'open_p{s}_odds_best'], cm=h[f'close_p{s}_odds_mean'], cb=h[f'close_p{s}_odds_best'], elo=h.elo_p1_win_prob if s == 1 else 1 - h.elo_p1_win_prob, ov=h.close_overround, nb=h.book_count)) for s in (1, 2)])
P('margen medio', L.groupby('g').ov.median().round(4).to_dict(), 'casas', L.groupby('g').nb.median().to_dict())
for g, x in L.groupby('g'):
    P('\n==', g)
    for a, b in zip([.02, .1, .2, .35, .5, .65, .8, .9], [.1, .2, .35, .5, .65, .8, .9, .98]):
        y = x[(x.pc >= a) & (x.pc < b)]; P(f'  precio {a:.2f}-{b:.2f} cierre media', r(y.y, y.cm), '| mejor', r(y.y, y.cb))
    for u in (.03, .06, .1):
        y = x[x.pc - x.po >= u]; P(f'  línea sube ≥{u:.2f}: seguir al cierre', r(y.y, y.cm), '| mejor', r(y.y, y.cb), '| a la apertura (imposible: mira al futuro)', r(y.y, y.om))
        y = x[x.elo - x.po >= u]; P(f'  Elo − apertura ≥{u:.2f}: a la apertura media', r(y.y, y.om), '| mejor', r(y.y, y.ob))
s = pd.read_parquet(f'{D}/tennis_spreads_sets_closing_lines_30d.parquet'); s['g'] = np.where(s.tier.str.contains('ITF', na=False), 'ITF', np.where(s.tier.str.contains('Chall|125', na=False), 'Challenger/125', 'principal')); P('\nhándicaps y sets', s.groupby(['market', 'g']).size().to_dict())
