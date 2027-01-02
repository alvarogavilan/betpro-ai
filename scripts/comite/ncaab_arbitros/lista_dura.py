# Uso: lista_dura.py <espn> <ncaab.pkl> <papel>   ¿Se repite la ganancia de cada árbitro o es suerte? Barajar resultados, mitades y tamaño de lista (2/01/2027, después del examen: comprueba, no cambia la regla)
import os,sys,io,contextlib
b_=os.path.dirname(os.path.abspath(__file__)); cod=open(b_+'/lista.py').read().split("X0=prep(A)")[0].replace('__file__',repr(b_+'/lista.py'))
with contextlib.redirect_stdout(io.StringIO()): exec(compile(cod,'lista','exec'))
X0,X1=prep(A),prep(B); rng=np.random.default_rng(3)
def camino(refs,dia,r,prev=None,k=10,minimo=0):
    S={} if prev is None else dict(prev); n=0; w=np.full(len(r),-1,np.int8); i=0; N=len(r)
    while i<N:
        j=i
        while j<N and dia[j]==dia[i]: j+=1
        if n>=minimo and S:
            T=set(sorted(S,key=lambda y:-S[y])[:k]); w[i:j]=[bool(T&q) for q in refs[i:j]]
        for z in range(i,j):
            for y in refs[z]: S[y]=S.get(y,0)+r[z]
        n+=j-i; i=j
    return w
def prueba(x,nom,minimo,desde=None,reps=400):
    x=x.reset_index(drop=True); refs=[set(q) for q in x.refs]; dia=x.fecha.values.astype('datetime64[D]').astype(int); r=x.r.values.astype(float); t=x.temp.values
    ok=np.ones(len(x),bool) if desde is None else t>=desde
    def val(r,k=10): w=camino(refs,dia,r,k=k,minimo=minimo); c,s=r[(w==1)&ok],r[(w==0)&ok]; return c.mean(),s.mean(),len(c)
    print('\n'+nom,'n',len(x),'| todos',f'{100*r[ok].mean():+.1f}%')
    for k in (3,5,7,10,15,20,30): c,s,n=val(r,k); print(f'  lista de {k:2d}: con n {n:4d} {100*c:+5.1f}% | sin {100*s:+5.1f}% | diferencia {100*(c-s):+5.1f}')
    real=val(r); idx=[np.where(t==y)[0] for y in np.unique(t)]; D=[]
    for _ in range(reps):
        q=r.copy()
        for i in idx: q[i]=r[rng.permutation(i)]
        c,s,_n=val(q); D.append((c,c-s))
    D=np.array(D); print(f'  barajando resultados dentro de cada temporada ({reps}): con lista media {100*D[:,0].mean():+.1f}%; iguala o supera lo real {100*(D[:,0]>=real[0]).mean():.1f}% · diferencia media {100*D[:,1].mean():+.1f}, iguala o supera {100*(D[:,1]>=real[0]-real[1]).mean():.1f}%')
    for nm,a in (('temporadas pares/impares',t%2==0),('primera/segunda mitad',np.arange(len(r))<len(r)//2)):
        s={}
        for z,q in enumerate(refs):
            for y in q: s.setdefault(y,([],[]))[int(a[z])].append(r[z])
        v=np.array([(np.mean(p),np.mean(q),min(len(p),len(q))) for p,q in s.values() if min(len(p),len(q))>=10]); print(f'  {nm}: {len(v)} árbitros con 10+ avisos en cada lado, parecido de la ganancia {np.corrcoef(v[:,0],v[:,1])[0,1]:+.2f}')
prueba(X0,'HASTA dic-2018',300); prueba(X1,'2021-26 (lista desde dic-2018)',0,2021)
