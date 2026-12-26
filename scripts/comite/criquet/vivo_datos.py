"""Une los precios en directo de Betfair (BBL/WBBL) con el estado exacto del partido.  python3 -I vivo_datos.py <dir assets> <t20.pkl> <salida.pkl>"""
import sys, re, os, glob, numpy as np, pandas as pd
T = pd.read_pickle(sys.argv[2]); T = T[T.ev.isin(['Big Bash League', "Women's Big Bash League"]) & (T.fecha > '2020-09')]
CP = [('FIRST_BALL', 1, 0), ('FIRST_INN_FOUR_OV', 1, 4), ('FIRST_INN_SIX_OV', 1, 6), ('FIRST_INN_TEN_OV', 1, 10), ('FIRST_INN_FIFTEEN_OV', 1, 15), ('FIRST_INN_CONCLUSION', 1, 20),
      ('SECOND_INN_FOUR_OV', 2, 4), ('SECOND_INN_SIX_OV', 2, 6), ('SECOND_INN_TEN_OV', 2, 10), ('SECOND_INN_FIFTEEN_OV', 2, 15)]
n = lambda s: re.sub(r'\W|women|\bw\b', '', re.sub(r'\bw\b|\(w\)|wbbl', '', str(s).lower()))
R = []; mal = 0
for f in sorted(glob.glob(sys.argv[1] + '/*BBL*_Match_Odds.csv')):
    m = re.match(r'(W?BBL)(\d+)', os.path.basename(f)); lg = m[1]; s = int(m[2]) + (4 if lg == 'WBBL' else 0)
    d = pd.read_csv(f); d['fecha'] = d.EVENT_DATE.astype(str).str[:10]
    for ev, g in d.groupby('EVENT_ID', sort=False):
        if len(g) != 2: continue
        nm = [n(x) for x in g.RUNNER_NAME]; x = T[(T.g == ('female' if lg == 'WBBL' else 'male')) & (T.f.sub(pd.Timestamp(g.fecha.iloc[0])).dt.days.between(-1, 1))]
        x = x[[{n(p.eq1), n(p.eq2)} == set(nm) for p in x.itertuples()]]
        if not len(x): mal += 1; continue
        x = x.assign(dd=(x.f - pd.Timestamp(g.fecha.iloc[0])).abs()).sort_values('dd').iloc[0]
        A = g.iloc[nm.index(n(x.eq1))]; B = g.iloc[nm.index(n(x.eq2))]
        for c, inn, ov in CP:
            R.append(dict(id=x.id, lg=lg, s=s, cp=c, inn=inn, ov=ov, b1=A['BEST_BACK_' + c], l1=A['BEST_LAY_' + c], b2=B['BEST_BACK_' + c], l2=B['BEST_LAY_' + c], v=A['MATCHED_VOLUME_' + c] + B['MATCHED_VOLUME_' + c],
                          w1=A.IS_WINNER, wc=1. if (x.gan or x.elim) == x.eq1 else 0. if (x.gan or x.elim) == x.eq2 else np.nan))
P = pd.DataFrame(R); P['suma'] = 1 / P.b1 + 1 / P.b2
print('partidos', P.id.nunique(), 'sin pareja', mal, 'ganador igual', (P.w1 == P.wc).mean().round(3)); print(P.groupby('cp').suma.describe().round(3).to_string())
P['ok'] = P.suma.between(.97, 1.06) & (P.w1 == P.wc)
P['p1'] = (1 / P.b1) / P.suma; P['fase'] = np.where(P.s <= 11, 'T', np.where(P.s <= 13, 'E', 'C')); P.to_pickle(sys.argv[3])
print(P[P.ok].groupby(['fase', 'cp']).size().unstack(0)); print('log-pérdida del precio', P[P.ok].groupby('cp').apply(lambda q: -np.mean(q.w1 * np.log(q.p1) + (1 - q.w1) * np.log(1 - q.p1))).round(3).to_dict())
