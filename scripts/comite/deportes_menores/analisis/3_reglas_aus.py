import pandas as pd,numpy as np,pickle,math
C=.05
L=pd.read_pickle('lin.pkl'); L['f']=np.where(L.anio<=2022,'T',np.where(L.anio<=2024,'E','C'))
R=[]  # (familia,nombre,DataFrame[ev,f,ret])
def add(fam,nom,d,o,w):
    d=pd.DataFrame({'ev':d.EVENT_ID.values,'f':d.f.values,'o':np.asarray(o,float),'w':np.asarray(w,float)}).dropna()
    d['ret']=np.where(d.w==1,(d.o-1)*(1-C),-1); R.append((fam,nom,d))
D={}
for lg in('AFL','NRL','AFLW'):
    d=L[L.lg==lg].copy().sort_values('fecha'); D[lg]=d
    aire=d.techo==0; t=d.viento.notna()&aire; noche=(d.hloc>=17)|(d.hloc<6)
    # descanso, jornada
    ult={};an={};des_h=[];des_a=[];mh=[];ma=[]
    for x in d.itertuples():
        f=pd.Timestamp(x.fecha)
        for s,L1,L2 in((x.h,des_h,mh),(x.a,des_a,ma)):
            u=ult.get((s,x.anio)); L1.append((f-u[0]).days if u else np.nan); L2.append(u[1] if u else np.nan)
        m=x.gh-x.ga; ult[(x.h,x.anio)]=(f,m); ult[(x.a,x.anio)]=(f,-m)
    d['dh'],d['da'],d['mh'],d['ma']=des_h,des_a,mh,ma
    d['jor']=(pd.to_datetime(d.fecha)-pd.to_datetime(d.groupby('anio').fecha.transform('min'))).dt.days//7
    smax=d.groupby('anio').jor.transform('max')
    prob=1/d.mo_h/(1/d.mo_h+1/d.mo_a); fuerte=(prob>.82)|(prob<.18)
    qs=d[d.f=='T'].t1_LIN.quantile([.25,.75]).values
    if lg!='AFLW':
        CT={'lluvia>=1':t&(d.lluvia>=1),'lluvia>=3':t&(d.lluvia>=3),'viento>=12':t&(d.viento>=12),'viento>=15':t&(d.viento>=15),'viento>=12|lluvia>=1':t&((d.viento>=12)|(d.lluvia>=1)),
         'cesped mojado':t&(d.previa>=1)&(d.lluvia<.3),'calor>=28':t&(d.temp>=28),'frio<=10':t&(d.temp<=10),'seco y calma':t&(d.lluvia==0)&(d.viento<6)}
    else: CT={}
    CS={'todos':d.t1_LIN.notna(),'jornadas 1-4':d.jor<4,'ultimas 4 de liga':(smax-d.jor).between(4,8),'finales':(smax-d.jor)<4,'favorito>82%':fuerte,'linea alta':d.t1_LIN>=qs[1],'linea baja':d.t1_LIN<=qs[0]}
    if lg!='AFLW': CS.update({'noche':noche&d.ko.notna(),'dia':~noche&d.ko.notna()})
    for fam,CC in(('1 total x tiempo',CT),('3 total estructural',CS)):
        for n,k in CC.items():
            x=d[k&d.t1_LIN.notna()]; add(fam,f'{lg} {n} Mas',x,x.t1_oA,x.t1_wA); add(fam,f'{lg} {n} Menos',x,x.t1_oB,1-x.t1_wA)
    if lg=='AFL':
        x=d[(d.techo==1)&(d.viento>=12)&d.t1_LIN.notna()]; print('placebo Marvel viento>=12 Menos (no cuenta)',len(x),((x.t1_wA==0)*x.t1_oB-1).mean())
    fl=d.h1_LIN<0   # local favorito
    def hc(fam,n,k,ladoA):
        x=d[k&d.h1_LIN.notna()]; la=ladoA[x.index]
        add(fam,f'{lg} {n}',x,np.where(la,x.h1_oA,x.h1_oB),np.where(la,x.h1_wA,1-x.h1_wA)); add(fam,f'{lg} contra {n}',x,np.where(la,x.h1_oB,x.h1_oA),np.where(la,1-x.h1_wA,x.h1_wA))
    si=pd.Series(True,index=d.index)
    hc('4 handicap estructural','local',si,si); hc('4 handicap estructural','favorito',si,fl); hc('4 handicap estructural','favorito>82%',fuerte,fl)
    hc('4 handicap estructural','descanso +2 dias',(d.dh-d.da).abs().between(2,30),d.dh>d.da); 
    hc('4 handicap estructural','vuelve de semana libre',(d.dh.between(12,20))^(d.da.between(12,20)),d.dh.between(12,20))
    hc('4 handicap estructural','tras paliza (>=40/24)',(d.mh<=-(24 if lg=='NRL' else 40))^(d.ma<=-(24 if lg=='NRL' else 40)),d.mh<=-(24 if lg=='NRL' else 40))
    for n in('lluvia>=1','lluvia>=3','viento>=15','viento>=12|lluvia>=1'):
        if n in CT: hc('2 handicap x tiempo',f'{n} no favorito',CT[n],~fl)
pd.to_pickle(D,'ctx.pkl')
# efecto fisico
for lg in('AFL','NRL'):
    d=D[lg]; k=(d.techo==0)&d.viento.notna()&d.t1_LIN.notna(); x=d[k]; y=(x.gh+x.ga-x.t1_LIN)
    for c in(('lluvia>=1',x.lluvia>=1),('lluvia>=3',x.lluvia>=3),('viento>=12',x.viento>=12),('viento>=15',x.viento>=15),('seco',(x.lluvia==0)&(x.viento<8))):
        k=c[1]&(x.f!='C'); print(lg,c[0],'n',k.sum(),'linea',round(x.t1_LIN[k].mean(),1),'puntos',round((x.gh+x.ga)[k].mean(),1),'error',round(y[k].mean(),2))
# 5 mercados derivados
B=[1,1.2,1.5,2,3,5,8,13,21,41,101,1001]
for lg in('AFL','NRL','AFLW'):
    d=pd.read_pickle(lg+'.pkl'); d=d[~d.MARKET_NAME.isin(['Total Points','Handicap'])]
    n=d.MARKET_NAME.astype(str)
    g=n.where(~n.str.startswith('Player Disposals'),'Player Disposals').str.replace(r'^\d+ (Disposals|Goals) or More',r'N \1 o mas',regex=True,case=False).str.replace(r'^Most Disposals.*','Most Disposals',regex=True).str.replace(r'^Winning Margin [\d.]+','Winning Margin N',regex=True)
    d['g']=g; d['f']=np.where(d.anio<=2022,'T',np.where(d.anio<=2024,'E','C'))
    d=d[~d.MARKET_NAME.str.contains('Line',na=False)]
    vc=d.groupby('g').EVENT_ID.nunique(); d=d[d.g.isin(vc[vc>=150].index)]
    for m,x in d.groupby('g'):
        for i in range(len(B)-1):
            b=x[x.BEST_BACK_PRICE_1_MIN_PRIOR.between(B[i],B[i+1],inclusive='left')&(x.BEST_BACK_PRICE_1_MIN_PRIOR>1.01)]
            if b.EVENT_ID.nunique()>=60: add('5 derivados',f'{lg} {m} a favor [{B[i]},{B[i+1]})',b,b.BEST_BACK_PRICE_1_MIN_PRIOR,b.IS_WINNER)
            b=x[x.BEST_LAY_PRICE_1_MIN_PRIOR.between(B[i],B[i+1],inclusive='left')&(x.BEST_LAY_PRICE_1_MIN_PRIOR>1.01)]
            if b.EVENT_ID.nunique()>=60: add('5 derivados',f'{lg} {m} en contra [{B[i]},{B[i+1]})',b,1+1/(b.BEST_LAY_PRICE_1_MIN_PRIOR-1),1-b.IS_WINNER)
def est(x):
    if not len(x): return (0,0,np.nan,np.nan)
    s=x.groupby('ev').ret.agg(['sum','size']); m=s['sum'].sum()/s['size'].sum(); r=s['sum']-m*s['size']; se=math.sqrt((r**2).sum())/s['size'].sum() if len(s)>2 else np.nan
    return (len(s),len(x),m,m/se if se else np.nan)
rows=[]
for fam,n,d in R: rows.append([fam,n]+[z for f in 'TEC' for z in est(d[d.f==f])]+[d.o.mean()])
T=pd.DataFrame(rows,columns=['fam','regla']+[a+f for f in 'TEC' for a in('p','n','roi','z')]+['cuota']); T.to_pickle('T_betfair.pkl')
T['cand']=(T.roiT>0)&(T.roiE>0)&(T.zT>1)&(T.zE>1)&(T.pT>=15)&(T.pE>=15)
pd.set_option('display.width',250); pd.set_option('display.max_colwidth',70)
v=['regla','pT','nT','roiT','zT','pE','nE','roiE','zE','cuota']
for f in T.fam.unique()[:]:
    t=T[T.fam==f]; print('\n##',f,len(t),'variantes, candidatas',t.cand.sum())
    print((t if f[0] in '12' else t[t.cand|((t.roiT>0)&(t.roiE>0)&(f[0] in '34'))])[v+['cand']].round(3).to_string(index=False))
T[T.cand].regla.to_csv('cand_betfair.txt',index=False,header=False)
