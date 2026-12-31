from equipo import *
L=lambda *x:B.liga.isin(x); R=B.reg
# --- P26-P28 en contra de los peores
fin=B.groupby(['liga','temp']).fl.transform('max')
finreg=B.fl.where(R).groupby([B.liga,B.temp]).transform('max')
def peores(liga,k,desde_dias,minj):
    H=[];A=[]
    x=B[L(liga)&R&((finreg-B.fl).dt.days<=desde_dias)]
    for t_,g in x.groupby('temp'):
        for d,gg in g.groupby('fl'):
            u=long[(long.liga==liga)&(long.temp==t_)&(long.fl<d)].groupby('eq').agg(n=('g','size'),p=('g','mean')); u=u[u.n>=minj]
            if len(u)<20: continue
            pe=set(u.p.nsmallest(k).index); H+=list(gg.index[gg.h.isin(pe)&~gg.a.isin(pe)]); A+=list(gg.index[gg.a.isin(pe)&~gg.h.isin(pe)])
    return B.index.isin(H),B.index.isin(A)
s=lambda m:pd.Series(m,index=B.index)
h,a=peores('nhl',4,21,50); prueba('P26 NHL contra los 4 peores, 3 últimas semanas',[(s(h),'a_ml'),(s(a),'h_ml')])
h,a=peores('mlb',3,30,100); prueba('P28 MLB contra los 3 peores, último mes',[(s(h),'a_ml'),(s(a),'h_ml')])
ag=L('mlb')&(B.fl.dt.month==8)&(B.fl.dt.day<=14); mh=ag&(B.h_pct<.45)&(B.a_pct>=.45); ma=ag&(B.a_pct<.45)&(B.h_pct>=.45)
prueba('P27 MLB contra vendedores 1-14 agosto',[(mh,'a_ml'),(ma,'h_ml')]); prueba('P27b MLB vendedores agosto → Más',[(mh|ma,'mas')])
# --- P30 fiesta: día después de ganar la división
DIV={'AL East':'Yankees|Red Sox|Orioles|Rays|Blue Jays','AL Central':'White Sox|Guardians|Indians|Tigers|Royals|Twins','AL West':'Astros|Angels|Athletics|Mariners|Rangers','NL East':'Braves|Marlins|Mets|Phillies|Nationals','NL Central':'Cubs|Reds|Brewers|Pirates|Cardinals','NL West':'Diamondbacks|Rockies|Dodgers|Padres|Giants'}
nom=pd.concat([B[L('mlb')][['h','hn']].set_axis(['e','n'],axis=1),B[L('mlb')][['a','an']].set_axis(['e','n'],axis=1)]).drop_duplicates('e').set_index('e').n
dv={e:d for e,n in nom.items() for d,x in DIV.items() if any(n.endswith(y) for y in x.split('|'))}
F=[]
lm=long[(long.liga=='mlb')&long.reg]
for (t_,),g in lm.groupby(['temp']):
    N=60 if t_==2020 else 162
    for d in DIV:
        eq=[e for e in dv if dv[e]==d]; z=g[g['eq'].isin(eq)]
        for f in sorted(z.fl.unique()):
            if (z.fl.max()-f).days>45: continue
            u=z[z.fl<=f].groupby('eq').g.agg(['sum','size'])
            if len(u)<4: continue
            o=u['sum'].sort_values(ascending=False); l=o.index[0]; mx=max(u['sum'][e]+N-u['size'][e] for e in o.index[1:])
            if o.iloc[0]>mx:
                nx=z[(z['eq']==l)&(z.fl>f)].sort_values('t')
                if len(nx): F.append((nx.i.iloc[0],l,(nx.fl.iloc[0]-f).days,t_))
                break
F=[x for x in F if x[2]<=2]; print('divisiones ganadas',len(F))
ih=s(B.index.isin([i for i,l,_,_ in F if B.h[i]==l])); ia=s(B.index.isin([i for i,l,_,_ in F if B.a[i]==l]))
prueba('P30 MLB contra el que ayer ganó la división',[(ih,'a_ml'),(ia,'h_ml')]); prueba('P30b MLB día de resaca → Menos',[(ih|ia,'menos')])
# --- P37 anillos
CH={'nba':{2013:'Heat',2014:'Spurs',2015:'Warriors',2016:'Cavaliers',2017:'Warriors',2018:'Warriors',2019:'Raptors',2020:'Lakers',2021:'Bucks',2022:'Warriors',2023:'Nuggets',2024:'Celtics',2025:'Thunder'},
 'nhl':{2019:'Blues',2020:'Lightning',2021:'Lightning',2022:'Avalanche',2023:'Golden Knights',2024:'Panthers',2025:'Panthers'},
 'mlb':{2017:'Cubs',2018:'Astros',2019:'Red Sox',2020:'Nationals',2021:'Dodgers',2022:'Braves',2023:'Astros',2024:'Rangers',2025:'Dodgers',2026:'Dodgers'},
 'nfl':{2006:'PIT',2007:'IND',2008:'NYG',2009:'PIT',2010:'NO',2011:'GB',2012:'NYG',2013:'BAL',2014:'SEA',2015:'NE',2016:'DEN',2017:'NE',2018:'PHI',2019:'NE',2020:'KC',2021:'TB',2022:'LA',2023:'KC',2024:'KC',2025:'PHI'}}
ix=[]
for l,x in CH.items():
    for t_,n in x.items():
        q=B[L(l)&R&(B.temp==t_)&(B.hn.str.endswith(n) if l!='nfl' else B.hn.eq(n))]
        if len(q): ix.append(q.index[0])
m=s(B.index.isin(ix)); prueba('P37 anillos: contra el campeón (hándicap NBA/NFL, ganador NHL/MLB)',[(m&L('nba','nfl'),'a_sp'),(m&L('nhl','mlb'),'a_ml')])
# --- P39 día de colegio
fest=((B.fl.dt.month==12)&(B.fl.dt.day>=20))|((B.fl.dt.month==1)&(B.fl.dt.day<=2)); torneo=(B.fl.dt.month==3)|((B.fl.dt.month==11)&(B.fl.dt.day.between(20,30))&(B.dow>=2))
col=(B.dow<=4)&(B.hl<13)&(B.hl>=8)&~fest&~torneo&~B.neu
for l in('ncaab','ncaaw','wnba'): prueba(f'P39 día de colegio {l} → Menos',[(L(l)&col,'menos')])
prueba('P39 junto → Menos',[(L('ncaab','ncaaw','wnba')&col,'menos')])
prueba('P40 NHL inicio <=14:00 → Menos',[(L('nhl')&R&(B.hl<=14)&(B.hl>8),'menos')])
oe=B.tza.isin([P,M]); m=L('ncaab')&oe&(B.hla<=10.5)&(B.hla>5)
prueba('P41 NCAAB visitante del oeste a <=10:30 de su cuerpo: en contra',[(m,'h_sp')]); prueba('P41b → Menos',[(m,'menos')])
prueba('P42 NHL inicio >=21:30 cuerpo del visitante → Menos',[(L('nhl')&R&(B.hla>=21.5),'menos')]); prueba('P42 NCAAB inicio >=21:30 cuerpo del visitante → Menos',[(L('ncaab')&(B.hla>=21.5),'menos')])
# --- P43 cambio de hora (2.º domingo marzo, 1.º noviembre, EE. UU.) domingo y lunes
def dst(y): 
    a=pd.Timestamp(y,3,1); a+=pd.Timedelta(days=(6-a.dayofweek)%7+7); b=pd.Timestamp(y,11,1); b+=pd.Timedelta(days=(6-b.dayofweek)%7); return [a,a+pd.Timedelta(days=1),b,b+pd.Timedelta(days=1)]
D_=set(sum([dst(y) for y in range(2006,2027)],[])); m=B.fl.isin(D_)
prueba('P43 NFL domingo-lunes de cambio de hora → Menos',[(L('nfl')&m,'menos')]); prueba('P43 NHL cambio de hora → Menos',[(L('nhl')&m,'menos')])
# --- P44 mismo rival seguido
mr=(B.h_p_riv==B.a)&(B.a_p_riv==B.h)&R
prueba('P44 NHL mismo rival dos seguidos → 2.º Menos',[(L('nhl')&mr,'menos')]); prueba('P44 NBA mismo rival dos seguidos → 2.º Menos',[(L('nba')&mr,'menos')])
# --- P45 primer partido en casa tras >=9 fuera
q=long.copy(); q['rf']=q.groupby(['liga','temp','eq']).casa.transform(lambda x:(x==0).groupby((x!=0).cumsum()).cumsum().shift(1)); v=q[(q.casa==1)&(q.rf>=9)].i
prueba('P45 MLB vuelve a casa tras >=9 fuera: contra el local',[(L('mlb')&s(B.index.isin(v)),'a_ml')])
# --- P50 vísperas
def ag_(y): a=pd.Timestamp(y,11,1); return a+pd.Timedelta(days=(3-a.dayofweek)%7+21-1)
vi=set(ag_(y) for y in range(2007,2027)); m=B.fl.isin(vi)|((B.fl.dt.month==12)&B.fl.dt.day.isin([23,31]))
for l in('nba','nhl','ncaab'): prueba(f'P50 vísperas de fiesta {l} → Menos',[(L(l)&m,'menos')])
# --- P51 sol de Dallas
prueba('P51 Dallas 15:00-16:30, nov-ene → Menos',[(L('nfl')&B.hn.eq('DAL')&~B.neu&(B.hl>=15)&(B.hl<=16.6)&(B.fl.dt.month.isin([11,12,1]))&(B.fl.dt.year>=2009),'menos')])
prueba('P52 MLB sombras 15:00-17:30 → Menos',[(L('mlb')&(B.hl>=15)&(B.hl<=17.5)&~B.ciu.isin(['St. Petersburg','Tokyo','Seoul']),'menos')])
# --- P54 NHL aire libre
AL='2019-10-26 2020-01-01 2020-02-15 2021-02-20 2021-02-21 2022-01-01 2022-02-26 2022-03-13 2023-01-02 2023-02-18 2023-10-29 2024-01-01 2024-02-17 2024-02-18 2024-12-31 2025-03-01 2026-01-02 2026-02-01'.split()
LO='Jets Stars Avalanche Avalanche Bruins Wild Predators Leafs|Sabres Bruins Hurricanes Oilers Kraken Devils Islanders Blackhawks Jackets Panthers Lightning'.split()
m=pd.Series(False,index=B.index)
for d,l in zip(AL,LO): m|=L('nhl')&(B.fl==d)&B.hn.str.contains(l)
print('aire libre',m.sum()); prueba('P54 NHL al aire libre → Menos',[(m,'menos')])
# --- P62 ayer >=12 entradas
ay=lambda x:(x.h_p_per>=12)&((x.fl-x.h_p_fl).dt.days<=1)|(x.a_p_per>=12)&((x.fl-x.a_p_fl).dt.days<=1)
prueba('P62 MLB ayer >=12 entradas → Más',[(L('mlb')&ay(B),'mas')])
# --- P70 NFL antes de un jueves
n=long[long.liga=='nfl'].copy(); n['s']=n.groupby(['temp','eq']).fl.shift(-1); j=n[(n.s.dt.dayofweek==3)&((n.s-n.fl).dt.days==4)].i
prueba('P70 NFL con partido el jueves siguiente → Menos',[(L('nfl')&R&s(B.index.isin(j)),'menos')])
print('variantes',len(OUT),'pasan',[x[0] for x in OUT if x[1] and not x[2]])
