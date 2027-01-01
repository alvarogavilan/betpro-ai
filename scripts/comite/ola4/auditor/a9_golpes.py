import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/auditor'); from a6_base import *
from statistics import NormalDist as N; nd=N()
D=pd.read_pickle(A+'D.pkl'); Q=D[D.P<=-1].copy(); C=pd.read_pickle(A+'C.pkl')
print('CASAS'); 
for c in('Bet365','ESPN BET','Caesars Sportsbook (New Jersey)','MGM','DraftKings (old)'): X=base(c); q=X[X.P<=-1]; print('  toda la cuenta con',c,len(X),r(q),anos(q))
ap=base('orden',('ato','aqo','aqu')); q=ap[ap.P<=-1]; print('APERTURA 2024-25 (centro y normales solo de esos dos años)',len(ap),r(q),anos(q))
# apertura evaluada con normales/centro buenos: se sustituye línea en D
o=linea('orden',('ato','aqo','aqu')); E=D[D.y>=2024].join(o.rename(columns=dict(l='la',qO='oa',qM='ma'))[['la','oa','ma']]); E=E[E.la.between(6,20)&(1/E.oa+1/E.ma).between(1,1.13)].copy(); fin=E.P<=-1; E['Pa']=K[0]+K[1]*(E.la-E.c)+E.pt+E.pw; Z=E.copy(); Z['l'],Z['qM'],Z['qO']=Z.la,Z.ma,Z.oa; Z=pagar(Z); q=Z[Z.Pa<=-1]; print('APERTURA con normales de 5 años',len(Z),r(q),anos(q),'| coincide con la final',int(((Z.Pa<=-1)&fin).sum()),'de',int(fin.sum()),'| movimiento apertura→final en elegidas a la apertura',round((E.l-E.la)[E.Pa<=-1].mean(),2),'y en elegidas al final',round((E.l-E.la)[fin].mean(),2)); print('   elegidas a la apertura, pagadas a la línea final',r(E[E.Pa<=-1]),'| elegidas al final pagadas a la apertura',r(Z[fin]))
L2=L[(L.to>5)&L.qu.notna()&L.id.isin(Q.id)]; W=L2.pivot_table(index='id',columns='casa',values='to'); mn=W.min(axis=1).reindex(Q.id); q=Q.copy(); q['l']=np.minimum(q.l,mn.values); print('con la línea más baja de todas las casas',r(pagar(q))); 
print('LÍNEA: por tramos de las elegidas',{str(k):r(v) for k,v in Q.groupby(pd.cut(Q.l,[0,8.5,9.5,10.5,11.5,12.5,20]),observed=True)}); print('  línea 8-12',r(Q[Q.l.between(8,12)]),'| >12',r(Q[Q.l>12]))
print('CALENDARIO por semana',{int(k):r(v) for k,v in Q.groupby((Q.d-46)//7)}); print('  antes del 1/03',r(Q[Q.t.dt.month==2]),'| 1-10/03',r(Q[(Q.t.dt.month==3)&(Q.t.dt.day<=10)]),'| 11-20/03',r(Q[(Q.t.dt.month==3)&Q.t.dt.day.between(11,20)]),'| desde 21/03',r(Q[(Q.t.dt.month>3)|(Q.t.dt.day>20)&(Q.t.dt.month==3)])); print('  feb por año',anos(Q[Q.t.dt.month==2]))
db=Q.groupby('dia').m.sum().nlargest(5).index; hb=Q.groupby('sede').m.sum().nlargest(3).index; print('sin 5 días y 3 campos',r(Q[~Q.dia.isin(db)&~Q.sede.isin(hb)]),'| sin 5 días',r(Q[~Q.dia.isin(db)]))
eq=pd.concat([Q.assign(e=Q.h),Q.assign(e=Q.a)]); te=eq.groupby('e').m.agg(['sum','size']).sort_values('sum'); print('equipos extremos',te.head(3).to_dict('index'),te.tail(3).to_dict('index')); b3=te.tail(3).index; print('  sin los 3 mejores equipos',r(Q[~Q.h.isin(b3)&~Q.a.isin(b3)]))
g=Q.groupby(['dia','h']).size(); print('misma casa el mismo día (split squad local):',int((F[F.y<=2025].groupby(['dia','h']).size()>1).sum()),'días-equipo en total;',int((g>1).sum()),'entre las apuestas'); s=pd.concat([F[['dia','h','id']].rename(columns=dict(h='e')),F[['dia','a','id']].rename(columns=dict(a='e'))]); dbl=s.groupby(['dia','e']).id.transform('size')>1; ss=set(s.id[dbl]); print('  apuestas con un equipo dividido',r(Q[Q.id.isin(ss)]),'| sin ellos',r(Q[~Q.id.isin(ss)]))
print('entradas: visitante <9 quitados',int((F.y.between(2021,2025)&(F.entv<9)).sum()),'| >9 dentro',int((Q.entv>9).sum()),'| programados a 7',int((Q.prog==7).sum())); print('a distancia: z por semana', end=' '); sw=(Q.m-Q.m.mean()).groupby([Q.y,Q.d//7]).sum(); print(round(Q.m.sum()/np.sqrt((sw**2).sum()),2))
# azar
rg=np.random.default_rng(11); D=D.reset_index(drop=True); k=(D.P<=-1).values; m=D.m.values; obs=m[k].mean()
def perm(gr,n=4000):
    ix=list(gr); s=np.zeros(n)
    for j in range(n):
        p=np.zeros(len(D),bool)
        for i in ix: p[i]=k[rg.permutation(i)]
        s[j]=m[p].mean()
    return f'media {100*s.mean():+.1f}% p={np.mean(s>=obs):.4f} z≈{(obs-s.mean())/s.std():.2f}'
print('AZAR campo+año',perm(D.groupby(['sede','y']).indices.values()),'| año+semana',perm(D.groupby(['y',D.d//7]).indices.values()),'| mismo día',perm(D.groupby('dia').indices.values()),'| año+línea',perm(D.groupby(['y','l']).indices.values()))
# tiempo de días completos barajado dentro del mismo campo (rompe el tiempo, deja la línea)
S=D.copy(); res=[]
for j in range(1000):
    pp=np.arange(len(D))
    for i in D.groupby(['sede','y']).indices.values(): pp[i]=rg.permutation(i)
    P=K[0]+D.pl.values+(D.pt.values+D.pw.values)[pp]; res.append(m[P<=-1].mean())
print('barajando SOLO el tiempo (la línea se queda):',f'media {100*np.mean(res):+.1f}% p={np.mean(np.array(res)>=obs):.4f}')
p=1-nd.cdf(3.20); print('MULTIPLICIDAD: p de z 3,20 =',round(p,5),{n:(round(min(1,p*n),3),'z necesaria',round(nd.inv_cdf(1-.05/n),2)) for n in(1,10,20,40,60,100)}, '| corregida z 2,89',{n:round(min(1,(1-nd.cdf(2.89))*n),3) for n in(1,10,20,40,60)})
