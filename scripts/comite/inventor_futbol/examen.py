"""Pasos 1 y 2 de las ideas de partido. Uso: python3 -I examen.py <dir trabajo> [ciego]"""
import sys,numpy as np,pandas as pd
W=sys.argv[1]; CI=len(sys.argv)>2
G=pd.read_pickle(W+'/B2.pkl'); M=pd.read_pickle(W+'/M.pkl'); M=M.join(G,on='i')
def ah(l,m,o):
    h=lambda x:np.where(m+x>0,o-1,np.where(m+x==0,0.,-1.)); q=np.isclose((l*4)%2,1); r=np.where(q,(h(l-.25)+h(l+.25))/2,h(l)); return np.where(np.isnan(l)|np.isnan(o),np.nan,r)
def precio(M,b,lado):                     # devuelve ganancia por unidad, cuota y si la cuota es real
    mg=(M.gh-M.ga).values.astype(float); t=(M.gh+M.ga).values
    if b in('mas','menos'):
        r,e=(M.oO,M.mO) if b=='mas' else (M.oU,M.mU); o=r.fillna(e); w=t>2.5 if b=='mas' else t<2.5; return np.where(o.isna(),np.nan,np.where(w,o-1,-1.)),o.values,r.notna().values
    if b=='empate': r=M.oD.fillna(M.sD); return np.where(r.isna(),np.nan,np.where(mg==0,r-1,-1.)),r.values,r.notna().values
    s=lado*M.l.values if b=='ah' else 1; s=np.broadcast_to(s,len(M)); real=M.oL.notna()&M.oV.notna()&M.lnC.notna(); lh=np.where(real,M.lnC,M.BbAHh)
    o=np.where(s>0,np.where(real,M.oL,M.BbAvAHH),np.where(real,M.oV,M.BbAvAHA)).astype(float); return ah(lh*s,mg*s,o),o,real.values
z=lambda x:np.nan if len(x)<5 or x.std()==0 else x.mean()/x.std(ddof=1)*len(x)**.5
FA=(('ENTRENO','2012-07-01','2018-06-30'),('ELEGIR','2018-07-01','2022-06-30'),('CIEGO','2022-07-01','2026-12-31'))
V=[('P01','empate',0),('P01','menos',0),('P01b','empate',0),('P01b','menos',0),('P03','mas',0),('P03','ah',-1),('P04','mas',0),('P04','ah',-1),('P05','ah',-1),('P06','ah',-1),('P07','ah',-1),('P07','mas',0),('P08','ah',-1),('P09','ah',-1),('P10','menos',0),('P10','empate',0),('P11','ah',-1),('P12','ah',-1),('P12','menos',0),('P13','ah',-1),('P13','mas',0),('P14','menos',0),('P15','ah',1),('P16','mas',0),('P16','ah',-1),('P17','menos',0),('P17','ahl',1),('P18','ah',-1),('P19','ah',-1),('P20','ah',-1)]
print('idea variante  | paso 1: n, efecto (goles o margen en la dirección anunciada), z | paso 2 por fase: n ROI z (% con cuota real)')
for k,b,l in V:
    x=M[M.k==k].drop_duplicates('i' if b in('mas','menos','empate','ahl') else ['i','l'])
    if (k,b)==('P16','ah'): x=x[x.l==-1]
    if b=='ahl': x=x.assign(l=1); b='ah'
    x=x[x.fecha>='2012-07-01']
    e=(x.rG if b=='mas' else -x.rG if b=='menos' else x.rE if b=='empate' else x.rM*x.l*l).dropna()
    s=f'{k:5}{b:7}{l:+d} | {len(e):6} {e.mean():+.3f} z {z(e):+5.2f} |'
    p,o,re_=precio(x,b,l); ok=~np.isnan(p); q=[]
    for f,a,c in FA:
        m=ok&(x.fecha>=a).values&(x.fecha<=c).values
        if f=='CIEGO' and not CI: s+=f' CIEGO n {m.sum()} (tapado)'; continue
        s+=f' {f} {m.sum():5} {100*p[m].mean() if m.sum() else 0:+6.1f}% z {z(p[m]):+5.2f} ({100*re_[m].mean() if m.sum() else 0:.0f}%)'; q.append((p[m].mean() if m.sum() else -1,z(p[m]),m.sum()))
    jm=ok&(x.fecha<='2022-06-30').values
    pasa=(q[0][0]>0 and q[1][0]>0 and ((q[0][1]>1 and q[1][1]>1) or (min(q[0][2],q[1][2])<100 and z(p[jm])>=1.5))); s+=f' · E+G z {z(p[jm]):+.2f}'+('  <<< PASA' if pasa else '')
    if CI:
        m=ok&(x.fecha>='2026-01-01').values; s+=f' · 2026: n {m.sum()} aciertos {int((p[m]>0).sum())} {50*p[m].sum():+.0f} €'
    print(s)
# P21: primera parte tras el parón
x=M[(M.k=='P21')&M.HTHG.notna()]; y=G[G['div'].isin(x['div'].unique())&(G.fecha>='2012-07-01')&G.HTHG.notna()&~G.index.isin(x.i)]
a=(x.HTHG+x.HTAG); mb=(y.HTHG+y.HTAG).groupby([y['div'],y.temp]).mean(); r=a-pd.Series([mb.get((d,t),np.nan) for d,t in zip(x['div'],x.temp)],x.index); r=r.dropna(); print(f'P21 goles 1.ª parte tras parón: n {len(r)} diferencia {r.mean():+.3f} z {z(r):+.2f}; total partido rG {x.rG.mean():+.3f} z {z(x.rG.dropna()):+.2f}')
