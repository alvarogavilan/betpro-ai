"""Etapa 2: valor de caja por jugador (regresión que camina hacia delante) + ajuste por resultados partido a partido (filtro tipo Kalman por jugador, ataque y defensa).
Salida: datos/V.pkl (valor de cada jugador antes del partido) y datos/G.pkl (previsión de margen y total con quien está disponible)."""
import numpy as np,pandas as pd,time,sys
t0=time.time(); P=pd.read_pickle('datos/P.pkl'); J=pd.read_pickle('datos/J.pkl')
rc=[c for c in P.columns if c.startswith('r_') and c!='r_mpm']; 
G=J.drop_duplicates(['game_id','e'])[['game_id','temp','season_type','t','e','r','home_away','team_score','opponent_team_score']].rename(columns={'game_id':'id'})
ot=J.groupby(['game_id','e']).mi.sum().rename('mt').reset_index().rename(columns={'game_id':'id'}); G=G.merge(ot,on=['id','e']); G['mt']=(G.mt/5).clip(48,80)
G['casa']=(G.home_away=='home').astype(float); G=G.sort_values(['t','id','casa']).reset_index(drop=True)
G=G[G.groupby('id').id.transform('size')==2].reset_index(drop=True); G['gi']=np.arange(len(G))
G['p48']=G.team_score.astype(float)*48/G.mt
m=P.merge(G[['id','e','gi','temp']],on=['id','e']).sort_values(['gi','j']).reset_index(drop=True)
a=J[['game_id','j','mi']].rename(columns={'game_id':'id'}); m=m.merge(a,on=['id','j'],how='left'); m['mi']=m.mi.fillna(0)
# minutos esperados: habituales (media>=12) solo si juegan; suplentes profundos siempre, por su frecuencia (para no mirar quién entró en los minutos basura)
m['av']=m.am.fillna(m.ag).fillna(8.); nuevo=m.gp==0
m['hab']=(m.av>=12)&((m.gp>=3)|nuevo)
fq=np.where(m.gp>=5,m.pt,np.where(m.gp>0,.6,.5)); 
m['disp']=np.where(m.av>=12,m.ju,(m.falt<=10)); 
m['stt0']=m.stt.fillna((m.ag>=26).astype(float))
# ajuste de minutos con 2003-2006: min ~ media + titular hoy + titularidad habitual
q=m[(m.temp<=2006)&m.ju&(m.av>=12)]; X=np.c_[np.ones(len(q)),q.av,q.ti,q.stt0,q.av*q.ti]; b=np.linalg.lstsq(X,q.mi,rcond=None)[0]; print('minutos',b.round(3))
em=np.c_[np.ones(len(m)),m.av,m.ti,m.stt0,m.av*m.ti]@b
m['em']=np.where(m.disp.astype(bool),np.where(m.av>=12,np.clip(em,4,42),m.av*fq),0.)
m['emn']=np.where((m.av>=12),np.clip(np.c_[np.ones(len(m)),m.av,m.stt0>.5,m.stt0,m.av*(m.stt0>.5)]@b,4,42),m.av*fq)*np.where(m.falt<=10,1,0.) # equipo «completo»
def norma(c):
    x=m[c].values.copy()
    for _ in range(4):
        s=np.bincount(m.gi,x,len(G)); x=np.clip(x*(240/np.maximum(s,1))[m.gi],0,43)
    return x
nd=np.bincount(m.gi,m.em>0,len(G)); m['em']=norma('em'); m['emn']=norma('emn')
Z=np.c_[m[rc].values.astype(float),np.clip(m.av,0,40)/36-.6,350/(350+m.M)]; nz=Z.shape[1]
def agg(c): 
    s=m[c].values/48; return np.stack([np.bincount(m.gi,s*Z[:,k],len(G)) for k in range(nz)],1)
F=agg('em'); riv=np.arange(len(G))^1
assert (G.id.values[riv]==G.id.values).all()
# medias de la liga que solo miran atrás (600 partidos)
lg=pd.Series(G.p48).ewm(halflife=1200).mean().shift(1).values; ini=pd.Series(G.p48).expanding().mean().shift(1).values; lg=np.where(np.arange(len(G))<1200,ini,lg); dia=G.t.dt.floor('D'); 
Y=G.p48.values-lg; H=G.casa.values*2-1
X=np.c_[F,F[riv],H]; val=(np.arange(len(G))>400)&np.isfinite(Y)
temps=G.temp.values; coef={}; PB=np.full(len(G),np.nan); sd=np.nanstd(X[val],0)+1e-9; LAM=float(sys.argv[1]) if len(sys.argv)>1 else 300.
for y in range(2004,2027):
    tr=val&(temps<y)&(temps>=y-8); mu=X[tr].mean(0); A=(X[tr]-mu)/sd; c=np.linalg.solve(A.T@A+LAM*np.eye(A.shape[1]),A.T@(Y[tr]-Y[tr].mean()))/sd; te=temps==y; PB[te]=(X[te]-mu)@c+Y[tr].mean(); coef[y]=(c,mu)
# valor de caja por jugador y 48 min: ataque (puntos propios) y defensa (puntos del rival, + = encaja más)
CO=np.array([coef.get(y,coef[2004])[0] for y in range(2003,2027)]); iy=m.temp.values-2003
m['bo']=(Z*CO[iy][:,:nz]).sum(1); m['bd']=(Z*CO[iy][:,nz:2*nz]).sum(1)
# filtro por jugador sobre el residuo
import numba as nb
ju=m.j.astype('category'); J_=ju.cat.codes.values.astype(np.int64); nj=len(ju.cat.categories); ini_=np.searchsorted(m.gi.values,np.arange(len(G)+1))
@nb.njit
def filtro(ini,J_,gi,em,mi,mt,PB,Y,temps,q,v0,R,qs):
    n=len(ini)-1; O=np.zeros(nj_);D=np.zeros(nj_);VO=np.full(nj_,v0);VD=np.full(nj_,v0); o=np.zeros(len(J_)); d=np.zeros(len(J_)); adj=np.zeros(n); ya=temps[0]
    for g in range(0,n,2):
        if temps[g]!=ya: ya=temps[g]; O*=.8; D*=.8; VO=np.minimum(VO+qs,v0); VD=np.minimum(VD+qs,v0)
        for k in (g,g+1):
            r=k^1
            for x in range(ini[k],ini[k+1]): o[x]=O[J_[x]]; d[x]=D[J_[x]]; adj[k]+=em[x]/48*o[x]
            for x in range(ini[r],ini[r+1]): adj[k]+=em[x]/48*D[J_[x]]
        for k in (g,g+1):
            if not (Y[k]==Y[k] and PB[k]==PB[k]): continue
            r=k^1; e=Y[k]-PB[k]; s=R
            for x in range(ini[k],ini[k+1]): w=mi[x]/mt[k]; e-=w*o[x]; s+=w*w*VO[J_[x]]
            for x in range(ini[r],ini[r+1]): w=mi[x]/mt[k]; e-=w*d[x]; s+=w*w*VD[J_[x]]
            for x in range(ini[k],ini[k+1]):
                w=mi[x]/mt[k]; j=J_[x]
                if w>0: K=w*VO[j]/s; O[j]+=K*e; VO[j]=VO[j]*(1-K*w)+q
            for x in range(ini[r],ini[r+1]):
                w=mi[x]/mt[k]; j=J_[x]
                if w>0: K=w*VD[j]/s; D[j]+=K*e; VD[j]=VD[j]*(1-K*w)+q
    return o,d,adj
nj_=nj
def corre(q,v0,R,qs): return filtro(ini_,J_,m.gi.values,m.em.values,m.mi.values,G.mt.values,PB,Y,temps.astype(np.int64),q,v0,R,qs)
def nota(pred,ys):
    k=np.isin(temps,ys)&np.isfinite(pred)&(G.casa.values==1); r=riv[k]; mg=(Y[k]-Y[r]); pm=pred[k]-pred[r]; tt=Y[k]+Y[r]; pt=pred[k]+pred[r]
    f=lambda y,x:(np.corrcoef(y,x)[0,1].round(4),np.std(y-np.polyval(np.polyfit(x,y,1),x)).round(3),np.polyfit(x,y,1)[0].round(2)); return f(mg,pm),f(tt,pt)
if __name__=='__main__' and len(sys.argv)>2:
    print('caja sola',nota(PB,[2004,2005,2006]))
    for q in (.0,.003):
        for v0 in (.5,2.,5.): print(q,v0,nota(PB+corre(q,v0,140.,v0/3)[2],[2004,2005,2006]))
    sys.exit()
# ajustes elegidos SOLO con 2004-05 a 2006-07: margen v0=.5; total v0=5
for nm,V0 in (('m',.5),('t',5.)):
    o,d,adj=corre(0.,V0,140.,V0/3); m['vo_'+nm]=m.bo+o; m['vd_'+nm]=m.bd+d; G['adj_'+nm]=PB+adj
    for c in('em','emn'): G[f'o{nm}_{c}']=np.bincount(m.gi,m[c]/48*m['vo_'+nm],len(G)); G[f'd{nm}_{c}']=np.bincount(m.gi,m[c]/48*m['vd_'+nm],len(G))
m['v']=m.vo_m-m.vd_m; m['vt']=m.vo_t+m.vd_t; G['lg']=lg; G['Y']=Y
# margen y total previstos, calibrados con las temporadas anteriores
h=np.flatnonzero(G.casa.values==1); r=riv[h]; MP=np.full(len(G),np.nan); TP=MP.copy()
mp=G.adj_m.values[h]-G.adj_m.values[r]; tq=G.adj_t.values[h]+G.adj_t.values[r]; mr=Y[h]-Y[r]; tr_=Y[h]+Y[r]
for y in range(2005,2027):
    k=(temps[h]<y)&np.isfinite(mp)&np.isfinite(mr); te=temps[h]==y; p=np.polyfit(mp[k],mr[k],1); MP[h[te]]=np.polyval(p,mp[te]); p=np.polyfit(tq[k],tr_[k],1); TP[h[te]]=np.polyval(p,tq[te])+2*lg[h[te]]
G['mpred']=MP; G['tpred']=TP*1.006  # prórroga media: +0,6 % de puntos
for y in ([2004,2005,2006],list(range(2007,2015)),list(range(2015,2020))): print(y[0],nota(G.adj_m.values,y)[0],nota(G.adj_t.values,y)[1])
m.drop(columns=rc).to_pickle('datos/V.pkl'); G.to_pickle('datos/G.pkl'); print(time.time()-t0)
