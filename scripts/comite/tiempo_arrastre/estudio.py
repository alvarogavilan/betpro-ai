"""Uso: estudio.py <T.pkl fútbol> <nfl_base.pkl> <cfb/base.pkl> <mlb_ap.pkl.todos> <dir beisuni> <cfb/lin.csv.gz o -> ; escribe tiempo_arrastre.pkl junto al de cfb"""
import sys,os,numpy as np,pandas as pd
from statistics import NormalDist
A=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,A+'/../beisbol_uni2'); FT,NB,CB,MB,BU=sys.argv[1:6]
def inf(u):
    u=np.asarray(u,float); u=u[~np.isnan(u)]; n=len(u)
    return (n,100*u.mean(),u.mean()/(u.std(ddof=1)/n**.5)) if n>=20 and u.std()>0 else (n,0.,0.)
fm=lambda x:f'{x[0]:5d} {x[1]:+6.1f}% z{x[2]:+.2f}'
gan=lambda g,q:np.where(np.isnan(g)|np.isnan(q),np.nan,np.where(g>0,q-1,np.where(g==0,0.,-1.)))
am=lambda q:np.where(q>0,1+q/100,1+100/np.abs(q))
S={}
N=pd.read_pickle(NB); te=~N.aire.astype(bool)
S['NFL']=(pd.DataFrame(dict(t=pd.to_datetime(N.gameday),h=N.home_team,a=N.away_team,T=np.where(te,21,(N.temp-32)/1.8),V=np.where(te,0,N.wind*1.609),pts=N.total,l=N.total_line,qo=am(N.over_odds.fillna(-110)),qu=am(N.under_odds.fillna(-110)),y=N.season,te=te)),3,2,(2014,2018))
C=pd.read_pickle(CB); te=(C.cub==True); import json
# FBS: los dos equipos con línea en ≥ 6 partidos de esa temporada o conferencia FBS; las líneas de cfbfastR (csv) son de partidos con al menos un FBS
S['NCAAF']=(pd.DataFrame(dict(id=C.gid,t=C.t.dt.tz_localize(None),h=C.h,a=C.a,T=np.where(te,21,C.tc),V=np.where(te,0,C.v*1.609),pts=C.pts,l=C.tot,qo=1.909,qu=1.909,y=C.temp,te=te,k=C.sid,ll=C.ll,mix=~C.csv.astype(bool)&(C.temp<2026)|C.v.isna())),3,2,(2015,2019))
M=pd.read_pickle(MB); te=~M.ab.astype(bool); M=M[M.tipo=='R']; te=te.loc[M.index]; q=lambda c:c.where(c.between(1.6,2.4)).fillna(1.89)
S['MLB']=(pd.DataFrame(dict(t=pd.to_datetime(M.t,utc=True).dt.tz_localize(None),h=M.loc_id,a=M.vis_id,T=np.where(te,21,(M.tf-32)/1.8),V=np.where(te,0,-M.out*1.609),pts=M.runs.astype(float),l=M.ap.where(M.ap.between(5,16)),qo=q(M.qo),qu=q(M.qu),y=M.temp,te=te,ci=M.ci)),10,5,(2015,2021))
import base as BB; U=BB.tabla(BU,a3=True); print('béisbol universitario',U.groupby('y').agg(n=('id','size'),T=('T','count'),w=('fuera','count')).T.to_string())
qq=lambda c:c.where(c.between(1.6,2.3),1.87); S['BEISUNI']=(pd.DataFrame(dict(t=U.t.dt.tz_localize(None),h=U.hid,a=U.aid,T=U['T'],V=-U.fuera,pts=U.pts,l=U.to,qo=qq(U.co),qu=qq(U.cu),y=U.y,te=False)),10,5,(2024,2025))
F=pd.read_pickle(FT); te=F.techo.fillna(False).astype(bool); f=pd.to_datetime(F.fecha); y=np.where(f<'2019-07-01',1,np.where(f<'2023-01-01',2,3))
S['FÚTBOL']=(pd.DataFrame(dict(t=pd.to_datetime(F.ini,utc=True,errors='coerce').dt.tz_localize(None).fillna(f),h=F['div'].astype(str)+F.local,a=F['div'].astype(str)+F.visit,T=np.where(te,21,F.tA),V=np.where(te,0,F.vA),pts=F.gl+F.gv,l=2.5,qo=F.p_mas,qu=F.p_menos,y=y,te=te)),5,3,(1,2))
def pasado(d,k,mi):
    n=len(d); d=d.reset_index(drop=True); L=pd.concat([d[['t','T','V']].assign(e=d.h.astype(str),i=d.index,s='h'),d[['t','T','V']].assign(e=d.a.astype(str),i=d.index,s='a')]).sort_values(['e','t','i']).reset_index(drop=True)
    t=L.t.values.astype('datetime64[s]').astype(float)/86400; oT=np.full(len(L),np.nan); oV=oT.copy(); T,V=L['T'].values.astype(float),L.V.values.astype(float)
    for ix in L.groupby('e',sort=False).indices.values():
        for j,p in enumerate(ix):
            b=[z for z in ix[max(0,j-k):j] if 0<t[p]-t[z]<=120 and T[z]==T[z] and V[z]==V[z]]
            if len(b)>=mi: oT[p]=T[b].mean(); oV[p]=V[b].mean()
    L['pT'],L['pV']=oT,oV; g=L.groupby('i')[['pT','pV']].agg(lambda x:x.mean() if x.notna().all() else np.nan); return d.join(g)
P=[]; R={}; tot=0
for nom,(d,k,mi,(c1,c2)) in S.items():
    d=d.dropna(subset=['t']).sort_values('t'); d=pasado(d,k,mi); d['cT'],d['cV']=d['T']-d.pT,d.V-d.pV; g=d.pts-d.l; d['uO'],d['uU']=gan(g.values.astype(float),np.asarray(d.qo,float)),gan(-g.values.astype(float),np.asarray(d.qu,float)); d['e']=np.where(d.y<=c1,1,np.where(d.y<=c2,2,3))
    if nom=='NCAAF': d=d[~d.mix]
    x=d[d.l.notna()&d.uO.notna()&d.pT.notna()&d['T'].notna()&d.V.notna()&~d.te]; R[nom]=x; E=x[x.e==1]
    print(f'\n=== {nom} partidos {x.groupby("e").size().to_dict()} base ENTRENO Más {fm(inf(E.uO))} Menos {fm(inf(E.uU))}')
    for v,alto,u in(('pV',1,'uO'),('pV',0,'uU'),('pT',0,'uO'),('pT',1,'uU'),('cV',0,'uO'),('cV',1,'uU'),('cT',1,'uO'),('cT',0,'uU')):
        for pc in(.10,.05):
            c=E[v].quantile(1-pc if alto else pc); m=x[v]>=c if alto else x[v]<=c; r=[inf(x[m&(x.e==e)][u]) for e in(1,2,3)]; ok=r[0][0]>=100 and r[0][1]>0 and r[0][2]>=1 and r[1][1]>0; tot+=1
            print(f'{"PASA" if ok else "    "} {v} {"≥" if alto else "≤"} {c:6.1f} ({int(pc*100):2d} %) {u} | {fm(r[0])} | {fm(r[1])}'+(f' | CIEGO {fm(r[2])}' if ok else ''))
            if ok: P.append((nom,f'{v} {"≥" if alto else "≤"} {c:.1f} {u}',r[2]))
# tiempo raro NCAAF
sys.argv=['x']; d=R['NCAAF'].copy(); src=open(A+'/../tiempo_raro/estudio.py').read(); ns=dict(np=np,pd=pd); exec(src[src.index('def normales'):src.index('def corre')],ns)
C=S['NCAAF'][0]; W=C[~C.te&C['T'].notna()].copy(); W['f']=W.t; W['L2']=(W.ll>=2).astype(float).where(W.ll.notna()); W=W.sort_values('t').reset_index(drop=True)
for c,v in ns['normales'](W,['T','V','L2']).items(): W['n_'+c]=v
W=W[~W.mix&W.l.notna()]; g=(W.pts-W.l).values.astype(float); W['uO'],W['uU']=gan(g,np.full(len(W),1.909)),gan(-g,np.full(len(W),1.909)); W['e']=np.where(W.y<=2015,1,np.where(W.y<=2019,2,3)); dT,dV=W['T']-W.n_T,W.V-W.n_V; print('\n=== NCAAF tiempo raro, con normal',W[W.n_T.notna()].groupby('e').size().to_dict(),'con lluvia',W.ll.notna().sum())
for nom,m in {'temp ≥ normal +5':dT>=5,'temp ≥ normal +8':dT>=8,'temp ≤ normal −5':dT<=-5,'temp ≤ normal −8':dT<=-8,'viento ≥ normal +10':dV>=10,'viento ≥ normal +15':dV>=15,'lluvia rara ≥2 mm':(W.ll>=2)&(W.n_L2<.15)}.items():
    for u in('uO','uU'):
        r=[inf(W[m&(W.e==e)][u]) for e in(1,2,3)]; ok=r[0][0]>=100 and r[0][1]>0 and r[0][2]>=1 and r[1][1]>0; tot+=1; print(f'{"PASA" if ok else "    "} {nom:20s} {u} | {fm(r[0])} | {fm(r[1])}'+(f' | CIEGO {fm(r[2])}' if ok else ''))
        if ok: P.append(('NCAAF',nom+' '+u,r[2]))
z=max(1.65,NormalDist().inv_cdf(1-.05/max(1,len(P)))); print(f'\nPasan {len(P)} de {tot}; corte ciego z ≥ {z:.2f}')
for a,b,r in P: print('APRUEBA' if r[0]>=100 and r[1]>=3 and r[2]>=z else 'no     ',a,b,fm(r))
pd.to_pickle(R,os.path.dirname(CB)+'/arrastre.pkl')
