"""Con un mismo saldo: solo cubrir, solo sin cubrir y LA COMBINACIÓN. Partidos jul-2024 a dic-2026, dos momentos (la primera vez que cumple), comisión 5 % y precio en contra completo. Fijado antes de mirar (23/12/2026):
 si compensa cubierta (2.ª regla) → cubierta, hasta 100 €, usando como mucho el 75 % del saldo por tanda (fin de semana / entre semana); si no, y cumple la 3.ª → sin cubrir, 1/4 de Kelly, como mucho el 25 % del saldo por tanda.
 «Esperado» = con la justa del cierre en las tempranas sin cubrir, y el EV de la regla en lo demás. Uso: python3 -W ignore combinada.py <dir espn> <pp.pkl> <sincub.pkl> [mundo.pkl de ligas_mundo.py: compara con y sin las 15 ligas de fuera, solo desde ago-2025]"""
import sys,os,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); H,PP,SC=sys.argv[1:4]; MU=sys.argv[4] if len(sys.argv)>4 else None; NM=28.2; _=0; CM=float(os.environ.get('COMISION','.05'))
a=open(AQ+'/sin_cubrir_dudas.py').read().replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); a=a[:a.index("print('REGLA")]; sys.argv=['x',PP,SC]; g1=dict(AQ=AQ); exec(a,g1); U1=g1['A']
g2=dict(AQ=AQ); exec(a.replace("R['temprana'].copy()","R['cierre'].copy()").replace("fuente('PS',1,1.08),fuente('BFE',.995,1.03)","fuente('PSC',1,1.08),fuente('BFEC',.995,1.03)",1),g2); U2=g2['A']
b=open(AQ+'/coste_real.py').read().replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); b=b[:b.index("def dinero")]; sys.argv=['x',H,PP]; exec(b,globals())
c1=sel(P.Ot,L(P.Lt,et,2),P.pt,CM); c2=sel(P.O,L(P.L,ec,2),P.pm,CM); k=['partido','lado']
sin=lambda u,e:u[(u.per=='EXAMEN')&(u.ev>=.01)&(u.O<=12)].assign(tipo='sin',v=lambda d:d.ev,e=lambda d:d[e].fillna(d.ev),cap=1.)[k+['fecha','tipo','v','e','pn','cap','O']]
cub=lambda c:c.assign(tipo='cub',v=c.ev,e=c.ev,O=c.Oa)[k+['fecha','tipo','v','e','pn','cap','O']]
def junta(modo):
    v=[]
    for u,c,e in((U1,c1,'evc'),(U2,c2,'ev')): v+= [cub(c)] if modo!='sin' else []; v+= [sin(u,e)] if modo!='cub' else []
    return pd.concat(v).drop_duplicates(k)      # orden: temprana cubierta, temprana sin cubrir, cierre cubierta, cierre sin cubrir
def corre(Z,K,qc,qs,fr=.25,N=999):
    d=Z.fecha.dt.dayofweek; Z=Z.assign(t=(Z.fecha-pd.to_timedelta((d-4)%7,unit='D')).dt.strftime('%G-%V')+np.where(d.isin([4,5,6,0]),'f','e')); out=[]
    for _,z in Z.groupby('t',sort=False):
        c=z[z.tipo=='cub'].assign(r=lambda x:x.e/x.cap).sort_values('r',ascending=False); q=qc*K
        for cap,e,pn,f in zip(c.cap,c.e,c.pn,c.fecha):
            st=min(100,q/cap)
            if st<5: break
            q-=st*cap; out.append((f,st*e,st*pn,'c'))
        s=z[z.tipo=='sin']; s=s.assign(k=s.v.clip(.01,.15)/(s.O-1)).sort_values('k',ascending=False).groupby('fecha').head(N); st=np.minimum(100,fr*K*s.k.values)
        if len(s): st=st*min(1,qs*K/st.sum()); st=np.where(st<2,0,st); out+=[(f,x*e,x*pn,'s') for f,x,e,pn in zip(s.fecha,st,s.e,s.pn) if x]
    o=pd.DataFrame(out,columns=['f','e','r','t']); m=o.groupby(o.f.dt.to_period('M')).r.sum(); nm=NM; cu=o.groupby('f').r.sum().cumsum(); return f"{len(o)/nm:4.0f} apuestas/mes · esperado {o.e.sum()/nm:+5.0f} (cubiertas {o[o.t=='c'].e.sum()/nm:+.0f}, sin cubrir {o[o.t=='s'].e.sum()/nm:+.0f}) · habría dado {o.r.sum()/nm:+5.0f} €/mes · vaivén mensual ±{m.std():.0f} · meses verdes {100*(m>0).mean():.0f}% · peor mes {m.min():+5.0f} · peor racha {(cu-cu.cummax()).min():+5.0f} €"
if MU:
    W=pd.read_pickle(MU); W=W[(W.ev>=.01)&(W.O<=12)]; W=W.assign(partido=-1-W.index.values,tipo='sin',v=W.ev,e=W.ev,cap=1.,pn=W.pn0+W.pm*W.O)[k+['fecha','tipo','v','e','pn','cap','O']]; Zm=junta('mix'); Zm=Zm[Zm.fecha>=W.fecha.min()]; NM=(W.fecha.max()-W.fecha.min()).days/30.4; Y=pd.concat([Zm,W])
    print(f'Desde {W.fecha.min():%d/%m/%Y} ({NM:.0f} meses). «Habría dado» usa en las ligas nuevas el resultado real + la promo prevista')
    for K in(1000,3000,5000,10000):
        print(f'\nSALDO {K} €')
        for t,z in(('Europa',Zm),('Europa + 15 ligas',Y)): print(f'  {t:28}',corre(z,K,.75,.25)); print(f'  {t+", máx. 5/día":28}',corre(z,K,.75,.25,N=5))
        print(f'  {"las 15 solas":28}',corre(W,K,0,.5))
    a=Y[(Y.fecha>='2026-01-01')].groupby([Y.fecha.dt.month,'tipo']).size().unstack(fill_value=0); print('\nocasiones por mes de 2026, Europa + 15:',a.sum(axis=1).to_dict()); sys.exit()
Zc,Zs,Zm=junta('cub'),junta('sin'),junta('mix'); print('ocasiones al mes: cubiertas',round(len(Zc)/28.2),'· sin cubrir',round(len(Zs)/28.2),'· en la combinación',Zm.tipo.value_counts().div(28.2).round().to_dict())
for K in(1000,3000,5000,10000):
    print(f'\nSALDO {K} €'); print('  solo cubrir              ',corre(Zc,K,1,0)); print('  solo sin cubrir, 1/4     ',corre(Zs,K,0,1)); print('  COMBINADA                ',corre(Zm,K,.75,.25)); print('  combinada, máx. 5 al día ',corre(Zm,K,.75,.25,N=5))
