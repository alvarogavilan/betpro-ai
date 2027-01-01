import sys,gzip,json,glob; from kal_a import *; import io,contextlib
# ---- A7 prórroga
H=pd.read_pickle('/home/user/ag_datos/basket_vivo/h_m.pkl').drop_duplicates('id').set_index('id'); ev={r[1]:r[0] for r in pickle.load(open('tmp/f_mt.pkl','rb'))}; M={}
for y in(2026,2027):
    z=np.load(f'tmp/npz/m{y}.npz')
    for i,m in zip(z['ids'],z['M'][:,40]): M[int(i)]=m
emp={ev[i]:i for i in ev if i in M and M[i][0]==M[i][1]>0}; B={}
for f in glob.glob('/home/user/ag_datos/basket_vivo/k/bvivo__KXNCAAMBTOTAL_*.gz'):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); e=r['k'].rsplit('-',1)[0]
        if e in emp and r.get('m'): B.setdefault(e,[]).append(r)
R=[]
for e,ms in B.items():
    i=emp[e]; h=H.loc[i]; t=h.W[39]
    if t!=t: continue
    C=-(-(t+60)//60)*60; q=[]; L=[]; Y=[]
    for r in ms:
        v=[x for x in r['m'] if x[0]<=C]
        if v: q.append([np.nan if c is None else c for c in v[-1][1:3]]); L.append(r['L']); Y.append(float(r['y']))
    p=precio(np.array(L,float),np.array(q,float),np.array(Y)) if q else None
    if p: R.append((i,str(h.f)[:10],*p,h.ph+h.pa-2*M[i][0]))
d=pd.DataFrame(R,columns=['id','f0','mas','men','L','y','pr']); d['f']=fase_m(d.f0.values.astype(str)); d=d[d.f>0]; print('prórrogas',len(emp),'con precio',len(d))
reg('A7 empate a los 40 → Más',d.mas,d.f,d.f0,abrir=AB); reg('A7 empate a los 40 → Menos',d.men,d.f,d.f0,abrir=AB)
# ---- W
def liga(nom,npz,hp,fo,corte='2026-12-15',lin=None):
    Z=[np.load(f) for f in npz]; X={int(i):(x,m) for z in Z for i,x,m in zip(z['ids'],z['X'],z['M'])}; H=pd.read_pickle(hp).drop_duplicates('id').set_index('id'); FO=pickle.load(open(fo,'rb')); P={}; to={}
    for r in FO:
        if r[2]==0:
            q,L=r[6],r[5]; m=q.mean(1); ok=~np.isnan(m)&(q[:,1]-q[:,0]<=12)&~np.isnan(L)
            if ok.any():
                j=np.flatnonzero(ok)[np.argmin(abs(m[ok]-50))]
                if abs(m[j]-50)<=15: to[int(r[1])]=L[j]+(m[j]-50)/2.7
        elif r[3]==60 and r[2] in(10,30):
            p=precio(*r[5:8]); 
            if p: P.setdefault(r[2],{})[int(r[1])]=p
    for k in(10,30):
        d=pd.DataFrame([(i,*p) for i,p in P.get(k,{}).items() if i in X],columns=['id','mas','men','L','y']); d['f0']=[str(H.f[i])[:10] for i in d.id]; d['to']=d.id.map(to); s=np.array([X[i][0][k].sum(0) for i in d.id],float); d['pos']=s[:,0]-s[:,6]+s[:,8]+.44*s[:,4]; d=d[(d.f0<corte)&d.to.notna()&(s[:,0]>5)].sort_values('f0').reset_index(drop=True)
        q=pd.to_datetime(d.f0).rank(method='min',pct=True); f=np.where(q<=.5,1,np.where(q<=.75,2,3)); e=f==1; c=np.polyfit(d.to[e],d.pos[e],1); d['rit']=d.pos-np.polyval(c,d.to); hi,lo=d.rit[e].quantile(.8),d.rit[e].quantile(.2)
        fi=d.id.map(H.ph+H.pa); print(f'\n{nom} min {k}: partidos',len(d),'control',((fi>d.L)==(d.y==1)).mean().round(3),d.f0.min(),d.f0.max(),'sin elegir ENT+ELE Más',tx(est(d.mas[f<3],d.f0[f<3])),'Menos',tx(est(d.men[f<3],d.f0[f<3])))
        reg(f'W {nom} min {k} ritmo alto → Más',np.where(d.rit>=hi,d.mas,np.nan),f,d.f0,abrir=AB); reg(f'W {nom} min {k} ritmo bajo → Menos',np.where(d.rit<=lo,d.men,np.nan),f,d.f0,abrir=AB)
K='/home/user/ag_datos/'
liga('femenino',['tmp/npz/w2026.npz','tmp/npz/w2027.npz'],K+'basket_vivo/h_w.pkl','tmp/f_wt.pkl'); liga('WNBA',[K+'cruces/t2w/w2025.npz',K+'cruces/t2w/w2026.npz'],K+'cruces/h_wn.pkl',K+'cruces/f_wn.pkl'); fin()
x=pd.read_pickle(K+'cruces/extra_m.pkl'); x['id']=x.id.astype(int); N=pd.read_pickle(K+'ncaab_lineas.pkl'); N['id']=N.id.astype(int); x=x.drop_duplicates('id').merge(N[['id','fecha']].drop_duplicates('id'),on='id'); x=x[x.trio.notna()]; x['mes']=pd.to_datetime(x.fecha).dt.strftime('%Y-%m'); print(x[x.mes>='2023-11'].groupby('mes').trio.agg(['size','mean',lambda v:(v<=-1.12).mean(),lambda v:(v>=1.79).mean()]).round(2).T.to_string())
