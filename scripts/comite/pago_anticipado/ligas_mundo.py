"""Pago anticipado SIN cubrir en 15 ligas de fuera de la muestra (Argentina, Brasil, EE. UU., Nórdicas, Japón…). Escrito antes de mirar resultados (23/12/2026).
 Misma regla congelada: EV = cuota de Bet365·(justa de Betfair sin margen + promo) − 1 ≥ 1 %, cuota ≤ 12, suma 1/cuota de Betfair 0,995-1,03. Aquí solo hay cuota de CIERRE y solo desde 2025.
 No hay más/menos 2,5 en estos ficheros: los goles esperados salen solo del 1X2 y la logística se reajusta con las ligas europeas hasta may-2024 (y se comprueba en ellas desde jul-2024).
 Vale como ampliación si el EV medio de las elegidas es > 0 (lo es por construcción), hay ≥ 20 al mes, y la ganancia real no contradice lo esperado (z > −1,65) y es > 0.
 Uso: python3 ligas_mundo.py <pp.pkl> <carpeta con XXX.csv de football-data/new>"""
import sys,os,glob,warnings,numpy as np,pandas as pd; warnings.filterwarnings('ignore')
AQ=os.path.dirname(os.path.abspath(__file__)); s=open(AQ+'/partido_a_partido.py').read().replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); exec(s[s.index('import sys'):s.index('F=pd.read_parquet(')])
def solo1x2(pw,pl):      # celda más cercana en (gana, pierde): goles esperados y promo exacta
    W=A[:,:,0].ravel(); L=A[:,:,0].T.ravel(); Z=A[:,:,2].ravel(); I,J=[x.ravel() for x in np.meshgrid(G,G,indexing='ij')]; o=np.zeros((len(pw),3))
    for i in range(0,len(pw),2000):
        d=(pw[i:i+2000,None]-W)**2+(pl[i:i+2000,None]-L)**2; n=np.argpartition(d,4,axis=1)[:,:4]; w=1/(np.take_along_axis(d,n,1)+1e-6); w/=w.sum(1,keepdims=True)
        for c,v in enumerate((I,J,Z)): o[i:i+2000,c]=(v[n]*w).sum(1)
    return o
def _u(a): return solo1x2(*a)
def rap(a,b):
    from multiprocessing import get_context
    with get_context('fork').Pool(4) as p: return np.concatenate(p.map(_u,list(zip(np.array_split(a,16),np.array_split(b,16)))))
def rasgos(o,pw,loc): lg=np.log(o[:,2]/(1-o[:,2])); return np.c_[lg,lg**2,loc,np.log(o[:,0]+o[:,1]),np.log(pw/(1-pw))]
P=pd.read_pickle(sys.argv[1]); P=P[P.fecha>='2012-07-01'].reset_index(drop=True); X=rasgos(rap(P.pw.values,P.pl.values),P.pw.values,(P.lado=='local').values); t=(~P.nue).values; mu,sd=X[t].mean(0),X[t].std(0); m=LogisticRegression(C=1.,max_iter=500).fit((X[t]-mu)/sd,P.y[t]); P['p1']=m.predict_proba((X-mu)/sd)[:,1]
N=P[P.nue]; ll=lambda p:-(N.y*np.log(p)+(1-N.y)*np.log(1-p)); print(f'promo sin más/menos, ligas europeas desde jul-2024: prevista {100*N.p1.mean():.2f}% (con más/menos {100*N.pm.mean():.2f}%) real {100*N.y.mean():.2f}% · correlación con el modelo completo {N.p1.corr(N.pm):.3f} · error medio {100*(N.p1-N.pm).abs().mean():.2f} puntos')
D=[]
for f_ in sorted(glob.glob(sys.argv[2]+'/*.csv')):
    d=pd.read_csv(f_,encoding='utf-8-sig',encoding_errors='replace')
    if 'B365CH' in d: D.append(d[['Country','League','Date','Home','Away','HG','AG','Res','B365CH','B365CD','B365CA','BFECH','BFECD','BFECA','PSCH','PSCD','PSCA']].assign(pais=os.path.basename(f_)[:3]))
D=pd.concat(D,ignore_index=True); D['fecha']=pd.to_datetime(D.Date,dayfirst=True); D=D.dropna(subset=['B365CH','B365CD','B365CA','Res'])
def pot(q):
    lo,hi=np.full(q.shape[1],.5),np.full(q.shape[1],2.)
    for _ in range(45): k=(lo+hi)/2; b=(q**k).sum(0)>1; lo=np.where(b,k,lo); hi=np.where(b,hi,k)
    return (q**((lo+hi)/2))[0]
R=[]
for l,o,r in(('H','A','H'),('A','H','A')):
    g=lambda p,x:D[p+x].astype(float).values; b=np.array([g('B365C',l),g('B365C','D'),g('B365C',o)]); e=np.array([g('BFEC',l),g('BFEC','D'),g('BFEC',o)]); se=(1/e).sum(0); q=1/b; pw,pl=q[0]/q.sum(0),q[2]/q.sum(0); ok=np.isfinite(e).all(0)&(se>=.995)&(se<=1.03)&(b[0]>1.05)&(b.min(0)>1)
    d=D[ok].copy(); d['O']=b[0][ok]; d['mar']=q.sum(0)[ok]-1; d['p']=pot(1/e[:,ok]); d['pm']=m.predict_proba((rasgos(rap(pw[ok],pl[ok]),pw[ok],np.full(ok.sum(),l=='H'))-mu)/sd)[:,1]; d['gana']=(d.Res==r); d['lado']=l; R.append(d)
R=pd.concat(R,ignore_index=True); R['ev']=R.O*(R.p+R.pm)-1; R['esp0']=R.O*R.p-1; R['pn0']=R.gana*R.O-1; R.to_pickle(sys.argv[2]+'/mundo.pkl')
mes=(R.fecha.max()-R.fecha.min()).days/30.4; print(f'{len(R)//2} partidos con las dos cuotas · {R.fecha.min():%d/%m/%Y}-{R.fecha.max():%d/%m/%Y} · margen mediano de Bet365 {100*R.mar.median():.1f}%')
Z=R[(R.ev>=.01)&(R.O<=12)]; d=Z.pn0-Z.esp0; print(f'ELEGIDAS {len(Z)} ({len(Z)/mes:.0f}/mes) cuota {Z.O.mean():.2f} · EV {100*Z.ev.mean():+.2f}% · sin contar la oferta: esperado {100*Z.esp0.mean():+.2f}%, real {100*Z.pn0.mean():+.2f}% (diferencia z {d.mean()/d.std()*len(d)**.5:+.2f}) · real + promo prevista {100*(Z.pn0+Z.pm*Z.O).mean():+.2f}% · €/mes a 100 €: {100*Z.ev.sum()/mes:+.0f}')
print(Z.groupby('pais').agg(n=('O','size'),ev=('ev','mean'),real0=('pn0','mean')).assign(margen=R.groupby('pais').mar.median()).mul([1/mes,100,100,100]).round(1).sort_values('n',ascending=False).T.to_string()); a=Z[Z.fecha>='2026-01-01'].fecha.dt.month.value_counts().sort_index(); print('por mes de 2026:',a.to_dict())
