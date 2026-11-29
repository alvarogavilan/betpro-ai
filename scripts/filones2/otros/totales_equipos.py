# Análogo del filón en MLB/NHL/NBA: ¿el histórico propio de "over" de ambos equipos (vs la línea de cierre) predice el total
# mejor que el mercado? Regla elegida con meses anteriores, probada en el mes siguiente (walk-forward mensual).
# Cuota = probabilidad sin margen de cierre con margen 4,5 %. Uso: python3 -I totales_equipos.py
import pandas as pd, numpy as np, os, json, collections
HERE = os.path.dirname(os.path.abspath(__file__)); H = '/tmp/claude-0/hf/'
F = {'MLB 2025': H + 'mlb-closing-odds-2025/mlb_2025_closing_odds.csv', 'NHL 2025-26': H + 'nhl-closing-odds-2025-26/nhl_2025_26_closing_odds.csv',
     'NBA 2024-25': H + 'nba-closing-lines-ats-2024-25/nba_2024_25_closing_lines_ats.csv', 'NBA 2025-26': H + 'nba-closing-lines-ats-2025-26/nba_2025_26_closing_lines_ats.csv'}
out = {}
for lg, f in F.items():
    d = pd.read_csv(f); n0 = len(d); d = d.drop_duplicates('game_id')
    if 'close_over_prob' not in d: print(lg, 'sin prob over'); continue
    d = d.dropna(subset=['close_total','close_over_prob','home_score','away_score']).sort_values('start_time_utc').reset_index(drop=True)
    d['tot'] = d.home_score + d.away_score; d['res'] = d.tot - d.close_total
    d = d[d.res != 0].reset_index(drop=True)  # push fuera
    d['over'] = d.res > 0
    h = collections.defaultdict(list); sig = np.full(len(d), np.nan); nmin = np.zeros(len(d))
    pend = []; cur = None
    for i, r in d[['date_et','home_team','away_team','res']].iterrows():
        if r.date_et != cur:
            for j, rr in pend: h[rr.home_team].append(np.sign(rr.res)); h[rr.away_team].append(np.sign(rr.res))
            pend = []; cur = r.date_et
        a, b = h[r.home_team][-20:], h[r.away_team][-20:]
        nmin[i] = min(len(a), len(b))
        if a and b: sig[i] = np.mean(a) + np.mean(b)
        pend.append((i, r))
    d['sig'] = sig; d['nmin'] = nmin; d['mes'] = d.date_et.str[:7]
    meses = sorted(d.mes.unique()); res = {}
    for side in ('over', 'under'):
        for qq in (0.7, 0.8, 0.9):
            key = f'{side} señal p{int(qq*100)}'; res[key] = {}
            for k in range(2, len(meses)):
                tr = d[d.mes.isin(meses[:k]) & (d.nmin >= 8)]; te = d[(d.mes == meses[k]) & (d.nmin >= 8)]
                if len(tr) < 200 or len(te) < 50: continue
                s_tr = tr.sig if side == 'over' else -tr.sig; thr = np.nanquantile(s_tr, qq)
                sel = te[(te.sig if side == 'over' else -te.sig) >= thr]
                if len(sel) == 0: continue
                p = sel.close_over_prob if side == 'over' else 1 - sel.close_over_prob
                w = sel.over if side == 'over' else ~sel.over
                odds = 1 / (p * 1.045)
                res[key][meses[k]] = (len(sel), round(100 * w.mean(), 1), round(100 * (w.mean() - p.mean()), 1), round(100 * float((w * odds - 1).mean()), 1))
            tot = [v for v in res[key].values()]
            n = sum(v[0] for v in tot)
            res[key]['TOTAL'] = (n, round(sum(v[0] * v[3] for v in tot) / n, 1) if n else None, sum(1 for v in tot if v[3] > 0), len(tot))
            print(lg, key, res[key]['TOTAL'])
    out[lg] = res
json.dump(out, open(os.path.join(HERE, 'totales_equipos.json'), 'w'), ensure_ascii=False, indent=1)
