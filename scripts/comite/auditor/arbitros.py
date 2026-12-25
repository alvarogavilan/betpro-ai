# Réplica desde cero de la regla afinada con los coeficientes congelados (coef.json) y auditoría
import sys,os,json; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
D,C=datos(); D['w']=0; D.loc[~(D.fta>0),'fta']=np.nan; D.loc[~(D.fou>0),'fou']=np.nan; A0=pd.Timestamp('2018-12-16')
K=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','ncaab_arbitros','coef.json')))
rf=[s.split('|') if s else [] for s in D.refs]; T=D.temp.values; X=np.full((len(D),6),np.nan); NM=np.full(len(D),np.nan)
liga={}; R={}; E={}; dn=D.dia.values; i=0; n=len(D); fta=D.fta.values; fou=D.fou.values; h,a=D.h.values,D.a.values
while i<n:
    j=i
    while j<n and dn[j]==dn[i]: j+=1
    t=T[i]
    for g in range(i,j):
        if len(rf[g])>=2:
            z=[R.get(q,[0,0,0,0,0,0,0,0]) for q in rf[g]]   # S/N recientes y de carrera de TL y faltas
            X[g,0]=sum(x[0]/(x[1]+20) for x in z); X[g,1]=sum(x[2]/(x[3]+20) for x in z); X[g,2]=sum(x[4]/(x[5]+20) for x in z); X[g,3]=sum(x[6]/(x[7]+20) for x in z); NM[g]=min(x[5] for x in z)
        for c,q in((4,0),(5,2)): X[g,c]=sum(E.get((t,e),[0,0,0,0])[q]/(E.get((t,e),[0,0,0,0])[q+1]+6) for e in(h[g],a[g]))
    L=liga.setdefault(t,[0.,0,0.,0])
    for g in range(i,j):
        for v,q in((fta[g],0),(fou[g],2)):
            if v==v and L[q+1]>0:
                x=v-L[q]/L[q+1]
                for o in rf[g]:
                    y=R.setdefault(o,[0.]*8); y[q]=y[q]*.98+x; y[q+1]=y[q+1]*.98+1; y[4+q]+=x; y[5+q]+=1
                for e in(h[g],a[g]): y=E.setdefault((t,e),[0.]*4); y[q]+=x; y[q+1]+=1
    for g in range(i,j):
        for v,q in((fta[g],0),(fou[g],2)):
            if v==v: L[q]+=v; L[q+1]+=1
    i=j
for k,c in enumerate(K['orden'][:6]): D[c]=X[:,k]
D['abs_sp']=D.sp.abs(); D['x1']=D.r_fta_rec*D.e_r_fta; D['x2']=D.r_fou_rec*D.e_r_fou
D['p']=K['media']+((D[K['orden']]-np.array(K['mu']))/np.array(K['sd'])).values@np.array(K['b'])
D['val']=(NM>=15)&D.to.between(90,220)&(D.pts>=70)&D.sp.notna()&D.p.notna(); D['q']=D.qu.where(D.qu.between(1.5,2.5),1.9091); D['u']=liq(D.pts,D.to,D.q); D['z']=D.pts-D.to
D.to_pickle(S+'arb.pkl'); V=D[D.val]; P=V[(V.p<=K['umbral'])]; B=P[P.dia>=A0]
print('a) réplica examen',r(B.u,B.dia)); print('   cuota: real',f"{(B.qu!=1.909).mean():.0%}",B.fuente.value_counts().to_dict(),'| sólo ESPN (cuota real)',r(B.u[B.fuente=='espn']),'| SBR',r(B.u[B.fuente=='sbr']),'| fija 1,909',r(liq(B.pts,B.to,1.909)))
print('   ventana',' '.join(f'{t}:{100*g.u.mean():+.0f}({len(g)})' for t,g in B.groupby('temp')))
for n,g in(('regla',B),('resto',V[(V.dia>=A0)&(V.p>K['umbral'])])):
    x=g[g.too.between(90,220)]; m=x.to-x.too; b=x.pts-x.too; s=np.cov(m,b)[0,1]/m.var(); print(f'b) {n} n {len(x)} pendiente resultado~movimiento {s:.2f} ± {np.sqrt((b-s*m).var()/m.var()/len(x)):.2f}, movimiento {m.mean():+.2f}, puntos−línea {g.z.mean():+.2f}, mediana {g.z.median():+.1f}')
x=B[B.too.between(90,220)]; print('   apertura',r(liq(x.pts,x.too,1.909)),'| esos al cierre',r(x.u))
CC=C[C.id.isin(B.id)&C.ou.between(90,220)&~C.casa.isin(['accuscore','teamrankings','numberfire','consensus','Titanbets','betegy'])&~C.casa.str.contains('Live')].merge(B[['id','pts']],on='id'); g=CC.groupby('id'); pe=pd.DataFrame(dict(pts=g.pts.first(),mn=g.ou.min(),md=g.ou.median(),mx=g.ou.max(),n=g.size())); pe=pe[pe.n>=2]; print('   casas: peor',r(liq(pe.pts,pe.mn,1.909)),'| mediana',r(liq(pe.pts,pe.md,1.909)),'| mejor',r(liq(pe.pts,pe.mx,1.909)))
W=V[V.dia>=A0]; s=np.cov(W.p,W.z)[0,1]/W.p.var(); print(f'h) regresión examen n {len(W)}: pendiente {s:.2f} ± {np.sqrt((W.z-s*W.p).var()/W.p.var()/len(W)):.2f}; cola pred media {B.p.mean():.2f} → esperado {W.z.mean()+s*(B.p.mean()-W.p.mean()):+.2f}, real {B.z.mean():+.2f}')
print('   tramos',' '.join(f'{i.left:.1f}:{100*(g.pts<g.to).sum()/(g.pts!=g.to).sum():.1f}%({len(g)})' for i,g in W.groupby(pd.cut(W.p,[-99,-3,-2,-1.12,-.5,0,.5,1,2,99]))))
# e) ¿se pierde al llegar tarde o cambia el trío? trío real sin la línea: mismo efecto por mitades
b1=B[B.m1.notna()&(B.m1>20)]; w1=W[W.m1.notna()&(W.m1>20)&(W.p>K['umbral'])]; f=(w1.m1/w1.to).mean(); print(f'reparto del efecto: 1.ª parte − {f:.3f}·línea: regla {(b1.m1-f*b1.to).mean():+.2f} puntos frente a resto {(w1.m1-f*w1.to).mean():+.2f}; 2.ª {(b1.pts-b1.m1-(1-f)*b1.to).mean():+.2f} frente a {(w1.pts-w1.m1-(1-f)*w1.to).mean():+.2f}')
print('nº de árbitros en las apuestas',B.refs.str.count(r'\|').add(1).value_counts().to_dict())
for k in(0,2,4,6): print(f'+{k}: {100*(B.pts<B.to+k).sum()/(B.pts!=B.to+k).sum():.1f}% (resto {100*(W.pts<W.to+k).sum()/(W.pts!=W.to+k).sum():.1f}%)',end=' ')
print()
