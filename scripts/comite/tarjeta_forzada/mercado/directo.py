"""Parte D: cuota esperable en directo si la casa solo descuenta el tiempo. Uso: directo.py <dir tm> <dir tarj_mercado>"""
import sys,os,numpy as np,pandas as pd
from sklearn.linear_model import LogisticRegression
P,D=sys.argv[1:3]; LG=['ES1','GB1','IT1','L1','FR1','PO1','BE1']; G=pd.read_csv(P+'/games.csv.gz',usecols=['game_id','competition_id','season','date','home_club_id']); G=G[G.competition_id.isin(LG)&G.season.between(2015,2025)]; ok=set(G.game_id)
if not os.path.exists(D+'/tm_tit.pkl'):
    L=pd.concat(c[c.game_id.isin(ok)&(c.type=='starting_lineup')] for c in pd.read_csv(P+'/game_lineups.csv.gz',usecols=['game_id','player_id','club_id','type','position'],chunksize=400000)).drop(columns='type')
    V=pd.concat(c[c.game_id.isin(ok)&c.type.isin(['Cards','Substitutions'])] for c in pd.read_csv(P+'/game_events.csv.gz',usecols=['game_id','minute','type','player_id','description'],chunksize=400000))
    ca=V[(V.type=='Cards')].groupby(['game_id','player_id']).minute.min().rename('mt'); ro=V[(V.type=='Cards')&V.description.str.contains('ed card',na=False)].groupby(['game_id','player_id']).minute.min().rename('mr'); su=V[V.type=='Substitutions'].groupby(['game_id','player_id']).minute.min().rename('ms')
    T=L.merge(G,on='game_id').join(ca,on=['game_id','player_id']).join(ro,on=['game_id','player_id']).join(su,on=['game_id','player_id']); T.to_pickle(D+'/tm_tit.pkl')
T=pd.read_pickle(D+'/tm_tit.pkl').sort_values(['date','game_id']); n=T.groupby('game_id').size(); T=T[T.game_id.isin(n[n>=20].index)].copy(); T['y']=T.mt.notna().astype(int); T['casa']=(T.club_id==T.home_club_id).astype(int)
g=T.groupby('player_id'); T['c1']=g.y.cumsum()-T.y; T['c0']=g.cumcount(); T['po']=T.position.fillna('?'); mp=T.groupby('po').y.transform('mean'); T['r']=(T.c1+12*mp)/(T.c0+12); T=T[(T.season>=2017)&~T.po.eq('?')].copy(); lo=lambda p:np.log(p/(1-p))
X=pd.concat([lo(T.r).rename('r'),T.casa,pd.get_dummies(T.po,dtype=float),pd.get_dummies(T.competition_id,dtype=float),pd.get_dummies(T.season,prefix='s',dtype=float)],axis=1); T['p']=LogisticRegression(C=5,max_iter=500).fit(X,T.y).predict_proba(X)[:,1]
T=T[T.po!='Goalkeeper'].copy(); T['fin']=np.fmin(T.ms.fillna(999),T.mr.fillna(999)); MM=(45,60,70,75,80,85,88); print('titulares',len(T),'partidos',T.game_id.nunique(),'ven tarjeta',round(T.y.mean()*100,1),'%')
print('reparto de la primera tarjeta de titulares por tramo:',{f'{a}-{b}':round(float(((T.mt>a)&(T.mt<=b)).sum()/T.y.sum()),3) for a,b in((0,15),(15,30),(30,45),(45,60),(60,70),(70,75),(75,80),(80,85),(85,89),(89,130))})
vivo=lambda m:(T.fin>m)&~(T.mt<=m); T['q']=pd.cut(T.p,[0,.08,.12,.16,.20,.25,.32,.7]); K=[]
print('\nprobabilidad de tarjeta desde el minuto m, para un titular que sigue en el campo y sin tarjeta'); print('p previa'.ljust(14),'n'.rjust(7),' todo ',*[f'>{m}'.rjust(6) for m in MM])
for q,z in T.groupby('q',observed=True): v=[z[vivo(m)[z.index]].y.mean() for m in MM]; K.append((z.p.mean(),z.y.mean(),v)); print(f'{z.p.mean()*100:5.1f} %'.ljust(14),f'{len(z):7d}',f'{z.y.mean()*100:5.1f}%',*[f'{x*100:5.1f}%' for x in v])
print('\npor puesto'); [print(f'{q[:20]:20s} {len(z):7d} {z.y.mean()*100:5.1f}%',*[f'{z[vivo(m)[z.index]].y.mean()*100:5.1f}%' for m in MM],'| sigue en el campo y limpio en el 80:',f'{vivo(80)[z.index].mean()*100:.0f}%') for q,z in T.groupby('po') if len(z)>8000]
ps=np.array([k[0] for k in K]); k={m:np.array([-np.log(1-v[i])/-np.log(1-k0) for _,k0,v in K]) for i,m in enumerate(MM)}; print('\nfracción de riesgo que queda k(m), de p baja a alta:',{m:k[m].round(2).tolist() for m in MM})
Mg=lambda x:np.interp(x,[2.5,3.5,4.5,6,8.5,13],[.26,.35,.31,.46,.53,.40]) # margen medido en DraftKings sin porteros (en 10-25 salió +31 % con n 715; se pone 40)
def tab(tit,M):
    print('\n'+tit); print('cuota previa | p justa |',' | '.join(f'min {m}: justa · casa +10/20/30 %' for m in(70,75,80,85)))
    for x in(2,2.5,3,3.5,4,5,6,8,10):
        p=1/(x*(1+M(x))); r=[]
        for m in(70,75,80,85): pr=1-(1-p)**np.interp(p,ps,k[m]); r.append(f'{1/pr:5.1f} · '+'/'.join(f'{1/(pr*(1+h)):.1f}' for h in(.1,.2,.3)))
        print(f'{x:8.1f}     | {p*100:4.1f} %  |',' | '.join(r))
tab('CUOTA ESPERABLE EN DIRECTO (margen previo medido en DraftKings, sin porteros, 26-53 % según cuota)',Mg); tab('Lo mismo si el margen previo fuera de solo el 10 %',lambda x:.10)
# la jugada
A=pd.read_pickle(P+'/A.pkl')[['game_id','player_id','competition_id','season','lleva','el','q1','rk2','y','minute','minutes_played','e_y']]; A['top']=A.el>=A.groupby(['competition_id','season']).el.transform(lambda s:s.quantile(.8)); J=A[(A.lleva==4)&A.top&(A.q1>=.5)&(A.rk2<4)].merge(T[['game_id','player_id','fin','mt','p']],on=['game_id','player_id'])
print('\nLA JUGADA (datos ya vistos, solo titulares con dato):',len(J),'· todo el partido: real',round(J.y.mean()*100,1),'% normal',round(J.p.mean()*100,1),'%')
FA={}
for m in(45,60,70,75,80,85):
    z=J[(J.fin>m)&~(J.mt<=m)]; e=1-(1-z.p)**np.interp(z.p,ps,k[m]); a=z.y.mean(); s=np.sqrt((e*(1-e)).sum()); print(f'desde el {m}: n {len(z)}, tarjeta {z.y.sum()} = {a*100:.1f} % · normal {e.mean()*100:.1f} % · ×{z.y.sum()/e.sum():.2f} (z {(z.y.sum()-e.sum())/s:+.1f}) · cuota mínima {1/a:.1f} · la casa, si solo descuenta el tiempo, pagaría con margen 10/20/30/50/75 %: '+'/'.join(f'{1/(e.mean()*(1+h)):.1f}' for h in(.1,.2,.3,.5,.75))+' → ROI '+'/'.join(f'{(z.y/(e*(1+h))).mean()*100-100:+.0f}%' for h in(.1,.2,.3,.5,.75)),'· por temporada',round(len(z)/z.season.nunique()),'casos'); FA[m]=(z,e)
print('por mitades (2017-21 / 2022-25) desde el 80:',[(int(q.y.sum()),round(float(q.e.sum()),1),len(q)) for q in[FA[80][0].assign(e=FA[80][1])[lambda d:d.season.between(*b)] for b in((2017,2021),(2022,2025))]])

# antes del partido, con y sin Sustituto+ (casa.py): real/implícita por tramo × (empuje de la jugada + 0,18 del suplente)
print('\nANTES DEL PARTIDO, ROI de la jugada según empuje y lo que pague la casa frente a DraftKings')
for t,r in(('cuota 2,5-3,5',.744),('cuota 3,5-4,5',.758),('equipo grande, cualquier cuota',.665),('jugador con 4 amarillas',.65)):
    print(f'{t:32s}',' | '.join(f'×{j}: sin S+ {(j*r-1)*100:+.0f} %, con S+ {((j+.18)*r-1)*100:+.0f} %, con S+ y 13 % menos de cuota {((j+.18)*r*.87-1)*100:+.0f} %' for j in(1.31,1.51)))
