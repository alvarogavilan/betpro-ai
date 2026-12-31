"""Tabla para el usuario: tras la falta k, ¿tarjeta en ese lance, después, o nunca? Uso: resumen.py <carpeta>"""
import sys,numpy as np,pandas as pd
D=sys.argv[1]; J=pd.read_pickle(D+'/J.pkl').drop_duplicates(['ev','a']); F=pd.read_pickle(D+'/Fa.pkl'); F=F.merge(J[['ev','a','gp']],on=['ev','a']); F=F[F.gp!='por']
t=J[J.ok&(J.gp!='por')&J.ev.isin(set(F.ev))]
for n,G,T in(('2023-26',F,t),('solo 2026',F[F.f>='2026'],t[t.f>='2026'])):
    print(n,'partidos',G.ev.nunique())
    for k in range(1,6):
        q=G[(G.k==k)] if k<5 else G[G.k>=5]; w=q[q.esta==0]; a=T[T.fc==k] if k<5 else T[T.fc>=5]; w1=w[w.m<80]; w2=w[w.m>=80]; r=w[(w.sale-w.m)<95]
        print(f'  {k}{"+" if k==5 else ""}: acabó con {k}: {100*a.y.mean():.1f}% (n {len(a)}) | en esa falta {100*q.esta.mean():.1f}% (n {len(q)}) | después si no {100*w.luego.mean():.1f}% (n {len(w)}) mín {1.03/w.luego.mean():.1f} | antes del 80 {100*w1.luego.mean():.1f}% mín {1.03/w1.luego.mean():.1f} | desde el 80 {100*w2.luego.mean():.1f}% mín {1.03/w2.luego.mean():.1f} | lo cambian después {100*(w.sale<1e6).mean():.0f}%')
P=pd.read_pickle(D+'/Pfa.pkl'); P=P[P.f>='2026']; q=P[P.p3>=.35]; print('modelo ≥ 35 % en 2026:',len(q),q.y.mean(), q.groupby(q.l).size().sort_values().tail(5).to_dict(),q.k.value_counts().to_dict(),'minuto medio',q.m.mean()); d=q.drop_duplicates(['ev','a']); print('  jugadores distintos',len(d),d.y.mean())
