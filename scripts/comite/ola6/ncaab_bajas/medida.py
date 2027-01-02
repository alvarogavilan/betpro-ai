"""Cuánto de la baja queda sin contar en la línea de cierre (puntos por cada punto de efecto). Solo ENTRENO + ELEGIR."""
import sys; sys.argv=['x']; exec(open('estudio.py').read().split("if __name__")[0])
def pend(x,y,k):
    k=k&np.isfinite(y)&np.isfinite(x); x=x[k]-x[k].mean(); y=y[k]-y[k].mean(); b=(x@y)/(x@x); r=y-b*x; return f'{b:+.2f} ± {np.sqrt((r@r)/k.sum()/(x@x)):.2f}'
print('liga | quién falta | nivel | TOTAL: lo que movió la línea desde la apertura | TOTAL sin contar al cierre | MARGEN movimiento | MARGEN sin contar')
for L,l in(('hombres',M),('mujeres',W),('WNBA',N)):
    X=l.X
    for s in('E','H','TODO','A1','V'):
        xt=-l.t(s); xm=-l.m(s); 
        for z,nz in((0,'todas'),(3,'grandes'),(2,'medias'),(1,'pequeñas')):
            if z and (L=='WNBA' or s in('V',)): continue
            k=(l.epo<3)&((l.niv==z)|(z==0)); f=lambda *a:pend(*a) if (np.isfinite(a[1])&a[2]).sum()>300 else '—'
            print(f"{L} | {s} | {nz} | {f(xt,(X.to-X.too).values.astype(float),k)} | {f(xt,(l.tt-X.to).values.astype(float),k)} | {f(xm,-(X.sp-X.spo).values.astype(float),k)} | {f(xm,(l.mg+X.sp).values.astype(float),k)}")
