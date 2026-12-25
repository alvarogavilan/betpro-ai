import sys,numpy as np,pandas as pd
D=pd.read_pickle(sys.argv[1]); D['pts']=D.ph+D.pa; D=D[D.to.between(90,220)&(D.pts>=70)].sort_values(['fecha','t']).reset_index(drop=True); D['fecha']=pd.to_datetime(D.fecha); D['z']=(D.pts-D.to).clip(-45,45)
TZ=dict(zip('CT DE DC FL GA ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV IN KY'.split(),['America/New_York']*22)); TZ.update(dict.fromkeys('AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI'.split(),'America/Chicago')); TZ.update(dict.fromkeys('CO ID MT NM UT WY'.split(),'America/Denver')); TZ.update(dict.fromkeys(['AZ'],'America/Phoenix')); TZ.update(dict.fromkeys('CA NV OR WA'.split(),'America/Los_Angeles')); TZ['HI']='Pacific/Honolulu'
t=pd.to_datetime(D.t,utc=True); D['hl']=np.nan; D['ds']=np.nan
for z in set(TZ.values()):
    m=D.est.map(TZ)==z; l=t[m].dt.tz_convert(z); D.loc[m,'hl']=l.dt.hour; D.loc[m,'ds']=l.dt.dayofweek
s=lambda *c:pd.Series(['|'.join(map(str,x)) for x in D[list(c)].values],D.index).where(D[list(c)].notna().all(axis=1))
D['par']=[f'{min(a,b)}|{max(a,b)}' for a,b in zip(D.h,D.a)]
C={'pista':s('sede'),'pista neutral':s('sede').where(D.neu),'local en su pista':s('h','sede').where(~D.neu),'local temporada':s('h','temp'),'visitante temporada':s('a','temp'),'pareja':D.par,'hora local':s('hl'),'día y hora':s('ds','hl'),'estado':s('est')}
qu=D.qu.where(D.qu.between(1.6,2.3),1.909); qo=D.qo.where(D.qo.between(1.6,2.3),1.909)
D['uM']=np.where(D.pts<D.to,qu-1,np.where(D.pts>D.to,-1,0)); D['uO']=np.where(D.pts>D.to,qo-1,np.where(D.pts<D.to,-1,0)); D['f']=np.where(D.temp<=2015,1,np.where(D.temp<=2019,2,3)); dia=(D.fecha-pd.Timestamp('2000-01-01')).dt.days.values; zz=D.z.values
def memo(k,vm,K):
    H={}; o=np.full(len(D),np.nan); kk=k.values; i=0; n=len(D)
    while i<n:
        j=i
        while j<n and dia[j]==dia[i]: j+=1
        for r in range(i,j):
            if isinstance(kk[r],str) and kk[r] in H: S,N,d=H[kk[r]]; w=.5**((dia[i]-d)/vm); o[r]=S*w/(N*w+K)
        for r in range(i,j):
            if isinstance(kk[r],str): S,N,d=H.get(kk[r],(0,0,dia[i])); w=.5**((dia[i]-d)/vm); H[kk[r]]=(S*w+zz[r],N*w+1,dia[i])
        i=j
    return o
def inf(u): return (len(u),100*(u>0).sum()/max(1,(u!=0).sum()),100*u.mean(),u.mean()/(u.std()/len(u)**.5)) if len(u)>30 else (len(u),0,0,0)
tx=lambda r:f'n {r[0]:5d} {r[1]:.1f}% {r[2]:+.1f}% z {r[3]:+.2f}'
if __name__=='__main__':
    print('partidos',len(D),D.f.value_counts().to_dict(),'| Menos a ciegas',tx(inf(D.uM[D.f<3])),'hora conocida',D.hl.notna().mean().round(2)); n=0
    for c,k in C.items():
        for vm in(730,1e9):
            if 'temporada' in c and vm==730: continue
            for K in(10,40):
                p=memo(k,vm,K); r=np.corrcoef(p[(D.f<3)&~np.isnan(p)],zz[(D.f<3)&~np.isnan(p)])[0,1]
                for lado,u in(('Menos','uM'),('Más','uO')):
                    n+=1; q=lambda f:np.nanquantile(p[(D.f==f)],.1 if lado=='Menos' else .9); sel=lambda f,x:(D.f==f)&((p<=x) if lado=='Menos' else (p>=x))
                    a,b=inf(D[u][sel(1,q(1))]),inf(D[u][sel(2,q(1))]); pasa=a[3]>1 and b[3]>1
                    print(f'{c:20s} vm {vm:.0f} K {K} {lado:5s} r {r:+.3f} | {tx(a)} | {tx(b)}','| CIEGO '+tx(inf(D[u][sel(3,q(2))]))+' '+' '.join(f'{y}:{100*g.mean():+.0f}' for y,g in D[u][sel(3,q(2))].groupby(D.temp)) if pasa else '')
    print('variantes',n)
