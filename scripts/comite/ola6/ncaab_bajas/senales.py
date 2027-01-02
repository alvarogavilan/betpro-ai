"""Etapa 3: una fila por partido con línea, con las señales. No calcula ninguna ganancia; solo enseña cuántos casos hay."""
import numpy as np,pandas as pd
import scipy.sparse as sp
from scipy.sparse.csgraph import connected_components as cc
GR={150,2305,127,96,12,222}; ME={235,21,2168,2250,71,248,2181}   # una universidad por liga: Duke, Kansas, Michigan St, Kentucky, Arizona, Villanova | Memphis, San Diego St, Dayton, Gonzaga, Bradley, Houston, Drake
def niveles(D):
    """nivel de la liga de cada equipo y temporada: 3 grande, 2 media, 1 pequeña (ligas = grupos que juegan partidos de liga entre sí)"""
    N={}
    for y,d in D[D.conf].groupby('temp'):
        u=sorted(set(d.h)|set(d.a)); i={k:n for n,k in enumerate(u)}; c=d.groupby(['h','a']).size().reset_index(); A=sp.coo_matrix((np.ones(len(c)),(c.h.map(i),c.a.map(i))),(len(u),len(u))); n,l=cc(A,False)
        for q in range(n):
            s=[int(u[z]) for z in np.flatnonzero(l==q)]
            if 6<=len(s)<=18:
                v=3 if GR&set(s) else 2 if ME&set(s) else 1
                for e in s: N[y,e]=v
    return N
def nivel(N,y,e):
    for k in sorted(range(2007,2027),key=lambda k:abs(k-y)):
        if (k,e) in N: return N[k,e]
    return 1
PR={'m':{1:.50,2:.70,3:.80,5:.91},'w':{1:.55,2:.64,3:.79,5:.91},'wnba':{1:.60,2:.72,3:.82,5:.86}}   # de cuenta.py (solo ENTRENO)
if __name__=='__main__':
    for L in('m','w','wnba'):
        P=pd.read_pickle(f'datos/V_{L}.pkl'); G=pd.read_pickle(f'datos/G_{L}.pkl'); n=len(G); gi=P.gi.values; ok=G.ok.values[gi]
        B=((P.gp>=5)&(P.am>=15)).values; f=P.falt.values; ju=P.ju.values; pr=PR[L]; p=np.select([f==1,f==2,f.__ge__(3)&(f<=4),(f>=5)&(f<=10)],[pr[1],pr[2],pr[3],pr[5]],0.)
        # vuelta ya vista: en SU partido anterior reapareció tras ≥3 perdidos (y no ha vuelto a faltar)
        P['o']=np.arange(len(P)); s=P.sort_values(['te_','gi','o']) if 'te_' in P else P.assign(te_=G.te.values[gi]).sort_values(['te_','j','gi']); pf=s.groupby(['te_','j']).falt.shift(1); pj=s.groupby(['te_','j']).ju.shift(1); v2=(pf.between(3,29)&(pj==True)).reindex(P.index).values&(f==0)
        K=dict(A1=B&(f>=1)&(f<=10),A2=B&(f>=2)&(f<=10),E=B&ok&(f==0)&~ju,H=B&ok&(f>=1)&(f<=10)&~ju,V=-(1)*0 if 0 else B&ok&(f>=3)&(f<=29)&ju,V2=B&v2)
        K['TODO']=K['E']|K['H']
        for k,m in K.items():
            for c in('t','m'): G[f'{k}_{c}']=np.bincount(gi,np.where(m,P['ef_'+c],0.),n)
        for c in('t','m'): G[f'P_{c}']=np.bincount(gi,np.where(B,p*P['ef_'+c],0.),n)
        G['R61_t']=np.bincount(gi,np.where((P.gp>=8)&(P.am>=20)&(f<=10)&~ju&ok,P.ef_t,0.),n)
        G['corto']=np.bincount(gi,np.where((P.gp>=5)&(P.am>=10)&(f>=2)&(f<=10),P.emn,0.),n)
        G['hay_A1']=np.bincount(gi,K['A1'],n); G['hoy_A1']=np.bincount(gi,K['A1']&~ju&ok,n)
        c=[x for x in G.columns if x[:-2] in('A1','A2','E','H','V','V2','TODO','P','R61')]+['corto','hay_A1','hoy_A1']
        h=G[G.casa].set_index('g'); a=G[~G.casa].set_index('g'); X=h[['temp','t','e']].rename(columns={'e':'he'}).join(a[['e']].rename(columns={'e':'ae'})).join(h[c].add_prefix('h_')).join(a[c].add_prefix('a_'))
        X['mpred']=(h.adj_m-a.adj_m); X['tpred']=h.adj_t+a.adj_t+2*h.lg
        if L=='wnba':
            D=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl'); D=D[D.liga=='wnba'].copy(); D['too']=D.toap; D['spo']=np.nan; D['casa']=''
        else: D=pd.read_pickle('/home/user/datos_bh/%s.pkl'%{'m':'ncaab','w':'ncaaw'}[L]); N=niveles(D)
        D['g']=D.id.astype('int64'); D=D[D.ph.notna()&(D.to.notna()|D.sp.notna())].drop_duplicates('g').set_index('g')
        X=X.join(D[['ph','pa','to','sp','too','spo','qo','qu','qh','qa','casa','h','a']],how='inner'); assert (X.h.astype(int)==X.he).mean()>.98; X=X[(X.h.astype(int)==X.he)&(X.a.astype(int)==X.ae)]
        for q in('qo','qu','qh','qa'): z=pd.to_numeric(X[q],errors='coerce').astype(float); X[q]=z.where(z.between(1.5,2.6),1.909)
        X['dia']=(pd.to_datetime(X.t,utc=True)-pd.Timedelta(hours=8)).dt.tz_localize(None).dt.normalize()
        if L=='m': X['epo']=np.where(X.temp<=2015,1,np.where(X.temp<=2020,2,3))
        else: d1,d2={'w':('2023-01-28','2023-12-29'),'wnba':('2022-06-08','2024-09-28')}[L]; X['epo']=np.where(X.dia<d1,1,np.where(X.dia<d2,2,3))
        if L!='wnba': X['niv']=[max(nivel(N,y,h),nivel(N,y,a)) for y,h,a in zip(X.temp,X.he,X.ae)]
        else: X['niv']=3
        X.to_pickle(f'datos/X_{L}.pkl'); print('\n',L,len(X),'corr(-sp,margen) %.2f'%np.corrcoef(-X.sp.fillna(0),X.ph-X.pa)[0,1],X.groupby(['epo','niv']).size().unstack().to_dict('index'))
        for k in('P','A1','A2','E','H','V','V2','TODO','R61'):
            t=(X[f'h_{k}_t']+X[f'a_{k}_t']).abs(); m=(X[f'h_{k}_m']-X[f'a_{k}_m']).abs() if k!='R61' else t*0
            print(f'{k:5s}',' '.join(f'total≥{c}:'+str([int((t>=c)[X.epo==e].sum()) for e in(1,2,3)]) for c in(1,1.5,2,2.5,3,4)),'|',' '.join(f'margen≥{c}:'+str([int((m>=c)[X.epo==e].sum()) for e in(1,2,3)]) for c in(1,1.5,2,2.5,3)))
        for c in(35,45,60): u=(X.h_corto>=c)^(X.a_corto>=c); print('corto≥',c,[int(u[X.epo==e].sum()) for e in(1,2,3)])
