"""Exámenes A, B y C. Uso: examen.py <dir gefs>"""
import sys,json,numpy as np,pandas as pd
G=sys.argv[1]
def viento(f): 
    C=json.load(open(f)); o={}
    for k,(u,v) in C.items(): i,d=k.split('|'); o.setdefault(i,{})['f'+d]=float(np.hypot(u,v))
    return pd.DataFrame.from_dict(o,orient='index')
g=pd.read_csv(G+'/games.csv').set_index('game_id'); s=pd.read_csv(G+'/sbr_nfl.csv').drop_duplicates('game_id').set_index('game_id'); N=pd.read_csv(G+'/nfl.csv',index_col='id').join(viento(G+'/nfl.json')).join(g[['season','total','total_line','wind','roof']]).join(s[['to_o','to_c']]); N['pts']=N.total; N['ci']=N.total_line; N['ap']=N.to_o; N['y']=N.season
c=pd.read_csv(G+'/sbr_cfb.csv').drop_duplicates('id'); c['id']=c.id.astype(str); w=pd.read_csv(G+'/cfb.csv',dtype={'id':str}).set_index('id'); U=w.join(viento(G+'/cfb.json')).join(c.set_index('id')[['pts','to_o','to_c']],how='inner'); U['ap'],U['ci']=U.to_o,U.to_c; t=pd.to_datetime(U.t,utc=True); U['y']=t.dt.year-(t.dt.month<7)
for D in(N,U): D.loc[(D.ci-D.ap).abs()>8,'ap']=np.nan; D['me']=(D.ap+D.ci)/2
def u(x,l,q,mas=False,m=0):
    L=x[l]+(m if mas else -m); d=(x.pts-L)*(1 if mas else -1); return pd.Series(np.where(L.isna()|x.pts.isna(),np.nan,np.where(d>0,q-1,np.where(d<0,-1.,0.))),x.index)
def tx(r):
    r=r.dropna(); n=len(r); return f'n {n:4d} ROI {r.mean()*100:+6.1f} % z {r.mean()/(r.std()/n**.5):+.2f} ac {(r>0).sum()/max((r!=0).sum(),1)*100:.1f} %' if n>9 else f'n {n}'
def ficha(n,D,k,l,q,corte):
    x=D[k]; r=u(x,l,q); print(f'\n### {n}\n  TODO {tx(r)}   | hasta {corte}: {tx(r[x.y<=corte])} | después: {tx(r[x.y>corte])}'); print('  años en verde',sum(r[x.y==y].mean()>0 for y in sorted(x.y.unique())),'de',x.y.nunique(),'|',' '.join(f'{y}:{r[x.y==y].mean()*100:+.0f}({r[x.y==y].count()})' for y in sorted(x.y.unique())))
    print('  un punto peor',tx(u(x,l,q,m=1)),'| el Más',tx(u(x,l,q,True)),'| sin señal, Menos',tx(u(D[~k],l,q))); print('  misma señal: apertura',tx(u(x,'ap',1.909)),'| media',tx(u(x,'me',1.909)),'| cierre',tx(u(x,'ci',1.909)),'| la línea baja',round((x.ci-x.ap).mean(),2),'(sin señal',round((D[~k].ci-D[~k].ap).mean(),2),')')
def igual(D,f,p): return float(f(D).quantile(1-p))
if __name__=='__main__':
    print('NFL',len(N),N[['f1','f2','f6','ap','ci']].count().to_dict(),'| media prevista',N[['f1','f2','f6']].mean().round(1).to_dict(),'medido',round(N.wind.mean(),1),'| corr con el medido',N[['f1','f2','f6']].corrwith(N.wind).round(2).to_dict()); print('NCAAF',len(U),U[['f1','f2','f6','ap','ci']].count().to_dict(),U[['f1','f2','f6']].mean().round(1).to_dict())
    for D,n in((N,'NFL'),(U,'NCAAF')):
        D.dropna(subset=['f1','f2','f6'],inplace=True); m2=D[['f1','f2']].min(axis=1); print('\n==========',n)
        ficha(n+' A/C2 · −2 y −1 ≥ 10 → Menos al cierre',D,m2>=10,'ci',1.87 if n=='NFL' else 1.909,2013 if n=='NCAAF' else 2012)
        ficha(n+' B/C1 · −6 ≥ 12 → Menos a la apertura',D,D.f6>=12,'ap',1.909,2013)
        for t in(8,10,11,13,14,16): k=D.f6>=t; k2=m2>=t; print(f'  umbral {t}: −6 a la apertura {tx(u(D[k],"ap",1.909))} | −2 y −1 al cierre {tx(u(D[k2],"ci",1.87 if n=="NFL" else 1.909))}')
    q=igual(N,lambda D:D.f6,.187); print('\nNFL, igual frecuencia −6 (18,7 %): corte',round(q,1),tx(u(N[N.f6>=q],'ap',1.909)))
