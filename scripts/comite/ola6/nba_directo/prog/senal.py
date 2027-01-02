"""Señales por partido y momento + precio a comprar. NO calcula ganancias ni mira el resultado. → dat/S.parquet (central) ; imprime solo recuentos y distribución de señales."""
import pandas as pd,numpy as np,pickle
D='/home/user/ag_datos/ola6/nba_directo/'
P=pd.read_parquet(D+'dat/pred.parquet'); F=pd.read_parquet(D+'dat/fotos.parquet'); MM=['M1','M2','MH','M3','M4']
H=P[P.ses.between(2013,2025)].copy(); H['rf']=H.z-H.pf; H['E']=H.pf-H.pn
med=H.groupby('m').rf.median().to_dict(); print('mediana del error del modelo por momento',{k:round(v,2) for k,v in med.items()})
CUT={m:{k:(float(g[k].quantile(.25)),float(g[k].quantile(.75)),float(g[k].quantile(.1)),float(g[k].quantile(.9))) for k in ('E','s3','d_q')} for m,g in H.groupby('m')}
CUT['trio']=(float(H[H.m=='M1'].trio.quantile(1/3)),float(H[H.m=='M1'].trio.quantile(2/3)))
def mediana(L,mid):
    o=np.argsort(L); L,mid=L[o],mid[o]; i=np.flatnonzero((mid[:-1]>=50)&(mid[1:]<50))
    if len(i): i=i[0]; return L[i]+(mid[i]-50)/(mid[i]-mid[i+1])*(L[i+1]-L[i])
    j=np.argmin(abs(mid-50)); return L[j]+(mid[j]-50)/3. if abs(mid[j]-50)<=12 else np.nan
C=P[P.id.isin(F.id)&(P.ses>=2026)].copy(); C['E']=C.pf-C.pn; C['F0']=C.pts+C.to_f+C.pf+C.m.map(med)
ev=pd.concat([pd.read_parquet(D+f'dat/e{y}.parquet',columns=['id','w','el','sh','sa']) for y in (2026,2027)]); ev=ev[ev.id.isin(C.id)].copy(); ev['pt']=ev.sh+ev.sa; W={i:(np.maximum.accumulate(g.w.values),np.maximum.accumulate(g.el.values),np.maximum.accumulate(g.pt.values)) for i,g in ev.groupby('id',sort=False)}
tt=F[F.s=='TOTAL']; R=[]
for (i,m),g in tt.groupby(['id','m']):
    w=g.w.iloc[0]; c1=-(-(w+30)//60)*60; a,b,p=W[i]; j=np.searchsorted(a,c1,side='right')-1
    k=g[g.a1.notna()&g.b1.notna()&(g.b1>=1)&(g.a1<=99)&(g.a1-g.b1<=10)]
    r=dict(id=i,m=m,el1=b[j],pt1=p[j],ML=mediana(k.L.values.astype(float),((k.a1+k.b1)/2).values) if len(k) else np.nan)
    k=g[g.a1.notna()&g.b1.notna()&(g.b1>=1)&(g.a1<=99)&(g.a1-g.b1<=5)]
    if len(k):
        q=k.iloc[np.argmin(abs((k.a1+k.b1)/2-50))]
        if abs((q.a1+q.b1)/2-50)<=15: r.update(L=q.L,b1=q.b1,a1=q.a1,b2=q.b2,a2=q.a2,b3=q.b3,a3=q.a3,v10=q.v10,vsig=q.vsig,cod=q.cod)
    R.append(r)
S=C.merge(pd.DataFrame(R),on=['id','m']); S['Fm']=S.F0+(S.pt1-S.pts)-(S.el1-S.el).clip(lower=0)*(S.to_f+S.pf)/(2880-S.el); S['G']=S.Fm-S.ML
S['juega']=S.a2.notna()&S.b2.notna()&(S.a2-S.b2<=5)&(S.a2<=95)&(S.b2>=5)&(S.v10>0)
S['dia']=pd.to_datetime(S.f).dt.strftime('%Y-%m-%d')
u=S[S.juega].drop_duplicates('id').sort_values('dia'); d=u.dia.values; A,B=d[int(.4*len(d))],d[int(.7*len(d))]; print('partidos jugables',len(u),'cortes de fecha',A,B); S['fa']=np.where(S.dia<A,1,np.where(S.dia<B,2,3))
print('apuestas posibles por fase',S[S.juega].groupby(['m','fa']).size().unstack().to_string())
e=S[S.juega&(S.fa==1)]; print('ENTRENO, modelo − precio (G):'); print(e.groupby('m').G.describe().round(2).to_string()); print('correlación de la previsión del modelo con la línea viva (puntos que quedan)',e.groupby('m').apply(lambda g:np.corrcoef(g.Fm-g.pt1,g.ML-g.pt1)[0,1]).round(3).to_dict())
S.to_parquet(D+'dat/S.parquet'); pickle.dump((CUT,med,A,B),open(D+'dat/cut.pkl','wb')); print(CUT)
t=F[(F.s=='TEAMTOTAL')&F.a2.notna()&(F.b2>=5)&(F.a2<=95)&(F.a2-F.b2<=5)&(F.v10>0)&(((F.a1+F.b1)/2-50).abs()<=15)]; u=t.drop_duplicates('id').sort_values('f'); d=pd.to_datetime(u.f).dt.strftime('%Y-%m-%d').values; print('equipo: partidos',len(u),'cortes',d[int(.4*len(d))],d[int(.7*len(d))])
