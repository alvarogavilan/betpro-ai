"""Ideas P01-P21: marca los partidos. Uso: python3 -I partidos.py <dir trabajo> <dir tm>  → W/M.pkl (una fila por idea, partido y lado)"""
import sys,re,numpy as np,pandas as pd
from collections import defaultdict,deque,Counter
W,TM=sys.argv[1:3]
G=pd.read_pickle(W+'/B.pkl'); g=pd.read_pickle(W+'/games.pkl'); O=pd.read_pickle(W+'/onces.pkl'); E=pd.read_pickle(W+'/ev.pkl')
P=pd.read_csv(TM+'/players.csv.gz',usecols=['player_id','country_of_citizenship','date_of_birth','international_caps']).set_index('player_id')
R=[]                                   # (idea, fila de G, lado del equipo marcado: 1 local, -1 visitante, 0 partido)
def pon(k,i,l=0): R.append((k,int(i),l))
D=pd.Timedelta
# ── tabla: P01 empate que vale a los dos, P13 campeón ayer
U_={'E0':7,'E1':6,'E2':6,'E3':7,'EC':7,'SC1':4,'SC2':4,'SC3':4,'SP1':7,'SP2':6,'D1':7,'D2':3,'I1':7,'I2':8,'F1':5,'F2':5,'N1':8,'P1':5,'T1':4}
R_={'E0':3,'E1':3,'E2':4,'E3':2,'EC':4,'SC1':1,'SC2':1,'SC3':1,'SP1':3,'SP2':4,'D1':3,'D2':3,'I1':3,'I2':4,'F1':3,'F2':3,'N1':3,'P1':3,'T1':3}
AUTO={'E1':2,'E2':2,'E3':3,'SP2':2,'D2':2,'I2':2,'F2':2,'EC':1}
for (dv,s),t in G[G['div'].isin(U_)&(G.fecha>='2012-07-01')].groupby(['div','temp']):
    if s=='2026-2027': continue
    tot=pd.concat([t.h,t.a]).value_counts().to_dict(); eq=list(tot); pt=dict.fromkeys(eq,0); ju=dict.fromkeys(eq,0); camp=None; hecho=False; N=len(eq)
    ks=sorted({1,U_[dv]}|({AUTO[dv]} if dv in AUTO else set()))
    for d,x in t.groupby('fecha'):
        re_={q:tot[q]-ju[q] for q in eq}; mx={q:pt[q]+3*re_[q] for q in eq}
        for i,h,a in zip(x.index,x.h,x.a):
            if camp in (h,a) and not hecho: pon('P13',i,1 if h==camp else -1); hecho=True
            if re_[h]>3 or re_[a]>3: continue
            def aseg(q,rv,p,prv,k):       # con p puntos hoy y sin sumar más, ¿acaba entre los k primeros pase lo que pase? (empates en contra)
                return sum((prv if o==rv else mx[o])>=p for o in eq if o!=q)<k
            v=[]
            for q,rv in((h,a),(a,h)):
                pe=pt[rv]+1+3*(re_[rv]-1); pv=pt[rv]+3+3*(re_[rv]-1)
                v.append(any(aseg(q,rv,pt[q]+1,pe,k) and not aseg(q,rv,pt[q],pv,k) for k in ks+[N-R_[dv]]))
            if all(v): pon('P01',i)
            v=[]                          # versión amplia: a igualdad de puntos con terceros no se cuenta en contra
            for q,rv in((h,a),(a,h)):
                pe=pt[rv]+1+3*(re_[rv]-1); pv=pt[rv]+3+3*(re_[rv]-1)
                v.append(any(aseg(q,rv,pt[q]+1.5,pe,k) and not aseg(q,rv,pt[q],pv,k) for k in ks+[N-R_[dv]]))
            if all(v): pon('P01b',i)
        for h,a,b,c in zip(x.h,x.a,x.gh,x.ga):
            pt[h]+=3 if b>c else b==c; pt[a]+=3 if c>b else b==c; ju[h]+=1; ju[a]+=1
        if camp is None:
            o=sorted(eq,key=lambda q:-pt[q])
            if pt[o[0]]>max(pt[q]+3*(tot[q]-ju[q]) for q in o[1:]): camp=o[0]
# ── filiales y descanso tras parón
fil={'Barcelona B','Villarreal B','Sociedad B','Sevilla B','Real Madrid B','Ath Bilbao B'}
for i,h,a in G[G['div'].eq('SP2')&(G.fecha>='2012-07-01')][['h','a']].itertuples():
    if h in fil: pon('P16',i,1)
    if a in fil: pon('P16',i,-1)
eu=G[~G['div'].str.startswith('X_')&(G.fecha>='2012-07-01')]; vist=defaultdict(lambda:None); par={}
for i,dv,f,h,a in eu[['div','fecha','h','a']].itertuples():
    u=[vist[dv,h],vist[dv,a]]; vist[dv,h]=vist[dv,a]=f
    if all(z is not None and 10<=(f-z).days<=22 for z in u) and ((f.month in(9,10,11) and 5<=f.day<=28) or (f.month==3 and f.day>=20) or (f.month==4 and f.day<=8)): pon('P21',i); par[i]=1
# ── árbitro que debuta
vis={}; ini=G[G.tref.notna()|G.ref.notna()].groupby('div').fecha.min()
for i,dv,f,t1,t2 in G[['div','fecha','tref','ref']].itertuples():
    r=t1 if isinstance(t1,str) else None; r2=t2 if isinstance(t2,str) else None
    if dv in('E1','E2','E3','EC','SC1','SC2','SC3'): r=r2
    if not r: continue
    r=r.strip().lower()
    if (dv,r) not in vis:
        vis[dv,r]=f
        if f>=ini[dv]+D(days=730) and not(dv in('E1','E2','E3','EC','SC1','SC2','SC3') and f<pd.Timestamp('2012-07-01')): pon('P17',i)
# ── Transfermarkt: calendario completo de cada club
T=g[['game_id','competition_id','round','date','home_club_id','away_club_id','home_club_goals','away_club_goals','home_club_manager_name','away_club_manager_name','aggregate']].copy()
gi=dict(zip(g.index,g.game_id)); G['gid']=G.tm.map(lambda x:gi.get(int(x)) if x==x else np.nan)
tm=G[G.gid.notna()&(G.fecha>='2012-07-01')]; fila=dict(zip(tm.gid.astype(int),tm.index))
pro=set(E.game_id[E.minute>90])|set(E.game_id[E.type=='Shootout']); cal=defaultdict(list); fin={}
copas={'CDR','CIT','DFB','DKP','CGB','FAC','GRP','NLP','RUP','SFA','UKRP','POCP','CL','EL','UCOL','CIT'}; supe={'BESC','DFL','FRCH','GBCS','NLSC','POSU','RUSS','SCI','SUC','UKRS','USC'}
ult=T[T.competition_id.isin(copas)&T['round'].eq('Final')]
finales=defaultdict(list); gana=defaultdict(list)
for q in ult.itertuples():
    for c in(q.home_club_id,q.away_club_id): finales[c].append(q.date)
for q in pd.concat([ult,T[T.competition_id.isin(supe)&T['round'].astype(str).str.contains('Final|final')&~T['round'].astype(str).str.contains('Semi')]]).itertuples():
    if q.home_club_goals!=q.away_club_goals: gana[q.home_club_id if q.home_club_goals>q.away_club_goals else q.away_club_id].append(q.date)
for q in T.sort_values('date').itertuples():
    for l,c,rv in((1,q.home_club_id,q.away_club_id),(-1,q.away_club_id,q.home_club_id)): cal[c].append((q.date,q.game_id,rv,q.competition_id))
desc={}; T_h=dict(zip(T.game_id,T.home_club_id))
for c,v in cal.items():
    for j,(d,gm,rv,cp) in enumerate(v):
        i=fila.get(gm)
        if i is None: continue
        l=1 if T_h.get(gm)==c else -1
        if j:
            d0,g0,_,_=v[j-1]; desc[gm,c]=(d-d0).days
            if g0 in pro and (d-d0).days<=4: pon('P07',i,l)
        if any(1<=(x-d).days<=6 for x in finales.get(c,[])): pon('P05',i,l)
        if any(1<=(d-x).days<=6 for x in gana.get(c,[])): pon('P06',i,l)
        if l==1 and any(a==rv and 1<=(d-b).days<=14 for b,_,a,_ in v[max(0,j-6):j]): pon('P10',i)
# ── aplazados
T['jor']=pd.to_numeric(T['round'].astype(str).str.extract(r'^(\d+)\. Matchday')[0],errors='coerce'); S=g.season
med=T.assign(s=S).groupby(['competition_id','s','jor']).date.transform('median')
for gm in T.game_id[(T.date-med)>=D(days=21)]:
    if gm in fila: pon('P14',fila[gm])
# ── entrenador contra su ex
hist=defaultdict(dict)
for q in T.sort_values('date').itertuples():
    for l,c,rv,m in((1,q.home_club_id,q.away_club_id,q.home_club_manager_name),(-1,q.away_club_id,q.home_club_id,q.away_club_manager_name)):
        if not isinstance(m,str): continue
        z=hist[m].get(rv)
        if z and z[0]>=20 and (q.date-z[1]).days<=1100 and q.game_id in fila: pon('P15',fila[q.game_id],l)
        y=hist[m].setdefault(c,[0,q.date]); y[0]+=1; y[1]=q.date
# ── onces: porteros, bajas, sanciones, cambios, viajeros, edad, estrella vendida
lin=O[O.game_id.isin(fila)]; tit=lin[lin.tit].groupby(['game_id','club_id']).player_id.agg(list).to_dict(); gk=lin[lin.tit&lin.gk].groupby(['game_id','club_id']).player_id.first().to_dict(); conv=lin.groupby(['game_id','club_id']).player_id.agg(set).to_dict()
og=O[O.tit&O.gk].merge(T[['game_id','date']],on='game_id'); jp=defaultdict(list)
for p,c,d in zip(og.player_id,og.club_id,og.date): jp[p,c].append(d)
C=E[E.type=='Cards']; des=C.description.astype(str); roja=des.str.contains('ed card|econd yellow'); am=des.str.contains('ellow card')&~roja
rj=set(zip(C.game_id[roja],C.player_id[roja])); ay=set(zip(C.game_id[am],C.player_id[am]))
CIC={'SP1':(5,10,15),'I1':(5,10,14,17),'P1':(5,9),'D1':(5,10,15),'E0':(5,10),'B1':(5,10),'N1':(5,10),'T1':(4,8,12)}
pais=P.country_of_citizenship.to_dict(); caps=P.international_caps.fillna(0).to_dict(); nac=pd.to_datetime(P.date_of_birth,errors='coerce').to_dict()
AFR=set("Nigeria,Senegal,Ghana,Morocco,Cote d'Ivoire,Cameroon,Algeria,Mali,DR Congo,Tunisia,Cape Verde,South Africa,Guinea,Burkina Faso,Gabon,Togo,Egypt,Zambia,Angola,Equatorial Guinea,Congo,Benin,Mauritania,Guinea-Bissau,The Gambia,Gambia,Zimbabwe,Mozambique,Uganda,Madagascar,Sierra Leone,Comoros,Namibia,Tanzania,Ethiopia,Sudan,Libya".split(','))
ASI=set("Japan,Korea, South|Australia,Iran,Saudi Arabia,Qatar,Iraq,Uzbekistan,Jordan,Oman,China,United Arab Emirates".replace('Korea, South|','Korea_South,').split(','))|{'Korea, South'}
AME=set("Brazil,Argentina,Colombia,Uruguay,Chile,Paraguay,Ecuador,Peru,Venezuela,Bolivia,Mexico,United States,Canada,Costa Rica,Honduras,Panama,Jamaica".split(','))
LEJ=AFR|ASI|AME
VENT=[('2013-01-12','2013-02-10',AFR),('2015-01-05','2015-02-08',AFR),('2015-01-02','2015-01-31',ASI),('2017-01-07','2017-02-05',AFR),('2018-12-29','2019-02-01',ASI),('2022-01-03','2022-02-06',AFR),('2024-01-03','2024-02-11',AFR),('2024-01-03','2024-02-10',ASI),('2025-12-15','2026-01-18',AFR)]
VENT=[(pd.Timestamp(a),pd.Timestamp(b),s) for a,b,s in VENT]
CUART=[('2014-08-01','2014-09-10',"Germany,Argentina,Netherlands,Brazil,Colombia,Costa Rica,Belgium,France"),('2016-08-01','2016-09-10',"Portugal,France,Wales,Germany,Italy,Belgium,Iceland,Poland"),('2018-08-01','2018-09-10',"France,Croatia,Belgium,England,Russia,Sweden,Brazil,Uruguay"),('2021-08-01','2021-09-10',"Italy,England,Spain,Denmark,Switzerland,Belgium,Czech Republic,Ukraine,Argentina,Brazil"),('2022-12-20','2023-01-20',"Argentina,France,Croatia,Morocco,Netherlands,England,Brazil,Portugal"),('2024-08-01','2024-09-10',"Spain,England,France,Netherlands,Germany,Portugal,Switzerland,Türkiye,Turkey,Argentina,Colombia,Uruguay,Canada")]
CUART=[(pd.Timestamp(a),pd.Timestamp(b),set(s.split(','))) for a,b,s in CUART]
tr=pd.read_csv(TM+'/transfers.csv.gz',usecols=['player_id','transfer_date','from_club_id','to_club_id','transfer_fee','market_value_in_eur'],parse_dates=['transfer_date']); ven=defaultdict(list)
for q in tr.itertuples(): ven[q.from_club_id].append((q.transfer_date,q.player_id,q.market_value_in_eur or 0))
val=pd.read_csv(TM+'/player_valuations.csv.gz',usecols=['player_id','date','market_value_in_eur'],parse_dates=['date']).sort_values('date'); vj={p:(x.date.values,x.market_value_in_eur.values) for p,x in val.groupby('player_id')}
def vale(p,d):
    z=vj.get(p)
    if z is None: return 0
    k=np.searchsorted(z[0],np.datetime64(d)); return z[1][k-1] if k else 0
H=defaultdict(list); ny=defaultdict(int); cuen={}; ngk={}
lg=T[T.game_id.isin(fila)].assign(s=S).sort_values('date')
for q in lg.itertuples():
    i=fila[q.game_id]; dv=G.at[i,'div']; res={}
    for l,c in((1,q.home_club_id),(-1,q.away_club_id)):
        x=tit.get((q.game_id,c)); v=H[c]
        if not x or len(x)<10: continue
        r=dict(viaj=0,cuart=0,falt=0,edad=np.nan)
        if len(v)>=10:
            co=Counter(p for _,_,o,_ in v[-10:] for p in o); hab=[p for p,n in co.items() if n>=5]; sc=conv.get((q.game_id,c),set())
            r['viaj']=sum(pais.get(p) in LEJ and caps.get(p,0)>=10 for p in hab)
            for a,b,s in VENT:
                if a<=q.date<=b: r['falt']+=sum(pais.get(p) in s and p not in sc for p in hab)
            for a,b,s in CUART:
                if a<=q.date<=b and sum(a<=w[0]<=b for w in v[-5:])<3: r['cuart']=sum(pais.get(p) in s and caps.get(p,0)>=15 for p in hab)
            d0,g0,_,s0=v[-1]; san=[p for p in hab if p not in sc and ((g0,p) in rj or (s0==q.s and (g0,p) in ay and ny[p,q.s] in CIC.get(dv,())))]
            if len(san)>=2: pon('P11',i,l)
            mv=sorted(hab,key=lambda p:-vale(p,q.date))[:2]
            if any(p in mv and 0<=(q.date-d).days<=10 for d,p,_ in ven.get(c,[])): pon('P12',i,l)
            k=gk.get((q.game_id,c)); kk=[a[3] for a in ngk.get(c,[])[-20:]]
            if k and len(kk)>=15:
                h,n=Counter(kk).most_common(1)[0]
                if h!=k and n>=.6*len(kk) and h in kk[-3:]:
                    pon('P03',i,l); cuen[i,l]=1
                    if not any(0<(q.date-d).days<=365 for d in jp[k,c]): pon('P04',i,l)
            if s0==q.s and len(set(x)-set(v[-1][2]))>=6: pon('P20',i,l)
        ed=[(q.date-nac[p]).days/365.25 for p in x if p in nac and nac[p]==nac[p]]; r['edad']=np.mean(ed) if len(ed)>8 else np.nan
        res[l]=r; r['des']=desc.get((q.game_id,c),99); r['c']=c; r['gap']=(q.date-v[-1][0]).days if v else 0
    if len(res)==2:
        for l in(1,-1):
            a,b=res[l],res[-l]
            if a['falt']-b['falt']>=2: pon('P08',i,l)
            if a['cuart']>=4 and a['cuart']-b['cuart']>=3: pon('P19',i,l)
            if i in par and a['viaj']-b['viaj']>=3: pon('P09',i,l)
            if a['edad']>=29 and a['des']<=3 and b['des']>=5: pon('P18',i,l)
    for l,c in((1,q.home_club_id),(-1,q.away_club_id)):
        x=tit.get((q.game_id,c))
        if x: H[c].append((q.date,q.game_id,x,q.s)); ngk.setdefault(c,[]).append((q.date,0,0,gk.get((q.game_id,c)))); 
        for p in conv.get((q.game_id,c),()): ny[p,q.s]+=(q.game_id,p) in ay
R=pd.DataFrame(R,columns=['k','i','l']).drop_duplicates(); R.to_pickle(W+'/M.pkl'); G.to_pickle(W+'/B2.pkl'); print(R.groupby('k').size().to_string())
