import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/auditor'); from a6_base import *
import gzip,collections
D=pd.read_pickle(A+'D.pkl'); Q=D[D.P<=-1].copy()
M=[json.loads(l) for l in gzip.open('/home/user/ag_datos/prim/hockeybeis__primavera.jsonl.gz','rt')]; M=[m for m in M if m['q']=='p' and 2021<=m['temp']<=2025]
c=collections.Counter((m['fecha'],e) for m in M for e in(m['h'],m['a'])); dob={k for k,v in c.items() if v>1}; print('equipo-día con 2 partidos en StatsAPI',len(dob)); al=lambda s:s
pk={m['pk']:m for m in M}; f=lambda x:any((pk[x.pk]['fecha'],e) in dob for e in(pk[x.pk]['h'],pk[x.pk]['a'])); Q['div']=[f(x) for x in Q.itertuples()]; D['div']=[f(x) for x in D.itertuples()]; print('  en la tabla',int(D['div'].sum()),'| apuestas con equipo dividido',r(Q[Q['div']]),'| sin',r(Q[~Q['div']]))
print('partidos ESPN sin línea pero jugados, por año',F.assign(l=F.id.isin(set(D.id))).groupby('y').l.agg(['size','sum']).to_dict())
# primer aviso: salta en cuanto cumple (apertura) y, si no, a la final
o=linea('orden',('ato','aqo','aqu')); E=D[D.y>=2024].join(o.rename(columns=dict(l='la',qO='oa',qM='ma'))[['la','oa','ma']]); E=E[E.la.between(6,20)&(1/E.oa+1/E.ma).between(1,1.13)].copy(); E['Pa']=K[0]+K[1]*(E.la-E.c)+E.pt+E.pw; a=E.Pa<=-1; b=(E.P<=-1)&~a
Z=E.copy(); Z.loc[a,'l']=Z.la[a]; Z.loc[a,'qM']=Z.ma[a]; Z=pagar(Z); print('PRIMER TOQUE 2024-25: avisa a la apertura si cumple y si no a la final',r(Z[a|b]),anos(Z[a|b]),'| solo los que dejan de cumplir',r(Z[a&(E.P>-1)]),'| cuota media apertura',E.ma[a].mean().round(3),'línea apertura media',E.la[a].mean().round(2),'carreras',E.tot[a].mean().round(2),'línea final',E.l[a].mean().round(2))
print('  cierto sentido: |mov|',(E.l-E.la).abs().describe().round(2).to_dict(),'| líneas de apertura por año',E.groupby('y').la.describe().round(2).to_dict('index'))
# escalera del motor: base = floor(total-.5)+.5
for p,cm,ac in((2,1.52,68),(1,1.64,63),(0,1.84,56)):
    l=np.floor(Q.l-.5)+.5+p; g=(Q.tot<l); q=Q.assign(g=g,m=g*cm-1); d=D.assign(l2=np.floor(D.l-.5)+.5+p); print(f'ESCALERA +{p}: acierta {100*g.mean():.1f}% (motor dice {ac}); a la cuota mínima {cm}: {r(q)}; por años',{int(y):round(100*v.mean()) for y,v in g.groupby(Q.y)},'| cualquiera',round(100*(d.tot<d.l2).mean(),1),'| 2024-25',round(100*g[Q.y>=2024].mean(),1))
ent=Q[Q.l%1==0]; print('  línea entera: el motor pide medio punto peor; n',len(ent),'acierta',round(100*(ent.tot<ent.l-.5).mean(),1),'| línea .5: n',len(Q)-len(ent),'acierta',round(100*(Q[Q.l%1!=0].tot<Q[Q.l%1!=0].l).mean(),1)); print('  cuota final real ≥1,84 con su línea:',round(100*(Q.qM>=1.84).mean()),'% de las apuestas',r(Q[Q.qM>=1.84]),'| <1,84',r(Q[Q.qM<1.84]))
# ventaja honesta: regresión carreras−línea sobre P (¿pendiente 1?) y probabilidad
x=D.P; y=(D.tot-D.l).clip(-12,12); b=np.polyfit(x,y,1); se=np.sqrt(np.var(y-np.polyval(b,x))/len(x)/x.var()); print('carreras−línea = %.2f + %.2f·P (± %.2f); en las elegidas media real %.2f, mediana %.1f, prevista %.2f'%(b[1],b[0],se,(Q.tot-Q.l).mean(),(Q.tot-Q.l).median(),Q.P.mean()))
for n,c in(('línea','pl'),('temperatura','pt'),('viento','pw')): pass
X=np.c_[np.ones(len(D)),D.pl,D.pt,D.pw]; be,*_=np.linalg.lstsq(X,y,rcond=None); e=y-X@be; V=np.linalg.inv(X.T@X)*e.var(); print('  pesos propios sobre cada pieza (1 = lo que dice la fórmula universitaria): línea %.2f±%.2f temp %.2f±%.2f viento %.2f±%.2f'%tuple(v for i in(1,2,3) for v in(be[i],V[i,i]**.5)))
# repetición: ¿los 228 comparten apuestas con viento ya mirado?
print('ya vistas por la regla antigua (viento ≤ −6):',r(Q[Q.w<=-6]),'| no',r(Q[Q.w>-6])); print('por encima de la línea mediana del año (ya visto «línea alta→Menos»)',r(Q[Q.l>=Q.c]),'| por debajo',r(Q[Q.l<Q.c])); print('nueva de verdad: viento > −6 y línea < centro',r(Q[(Q.w>-6)&(Q.l<Q.c)]))
# encogido
print('máximo beneficio repartido: apuestas/año',len(Q)/5,'| ROI con cuota −3%',r(Q.assign(m=np.where(Q.m>0,Q.qM*.97-1,Q.m))))
# centro del motor: línea media por año frente a 9,858
print('línea media por año',D.groupby('y').l.mean().round(2).to_dict())
