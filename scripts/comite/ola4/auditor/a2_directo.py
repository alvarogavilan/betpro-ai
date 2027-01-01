"""Auditor · ¿la línea es previa? Correlación de la línea con carreras por tramo de entradas; copia de la «Live»; dispersión"""
import numpy as np,pandas as pd,json,gzip
F=pd.read_pickle('partidos.pkl').set_index('id'); L=pd.read_pickle('lineas.pkl'); L=L[L.to>4].copy()
g=lambda p,a,b:sum(x or 0 for x in p[a:b])
for n,(a,b) in {'e13':(0,3),'e46':(3,6),'e79':(6,9)}.items(): F[n]=[g(v,a,b)+g(l,a,b) for v,l in zip(F.pv,F.pl)]
F['tot']=F.gl+F.gv
def casa(y,c): return L[(L.id.map(F.y)==y)&(L.casa==c)].set_index('id')
def fila(n,s):
    s=s.dropna(); q=F.loc[s.index]; d=(s-s.median()).abs(); cc=[np.corrcoef(s,q[x])[0,1] for x in('e13','e46','e79','tot')]; print(f"{n:38s} n {len(s):4d} sd {s.std():.2f} min {s.min()} max {s.max()} fuera 8-12: {(~s.between(8,12)).sum():3d} | corr e1-3 {cc[0]:+.2f} e4-6 {cc[1]:+.2f} e7-9 {cc[2]:+.2f} total {cc[3]:+.2f}")
for y,c in((2021,'Bet365'),(2022,'Bet365'),(2023,'Bet365'),(2023,'ESPN BET'),(2024,'Bet365'),(2024,'ESPN BET'),(2024,'MGM'),(2024,'Caesars Sportsbook (New Jersey)'),(2025,'ESPN BET'),(2025,'ESPN BET - Live Odds')):
    q=casa(y,c); fila(f'{y} {c} final',q.to); 
    if q.ato.notna().sum()>20: fila(f'{y} {c} APERTURA',q.ato)
    if q.cto.notna().sum()>20: fila(f'{y} {c} «current»',q.cto)
    if q.clto.notna().sum()>20: fila(f'{y} {c} «close»',q.clto)
a,b=casa(2025,'ESPN BET'),casa(2025,'ESPN BET - Live Odds'); i=a.index.intersection(b.index); print('2025: la previa y la «Live» son idénticas en línea y cuotas:',((a.to[i]==b.to[i])&(a.qu[i]==b.qu[i])).mean().round(3),'| apertura = final',(a.ato==a.to).mean().round(3),'| cierre = final',(a.clto==a.to).mean().round(3))
print('pretemporada frente a liga regular, ESPN BET 2025');
T=[json.loads(l) for l in gzip.open('/home/user/datos/mlb/espn_odds.jsonl.gz','rt')]
for y in(2021,2023,2024,2025):
    for c in('Bet365','ESPN BET'):
        q=[(next((o['overUnder'] for o in r['odds'] if o['provider']['name']==c and o.get('overUnder')),None),r) for r in T if r['fecha'][:4]==str(y) and '05'<=r['fecha'][5:7]<='08']; q=[x for x in q if x[0]]
        if len(q)>100: s=np.array([x[0] for x in q]); print(y,c,'regular n',len(q),'sd',s.std().round(2),'rango',np.quantile(s,[.01,.99]),'corr e1-3 / e4-6 / e7-9',[np.corrcoef(s,[g(x[1]['periodos']['v'],*k)+g(x[1]['periodos']['l'],*k) for x in q])[0,1].round(3) for k in((0,3),(3,6),(6,9))])
