"""Cuánto se equivoca la línea de cierre por situación, en puntos. Solo 2007-08 a 2019-20 (el CIEGO no se mira). 1.ª mitad: reparto ajustado en ENTRENO."""
import sys; sys.argv=['x']; exec(open('estudio.py').read().split("if __name__=='__main__':")[0])
h1=(X.h1-X.a1).values; t1=(X.h1+X.a1).values; k=(epo==1)&np.isfinite(h1)&np.isfinite(sp); pm=np.polyfit(-sp[k],h1[k],1); pt=np.polyfit(to[k],t1[k],1); print('1.ª mitad margen',pm.round(3),'total',pt.round(3))
e=mg+sp; eT=tt-to; eh1=h1-np.polyval(pm,-sp); et1=t1-np.polyval(pt,to); mv=(X.sp_c-X.sp_o).values; mvT=(X.to_c-X.to_o).values; an=epo<3
def M(x,k):
    k=k&np.isfinite(x); v=x[k]; s=pd.Series(v-v.mean()).groupby(dia[k]).sum(); return f'{v.mean():+5.2f} (z{v.mean()*len(v)/np.sqrt((s**2).sum()):+4.1f})'
print('situación | n | línea se mueve contra él | margen del equipo − cierre | 1.ª mitad | total: movimiento | total − cierre | 1.ª mitad total')
for n,(a,b_) in SE.items():
    if n=='DOS': continue
    l=np.where(a,1,np.where(b_,-1,0)); k=(l!=0)&an&np.isfinite(sp); print(f'{n:12s} {k.sum():5d} | {M(l*mv,k)} | {M(l*e,k)} | {M(l*eh1,k)} | {M(mvT,k)} | {M(eT,k)} | {M(et1,k)}')
# ¿cuenta la casa todo el valor que falta?
dp=ap_-hp; dt=X.h_pert.values+X.a_pert.values
for nm,y in(('movimiento salida→cierre del margen',-mv),('resultado − salida',mg+X.sp_o.values),('resultado − cierre',e)):
    k=an&np.isfinite(y)&np.isfinite(dp); c=np.cov(dp[k],y[k]); b1=c[0,1]/c[0,0]; r=y[k]-y[k].mean()-b1*(dp[k]-dp[k].mean()); se=np.sqrt(r.var()/k.sum()/c[0,0]); print(f'{nm}: por cada punto de valor que falta, {b1:+.2f} ± {se:.2f}')
for nm,y in(('movimiento del total',mvT),('total − salida',tt-X.to_o.values),('total − cierre',eT)):
    k=an&np.isfinite(y)&np.isfinite(dt); c=np.cov(-dt[k],y[k]); b1=c[0,1]/c[0,0]; r=y[k]-y[k].mean()-b1*(-dt[k]+dt[k].mean()); se=np.sqrt(r.var()/k.sum()/c[0,0]); print(f'{nm}: por cada punto de total que se va, {b1:+.2f} ± {se:.2f}')
for nm,p,o,c,y in(('margen',X.mpred.values,-X.sp_o.values,-sp,mg),('total',X.tpred.values,X.to_o.values,to,tt)):
    for q in(1,2): k=(epo==q)&np.isfinite(p)&np.isfinite(o)&np.isfinite(c); print(nm,'época',q,'desviación del error: modelo',np.std(y[k]-p[k]).round(2),'salida',np.std(y[k]-o[k]).round(2),'cierre',np.std(y[k]-c[k]).round(2))
