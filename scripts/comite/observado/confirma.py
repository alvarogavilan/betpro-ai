"""Segunda parte del PROTOCOLO: ¿la observación confirma o anula los avisos activos? Uso: confirma.py <p.pkl> <obs.pkl> (después de examen.py)"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from examen import *
X=pd.read_pickle(sys.argv[1]+".x.pkl"); X=X[X.pts.notna()]; f2=X.f2.where(X['mod']=='GEFS',X.fW)
def reg(w,t):   # rareza (prevista si w=t=0) orientada a la regla y dividida por su corte
    return {'vuelo MLB → Más (apertura)':('mlb',(3*(X.dw+w)+.33*(X.dt+t))/29.7,True,'ap'),'calor MLB → Más (apertura)':('mlb',(X.dt+t)/14.1,True,'ap'),
    'contra uni → Menos (apertura)':('uni',-(X.dw+w)/10,False,'ap'),'frío raro uni → Menos (apertura)':('uni',-(X.dt+t)/(7.8*1.8),False,'ap'),'viento NFL → Menos (última línea)':('nfl',(np.minimum(X.fW,f2)+w)/10,False,'cl')}
P0,PO,PP=reg(0,0),reg(X.SW,X.ST),reg(X.PW,X.PT)
def dif(a,b,da):   # diferencia de medias con z agrupado por día
    u=pd.concat([a,b]).dropna(); g=pd.Series(u.index.isin(a.index),u.index); ma,mb=u[g].mean(),u[~g].mean(); e=np.where(g,(u-ma)/g.sum(),-(u-mb)/(~g).sum()); return f'{(ma-mb)*100:+.1f} (z {(ma-mb)/np.sqrt((pd.Series(e,u.index).groupby(da[u.index]).sum()**2).sum()):+.2f})'
for n,(d,p,mas,l) in P0.items():
    Z=X[(X.dep==d)&(p>=1)&X[l].notna()]; o=PO[n][1][Z.index]; Z=Z[o.notna()]; o=o[Z.index]; M=pd.Series(mas,Z.index); print(f'\n### {n} · avisos con observación {len(Z)} (años {Z.temp.min()}-{Z.temp.max()})')
    for L in dict.fromkeys((l,'cl')):
        u=liq(Z,M,L); g={'confirmado':o>=1,'a medias':(o<1)&(o>=.5),'desmentido':o<.5}; print(f'  línea {"apertura" if L=="ap" else "última"}: TODOS {tx(u,Z.dia)}'); [print(f'     {k:11s} {tx(u[q],Z.dia)}') for k,q in g.items()]
        print('     desmentido − resto',dif(u[g['desmentido']],u[~g['desmentido']],Z.dia),'| confirmado − resto',dif(u[g['confirmado']],u[~g['confirmado']],Z.dia))
        for e,q in (('hasta 2019',Z.temp<2020),('desde 2021',Z.temp>2020)): 
            if q.sum() and d!='uni': print(f'     {e}: confirmado {tx(u[q&g["confirmado"]],Z.dia)} | desmentido {tx(u[q&g["desmentido"]],Z.dia)}')
    h=PP[n][1][Z.index]; u=liq(Z,M,l); k=h.notna(); print('  placebo (lectura de 24 h antes):',{a:tx(u[k&q],Z.dia) for a,q in(('confirmado',h>=1),('desmentido',h<.5))})
    if d!='cfb': print('  la línea ya se ha movido (última − apertura): confirmado',round((Z.cl-Z.ap)[o>=1].mean(),2),'a medias',round((Z.cl-Z.ap)[(o<1)&(o>=.5)].mean(),2),'desmentido',round((Z.cl-Z.ap)[o<.5].mean(),2))
