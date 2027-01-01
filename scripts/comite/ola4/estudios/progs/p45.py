import sys; sys.path.insert(0,'/home/user/ag_datos/ola4/estudios/progs')
from comun import *
T=pd.read_pickle(D+'futbol-tiempo/T.pkl'); T=T[T.gl.notna()].copy(); T['temp']=T.fecha.dt.year-(T.fecha.dt.month<7)
EV=[(d,2018) for d in('D1','D2')]+[(d,y) for d in('F1','F2') for y in(2017,2022)]+[('SP1',2019),('SP2',2019),('P1',2019),('E1',2021),('E2',2021),('E3',2021),('I1',2022),('B1',2023),('E0',2025),('D1',2026),('D2',2026)]
b=lambda a,c:a.where(a.notna(),c)
T['qm']=b(T['B365C>2.5'],b(T['AvgC>2.5'],T['BbAv>2.5'])); T['qn']=b(T['B365C<2.5'],b(T['AvgC<2.5'],T['BbAv<2.5'])); T['d']=T.fecha.dt.date; T['g25']=T.gl+T.gv-2.5
R=[]
for d,y in EV:
    x=T[(T['div']==d)&(T.temp==y)]; x=x[x.fecha<=x.fecha.min()+pd.Timedelta(days=60)]; R.append(x.assign(ev=f'{d} {y}'))
X=pd.concat(R); X['ep']=epoca(X.temp,2018,2021); print(X.groupby('ev').size().to_dict())
prueba('4a balón nuevo Más 2,5',X.assign(r=liq(X.g25,X.qm)),0); prueba('4b balón nuevo Menos 2,5',X.assign(r=liq(-X.g25,X.qn)),0)
pm=(1/X.qm)/(1/X.qm+1/X.qn); v=X[X.ep<2]; print('goles de más sobre la cuota (prob. de Más real − justa), ENTRENO+ELEGIR:',round(float(((v.g25>0)-pm[v.index][~pm[v.index].index.duplicated()].reindex(v.index)).mean()),4),'n',len(v))
# 5 estadio nuevo
B=pd.read_pickle(D+'mapa/base.pkl'); S=B[(B.dep=='soccer')&~B.neu.astype(bool)&B.ven.notna()].sort_values('t'); lig=~S.liga.str.startswith(('uefa','conmebol','fifa','afc','caf','concacaf'))&~S.liga.str.contains('cup|copa|\\.fa|coppa|pokal|league_cup|friendly',regex=True); S=S[lig]
R=[];E=[]
for (l,h),g in S.groupby(['liga','h']):
    v=g.ven.values
    i=15
    while i<len(v):
        pre=pd.Series(v[max(0,i-20):i]); A=pre.mode().iloc[0]
        if v[i]!=A and v[i] not in set(v[:i]) and (pre==A).mean()>=.9 and len(pre)>=15:
            sig=g.iloc[i:i+10]; sig=sig[sig.ven==v[i]]
            E.append((l,g.hn.iloc[i],str(g.t.iloc[i].date()),A,v[i],g.ciu.iloc[i-1],g.ciu.iloc[i],len(sig))); R.append(sig); i+=10
        else: i+=1
e=pd.DataFrame(E,columns=['liga','eq','f','A','B','ciuA','ciuB','n']); print(len(e),e.n.sum()); print(e.to_string()); e.to_csv('estadios_nuevos.csv',index=False)
X=pd.concat(R); X['d']=X.t.dt.date; X['ep']=epoca(X.t.dt.year,2022,2024); m=X.pa-X.ph-X.sp
prueba('5a estadio nuevo: visitante hándicap',X.assign(r=liq(m,X.qa)),0); prueba('5b estadio nuevo: gana visitante',X.assign(r=liq(np.where(X.pa>X.ph,1,-1),X.ma)),0)
