"""Control de fuga (solo 2007-2020): ¿el fallo del total sale igual si solo se cuentan ausencias de ≥20 min y si se quitan las «decisión del entrenador»?"""
import sys; sys.argv=['x']; exec(open('estudio.py').read().split("if __name__=='__main__':")[0])
m=pd.read_pickle('datos/V.pkl'); G=pd.read_pickle('datos/G.pkl')
base=~m.ju&(m.gp>=8)&(m.falt<=10)
def col(k):
    s=pd.Series(np.bincount(m.gi,np.where(k,m.emn/48*(m.vt-m.vt.mul(m.emn).groupby(m.gi).transform('sum')/m.emn.groupby(m.gi).transform('sum').clip(lower=1)),0.),len(G)),index=G.index); return X.index.map(s.groupby(G.id).sum()).values.astype(float)
eT=tt-to
def pend(x,k):
    k=k&np.isfinite(x)&np.isfinite(eT); c=np.cov(-x[k],eT[k]); b=c[0,1]/c[0,0]; r=eT[k]-eT[k].mean()+b*(x[k]-x[k].mean()); return f'{b:+.2f} ± {np.sqrt(r.var()/k.sum()/c[0,0]):.2f}'
for n,k in(('todas ≥12 min',base&(m.am>=12)),('≥20 min',base&(m.am>=20)),('≥20 min, sin decisión del entrenador',base&(m.am>=20)&~m.co),('≥28 min',base&(m.am>=28)),('12-20 min',base&m.am.between(12,20)),('≥20, faltó ya el anterior',base&(m.am>=20)&(m.falt>=1)),('≥20, primera ausencia',base&(m.am>=20)&(m.falt==0))):
    x=col(k); print(f'{n:40s} ENTRENO {pend(x,epo==1)} ELEGIR {pend(x,epo==2)} | casos |efecto|≥3: {((np.abs(x)>=3)&(epo<3)).sum()}')
