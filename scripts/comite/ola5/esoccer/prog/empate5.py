import sys;sys.path.insert(0,'/home/user/ag_datos/ola5/esoccer/prog')
from base5 import *
from scipy.stats import skellam,spearmanr
d=(H[:,0]-H[:,1]).astype(int);P0=skellam.pmf(-d,L0[:,0],L0[:,1]);E=(F[:,0]==F[:,1]).astype(float)
m['r']=E-P0;m['p']=P0;m['E']=E;m['fa']=fa;m['y']=y;m['hd']=abs(d);m['tg']=H.sum(1).astype(int);m['mu']=L0.sum(1);m['dif']=abs(L0[:,0]-L0[:,1])
dt=pd.to_datetime(m.date,utc=True);m['hora']=dt.dt.hour//4*4;m['ds']=dt.dt.dayofweek
m['par']=[ '|'.join(sorted(t)) for t in zip(m.h,m.a)]
m['n_dia']=m.groupby(['dia','par']).cumcount().clip(upper=3)
m['prevE']=m.groupby('par').E.shift();m['cansa']=((m.groupby(['dia','h']).cumcount()+m.groupby(['dia','a']).cumcount())//6).clip(upper=4)
m['torneo']=m.tournament_token.str.replace(r'\s*\d{4}-\d\d-\d\d.*','',regex=True).str.replace(r' [A-D]$','',regex=True)
m['memE']=m.groupby('par').r.transform(lambda s:s.shift().rolling(20,min_periods=10).mean())
m['mubin']=pd.cut(m.mu,[0,1.5,2,2.5,3,3.5,9]);m['difbin']=pd.cut(m.dif,[-1,.15,.3,.5,.8,9])
m['mismo_eq']=(m.team_id_p1==m.team_id_p2).where(m.team_id_p1.notna())
b=m[ok]
print('exceso (real/calculado) por año y diferencia');print(b.pivot_table(index='hd',columns='y',values=['E','p'],aggfunc='sum').pipe(lambda t:(t['E']/t['p'])).loc[:3].round(3).to_string())
print('antes del saque: empate final real/Poisson por año',{int(v):round(E[ok&(y==v)].sum()/skellam.pmf(0,L[ok&(y==v),0]+L0[ok&(y==v),0],L[ok&(y==v),1]+L0[ok&(y==v),1]).sum(),3) for v in range(2022,2027)})
for hd in (0,1):
    q=b[b.hd==hd];print(f'\n=== diferencia {hd}: exceso por corte (ENTRENO/ELEGIR/CIEGO), n ciego, real ciego')
    for c in ['tg','mubin','difbin','console_id','hora','ds','n_dia','cansa','prevE','torneo','mismo_eq']:
        g=q.groupby([c,'fa'],observed=True).agg(E=('E','sum'),p=('p','sum'),n=('E','size')).unstack('fa');x=(g.E/g.p)
        x['n2']=g.n.get(2);x['real2']=g.E.get(2)/g.n.get(2);x=x[x.n2>=150] if c!='torneo' else x[x.n2>=300]
        if len(x): print(c);print(x.round(3).to_string(header=False))
    # persistencia jugador / pareja / equipo
    def largo(f,cols): return pd.concat([q[q.fa==f][[c,'r','p']].set_axis(['k','r','p'],axis=1) for c in cols])
    for nom,cols,mi in (('jugador',['h','a'],40),('pareja',['par'],15),('equipo',['team_name_p1','team_name_p2'],60)):
        T=[largo(f,cols).groupby('k').agg(n=('r','size'),r=('r','sum'),p=('p','sum')).query('n>=@mi') for f in range(3)]
        for i,j in ((0,1),(1,2)):
            z=T[i].join(T[j],lsuffix='i',rsuffix='j',how='inner')
            if len(z)<12: print(nom,i,j,'pocos',len(z));continue
            xi,xj=z.ri/z.ni,z.rj/z.nj;t=pd.qcut(xi.rank(method='first'),4,labels=False);ex=(1+z.rj.groupby(t).sum()/z.pj.groupby(t).sum()).round(3).tolist()
            print(f'{nom} {i}->{j}: n={len(z)} corr={spearmanr(xi,xj)[0]:+.3f} p={spearmanr(xi,xj)[1]:.2f} exceso después, por cuartos del exceso de antes: {ex}')
    w=q.memE.notna();g=q[w].groupby(['fa',pd.qcut(q.memE[w],4,labels=False)]).agg(E=('E','sum'),p=('p','sum'));print('memoria de la pareja (20 ult.)',(g.E/g.p).unstack().round(3).to_string())
