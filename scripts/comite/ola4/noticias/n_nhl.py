import sys,glob; sys.path.insert(0,'/home/user/ag_datos/ola4/noticias'); from com import *
R='/home/user/ag_datos/'; W=R+'ola4/noticias/dat/'
P=[]
for f in sorted(glob.glob(R+'ola2_inventor_deportes/sdv/nhl_*.parquet')):
    d=pd.read_parquet(f,columns=['game_id','season','game_date','team_abbrev','home_away','player_id','toi','points','position']); d=d[(d.position!='G')&d.toi.notna()]
    s=d.toi.astype(str).str.split(':',expand=True); d['m']=pd.to_numeric(s[0],errors='coerce')+pd.to_numeric(s[1],errors='coerce')/60; d=d[d.m>0]
    for (g,e),x in d.groupby(['game_id','team_abbrev']): P.append((str(x.game_date.iloc[0])[:10],int(g),int(x.season.iloc[0]),e,x.home_away.iloc[0],dict(zip(x.player_id,zip(x.m,x.points.fillna(0))))))
P.sort(key=lambda p:(p[0],p[1])); S={}; H={}
for t,g,s,e,ha,j in P:
    if (g//10000)%100 not in(2,3): continue
    h=H.setdefault((s,e),dict(l=[],t=[],p={})); n=len(h['l']); T=pd.Timestamp(t); r=dict(N1=0,N2=0,N3=0,N4=0)
    if n>=10:
        for i,(pj,m,pt,ult,hab) in h['p'].items():
            aus=n-1-ult; est=pj>=8 and m/pj>=18 and pt/pj>=.9
            if i not in j:
                if est and n>=15 and aus==0: r['N1']=1
                elif est and n>=15 and (T-h['t'][ult]).days<=30: r['N2']=1
                if hab and aus<=2: r['N4']+=1
            elif est and n>=15 and aus>=5: r['N3']=1
    S[t,e]=(ha,g,r); h['l'].append(set(j)); h['t'].append(T)
    for i,(m,pt) in j.items():
        x=h['p'].setdefault(i,[0,0.,0.,0,False]); x[0]+=1; x[1]+=m; x[2]+=pt; x[3]=n; u=h['l'][-10:]; x[4]=x[1]/x[0]>=14 and len(u)>=8 and sum(i in z for z in u)>=.7*len(u)
# líneas
dec=lambda a:np.where(a.abs()>=100,np.where(a>0,1+a/100,1+100/a.abs()),np.nan); num=lambda s:pd.to_numeric(s,errors='coerce')
TM={'Anaheim':'ANA','Arizona':'ARI','Phoenix':'PHX','Atlanta':'ATL','Boston':'BOS','Buffalo':'BUF','Calgary':'CGY','Carolina':'CAR','Chicago':'CHI','Colorado':'COL','Columbus':'CBJ','Dallas':'DAL','Detroit':'DET','Edmonton':'EDM','Florida':'FLA','LosAngeles':'LAK','Minnesota':'MIN','Montreal':'MTL','Nashville':'NSH','NewJersey':'NJD','NYIslanders':'NYI','NYRangers':'NYR','Ottawa':'OTT','Philadelphia':'PHI','Pittsburgh':'PIT','SanJose':'SJS','SeattleKraken':'SEA','Seattle':'SEA','St.Louis':'STL','StLouis':'STL','TampaBay':'TBL','Tampa':'TBL','Toronto':'TOR','Vancouver':'VAN','Vegas':'VGK','Washington':'WSH','Winnipeg':'WPG','WinnipegJets':'WPG','ArizonaCoyotes':'ARI','NewYorkIslanders':'NYI','NewYorkRangers':'NYR'}
L=[]
for f in sorted(glob.glob(R+'sbr/html/sbr_html/nhl-odds-*.html')):
    y=int(f.split('odds-')[1][:4]); 
    if y<2009: continue
    x=pd.read_html(f)[0].iloc[1:].reset_index(drop=True); x=x[num(x[0]).notna()].reset_index(drop=True); v=x.iloc[0::2].reset_index(drop=True); h=x.iloc[1::2].reset_index(drop=True); a=num(v[0]).astype(int); b=x.shape[1]; co=12 if b>=16 else b-2
    yy=np.where((a>=800)&(y!=2021 or True)&(f.find('odds-2021.html')<0),y,y+1) if f.find('odds-2021.html')<0 else np.full(len(a),2021)
    if y==2019: yy=np.where((a>=800)&(a>=1000),2019,2020)
    L.append(pd.DataFrame(dict(t=[f'{p}-{q0//100:02d}-{q0%100:02d}' for p,q0 in zip(yy,a)],an=v[3],hn=h[3],pa=num(v[7]),ph=num(h[7]),ca=num(v[9]),ch=num(h[9]),to=num(v[co]),qu=num(h[co+1]))))
L=pd.concat(L); L['a']=L.an.astype(str).str.replace(' ','').map(TM); L['h']=L.hn.astype(str).str.replace(' ','').map(TM); print('equipos sin nombre',set(L.an[L.a.isna()])); L['qa'],L['qh'],L['qu']=dec(L.ca),dec(L.ch),dec(L.qu); L=L[L.t<'2022-12-31']
E=pd.read_pickle(R+'mapa/base.pkl'); E=E[(E.liga=='nhl')].copy(); E['t']=(pd.to_datetime(E.t,utc=True)-pd.Timedelta(hours=7)).dt.strftime('%Y-%m-%d'); E=E[E.t>='2023-01-01']
EN={v:k for k,v in {'ANA':'Anaheim Ducks','ARI':'Arizona Coyotes','BOS':'Boston Bruins','BUF':'Buffalo Sabres','CGY':'Calgary Flames','CAR':'Carolina Hurricanes','CHI':'Chicago Blackhawks','COL':'Colorado Avalanche','CBJ':'Columbus Blue Jackets','DAL':'Dallas Stars','DET':'Detroit Red Wings','EDM':'Edmonton Oilers','FLA':'Florida Panthers','LAK':'Los Angeles Kings','MIN':'Minnesota Wild','MTL':'Montreal Canadiens','NSH':'Nashville Predators','NJD':'New Jersey Devils','NYI':'New York Islanders','NYR':'New York Rangers','OTT':'Ottawa Senators','PHI':'Philadelphia Flyers','PIT':'Pittsburgh Penguins','SJS':'San Jose Sharks','SEA':'Seattle Kraken','STL':'St. Louis Blues','TBL':'Tampa Bay Lightning','TOR':'Toronto Maple Leafs','VAN':'Vancouver Canucks','VGK':'Vegas Golden Knights','WSH':'Washington Capitals','WPG':'Winnipeg Jets'}.items()}
EN.update({'Utah Hockey Club':'UTA','Utah Mammoth':'UTA'}); E['hn0']=E.hn; E['h']=E.hn.map(EN); E['a']=E.an.map(EN); print('ESPN sin nombre',set(E.hn0[E.h.isna()]),'ejemplo mh',E.mh.head(3).tolist())
E['qh'],E['qa']=(E.mh,E.ma) if E.mh.median()<20 and E.mh.min()>=1 else (dec(E.mh),dec(E.ma)); D=pd.concat([L[['t','h','a','ph','pa','qh','qa','to','qu']],E[['t','h','a','ph','pa','qh','qa','to','qu']]]).dropna(subset=['h','a']).drop_duplicates(['t','h','a']).reset_index(drop=True)
D['to']=D.to.where(D.to.between(4,9)); m=1/D.qa+1/D.qh; D.loc[~m.between(1.,1.10),['qa','qh']]=np.nan
D['con']=[(t,h) in S and (t,a) in S and S[t,h][1]==S[t,a][1] for t,h,a in zip(D.t,D.h,D.a)]; y=D.t.str[:4].astype(int)+(D.t.str[5:7].astype(int)>=8); D['y']=y; print('partidos',len(D),'con ganador',D.qh.notna().sum(),'total',D.to.notna().sum(),'con caja',D.con.sum(),'Brier',((1/D.qh/m-(D.ph>D.pa))**2)[D.qh.notna()].mean().round(4)); print(D[D.con].groupby('y')[['qh','to']].count().T.to_string())
D=D[D.con].reset_index(drop=True); D['fase']=np.where(D.y<=2016,1,np.where(D.y<=2021,2,3)); D['faseT']=D.fase; D['dia']=D.t; g=D.ph>D.pa
D['uH']=np.where(D.qh.isna(),np.nan,np.where(g,D.qh-1,-1)); D['uA']=np.where(D.qa.isna(),np.nan,np.where(~g,D.qa-1,-1)); D['uU']=liq((D.to-D.ph-D.pa).values,q(D.qu).values)
Z={k:(np.array([S[t,h][2][k] for t,h in zip(D.t,D.h)]),np.array([S[t,a][2][k] for t,a in zip(D.t,D.a)])) for k in('N1','N2','N3','N4')}; A=[]
for k,n in dict(N1='N1 estrella falta nueva',N2='N2 estrella sigue fuera',N3='N3 estrella vuelve',N4='N4 ≥4 bajas').items():
    a,b=Z[k]
    if k=='N4': a,b=(a>=4)&(b<=1),(b>=4)&(a<=1)
    A.append(junta(D,a>0,b>0,n))
A=pd.concat(A); A.to_pickle(W+'A_nhl.pkl'); tabla(A,sys.argv[1:])
