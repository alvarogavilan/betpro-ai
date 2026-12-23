"""Pago anticipado: P(va 2 arriba y no gana) PARTIDO A PARTIDO en vez de una por banda de cuota. Escrito antes de mirar resultados (23/12/2026).
 1) De las cuotas de B365 (1X2) y de más/menos 2,5 salen los goles esperados de cada equipo; con ellos, la probabilidad exacta de ir 2 arriba y no ganar (Poisson).
 2) Una logística la corrige con lo que pasó de verdad, SOLO con partidos hasta mayo de 2024.
 3) Examen jul-2024 a hoy: ¿predice mejor que la banda? ¿Y la regla de siempre (comisión 5 %, un salto peor, EV ≥ 1 %, pérdida normal ≤ +1 %) da más partidos o más ganancia?
Aprueba si mejora la pérdida logarítmica fuera de muestra con z > 1,65 y el ROI real de lo que elige es > 0 con z > 1,65.
Uso: python3 partido_a_partido.py <dir pago_anticipado__espn_*.jsonl.gz> <salida.pkl>"""
import sys,os,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); RA=os.path.join(AQ,'..','..','..'); sys.path.insert(0,AQ)
import futbol as f
from scipy.stats import poisson
from scipy.interpolate import RegularGridInterpolator
from sklearn.linear_model import LogisticRegression
G=np.round(np.arange(.15,4.61,.05),2); NG=14
def dosup(q):   # P(en algún momento +2 y al final no gana | n goles), cada gol es del equipo con prob. q
    D={(0,0):1.}; out=[0.]
    for _ in range(NG):
        E={}
        for (d,h),p in D.items():
            for dd,pp in((1,q),(-1,1-q)): k=(d+dd,1 if h or d+dd>=2 else 0); E[k]=E.get(k,0)+p*pp
        D=E; out.append(sum(p for (d,h),p in D.items() if h and d<=0))
    return np.array(out)
def rejilla():
    A=np.zeros((len(G),len(G),3)); k=np.arange(16); Q=np.round(np.linspace(0,1,201),4); U=np.array([dosup(q) for q in Q])
    for i,a in enumerate(G):
        for j,b in enumerate(G):
            m=np.outer(poisson.pmf(k,a),poisson.pmf(k,b)); A[i,j]=np.tril(m,-1).sum(),1-poisson.cdf(2,a+b),(poisson.pmf(np.arange(NG+1),a+b)*U[int(round(200*a/(a+b)))]).sum()
    return A
A=rejilla()
def inversa(pw,po,pl):   # goles esperados que mejor casan gana / más de 2,5 / pierde
    out=np.zeros((len(pw),3)); W=A[:,:,0].ravel(); O=A[:,:,1].ravel(); L=A[:,:,0].T.ravel(); Z=A[:,:,2].ravel(); I,J=np.meshgrid(G,G,indexing='ij'); I,J=I.ravel(),J.ravel()
    for s in range(0,len(pw),2000):
        d=(pw[s:s+2000,None]-W)**2+(po[s:s+2000,None]-O)**2+(pl[s:s+2000,None]-L)**2; n=np.argpartition(d,4,axis=1)[:,:4]; w=1/(np.take_along_axis(d,n,1)+1e-6); w/=w.sum(1,keepdims=True)
        for c,v in enumerate((I,J,Z)): out[s:s+2000,c]=(v[n]*w).sum(1)
    return out
def _t(a): return inversa(*a)
def reparte(*v):
    from multiprocessing import get_context
    with get_context('fork').Pool(4) as p: return np.concatenate(p.map(_t,list(zip(*[np.array_split(x,16) for x in v]))))
F=pd.read_parquet(RA+'/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); F=F[F.Div.isin(f.DIV.values())].copy(); F['Date']=pd.to_datetime(F.Date).dt.normalize(); F['idx']=np.arange(len(F))
E=f.leer_espn(sys.argv[1]); M,_=f.cruzar(F,E); M=M[M.marcador_ok&M.completo].reset_index(drop=True); tr=[f.dos_arriba(s) for s in M.seq]; M['ul']=[bool(t[0]) for t in tr]; M['uv']=[bool(t[1]) for t in tr]
n1=lambda *c: pd.concat([M[x] for x in c if x in M],axis=1).bfill(axis=1).iloc[:,0].astype(float)
nue=M.Date>='2024-06-05'
def prob(h,d,a,ov,un): t=1/h+1/d+1/a; o=1/ov; return (1/h)/t,(1/d)/t,(1/a)/t,o/(o+1/un)
P=[]
for m,cols in((~nue,('B365H','B365D','B365A')),(nue,('B365CH','B365CD','B365CA'))):
    x=M[m]; ov=(n1('B365>2.5','Avg>2.5','BbAv>2.5') if not m.equals(nue) else n1('B365C>2.5','AvgC>2.5'))[m]; un=(n1('B365<2.5','Avg<2.5','BbAv<2.5') if not m.equals(nue) else n1('B365C<2.5','AvgC<2.5'))[m]
    ph,pd_,pa,po=prob(*[x[c].astype(float) for c in cols],ov,un)
    for lado,pw,pl,o,b,g,u in(('local',ph,pa,cols[0],'BFECH','H','ul'),('visitante',pa,ph,cols[2],'BFECA','A','uv')):
        P.append(pd.DataFrame(dict(partido=x.idx,fecha=x.Date,Div=x.Div,lado=lado,O=x[o].astype(float),L=x[b].astype(float),pw=pw,pdr=pd_,pl=pl,po=po,gana=x.FTR==g,dis=x[u])))
P=pd.concat(P,ignore_index=True); P=P[np.isfinite(P[['O','pw','po','pl']]).all(axis=1)&(P.O>1.01)&P.po.between(.05,.95)].reset_index(drop=True)
P[['g1','g2','an']]=reparte(P.pw.values,P.po.values,P.pl.values); P['y']=(P.dis&~P.gana).astype(int); P['nue']=P.fecha>='2024-06-05'
cor=[1,1.2,1.35,1.5,1.75,2,2.5,3,4,6,10,1000]; b=pd.cut(P.O,cor); T=P[~P.nue].groupby(b[~P.nue],observed=True).y.mean(); P['pb']=b.map(T).astype(float)
lg=np.log(P.an/(1-P.an)); X=np.c_[lg,lg**2,P.lado=='local',np.log(P.g1+P.g2),np.log(P.pw/(1-P.pw))]; mu,sd=X[~P.nue].mean(0),X[~P.nue].std(0); X=(X-mu)/sd
m=LogisticRegression(C=1.,max_iter=500).fit(X[~P.nue],P.y[~P.nue]); P['pm']=m.predict_proba(X)[:,1]; P.to_pickle(sys.argv[2])
N=P[P.nue]; ll=lambda p:-(N.y*np.log(p)+(1-N.y)*np.log(1-p)); d=ll(N.pb)-ll(N.pm); d=d.groupby(N.partido).sum()
print('entrena',(~P.nue).sum(),'examen',len(N),f"base {100*N.y.mean():.2f}% · mejora de pérdida z {d.mean()/d.std()*len(d)**.5:+.2f}"); import json; C=dict(b0=float(m.intercept_[0]),b=m.coef_[0].tolist(),mu=mu.tolist(),sd=sd.tolist()); print('modelo',json.dumps(C)); json.dump(dict(C,casos=N.sample(60,random_state=1)[['O','pw','po','pl','lado','an','pm']].to_dict('records')),open(sys.argv[2]+'.json','w'))
q=pd.qcut(N.pm,8); print(N.groupby(q,observed=True).agg(n=('y','size'),modelo=('pm',lambda v:100*v.mean()),banda=('pb',lambda v:100*v.mean()),real=('y',lambda v:100*v.mean())).round(2).to_string())
tick=lambda l: np.select([l<2,l<3,l<4,l<6,l<10],[.01,.02,.05,.1,.2],.5); N=N[np.isfinite(N.L)&(N.L>1.01)&(N.O<12)].copy(); mes=(N.fecha.max()-N.fecha.min()).days/30.4
for c in(.05,.02):
  for nt in(0,1):
    L=N.L+nt*tick(N.L); s=N.O/(L-c); N['ql']=-1+s*(1-c); N['pn']=np.where(N.y==1,N.ql+N.O,N.ql); N['r']=s*(L-1); print(f'\n## comisión {c:.0%}, lay {nt} salto peor')
    for nom,p in(('por banda',N.pb),('partido a partido',N.pm)):
        for u in(0,.01,.02,.03):
            x=N[(N.ql+p*N.O>=u)&(N.ql<=.01)]; pp=p[x.index]
            print(f'  {nom:18} EV≥{u:.0%} n {len(x):5} ({len(x)/mes:4.0f}/mes) cuota {x.O.mean():.2f} pérdida normal {100*x.ql.mean():+.2f}% salta {100*x.y.mean():.2f}% (esperado {100*pp.mean():.2f}%) EV {100*(x.ql+pp*x.O).mean():+.2f}% ROI real {100*x.pn.mean():+.2f}% z {x.pn.mean()/x.pn.std()*len(x)**.5:+.2f} · €/mes a 100 €: EV {100*(x.ql+pp*x.O).sum()/mes:+.0f} real {100*x.pn.sum()/mes:+.0f} · lay medio {100*x.r.mean():.0f} €')
