from base import *; import pickle,gzip,json,glob,re
S=pd.read_pickle('/home/user/ag_datos/cruces/c_sbr.pkl'); K=pd.read_pickle('/home/user/ag_datos/cruces/c_kalshi.pkl'); E=S.temp<=2014
S=S[S.trio.notna()&S.pm.notna()].copy(); S['u']=paga(S.z); S['muestra']=np.where(S.temp<=2014,'1 ENT',np.where(S.temp<=2017,'2 ELE','3 2018-21')); K['u']=K.mas; K['muestra']='4 Kalshi'
mpf,mft=S.Tpf[S.temp<=2014].median(),S.Tfta[S.temp<=2014].median(); C=['muestra','u','z','trio','pm','amar','Tpf','Tfta','ay_h','ay_a','neu','to','fecha']
A=pd.concat([x[(x.trio>=1.79)&(x.pm>=1.54)][C] for x in(S,K)]); A=A[A.u.notna()]; print('A2:',{m:tx(est(g.u,g.fecha)) for m,g in A.groupby('muestra')}); b=lambda c:A[c].fillna(False).astype(bool)
for n,m in (('R1 diferencia ≤10',A.amar<=10),('R2 faltas ≥ mediana',A.Tpf>=mpf),('R3 tiros libres ≥ mediana',A.Tfta>=mft),('R4 nadie jugó ayer',~(b('ay_h')|b('ay_a'))),('R5 pista no neutral',~b('neu')),('R6 total previo ≥140',A.to>=140)):
    a,q=A[m],A[~m]; ea,eq=est(a.u,a.fecha),est(q.u,q.fecha); sa,sq=ea[1]/ea[2],eq[1]/eq[2]; print(f"{n:28s} deja {tx(ea)} quita {tx(eq)} z dif {(ea[1]-eq[1])/np.hypot(sa,sq):+.2f} | quita por muestra",{k[2:]:tx(est(g.u,g.fecha)) for k,g in q.groupby('muestra')})
# informativo por minuto
import sys; sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/basket_vivo')
H=pd.read_pickle('/home/user/ag_datos/basket_vivo/h_m.pkl').drop_duplicates('id').set_index('id')
def med(L,q):
    m=q.mean(1)/100; ok=~np.isnan(m)&((q[:,1]-q[:,0])<=12); L,m=L[ok],m[ok]; o=np.argsort(L); L,m=L[o],m[o]
    i=np.flatnonzero((m[:-1]>=.5)&(m[1:]<.5)) if len(L)>1 else []
    return L[i[0]]+(m[i[0]]-.5)/(m[i[0]]-m[i[0]+1])*(L[i[0]+1]-L[i[0]]) if len(i) else np.nan
ML={}
for r in pickle.load(open('tmp/f_mt.pkl','rb')):
    if r[3]==60 and r[2] in(8,12,16,20,28): ML[(r[2],int(r[1]))]=med(r[5],r[6])
for k in(8,12,16,20,28):
    d=pd.read_pickle(f'tmp/a_{k}.pkl'); d=d[d.f<3]; d['ml']=[ML.get((k,i),np.nan) for i in d.id]; d['z']=d.id.map(H.ph+H.pa)-d.ml; d=d[d.z.notna()&d.rit.notna()&(d.z.abs()<60)]; X=np.c_[np.ones(len(d)),d.tr,d.rit]; co,*_=np.linalg.lstsq(X,d.z,rcond=None); e=d.z-X@co; se=np.sqrt(e.var()*np.diag(np.linalg.inv(X.T@X))); print(f'min {k}: n {len(d)} puntos sobre la línea viva: media {d.z.mean():+.2f}; trío {co[1]:+.2f} (z {co[1]/se[1]:+.1f}); ritmo por posesión {co[2]:+.2f} (z {co[2]/se[2]:+.1f})')
# línea real de la 2.ª parte
P={}
for f in glob.glob('/home/user/ag_datos/ola4/directo/dl/bvivo__KXNCAAMB2HTOTAL_*.gz'):
    for l in gzip.open(f,'rt'):
        r=json.loads(l)
        if r.get('m'): P.setdefault(r['k'].split('-')[1],[]).append(r)
ev={}; 
for r in pickle.load(open('tmp/f_mt.pkl','rb')):
    if r[2]==20 and r[3]==60: ev[r[0].split('-')[1]]=(int(r[1]),r[4],r[5],r[6])
M={}
for y in(2026,2027):
    z=np.load(f'tmp/npz/m{y}.npz')
    for i,m in zip(z['ids'],z['M'][:,20].sum(1)): M[int(i)]=m
D=[]
for e,ms in P.items():
    if e not in ev: continue
    i,t,L,q=ev[e]; C=-(-(t+60)//60)*60; qq=[];LL=[]
    for r in ms:
        v=[x for x in r['m'] if x[0]<=C]
        if v and r['L'] is not None: qq.append([np.nan if c is None else c for c in v[-1][1:3]]); LL.append(r['L'])
    if len(LL)<2: continue
    a=med(np.array(LL,float),np.array(qq,float)); b_=med(L,q)
    if a==a and b_==b_ and i in M: D.append((a,b_-M[i],str(H.f[i])[:10]))
D=pd.DataFrame(D,columns=['real','resta','f']); print('\nlínea real de 2.ª parte de Kalshi frente a (total − puntos): partidos con mercado',len(P),'comparables',len(D)); 
if len(D): x=(D.real-D.resta); print('real − resta: media %.2f, mediana %.2f, |dif| mediana %.2f'%(x.mean(),x.median(),x.abs().median()),D.f.min(),D.f.max())
