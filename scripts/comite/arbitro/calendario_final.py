"""Calendario final con la política activa (⭐ ×1,5 · ⭐⭐ ×4 · resto ×1 · sin valor fuera; árbitro potenciado), base 100 €, solo lo que el sistema envía.
Compara con «antes» (todo a 100 €) sobre los mismos días. Salida: JSON por día y por mes para la página del calendario."""
import sys, json, numpy as np, pandas as pd
E = pd.read_csv(sys.argv[1], parse_dates=['fecha']); E['dia'] = E.fecha.dt.strftime('%Y-%m-%d')
DEP = {'P1T_2GOLES': 'Fútbol directo', 'GRATIS_EMPATE': 'Fútbol empates', 'NBA2_K2': 'NBA', 'TENIS_ATP': 'Tenis ATP', 'ESPORTS_ELO': 'Esports'}
E = E[E.estrategia.isin(DEP)].copy(); E['dep'] = E.estrategia.map(DEP)
E['r'] = np.where(E.gano == 1, E.cuota - 1, -1.0)
E['k'] = np.where(E.ev_arb >= 0.12, 4.0, np.where(E.ev_arb >= 0.08, 1.5, np.where(E.ev_arb >= 0, 1.0, 0.0)))
# el directo se envía en vivo sin cuota real del mercado: el árbitro no puede puntuarlo, así que va a importe fijo (como en el sistema)
E.loc[E.estrategia == 'P1T_2GOLES', 'k'] = 1.0
E['pnl'] = 100 * E.k * E.r; E['pnl_antes'] = 100 * E.r
S = E[E.k > 0]
dias = []
for d, g in S.groupby('dia'):
    a = E[E.dia == d]
    dias.append(dict(d=d, n=int(len(g)), est=int((g.k > 1).sum()), ac=int(g.gano.sum()), pnl=round(float(g.pnl.sum())), ap=round(float(100 * g.k.sum())),
                     antes=round(float(a.pnl_antes.sum())), dep={k: int(v) for k, v in g.dep.value_counts().items()}, fase=g.fase.iloc[0]))
D = pd.DataFrame(dias); D['mes'] = D.d.str[:7]
meses = D.groupby('mes').agg(n=('n', 'sum'), dias=('d', 'size'), verdes=('pnl', lambda x: int((x > 0).sum())), pnl=('pnl', 'sum'), antes=('antes', 'sum'), ap=('ap', 'sum')).reset_index()
tot_dias = (pd.Timestamp(D.d.max()) - pd.Timestamp(D.d.min())).days + 1
res = dict(desde=D.d.min(), hasta=D.d.max(), dias_naturales=tot_dias, dias_con_apuestas=len(D), picks=int(D.n.sum()), estrellas=int(D.est.sum()),
           acierto=round(100 * float(S.gano.mean()), 1), beneficio=int(D.pnl.sum()), antes=int(E.pnl_antes.sum()), apostado=int(D.ap.sum()),
           verdes=round(100 * float((D.pnl > 0).mean()), 1), meses_verdes=int((meses.pnl > 0).sum()), meses=len(meses),
           picks_dia=round(D.n.sum() / tot_dias, 2), eur_dia=round(D.pnl.sum() / tot_dias, 1),
           por_deporte={k: dict(n=int(len(g)), acierto=round(100 * float(g.gano.mean()), 1), beneficio=int(g.pnl.sum())) for k, g in S.groupby('dep')},
           peor_bache=int((D.pnl.cumsum().cummax() - D.pnl.cumsum()).max()))
json.dump(dict(resumen=res, meses=meses.to_dict('records'), dias=D.drop(columns='mes').to_dict('records')), open(sys.argv[2], 'w'), ensure_ascii=False)
print(json.dumps(res, ensure_ascii=False, indent=1)); print(meses.to_string())
