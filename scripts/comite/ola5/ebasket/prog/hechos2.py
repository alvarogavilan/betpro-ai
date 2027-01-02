# ¿aguantan pareja y cruce anterior con una fuerza mejor medida? Regresión conjunta: Elo lento+medio+rápido + señales
import sys,runpy,io,contextlib,numpy as np
with contextlib.redirect_stdout(io.StringIO()): g=runpy.run_path('/home/user/ag_datos/ola5/ebasket/prog/hechos.py')
globals().update({k:g[k] for k in('elo','fit','ll','W','F','y','C','L','t','n','collections')})
E=np.column_stack([elo(k)[0][:,0] for k in(.02,.05,.1,.25)])
def pareja(base,N0,minimo):
    pr=collections.defaultdict(list); z=np.zeros(n)
    for i,r in enumerate(L):
        k=frozenset((r['a'],r['b'])); s=1 if r['a']<r['b'] else -1; h=pr[k]
        if len(h)>=minimo: z[i]=s*sum(h)/(len(h)+N0)
        h.append(s*(y[i]-base[i]))
    return z
# fuerza ajustada solo con ENTRENO
w0,_=fit(E[W&(F==0)],y[W&(F==0)]); base=1/(1+np.exp(-E@w0)); print('pesos',w0.round(2)); 
for k in(0,1,2): print(k,'fuerza combinada %.4f'%ll(base[W&(F==k)],y[W&(F==k)]))
z=pareja(base,10,5)
for nm,x in(('pareja',z),('cruce anterior',C[:,3])):
    s=[]
    for k in(0,1,2):
        m=W&(F==k); w,e=fit(np.c_[E[m],x[m]],y[m]); s.append(f'{w[-1]:+.3f} ({w[-1]/e[-1]:+.1f})')
    print(nm,' | '.join(s))
# cuánto cambia la probabilidad: cortes fijos
for u in(.04,.07,.1):
    for k in(0,1,2):
        m=W&(F==k)&(abs(z)>=u); s=np.sign(z[m]); print(f'pareja ≥{u}: época {k} n {m.sum()} gana el lado favorecido {np.where(s>0,y[m],1-y[m]).mean():.3f} esperado {np.where(s>0,base[m],1-base[m]).mean():.3f}',end=' ; ')
    print()
for k in(0,1,2):
    m=W&(F==k)&(C[:,3]!=0); s=C[m,3]; print(f'repite el ganador del día: época {k} n {m.sum()} real {np.where(s>0,y[m],1-y[m]).mean():.3f} esperado {np.where(s>0,base[m],1-base[m]).mean():.3f}')
