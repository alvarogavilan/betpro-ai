"""Europa (dos momentos) + 15 ligas de fuera, regla cubierta congelada, precio en contra completo: pruebas para tumbarla y dinero.
Uso: cubierto_todo.py <dir espn> <pp.pkl> <mundo.pkl> <carpeta XXX.csv> <carpeta espn mundo> <fd_europa.parquet>"""
import sys,os,io,json,gzip,contextlib; AQ=os.path.dirname(os.path.abspath(__file__)); AR=sys.argv[:]; from scipy.stats import poisson as po2
sal={}
with contextlib.redirect_stdout(io.StringIO()):
    s=open(AQ+'/coste_real.py').read(); s=s.replace("AQ=os.path.dirname(os.path.abspath(__file__)); ","",1).replace("s=s.replace('os.path.dirname(os.path.abspath(__file__))','AQ',1)","s=s.replace(\"os.path.dirname(os.path.abspath(__file__))\",'AQ',1).replace(\"RA+'/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'\",'AR[6]')")
    exec(s[:s.index("for c in(.05,.02):")]); mesE=mes
    for c in(.05,.02): a=sel(P.Ot,L(P.Lt,et,2),P.pt,c); b=sel(P.O,L(P.L,ec,2),P.pm,c); sal['E',c]=pd.concat([a.assign(bk=P.Lt,ex=et),b[~b.index.isin(a.index)].assign(bk=P.L,ex=ec)]) if False else pd.concat([a.assign(bk=P.Lt[a.index]),b[~b.index.isin(a.index)].assign(bk=P.L)])
    sys.argv=[AR[0],AR[3],AR[4],AR[5]]; m_=open(AQ+'/mundo_cubierto.py').read(); exec(m_[m_.index('s=open(AQ'):m_.index("print(f'{len(R)//2} partidos")]); mesM=mes
    for c in(.05,.02): W,_=exa(c,2); sal['M',c]=W
z=lambda v:v.mean()/v.std()*len(v)**.5
def exacta(w):   # ¿cuántas veces tenía que saltar para empatar? probabilidad de ver tantas o más con ese ritmo (tamaños medios)
    g=w.pn[w.y==1].mean() if (w.y==1).any() else w.Oa.mean(); ql=w.ql_.mean(); eq=-ql*len(w)/(g-ql) if g>ql else np.nan; return eq,po2.sf(w.y.sum()-1,eq)
for c in(.05,.02):
    e,w=sal['E',c].copy(),sal['M',c].copy(); e['ql_']=np.where(e.y==1,e.pn-e.Oa,e.pn); w['Oa']=w.O; w['ql_']=w.ql; w['p']=w.pm; w['bk']=w.b; w['Div']=w.pais; T=pd.concat([e.assign(zona='E'),w.assign(zona='M')]); T['y']=T.y.astype(int); print(f'\n#### comisión {c:.0%}')
    def li(t,q):
        eq,pv=exacta(q); print(f"{t:44s} n {len(q):4d} EV {100*q.ev.mean():+.2f}% real {100*q.pn.mean():+.2f}% z {z(q.pn):+.2f} · salta {q.y.sum()} (previsto {q.p.sum():.1f}, para empatar {eq:.1f}, prob. por azar {pv:.3f})")
    li('Europa',T[T.zona=='E']); li('15 ligas de fuera',T[T.zona=='M']); li('TODO',T)
    li('sin las 3 mayores ganancias',T.sort_values('pn').iloc[:-3]); li('Bet365 NO supera a Betfair a favor',T[T.Oa<=T.bk]); li('Bet365 supera a Betfair (¿atrasada?)',T[T.Oa>T.bk]); li('Bet365 ≥ 2 % por debajo de Betfair',T[T.Oa<=.98*T.bk])
    li('fuera: solo ARG BRA MEX USA (oferta citada)',T[(T.zona=='M')&T.Div.isin(['ARG','BRA','MEX','USA'])]); li('fuera: el resto',T[(T.zona=='M')&~T.Div.isin(['ARG','BRA','MEX','USA'])]); 
    for a,b in((1,2),(2,3),(3,5),(5,12)): li(f'cuota {a}-{b}',T[(T.Oa>a)&(T.Oa<=b)])
    q=T[T.fecha>='2025-08-15']; me=16.2; sem=q.assign(sem=(q.fecha-pd.to_timedelta((q.fecha.dt.dayofweek-4)%7,unit='D')).dt.strftime('%G-%V')+np.where(q.fecha.dt.dayofweek.isin([4,5,6,0]),'f','e'),ef=q.ev/q.cap)
    print(f'  desde ago-2025, las dos zonas: {len(q)/me:.0f} al mes')
    for K in(1000,3000,5000,10000):
        ST=[]
        for _,h in sem.sort_values('ef',ascending=False).groupby('sem',sort=False):
            r=K
            for i in range(len(h)):
                st=min(100,r/h.cap.iloc[i])
                if st<5: break
                r-=st*h.cap.iloc[i]; ST.append((st,h.p.iloc[i],h.ql_.iloc[i],h.Oa.iloc[i],h.pn.iloc[i]))
        X=np.array(ST); rg=np.random.default_rng(3); n1=round(len(X)/me); ms=[]
        for _ in range(4000): I=rg.integers(0,len(X),n1); ms.append((X[I,0]*(X[I,2]+(rg.random(n1)<X[I,1])*X[I,3])).sum())
        ms=np.array(ms); an=ms[:3996].reshape(-1,12).sum(1); print(f'  saldo {K:5d} €: esperado {(X[:,0]*(X[:,2]+X[:,1]*X[:,3])).sum()/me:+.0f} €/mes, habría dado {(X[:,0]*X[:,4]).sum()/me:+.0f} · {n1} apuestas/mes · meses verdes {100*(ms>0).mean():.0f}% · peor mes de cada 20: {np.percentile(ms,5):+.0f} € · años verdes {100*(an>0).mean():.0f}%')
