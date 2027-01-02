import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('fuerte.py').read())
F=R[R.f5&R.ml.notna()].reset_index(drop=True)
def inter(xs,x):
    for a,b in zip(xs,xs[1:]):
        if a[0]<=x<=b[0] and b[0]>a[0]: return a[1]+(x-a[0])/(b[0]-a[0])*(b[1]-a[1])
def cuota(r,L):
    w=np.maximum.accumulate(np.nan_to_num(np.asarray(H.W[r.id],float)))[r.m-1]; t=-(-(w+90)//60)*60; xs=[]
    for l,v,T in V[r.id]:
        j=bisect.bisect_right(T,t)-1
        if j>=0 and T[j]>=t-7200 and None not in(v[j][1],v[j][2]) and v[j][2]-v[j][1]<=6: xs.append((l,(v[j][2] if r.s>0 else 100-v[j][1])/100))
    c=inter(sorted(xs),L); return 1/(c+.07*c*(1-c)) if c and .03<c<.97 else np.nan
for g in (0,1,2,3,4,6):
    L=(np.round(F.ml-.5)+.5)-g*F.s; q_=np.array([cuota(r,l) for r,l in zip(F.itertuples(),L)]); gana=(F.tot-L)*F.s>0; u=np.where(np.isnan(q_),np.nan,np.where(gana,q_-1,-1)); k=~np.isnan(u); print(f'+{g}: n {k.sum()} acierto {100*gana[k].mean():.1f}% cuota media {np.nanmean(q_):.2f} (p25 {np.nanpercentile(q_,25):.2f} p75 {np.nanpercentile(q_,75):.2f})',est(u[k],F.d[k]))
GR=None
import re; g=set(re.findall(r"'(\d+)'",re.search(r'GRANDES = new Set\(\[(.*?)\]\)',open('/home/user/betpro-ai/radar-betfair/src/donde.mjs').read()).group(1)))
H2=pd.read_pickle(A+'basket_vivo/h_m.pkl').drop_duplicates('id').set_index('id'); F['gr']=[str(H2.ha[i]) in g or str(H2.aa[i]) in g for i in F.id] if 'ha' in H2 else True; print('con equipo grande',F.gr.mean()); F['u0']=F.u; print('grande',est(F.u[F.gr],F.d[F.gr]),'| pequeño',est(F.u[~F.gr],F.d[~F.gr]))
T=pd.read_parquet('dat/T.parquet'); T=T[T.liga=='m'].drop_duplicates('id').set_index('id'); o=T.activa|T.desc; F['ocu']=F.id.map(o).fillna(False).astype(bool); print('ya con otra regla',F.ocu.mean(),est(F.u[F.ocu],F.d[F.ocu]),'| libres',est(F.u[~F.ocu],F.d[~F.ocu]))
k=F.d.str[:7]; print('libres por mes',F[~F.ocu].groupby(k).size().to_dict()); print('temporada 25-26 libres por mes, partidos con Kalshi',P[(P.ses==2026)&P.id.isin(list(V))].groupby(pd.to_datetime(P.f).dt.strftime('%Y-%m')).id.nunique().to_dict()); print('hora España',pd.Series([pd.Timestamp(np.asarray(H.W[i],float)[m-1],unit='s',tz='UTC').tz_convert('Europe/Madrid').hour for i,m in zip(F.id,F.m)]).value_counts(normalize=True).round(2).to_dict())
