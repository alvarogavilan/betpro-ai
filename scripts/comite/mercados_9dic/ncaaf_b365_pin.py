"""NCAAF · Bet365 contra Pinnacle y contra la mediana del resto de casas (hándicap, total, ganador), misma línea.
Cuotas reales de Bet365 (cfb_line_odds). Resultados ESPN 2015-2019. TRAIN 2015-2016 · CHOOSE 2017 · BLIND 2018-2019."""
import sys, os, glob, gzip, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
from difflib import SequenceMatcher
from motor import evaluar, informe
H, L = sys.argv[1], sys.argv[2]
P = [json.loads(l) for f in sorted(glob.glob(H + '/*.jsonl.gz')) for l in gzip.open(f, 'rt')]
P = pd.DataFrame([x for x in P if x.get('terminado') and x.get('gl') is not None]); P['gid'] = P.id.str.split(':').str[1].astype(int)
P = P.drop_duplicates('gid').set_index('gid')
Ld = pd.read_csv(L); Ld = Ld[Ld.game_id.isin(P.index) & Ld.odds.notna()]
Ld = Ld[Ld.season.between(2015, 2019)]
def dec(a):
    a = float(a); return 1 + (a / 100 if a > 0 else 100 / -a) if abs(a) >= 100 else np.nan
Ld['dec'] = Ld.odds.map(dec); Ld = Ld[Ld.dec.notna()]
Ld = Ld.drop_duplicates(['game_id', 'market_type', 'book', 'abbr', 'lines'])
namb = 0
def sim(x, y): return SequenceMatcher(None, str(x).lower().replace(' ', ''), str(y).lower().replace(' ', '')).ratio()
res_rows = []
for gid, g in Ld.groupby('game_id'):
    p = P.loc[gid]; desc = str(g.game_desc.iloc[0]); a_, h_ = (desc.split('@') + [''])[:2]
    # la parte «local» de la descripción debe parecerse al local de ESPN (si no, se descarta el partido)
    if not (sim(h_, p.local) > sim(h_, p.visitante) and sim(a_, p.visitante) > sim(a_, p.local)): namb += 1; continue
    for mk, gm in g.groupby('market_type'):
        sides = gm.abbr.astype(str).unique()
        if len(sides) != 2: continue
        if mk == 'total':
            if set(sides) != {'over', 'under'}: continue
        for book, gb in gm.groupby('book'):
            if book not in ('bet365',): continue
            for _, r in gb.iterrows():
                s = str(r.abbr); otro = [x for x in sides if x != s][0]
                # precio justo Pinnacle con la misma línea
                pin = gm[(gm.book == 'PINNACLE')]
                ps, po = pin[pin.abbr.astype(str) == s], pin[pin.abbr.astype(str) == otro]
                linea = r.lines
                if mk != 'money_line':
                    ps = ps[ps.lines == linea]; po = po[po.lines == (linea if mk == 'total' else -linea)]
                fair = (1 / ps.dec.iloc[0]) / (1 / ps.dec.iloc[0] + 1 / po.dec.iloc[0]) if len(ps) and len(po) else np.nan
                # mediana del resto (misma línea)
                rest = gm[(gm.book != 'bet365') & (gm.abbr.astype(str) == s)]
                if mk != 'money_line': rest = rest[rest.lines == linea]
                med = rest.dec.median() if len(rest) >= 3 else np.nan
                # resultado
                if mk == 'total':
                    T = p.gl + p.gv; y = 1 if (T > linea if s == 'over' else T < linea) else (0.5 if T == linea else 0)
                else:
                    ds, do = sim(s, h_) - sim(s, a_), sim(otro, h_) - sim(otro, a_)
                    if not ((ds > 0) != (do > 0)) or abs(ds - do) < 0.2: continue   # asignación ambigua
                    loc = ds > 0
                    m = (p.gl - p.gv) if loc else (p.gv - p.gl)
                    if mk == 'spread':
                        if pd.isna(linea): continue
                        x = m + linea; y = 1 if x > 0 else (0.5 if x == 0 else 0)
                    else:
                        y = 1 if m > 0 else 0
                pnl = r.dec - 1 if y == 1 else (0.0 if y == 0.5 else -1.0)
                res_rows.append(dict(t=r.season, mk=mk, dec=r.dec, fair=fair, med=med, pnl=pnl))
D = pd.DataFrame(res_rows).reset_index(drop=True)
tr = pd.Series(np.where(D.t <= 2016, 'T', np.where(D.t == 2017, 'C', 'B')), index=D.index)
print('partidos descartados por descripción', namb); print('apuestas posibles', len(D), D.groupby(['mk', tr]).size().unstack().to_string())
res = []
vP = D.dec * D.fair - 1; vM = D.dec / D.med - 1
for mk in ('spread', 'total', 'money_line', 'todos'):
    mm = (D.mk == mk) if mk != 'todos' else pd.Series(True, index=D.index)
    for u in (0.0, 0.02, 0.04):
        res.append(evaluar(f'{mk} · Bet365 vs Pinnacle justo ≥{u}', 'N NCAAF B365 vs Pinnacle', tr, D.pnl, mm & (vP >= u)))
    for u in (0.02, 0.04):
        res.append(evaluar(f'{mk} · Bet365 vs mediana ≥{u}', 'O NCAAF B365 vs mediana', tr, D.pnl, mm & (vM >= u)))
informe(res, 'NCAAF Bet365 vs Pinnacle/mediana', 'res_ncaaf_b365.csv')
