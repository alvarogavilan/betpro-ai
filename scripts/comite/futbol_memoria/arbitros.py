"""Bloque 4 (árbitro en muchas más ligas) y confirmación del bloque 5 con ESPN. Uso: python3 -I arbitros.py <dir trabajo> (ficheros en <dir>/espn/)"""
import sys,os,glob,gzip,json
import numpy as np,pandas as pd
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); sys.argv=[sys.argv[0],sys.argv[1]]
import memoria as M; from campo import campos,informe
W=sys.argv[1]; G,Z,U,Ub,F1,F2,LA,inf,tx=M.G,M.Z,M.U,M.Ub,M.F1,M.F2,M.LA,M.inf,M.tx
DV={'esp.2':'SP2','ita.2':'I2','ger.2':'D2','fra.2':'F2','sco.2':'SC1','arg.1':'X_ARG','bra.1':'X_BRA','mex.1':'X_MEX','usa.1':'X_USA','jpn.1':'X_JPN','nor.1':'X_NOR','swe.1':'X_SWE','den.1':'X_DNK','rou.1':'X_ROU','rus.1':'X_RUS','aut.1':'X_AUT','sui.1':'X_SWZ','chn.1':'X_CHN','irl.1':'X_IRL','pol.1':'X_POL','fin.1':'X_FIN','tur.1':'T1','gre.1':'G1','por.1':'P1','ned.1':'N1','bel.1':'B1'}
ar=pd.Series(None,G.index,dtype=object); es=ar.copy(); cu=ar.copy()
for f in sorted(glob.glob(W+'/espn/*.gz')):
    lg=os.path.basename(f).split('__')[1][:-9]; T=pd.DataFrame([json.loads(x) for x in gzip.open(f,'rt')])
    if not len(T): continue
    T=T[T.gl.notna()&T.gv.notna()].copy(); T['f']=pd.to_datetime(T.fecha,utc=True).dt.tz_localize(None).dt.normalize(); g=G[G['div']==DV[lg]]; k={}; v={}
    for i,r in zip(g.index,g[['fecha','gh','ga','h','a']].values): k.setdefault((r[1],r[2],r[0]),[]).append((i,r[3],r[4]))
    for r in T[['f','gl','gv','local','visitante']].values:
        for d in(-1,0,1):
            c=k.get((int(float(r[1])),int(float(r[2])),r[0]+pd.Timedelta(days=d)),[])
            for i,h,a in c:
                for e,x in((r[3],h),(r[4],a)): v.setdefault(e,{}).setdefault(x,0); v[e][x]+=1/len(c)
    mp={e:max(c,key=c.get) for e,c in v.items() if max(c.values())>=2.5}; q={(r[1],r[2],r[0]):i for i,r in zip(g.index,g[['fecha','h','a']].values)}; ok=0
    for r in T.itertuples():
        for d in(0,-1,1):
            i=q.get((mp.get(r.local),mp.get(r.visitante),r.f+pd.Timedelta(days=d)))
            if i is not None:
                ok+=1; p=[a[0] for a in r.arb if a[1] in('Referee','Main Referee',None)] or [a[0] for a in r.arb[:1]]; ar[i]=p[0] if p else None; es[i]=getattr(r,'estadio',None); cu[i]=getattr(r,'eid',None); break
    print(lg,'ESPN',len(T),'cruzados',ok,'de',len(g),'| con árbitro',ar[g.index].notna().sum(),'árbitros',ar[g.index].nunique(),'| con estadio',es[g.index].notna().sum())
nu=G.rf.isna()&ar.notna(); rf=G.rf.where(G.rf.notna(),(M.pais+'|'+ar.map(M.lim,na_action='ignore')).where(ar.notna())); peq=~G['div'].isin(['E0','SP1','D1','I1','F1','E1']); print('árbitros nuevos',nu.sum(),'total pequeñas',(rf.notna()&peq).sum())
ej=pd.concat([G.rf,ar],axis=1).dropna(); print('mismo árbitro en las dos fuentes (muestra)',ej.sample(min(6,len(ej)),random_state=2).values.tolist()); n=0
for vm in(730,1e9):
    r,q=M.memo(rf.where(peq),vm)
    for l,(k,sg) in(('Empate',LA['Empate']),('Más',LA['Más']),('Menos',LA['Menos']),('Local',LA['Local'])):
        F=F1 if k<2 else F2; z=Z.values[:,k]
        for zona,s in(('todas',peq),('solo ligas nuevas',nu&peq)):
            t=[]
            for f in(1,2): x=s.values&(F==f)&(q[:,k]>=8)&~np.isnan(z); t.append(f'r {np.corrcoef(r[x,k],z[x])[0,1]:+.3f} n {x.sum()}' if x.sum()>100 else 'sin muestra')
            print(f'vm {vm:.0f} {l:7s} {zona:18s}',t)
            for ct in(.9,.97):
                n+=zona=='todas'; y=np.where((q[:,k]>=8)&peq.values,r[:,k]*sg,np.nan); um=[np.nanquantile(y[F==f],ct) if (~np.isnan(y[F==f])).sum()>300 else np.nan for f in(0,1,2)]; um[0]=um[1] if np.isnan(um[0]) else um[0]
                b=[inf(U[l].values[(F==f)&s.values&(y>=um[f-1])]) for f in(1,2)]; pa=all(a[2]>1 and a[0]>=60 for a in b); w=(F==3)&s.values&(y>=um[2])
                print(f'     corte {ct}',tx(b[0]),'|',tx(b[1]),('| CIEGO '+tx(inf(U[l].values[w]))+' Betfair '+tx(inf(Ub[l].values[w]))) if pa else '')
print('variantes bloque 4',n)
x=G[cu.notna()&G.est.isna()]; print('\nBLOQUE 5 con ESPN, solo donde transfermarkt no llega:',len(x))
E=campos(pd.DataFrame({'fecha':x.fecha,'c':M.pais[x.index]+x.h,'e':cu[x.index].astype(str)})); print(E.value_counts().to_dict()); 
for t in('prestado','nuevo'): informe(G,E[E==t],U,Ub,F1,F2,Z)
print(pd.concat([G.loc[E.index[E=='prestado'],['div','fecha','h']],es[E.index[E=='prestado']].rename('est')],axis=1).sample(min(15,(E=='prestado').sum()),random_state=1).to_string())
pd.to_pickle({'ar':ar,'es':es,'eid':cu,'rf':rf},W+'/espn.pkl')
