import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('quinteto.py').read())
U=pd.read_pickle('/home/user/ag_datos/basket_vivo/um.pkl'); U['g']=U.id.astype('int64'); U=U.drop_duplicates('g').set_index('g'); r=pd.Series(SE['R61 (jugó o no)'],index=gid)
U=U.join(r.rename('r').groupby(level=0).first(),how='inner'); U=U[U.l2.between(45,110)&U.r.notna()]; U['seg']=U.vf+U.hf-U.v1-U.h1; U['e']=U.seg-U.l2; U['dia']=pd.to_datetime(U.fecha); U['ep']=np.where(U.temp<=2015,1,2)
print(len(U),'partidos; sesgo medio',U.e.mean().round(2),'sd',U.e.std().round(1))
for c in (3,2,2.5,4):
    s=np.where(U.r>=c,-1,np.where(U.r<=-c,1,0))
    for d in (0,.5,1):
        L=U.l2+np.where(s<0,-d,d); u=np.where(s==0,np.nan,np.where(s*(U.seg-L)>0,.909,np.where(U.seg==L,0,-1.))); print('≥',c,d,'peor',' | '.join(res(u,(U.ep==e).values,U.dia.values) for e in(1,2)),'| puntos a favor',[round(float((s*U.e)[(s!=0)&(U.ep==e)].mean()),2) for e in(1,2)])
