from comun import *
import warnings; warnings.filterwarnings('ignore')
P=pd.read_pickle(OU+'pm.pkl'); P=P[(P.pm>-5)&(P.pm<900)]; P['pm']=P.pm.clip(lower=0)
S=pd.read_csv(OU+'m_monitoring_site_locations.dat',sep='|',header=None,encoding='latin1',usecols=[0,8,9],dtype={0:str}).drop_duplicates(0).set_axis(['s','la','lo'],axis=1); S=S[S.s.isin(set(P.s.cat.categories))&S.la.between(18,72)].reset_index(drop=True)
print('estaciones con sitio',len(S),'de',P.s.nunique(),'· medidas con sitio',P.s.isin(S.s).mean().round(3)); P=P[P.s.isin(S.s)]
G=P.assign(s=P.s.astype(str)).pivot_table(index='d',columns='s',values='pm',aggfunc='mean').astype('f4').reindex(columns=S.s); DI=pd.DatetimeIndex(G.index); V=G.values; pos={d:i for i,d in enumerate(DI)}; doy=DI.dayofyear.values; ano=DI.year.values; CA={}
def serie(la,lo):
    k=(round(la,2),round(lo,2))
    if k not in CA:
        d=km(la,lo,S.la.values,S.lo.values); j=np.where(d<=60)[0]
        if len(j)==0: CA[k]=None
        else: w=1/np.maximum(d[j],3)**2; X=V[:,j]; m=np.isfinite(X); den=(m*w).sum(1); CA[k]=np.where(den>0,np.nansum(X*w,1)/np.where(den>0,den,1),np.nan)
    return CA[k]
def aire(la,lo,D):
    a=np.full(len(la),np.nan); n=a.copy()
    for i,(x,y,d) in enumerate(zip(la,lo,pd.to_datetime(pd.Series(D).values))):
        j=pos.get(d-pd.Timedelta(days=1))
        if j is None or not np.isfinite(x+y): continue
        s=serie(x,y)
        if s is None: continue
        a[i]=s[j]; z=s[(abs((doy-d.dayofyear+182)%365-182)<=20)&(ano!=d.year)]; z=z[np.isfinite(z)]; n[i]=np.median(z) if len(z)>=60 else np.nan
    return a,n
F=lambda y:np.where(y<=2012,0,np.where(y<=2018,1,np.where(y<=2022,2,3)))
c=cfb(); c=c[(c.temp>=2013)&(c.cub!=True)&c.lat.notna()&(c.fh|c.fa)].copy(); c['a'],c['n']=aire(c.lat.values,c.lon.values,c.D); _,c['nv']=aire(c.v_lat.values,c.v_lon.values,c.D); f=pd.Series(F(c.temp),index=c.index); print('NCAAF con aire',c.a.notna().mean().round(3),'· percentiles',c.a.quantile([.5,.9,.99,.999]).round(1).tolist(),'· altos',int((c.a>=35.4).sum()),'raros',int((c.a-c.n>=15).sum()))
regla('E4 NCAAF PM2,5 ≥ 35,4 → Menos',c.a>=35.4,c.uM,c.D,f,c.temp); regla('E4 NCAAF PM2,5 rara ≥ +15 → Menos',c.a-c.n>=15,c.uM,c.D,f,c.temp); regla('E4 NCAAF rara y ≥ +15 sobre lo del visitante → local',(c.a-c.n>=15)&(c.a-c.nv>=15)&~c.neu,c.uL,c.D,f,c.temp)
m=c.a.notna()&c.n.notna()&c.uM.notna(); r=(c.pts-c['T'])[m]; x=(c.a-c.n)[m]; print('   (info) puntos − línea por cada 10 µg/m³ de rareza',round(float(np.polyfit(x,r,1)[0]*10),2),'z',round(float(np.corrcoef(x,r)[0,1]*len(x)**.5),2),'n',len(x),'| ≥+8 → Menos',tx(inf(c.uM[c.a-c.n>=8],c.D)))
g=pd.read_csv(AD+'gefs/games.csv',low_memory=False); g=g[(g.season>=2013)&g.home_score.notna()&(g.location=='Home')&g.roof.isin(['outdoors','open'])].reset_index(drop=True)
import re; t=open('e1.py').read(); S0=eval(re.search(r'^S=(dict\(.*?\))$',t,re.M).group(1)); g['a'],g['n']=aire(np.array([S0[h][0] for h in g.home_team]),np.array([S0[h][1] for h in g.home_team]),g.gameday); q=np.where(g.under_odds>0,1+g.under_odds/100,1-100/g.under_odds); q=np.where((q>1.6)&(q<2.4),q,1.909); g['uM']=pago((g.total_line-g.total).values.astype(float),q); f=pd.Series(F(g.season)); print('NFL con aire',g.a.notna().mean().round(3))
regla('E4 NFL PM2,5 ≥ 35,4 → Menos',g.a>=35.4,g.uM,g.gameday,f,g.season); regla('E4 NFL PM2,5 rara ≥ +15 → Menos',g.a-g.n>=15,g.uM,g.gameday,f,g.season); print('   (info) NFL ≥+8 → Menos',tx(inf(g.uM[g.a-g.n>=8],g.gameday)))
u=pd.read_pickle(AD+'trara/uni_x.pkl').reset_index(drop=True); u['a'],u['n']=aire(u.lat.values,u.lon.values,u.d); T=u.op.where(u.op.notna(),u.to); uM=pd.Series(pago((T-u.pts).values.astype(float),np.full(len(u),1.87))); f=u.y.map({2023:1,2024:1,2025:2,2026:3}); print('béisbol uni con aire',u.a.notna().mean().round(3)); regla('E4 BU PM2,5 rara ≥ +15 → Menos',u.a-u.n>=15,uM,u.d,f,u.y); print('   (info) BU ≥+8 → Menos',tx(inf(uM[u.a-u.n>=8],u.d)),'| todos',tx(inf(uM,u.d)))
print(NV)
