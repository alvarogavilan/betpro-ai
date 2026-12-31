"""Uso: caso.py <tabla.pkl> 'Nombre|desde|hasta' ... : tarjetas de ese jugador entre dos fechas"""
import sys,pandas as pd
C=pd.read_pickle(sys.argv[1])
for q in sys.argv[2:]:
    n,a,b=q.split('|'); z=C[C.name.str.contains(n,na=False,case=False)&C.date.between(a,b)].sort_values('date'); print('\n##',q)
    for r in z.itertuples(): print(f' {r.date} {r.competition_id} {r.name} [{r.sub_position}] {r.eq} {"vs" if r.casa else "en"} {r.riv} min {r.minute} {r.clase} n.º {r.orden} «{r.motivo}» marcador propio {r.marc} → sig {r.sig1} ({r.f1}), luego {r.sig2} ({r.f2})')
