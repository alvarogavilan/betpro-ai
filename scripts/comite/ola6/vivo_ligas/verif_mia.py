"""Comprobación aparte: desde las velas en bruto, sin usar fotos.py ni examen.py. Solo toma E (pred_m) y los cortes."""
import gzip,json,glob,pickle,bisect,numpy as np,pandas as pd
A='/home/user/ag_datos/'; P=pd.read_parquet('dat/pred_m.parquet'); C=pickle.load(open('dat/cut_m.pkl','rb')); U=pickle.load(open('dat/un_m.pkl','rb'))
H=pd.read_pickle(A+'basket_vivo/h_m.pkl').drop_duplicates('id'); H=H[H.f.astype(str).str[:10]<='2026-12-14'].set_index('id')
print('temporadas de ajuste',P.ses.min(),'-',P.ses.max(),'| partidos por temporada con precio',P[P.ses>2025].groupby('ses').id.nunique().to_dict())
p=P[P.ses>2025]; S={}
for r in p.itertuples():
    if r.id in H.index: S.setdefault(r.id,{})[r.m]=1 if r.E>=C[r.m][1] else -1 if r.E<=C[r.m][0] else 0
V={}
for f in glob.glob(A+'basket_vivo/k/bvivo__KXNCAAMBTOTAL_*.gz'):
    for s in gzip.open(f,'rt'):
        r=json.loads(s); i=U.get(r['k'].rsplit('-',1)[0])
        if i in S and i in H.index and r['m'] and r['L']: V.setdefault(i,[]).append((float(r['L']),r['m'],[x[0] for x in r['m']]))
def est(u,d): u=np.array(u); s=pd.Series(u-u.mean()).groupby(np.array(d)).sum(); return f'n {len(u):4d} ROI {100*u.mean():+5.1f}% z {u.sum()/np.sqrt((s**2).sum()):+.2f}'
def corre(esp=0,centro=False):
    o=[]
    for i,ms in S.items():
        if i not in V: continue
        W=np.maximum.accumulate(np.nan_to_num(np.asarray(H.W[i],float))); tot=H.ph[i]+H.pa[i]
        for m in (10,20,30):
            sg=ms.get(m,0); w=W[m-1]
            if not sg or w<1e9: continue
            b=None
            for L,v,T in V[i]:
                def q(t):
                    j=bisect.bisect_right(T,t)-1; return v[j] if j>=0 and T[j]>=t-7200 else None
                t1=-(-(w+30)//60)*60; t2=-(-(w+90+esp)//60)*60; x,y=q(t1),q(t2)
                if not x or not y or None in(x[1],x[2],y[1],y[2]) or x[2]-x[1]>5 or not 35<=(x[1]+x[2])/2<=65: continue
                vol=sum(z[3] or 0 for z in v if t1-600<z[0]<=t1)
                if vol<=0: continue
                c=(abs((x[1]+x[2])/2-50),-vol)
                if b is None or c<b[0]: b=(c,L,y)
            if b is None or b[2][2]-b[2][1]>5: continue
            pr=(b[2][2] if sg>0 else 100-b[2][1])/100
            if not .05<=pr<=.95: continue
            gana=(tot>b[1])==(sg>0); o.append((i,m,sg,pr,(1/(pr+.07*pr*(1-pr))-1) if gana else -1.,str(H.f[i])[:10],b[1],tot)); break
    return pd.DataFrame(o,columns=['id','m','s','p','u','d','L','tot'])
R=corre(); print('MÍO',est(R.u,R.d),'| min10',est(R.u[R.m==10],R.d[R.m==10]),'| desc',est(R.u[R.m==20],R.d[R.m==20]),'| min30',est(R.u[R.m==30],R.d[R.m==30]))
print('2 min más tarde',est(*[corre(120)[k] for k in('u','d')])); R['mes']=R.d.str[:7]; print({k:est(g.u,g.d) for k,g in R.groupby('mes')}); R.to_pickle('dat/mio.pkl')
# contra líneas reales de la 2.ª parte de casas (2007-21), E calculada sin esa temporada
Z=pd.read_pickle(A+'basket_vivo/um.pkl'); Z['id']=Z.id.astype(int); q=P[(P.m==20)&(P.ses<=2025)].merge(Z[['id','l2','v1','h1','vf','hf','fecha']].drop_duplicates('id'),on='id'); q=q[q.l2.between(45,110)]; q['e']=q.vf+q.hf-q.v1-q.h1-q.l2
s=np.where(q.E>=C[20][1],1,np.where(q.E<=C[20][0],-1,0))
for d in(0,.5,1.,1.5):
    e=q.e*s-d; u=np.where(e>0,.909,np.where(e==0,0,-1.)); k=s!=0; y=pd.to_datetime(q.f).dt.strftime('%Y-%m-%d').values; print('CASAS descanso 2007-21',d,'peor',est(u[k],y[k]),'| Más',est(u[s>0],y[s>0]),'| Menos',est(u[s<0],y[s<0]))
e=q.e*s; u=np.where(e>0,.909,np.where(e==0,0,-1.)); k=s!=0; print('por temporada',{int(t):est(u[k&(q.ses==t).values],y[k&(q.ses==t).values]) for t in sorted(q.ses.unique())})
