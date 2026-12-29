"""Fase 4: las 27 variantes de PROTOCOLO.md. Uso: causas.py <base.pkl> [--ciego]. Sin --ciego no calcula nada del último cuarto."""
import sys,os,math,importlib.util
import numpy as np, pandas as pd
A=os.path.dirname(os.path.abspath(__file__)); CI='--ciego' in sys.argv
src=open(A+'/mapa.py').read(); src=src[:src.index("R=[]; R3=[]\nfor l,G")]; exec(src)   # mismas funciones que el mapa
def prep(l,merc):
    G=B[B.liga==l].reset_index(drop=True).copy(); G['eh'],G['ea'],G['ju']=modelo(G); G=G[G.to.notna()] if merc=='total' else G[G.sp.notna()] if merc=='handicap' else G[G.mh.notna()&G.ma.notna()&(G.mx.notna()|(G.dep!='soccer'))]
    G=G.reset_index(drop=True); q=list(G.t.quantile([.5,.75])); G['f']=np.where(G.t<=q[0],1,np.where(G.t<=q[1],2,3)); td=G.t.values.astype('datetime64[D]').astype(int)
    if merc=='total':
        p=G.ph+G.pa-G.to; qo,qu=G.qo.fillna(1.87),G.qu.fillna(1.87); G['M']=cuarto(p.values,qo.values); G['m']=cuarto(-p.values,qu.values); G['qM'],G['qm']=qo,qu; po=((1/G.qo)/(1/G.qo+1/G.qu)).fillna(.5)
        lj=np.array([lam(float(a),round(float(b),3)) for a,b in zip(G.to,po)]) if G.dep.iloc[0]=='soccer' else (G.to+16*IN(np.clip(po,.02,.98))).values; G['lj']=lj; r=(G.ph+G.pa).values-lj; G['dm']=np.where(G.ju>=4,G.eh+G.ea-lj,np.nan)
        G['me']=previa([[(h,1),(a,1)] for h,a in zip(G.h,G.a)],r,td)[0]; G['mv']=previa([[(v,1)] if isinstance(v,str) else [] for v in G.ven],r,td)[0]
    elif merc=='handicap':
        y=(G.ph-G.pa+G.sp).values; qh,qa=G.qh.fillna(1.87),G.qa.fillna(1.87); G['H']=cuarto(y,qh.values); G['V']=cuarto(-y,qa.values); G['qH'],G['qV']=qh,qa; G['me']=previa([[(h,1),(a,-1)] for h,a in zip(G.h,G.a)],y,td)[0]
    else:
        s=1/G.mh+(1/G.mx).fillna(0)+1/G.ma; G['p']=1/G.mh/s; G['pv']=1/G.ma/s; G['H']=np.where(G.ph>G.pa,G.mh-1,-1.); G['V']=np.where(G.ph<G.pa,G.ma-1,-1.); G['qH'],G['qV']=G.mh,G.ma
    return G
V=[]   # (nombre, tabla con u=beneficio, q=cuota)
def ap(nom,G,a,la,b=None,lb=None):
    """apuesta a la columna la donde a, y a lb donde b"""
    o=[G[a].assign(u=G[la][a],q=G['q'+la][a],lado=la)]
    if b is not None: o.append(G[b&~a].assign(u=G[lb][b&~a],q=G['q'+lb][b&~a],lado=lb))
    V.append((nom,pd.concat(o).sort_values('t')))
def fav(nom,G,u): ap(nom,G,G.p>=u,'H',G.pv>=u,'V')
N=prep('nba-pretemporada','handicap'); ap('A1 memoria ≥1',N,N.me>=1,'H',N.me<=-1,'V'); ap('A2 memoria ≥0,5',N,N.me>=.5,'H',N.me<=-.5,'V')
B0=B[B.liga=='nba-pretemporada']; jugo=set(zip(B0.h,B0.d))|set(zip(B0.a,B0.d)); ay=(pd.to_datetime(N.d)-pd.Timedelta(days=1)).dt.strftime('%Y-%m-%d'); jh=np.array([x in jugo for x in zip(N.h,ay)]); ja=np.array([x in jugo for x in zip(N.a,ay)])
ap('A3 jugó ayer → contra',N,pd.Series(ja&~jh),'H',pd.Series(jh&~ja),'V')
T=prep('nba-pretemporada','total'); dd=pd.to_datetime(T.d); y=dd.dt.year; ini=dd.groupby(y).transform('min'); fi=dd.groupby(y).transform('max'); ap('A4 primeros 6 días → Menos',T,(dd-ini).dt.days<6,'m'); ap('A5 últimos 5 días → Más',T,(fi-dd).dt.days<5,'M')
G=prep('tur.1','ganador'); fav('B1 Turquía fav ≥0,50',G,.5); fav('B2 Turquía fav ≥0,60',G,.6); g4=['Galatasaray','Fenerbahce','Besiktas','Trabzonspor']; h4,a4=G.hn.isin(g4),G.an.isin(g4)
T=prep('tur.1','total'); ap('B3 contra la forma 0,40',T,T.dm>=.4,'m',T.dm<=-.4,'M'); ap('B4 contra la forma 0,25',T,T.dm>=.25,'m',T.dm<=-.25,'M'); ap('B5 cuatro grandes',G,h4&~a4,'H',a4&~h4,'V')
G=prep('por.1','ganador'); fav('C1 Portugal fav ≥0,50',G,.5); fav('C2 Portugal fav ≥0,60',G,.6); g3=['Benfica','FC Porto','Sporting CP']; h3,a3=G.hn.isin(g3),G.an.isin(g3); ap('C3 tres grandes',G,h3&~a3,'H',a3&~h3,'V')
G=prep('esp.w.1','ganador'); ap('D1 visitante siempre',G,G.p>=0,'V'); ap('D2 visitante p≥0,30',G,G.pv>=.3,'V'); K=prep('esp.w.1','handicap'); ap('D3 visitante hándicap',K,K.sp.notna(),'V'); fav('D4 fav ≥0,60',G,.6)
T=prep('rsa.1','total'); ap('E1 Menos siempre',T,T.to>0,'m'); ap('E2 Menos línea ≥2,5',T,T.to>=2.5,'m'); ap('E3 Menos Highveld',T,T.ciu.isin(['Johannesburg','Pretoria','Soweto','Bloemfontein','Polokwane']),'m')
T=prep('ncaaw','total')
for n,k in(('F1',2),('F2',3),('F3',4)): ap(f'{n} femenino memoria ±{k}',T,T.me>=k,'M',T.me<=-k,'m')
ap('F4 femenino pista ±2',T,T.mv>=2,'M',T.mv<=-2,'m'); ap('F5 femenino noviembre → Más',T,T.t.dt.month==11,'M')
LG12='tur.1 conmebol.sudamericana chn.1 per.1 ind.1 esp.w.1 por.1 conmebol.libertadores crc.1 ksa.1 ita.2 ita.1'.split(); X=pd.concat([prep(l,'ganador') for l in LG12],ignore_index=True); fav('G1 12 ligas fav ≥0,60',X,.6); fav('G2 12 ligas fav ≥0,70',X,.7)
def inf(u): u=np.asarray(u,float); return (len(u),100*u.mean(),u.mean()/(u.std(ddof=1)/len(u)**.5)) if len(u)>4 else (len(u),0.,0.)
if __name__=='__main__':
    P=[]
    for n,t in V:
        a=[inf(t.u[t.f==f]) for f in(1,2)]; ok=all(x[1]>0 and x[2]>1 for x in a); P+=[n]*ok
        print(f'{n:32s}',*[f'n {x[0]:5d} {x[1]:+6.1f}% z {x[2]:+.2f} |' for x in a],'cuota',round(t.q[t.f<3].mean(),2),'<<< PASA' if ok else '')
    print('variantes',len(V),'pasan',P)
    if CI:
        for n,t in V:
            if n in P: x=inf(t.u[t.f==3]); print('CIEGO',n,'n',x[0],f'{x[1]:+.1f}% z {x[2]:+.2f}')
