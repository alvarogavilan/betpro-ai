"""Prueba B y prueba pendiente de ≤ 10 °C. Uso: beisuni.py <dir beisuni con beisuni2__tiempo26.json>"""
import sys,os,json,numpy as np,pandas as pd
A=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,A+'/../beisbol_uni2'); import base as BB
D=sys.argv[1]; U=BB.tabla(D,a3=True); W=json.load(open(D+'/beisuni2__tiempo26.json')); n=0
me=lambda x:np.mean([z for z in x or [] if z is not None] or [np.nan]); U['id']=U.id.astype(str); U['T1']=np.nan; U['w1']=np.nan; en=lambda w,d:w*np.cos(np.radians(d+180-50))
U['V']=-U.fuera
for i,r in zip(U.index,U.id):
    x=W.get(r)
    if U.y[i]!=2026: continue
    p=(x or {}).get('prev') or {}; q=(x or {}).get('dia1') or {}
    U.loc[i,'T']=me(p.get('temperature_2m')); w,d=me(p.get('wind_speed_10m')),(p.get('wind_direction_10m') or [None])[0]; U.loc[i,'V']=-en(w,d) if d is not None else np.nan
    U.loc[i,'T1']=me(q.get('temperature_2m_previous_day1')); w,d=me(q.get('wind_speed_10m_previous_day1')),(q.get('wind_direction_10m_previous_day1') or [None])[0]; U.loc[i,'w1']=-en(w,d) if d is not None else np.nan; n+=x is not None
print('2026 con tiempo de la sede buena',n,'de',(U.y==2026).sum()); U=U.sort_values('t').reset_index(drop=True); H={}; pV=np.full(len(U),np.nan)
for i,r in enumerate(U.itertuples()):
    m=[]
    for e in(r.hid,r.aid):
        b=[v for t,v in H.get(e,[])[-10:] if 0<(r.t-t).total_seconds()/86400<=120 and v==v]; m.append(np.mean(b) if len(b)>=5 else np.nan)
    pV[i]=np.mean(m)
    for e in(r.hid,r.aid): H.setdefault(e,[]).append((r.t,r.V))
U['c']=U.V-pV; U['c1']=U.w1-pV; f=lambda u:(lambda u:f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):5.1f}% {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}')(u.dropna())
k=7.2 
for y,g in U.groupby('f'): ok=g[g.c.notna()]; print({1:'2023-24',2:'2025',3:'2026 CIEGO'}[y],'base Menos',f(ok.uM),'| REGLA B',f(ok.uM[ok.c>=k]),'| resto',f(ok.uM[ok.c<k]))
g=U[U.f==3]; print('2026 con el viento de 1 día antes:',f(g.uM[g.c1>=k]),'| vecinos 5 / 9:',f(g.uM[g.c>=5]),'/',f(g.uM[g.c>=9])); print('unidades: el corte de estudio.py venía de',round(U[U.f==1].c.quantile(.9),2))
print('\n≤ 10 °C → Menos, 2026 en la sede buena:',f(g.uM[g['T']<=10]),'| con la de 1 día antes',f(g.uM[g.T1<=10]),'| ≤ 12',f(g.uM[g['T']<=12]),'| todos',f(g.uM[g['T'].notna()]))

C=json.load(open(D+'/previo.json')); g=U[U.f==3]; print('\nfríos con cada fuente: hora del partido',set(g.id[g['T']<=10]).__len__(),'día antes',(g.T1<=10).sum(),'las dos',((g['T']<=10)&(g.T1<=10)).sum(),f(g.uM[(g['T']<=10)&(g.T1<=10)]))
