import numpy as np,pandas as pd,glob,runpy,io,contextlib
with contextlib.redirect_stdout(io.StringIO()): g=runpy.run_path('especiales.py')
N,Y,X,fit,sg=g['N'],g['Y'],g['X'],g['fit'],g['sg']
# 1) ¿la curva suave acierta en cada tramo de hándicap? 2018-27
u=N.temp.values>=2018; t=pd.cut(N.ab,[-1,3,6,9,12.5,30],labels=['0-3','3,5-6','6,5-9','9,5-12,5','13+'])
out=[]
for k in Y:
    y=np.asarray(Y[k],float); ok=u&~np.isnan(y); p=sg(X(N.ab,N.to)@fit(X(N.ab,N.to)[ok],y[ok])); r=[k]
    for c in t.cat.categories:
        m=ok&(t==c).values; z=(y[m].sum()-p[m].sum())/np.sqrt((p[m]*(1-p[m])).sum()); r.append(f'{100*y[m].mean():.1f} ({z:+.1f})')
    out.append(r)
print(pd.DataFrame(out,columns=['mercado']+list(t.cat.categories)).to_string(index=False)); print('n por tramo',t[u].value_counts().to_dict())
# 2) última canasta y carrera a 20 con las filas de canasta (fuente alternativa al marcador)
d=u_=0; R=[]
for f in sorted(glob.glob('/home/user/ag_datos/ola2_disciplina_basket/dl/discb__pbp_nba_*.parquet')):
    p=pd.read_parquet(f,columns=['game_id','game_play_number','period_number','start_quarter_seconds_remaining','scoring_play','score_value','team_id','home_team_id'])
    p=p[p.scoring_play&(p.score_value>0)].sort_values(['game_id','period_number','start_quarter_seconds_remaining'],ascending=[True,True,False],kind='stable'); p['l']=p.team_id==p.home_team_id
    p['hs']=(p.score_value*p.l).groupby(p.game_id).cumsum(); p['as']=(p.score_value*~p.l).groupby(p.game_id).cumsum()
    x=p.groupby('game_id').agg(ult2=('l','last'),H=('hs','last'),A=('as','last')); a=p[p.hs>=20].groupby('game_id').apply(lambda z:(z.period_number.iloc[0],-z.start_quarter_seconds_remaining.iloc[0]),include_groups=False); b=p[p['as']>=20].groupby('game_id').apply(lambda z:(z.period_number.iloc[0],-z.start_quarter_seconds_remaining.iloc[0]),include_groups=False)
    x=x.join(a.rename('a')).join(b.rename('b')); x['r20b']=[np.nan if not(isinstance(i,tuple) and isinstance(j,tuple)) or i==j else float(i<j) for i,j in zip(x.a,x.b)]; x.index=x.index.astype(str); R.append(x)
R=pd.concat(R); q=N.merge(R,left_on='id',right_index=True); q=q[(q.H==q.ph)&(q.A==q.pa)]; print('partidos con suma exacta',len(q),'coincide última',(q.ult==q.ult2).mean().round(4),'carrera a 20',(q.r20==q.r20b)[q.r20b.notna()].mean().round(4))
q=q[q.temp>=2018]; nf=np.where(q.sp<0,~q.ult2.astype(bool),q.ult2.astype(bool)); print('última la mete el no favorito (fuente 2)',nf[q.sp!=0].mean().round(4)); nf=np.where(q.sp<0,1-q.r20b,q.r20b); print('no favorito antes a 20 (fuente 2)',np.nanmean(nf[q.sp!=0]).round(4))
# 3) cuarto con más puntos, tres últimas temporadas; 4) total de triples
m=N.temp.values>=2025
for k in Y:
    if 'cuarto con' in k or 'mitad' in k: y=np.asarray(Y[k])[m]; s=np.sqrt(y.mean()*(1-y.mean())/len(y)); print(f'2025-27 {k}: {100*y.mean():.1f}% n {len(y)} cuota mínima {1.03/(y.mean()-1.96*s):.2f}')
J=pd.read_pickle('jug.pkl'); T=J.groupby(['id','te']).tm.sum().reset_index(); b=N[['id','h','a','temp','fecha','to','nper']]
z=b.merge(T.rename(columns={'te':'h','tm':'t1'}),on=['id','h']).merge(T.rename(columns={'te':'a','tm':'t2'}),on=['id','a']); z['tt']=z.t1+z.t2
L=pd.concat([z.assign(e=z.h,f=z.t1,c=z.t2),z.assign(e=z.a,f=z.t2,c=z.t1)]).sort_values(['e','fecha']); gg=L.groupby(['e','temp']); L['mf']=gg.f.transform(lambda s:s.shift(1).expanding(10).mean()); L['mc']=gg.c.transform(lambda s:s.shift(1).expanding(10).mean())
w=L.groupby('id').agg(mf=('mf','sum'),mc=('mc','sum'),k=('mf','count')); z=z.merge(w[w.k==2],left_on='id',right_index=True); z=z[z.temp>=2018]; lm=z.tt.groupby(z.temp).transform('mean'); z['p']=(z.mf+z.mc)/2; A=np.c_[np.ones(len(z)),z.p,z.to-z.to.mean()]; e=z.temp<=2022; B=np.linalg.lstsq(A[e],z.tt[e],rcond=None)[0]; r=z.tt-A@B
print('triples: recta',B.round(3),'media real-prev 2018-22/2023-27',r[e].mean().round(2),r[~e].mean().round(2),'desv',r[~e].std().round(2)); r=r[~e]-r[~e].mean(); n=len(r)
for c in(0,1,2,3,4,5,6): p=(r>-c-.0).mean(); print(f'línea {c} triples por debajo de la media prevista: Más {100*p:.1f}% mínima {1.03/(p-1.96*np.sqrt(p*(1-p)/n)):.2f}',end=' · ')
