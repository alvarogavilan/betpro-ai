from comun import *
import warnings; warnings.filterwarnings('ignore')
# ---------- E1 béisbol universitario: temperatura prevista (GFS víspera) frente a la normal del campo del visitante
u=pd.read_pickle(AD+'trara/uni_x.pkl').reset_index(drop=True); Z=[np.load(AD+f'trara/c{i}.npz',allow_pickle=True) for i in(1,2)]; R=np.concatenate([z['R'] for z in Z]); dia=np.concatenate([z['dia'] for z in Z]); kk=list(Z[0]['k'])
cam=pd.read_csv(AD+'trara/cam.csv'); cam['j']=[kk.index(k) if k in kk else -1 for k in cam.k]; cam=cam[cam.j>=0]
casa=u[(~u.neu.astype(bool))&u.geo_ok].groupby('hid')[['lat','lon']].median(); aj=(u.Tf-u.nor).groupby(u.t.dt.hour).transform('mean')
def nv(a,t):
    if a not in casa.index: return np.nan
    la,lo=casa.loc[a]; d=km(la,lo,cam.lat.values,cam.lon.values); i=d.argmin()
    if d[i]>40: return np.nan
    h=t.hour+t.minute/60+(24 if t.hour<12 else 0); m=abs(dia-t.dayofyear)<=12; p=np.nanmean(R[m][:,:,cam.j.values[i]],0); return np.interp(h,[15,18,21,24,27],p)
u['cv']=[nv(a,t) for a,t in zip(u.aid,u.t)]; u['Dv']=u.Tf-u.cv-aj; u['f']=u.y.map({2023:1,2024:1,2025:2,2026:3}); u['win']=u.ph-u.pa; u['uL']=pago(u.win.astype(float).values,u.qh.values); u['D']=u.d.astype(str); b=(~u.neu.astype(bool))&u.geo_ok
print('béisbol uni: con clima del visitante',u.cv.notna().mean().round(3)); regla('E1 BU frío D≤−10 → gana local',b&(u.Dv<=-10),u.uL,u.D,u.f,u.y); regla('E1 BU calor D≥+10 → gana local',b&(u.Dv>=10),u.uL,u.D,u.f,u.y)
u[['id','cv','Dv']].to_pickle(OU+'bu_choque.pkl')
# ---------- E2 censura
c=cfb(); I=(c['T']-c.H.abs())/2; dog=pd.Series(np.where(c.H<0,c.uV,np.where(c.H>0,c.uL,np.nan)),index=c.index); amb=c.fh|c.fa
regla('E2 NCAAF I≤7 → Más',(I<=7)&amb,c.uO,c.D,c.f,c.temp); regla('E2 NCAAF I≤7 → débil hcp',(I<=7)&amb,dog,c.D,c.f,c.temp)
print('   (info) puntos reales del débil − I, por tramo:',{f'{a}-{b}':(round(float((np.where(c.H<0,c.pa,c.ph)-I)[(I>a)&(I<=b)&amb].mean()),2),int(((I>a)&(I<=b)&amb).sum())) for a,b in((-9,4),(4,7),(7,10),(10,14),(14,20),(20,40))})
# ---------- E5 año pasado
L=pd.concat([c[['temp','h','ph','pa','t','tipo']].set_axis(['y','e','a','b','t','p'],axis=1),c[['temp','a','pa','ph','t','tipo']].set_axis(['y','e','a','b','t','p'],axis=1)]); w=(L.a>L.b).groupby([L.y,L.e]).agg(['mean','size']); w=w[w['size']>=8]['mean'].to_dict()
ph=pd.Series([w.get((y-1,e),np.nan) for y,e in zip(c.temp,c.h)],index=c.index); pa=pd.Series([w.get((y-1,e),np.nan) for y,e in zip(c.temp,c.a)],index=c.index); dif=ph-pa; m=c.fh&c.fa&(c.tipo==2)&(c['sem']<=2)
regla('E5 NCAAF jorn. 1-2, contra el mejor del año pasado',m&(dif.abs()>=.4),pd.Series(np.where(dif>0,c.uV,c.uL),index=c.index),c.D,c.f,c.temp)
g=pd.read_csv(AD+'gefs/games.csv',low_memory=False); g=g[g.home_score.notna()&g.spread_line.notna()&(g.season>=2006)].reset_index(drop=True); X=g
al={'OAK':'LV','SD':'LAC','STL':'LA'}; G0=pd.read_csv(AD+'gefs/games.csv',low_memory=False); po=G0[G0.game_type!='REG']; S={(y,al.get(t,t)) for y,a,h in zip(po.season,po.away_team,po.home_team) for t in(a,h)}
X['f']=np.where(X.season<=2014,1,np.where(X.season<=2019,2,3)); q=lambda s:np.where(s.notna()&(s!=0),np.where(s>0,1+s/100,1-100/s.where(s!=0,1)),1.909); lim=lambda x:np.where((x>1.6)&(x<2.4),x,1.909); mr=(X.home_score-X.away_score-X.spread_line).values.astype(float); X['uL'],X['uV']=pago(mr,lim(q(X.home_spread_odds))),pago(-mr,lim(q(X.away_spread_odds)))
hp=pd.Series([(y-1,al.get(t,t)) in S for y,t in zip(X.season,X.home_team)]); ap=pd.Series([(y-1,al.get(t,t)) in S for y,t in zip(X.season,X.away_team)]); w1=(X.week==1)&(X.game_type=='REG')
regla('E5 NFL jorn. 1, contra el de eliminatorias',w1&(hp!=ap),pd.Series(np.where(hp,X.uV,X.uL)),X.gameday,X.f,X.season)
# ---------- E6 luna llena: fecha de EE. UU. de la luna llena (lunación media, Meeus) − 1 día
def llenas():
    o=set()
    for k in range(70,340):
        T=(k+.5)/1236.85; K=k+.5; J=2451550.09766+29.530588861*K+.00015437*T*T; M=np.radians(2.5534+29.1053567*K); Mp=np.radians(201.5643+385.81693528*K); F=np.radians(160.7108+390.67050284*K)
        J+=-.40614*np.sin(Mp)+.17302*np.sin(M)+.01614*np.sin(2*Mp)+.01043*np.sin(2*F)+.00734*np.sin(Mp-M)-.00515*np.sin(Mp+M); o.add((pd.Timestamp('2000-01-01 12:00')+pd.Timedelta(days=J-2451545)-pd.Timedelta(hours=5)).date())
    return o
LL=llenas(); print('   lunas (control 2024-10-17, 2025-11-05):',pd.Timestamp('2024-10-17').date() in LL,pd.Timestamp('2025-11-05').date() in LL)
vis=pd.Series([(pd.Timestamp(d)+pd.Timedelta(days=1)).date() in LL for d in X.gameday]); regla('E6 NFL víspera de luna llena → local hcp',vis&(X.location=='Home')&(X.season>=2008),X.uL,X.gameday,X.f,X.season)
# ---------- E7 conferencia grande
def gr(k,n,y):
    if n.startswith(('Oregon State','Washington State')): return y<=2023
    if k=='9': return y==2023
    if y<=2010 and n.startswith(('Utah Utes','TCU','BYU')): return False
    if k=='10': return y<=2012
    return k in {'1','2','3','4','5','6','7','8','44','45','52','53','54','55'}
Hh=pd.Series([gr(k,n,y) for k,n,y in zip(c.hconf,c.noml,c.temp)],index=c.index); Aa=pd.Series([gr(k,n,y) for k,n,y in zip(c.aconf,c.nomv,c.temp)],index=c.index); print('   grandes por año:',{y:len(set(c.h[Hh&(c.temp==y)])) for y in(2006,2010,2012,2016,2021,2023,2025)})
nd=c.noml.str.startswith('Notre Dame')|c.nomv.str.startswith('Notre Dame'); regla('E7 NCAAF grande contra pequeña → grande hcp',c.fh&c.fa&(c.tipo==2)&(Hh!=Aa)&~nd,pd.Series(np.where(Hh,c.uL,c.uV),index=c.index),c.D,c.f,c.temp)
# ---------- E3 resaca y E8
B=pd.read_pickle(AD+'mapa/base.pkl'); B=B[B.liga.isin(['mlb','nhl','nba'])&B.ph.notna()].sort_values('t').reset_index(drop=True); B['tipo']=B.tipo.fillna(2)
W={**{x:-3 for x in'Los Angeles|Anaheim|San Diego|San Francisco|Oakland|Sacramento|Seattle|San Jose|Vancouver|Las Vegas|Portland|Inglewood'.split('|')},**{x:-2 for x in'Phoenix|Glendale|Tempe|Denver|Salt Lake City|Calgary|Edmonton'.split('|')},**{x:-1 for x in'St. Louis|Minneapolis|Arlington|Chicago|Milwaukee|Houston|Kansas City|Saint Paul|Dallas|Nashville|Winnipeg|San Antonio|Memphis|New Orleans|Oklahoma City|Austin'.split('|')}}
B['hu']=B.ciu.map(W).fillna(0); B['D']=(B.t-pd.Timedelta(hours=9)).dt.date.astype(str); B['hloc']=(B.t.dt.tz_convert('America/New_York').dt.hour+B.hu)
L=pd.concat([B[['liga','t','h','ciu','hu']].rename(columns={'h':'e'}).assign(i=B.index,c=1),B[['liga','t','a','ciu','hu']].rename(columns={'a':'e'}).assign(i=B.index,c=0)]).sort_values('t'); Q=L.groupby(['liga','e']); 
for k in('t','ciu','hu','c'): L['p_'+k]=Q[k].shift()
for s,k in(('h',1),('a',0)):
    z=L[L.c==k].set_index('i')
    for v in('t','ciu','hu','c'): B[f'{s}_{v}']=z['p_'+v]
FI={'Las Vegas','Miami','Bronx','Queens','New York','Brooklyn','Los Angeles','Chicago','New Orleans','Atlanta','Paradise'}
gh=(B.t-B.h_t).dt.total_seconds()/3600; ga=(B.t-B.a_t).dt.total_seconds()/3600; B['uh'],B['ua']=pago((B.ph-B.pa).values.astype(float),B.mh.values),pago((B.pa-B.ph).values.astype(float),B.ma.values)
rh=(gh<=24.01)&(B.h_c==0)&B.h_ciu.isin(FI); ra=(ga<=24.01)&(B.a_c==0)&B.a_ciu.isin(FI); una=rh!=ra; ur=pd.Series(np.where(rh,B.ua,B.uh)); y=B.t.dt.year
fm=y.map(lambda v:1 if v<=2020 else 2 if v<=2023 else 3); M=B.liga=='mlb'; regla('E3 MLB resaca → en contra',M&una,ur,B.D,fm,y); regla('E3 MLB resaca y hoy antes de las 16 → en contra',M&una&(B.hloc<16)&(B.hloc>=9),ur,B.D,fm,y)
fn=y.map(lambda v:0 if v<=2022 else 1 if v<=2024 else 2 if v==2025 else 3); regla('E3 NHL resaca → en contra',(B.liga=='nhl')&una,ur,B.D,fn,y)
N=B.liga=='nba'; mg=(B.ph-B.pa+B.sp).values.astype(float); uv=pd.Series(pago(-mg,np.where(B.qa.between(1.7,2.2),B.qa,1.909))); d1=(pd.to_datetime(B.D)-pd.to_datetime((B.h_t-pd.Timedelta(hours=9)).dt.date.astype(str).where(B.h_t.notna()))).dt.days; dv=(pd.to_datetime(B.D)-pd.to_datetime((B.a_t-pd.Timedelta(hours=9)).dt.date.astype(str).where(B.a_t.notna()))).dt.days
fb=y.map(lambda v:1 if v<=2017 else 2 if v<=2021 else 3); regla('E8 NBA local b2b vuelve del oeste → visitante',N&(d1==1)&(B.h_c==0)&(B.hu-B.h_hu).isin([1,2])&dv.isin([2,3]),uv,B.D,fb,y)
print(NV)
