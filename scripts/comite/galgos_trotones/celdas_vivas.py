# Celdas cajón×pista×distancia activas y ciego sin las 5 mejores de ELEGIR. Uso: python3 -I celdas_vivas.py <dir galgos> <dir trotones> <dir tiempo>
import sys; sys.path.insert(0,__file__.rsplit('/',1)[0])
from motor import *
np.seterr(all='ignore'); X=prepara('Greyhounds',*sys.argv[1:4],True); b=X.tab.between(1,8).values; cl=['tab','pista','d10']
se,sp,g=memoria(X,cl,b,X.e.values,X.pp.values); X['m']=se/(sp+20)
q=X.ok.values&(X.bsp<30).values&(X.fase=='CIEGO').values&(X.m<=-.2).values
c=q&(X.fecha>='2026-06-01').values; print('jun-nov 2026',c.sum())
# 5 mejores celdas elegidas SIN mirar el ciego (ELEGIR)
f,o,k=X.f.values,X.bsp.values.astype(float),X.mk.values; r=rl(f,o,X.c.values)
z=X.ok.values&(X.bsp<30).values&(X.m<=-.2).values; e=z&(X.fase=='ELEGIR').values
t=pd.Series(r[e]).groupby(g[e]).sum().nlargest(5).index; print('ciego sin las 5 mejores de ELEGIR',est(r[q&~np.isin(g,t)],k[q&~np.isin(g,t)]))
print(pd.DataFrame(dict(r=r[q],c=[f'{a}/{b}/{d}' for a,b,d in zip(X.pista[q],X.d10[q],X.tab[q])])).groupby('c').r.agg(['size','sum']).round(1).nlargest(6,'sum'))
print('EUR/mes a 50 de riesgo ~',round(r[q].sum()*50/20.7,1),'vol previo mediano',X.vol[q].median(),'BSP mediana',np.median(o[q]))
u=X[X.fecha>='2026-11-01'].drop_duplicates(cl); E=pd.DataFrame(dict(g=g,e=X.e,p=X.pp))[b].groupby('g')[['e','p']].sum(); E['m']=E.e/(E.p+20); L=E[E.m<=-.2]; Y=X[b].assign(g=g[b]).drop_duplicates('g').set_index('g')
print('celdas activas al 30-11-2026:',[(Y.pista[i],int(Y.d10[i]),int(Y.tab[i]),round(L.m[i],2)) for i in L.index if (X.pista[X.fecha>='2026-09-01']==Y.pista[i]).any()])
