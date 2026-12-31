"""A y C. Clubes y selecciones de ESPN 2003-2026 (partidos entre países): Elo propio de copas, residuo por D, minutos de los goles, descanso, vuelta. Uso: a_clubes.py <X.pkl>. Sin cuotas, salvo el bloque final."""
import sys,numpy as np,pandas as pd
X=pd.read_pickle(sys.argv[1]); X=X[X.fin&X.ph.notna()].sort_values('t').reset_index(drop=True); R={}; e=[]
for h,a,x,y,n in zip(X.h,X.a,X.ph,X.pa,X.neu):
    d=R.get(h,1500)-R.get(a,1500)+(0 if n else 90); e.append(d); s=1/(1+10**(-d/400)); g=abs(x-y); k=30*(1 if g<2 else 1.5 if g==2 else (11+g)/8)*((x>y)+.5*(x==y)-s); R[h]=R.get(h,1500)+k; R[a]=R.get(a,1500)-k
X['e']=e; X['gd']=X.ph-X.pa; X['tot']=X.ph+X.pa; Y=X[X.otro&~X.neu].copy(); L=Y.hv<=1000
def ols(M,y):
    b,*_=np.linalg.lstsq(M,y,rcond=None); r=y-M@b; V=np.linalg.inv(M.T@M); se=np.sqrt(np.diag(V@((M*r[:,None]).T@(M*r[:,None]))@V)); return b,se
CON=['conmebol.libertadores','conmebol.sudamericana','conmebol.recopa','fifa.worldq.conmebol','concacaf.champions','concacaf.leagues.cup','concacaf.champions_cup']
def efecto(Z,yc,dum,extra=()):
    Z=Z[Z[yc].notna()]; M=np.c_[np.ones(len(Z)),Z.e/100,(Z.e/100)**2,(Z.e/100)**3]+0.; M=np.c_[M,*[Z[c].values*1. for c in extra],*[d[Z.index].values*1. for d in dum]]; b,se=ols(M.astype(float),Z[yc].values.astype(float)); return ' · '.join(f'{v:+.3f} (z {v/s:+.1f}, n {int(d[Z.index].sum())})' for v,s,d in zip(b[-len(dum):],se[-len(dum):],dum))
Y['w']=(Y.gd>0)*1.; T=[('500-1.500',L&Y.D.between(500,1499)),('1.500-2.000',L&Y.D.between(1500,1999)),('2.000-3.000',L&Y.D.between(2000,2999)),('≥ 3.000',L&(Y.D>=3000)),('acostumbrado en ≥ 2.200',(Y.hv>=1500)&(Y.als>=2200)),('baja ≥ 2.000',(Y.hv>=2000)&(Y.D<=-2000))]
print('partidos entre países, no neutrales',len(Y),'· efecto añadido al Elo (regresión):',[t for t,_ in T])
for nom,Z in(('clubes',Y[~Y.sel]),('selecciones',Y[Y.sel]),('todos',Y)):
    for c,t in(('w','prob. de ganar el local'),('gd','diferencia de goles'),('tot','total de goles')): print(f'  {nom} {t}:',efecto(Z,c,[d for _,d in T]))
R1=L&(Y.D>=2000); print('\nLibertadores y Sudamericana, D ≥ 2.000 por épocas (añadido a la prob. de ganar)'); Z=Y[Y.l.isin(CON[:2])]
for a,b in((2003,2010),(2010,2016),(2016,2021),(2021,2027)): print(' ',a,b-1,efecto(Z[Z.t.dt.year.between(a,b-1)],'w',[R1]),'· gana',round(Z[Z.t.dt.year.between(a,b-1)&R1].w.mean()*100,1),'%')
print('\nDentro de R1 (añadido a la prob. de ganar y a los goles)'); r=R1
for n,k in(('primera visita en 2 años',Y.prim),('jugó hace ≤ 3 días',Y.desc<=3),('partido de vuelta en la altura',Y.vuelta)): print(f'  {n}: gana',efecto(Y,'w',[r,r&k]),'| goles',efecto(Y,'gd',[r,r&k]))
# segunda parte
Y['okg']=(Y.gol.map(len)==Y.ph+Y.pa)|(Y.gol.map(lambda g:sum(x[0]<=90 for x in g))==Y.ph+Y.pa)
for c,(a,b) in {'1-45':(0,45),'46-70':(46,70),'71-90':(71,90)}.items():
    Y['L'+c]=[sum(a<=x[0]<=b and x[2] for x in g) if o else np.nan for g,o in zip(Y.gol,Y.okg)]; Y['V'+c]=[sum(a<=x[0]<=b and not x[2] for x in g) if o else np.nan for g,o in zip(Y.gol,Y.okg)]
N=Y[Y.okg&Y.h1.notna()].copy(); N['hd']=N.h1-N.a1; print('\nGoles por tramo en R1 (efecto añadido) y media en R1 / resto',len(N))
for c in('1-45','46-70','71-90'): 
    for q in 'LV': m=r[N.index]; print(f'  {"local" if q=="L" else "visitante"} {c}: {N[q+c][m].mean():.2f} / {N[q+c][~m].mean():.2f} · efecto',efecto(N,q+c,[r]))
N['g2']=(N.ph-N.h1)-(N.pa-N.a1); N['t2']=(N.ph-N.h1)+(N.pa-N.a1); N['w2']=(N.g2>0)*1.; print('\nSegunda parte según el descanso (R1 frente al resto; efecto a igual Elo)')
for n,k in(('empate',N.hd==0),('gana el visitante',N.hd<0),('gana el local',N.hd>0),('todos',N.hd>-99)):
    z=N[k]; m=r[z.index]; print(f'  {n}: n {m.sum()} · el local gana la 2.ª parte {z.w2[m].mean()*100:.0f} % / {z.w2[~m].mean()*100:.0f} % · acaba ganando {z.w[m].mean()*100:.0f} % / {z.w[~m].mean()*100:.0f} % · goles 2.ª parte {z.t2[m].mean():.2f} / {z.t2[~m].mean():.2f}','| efecto gana 2.ª',efecto(z,'w2',[r]),'| efecto gana el partido',efecto(z,'w',[r]),'| goles',efecto(z,'t2',[r]))
