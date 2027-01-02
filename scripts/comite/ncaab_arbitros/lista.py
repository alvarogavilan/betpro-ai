# Uso: lista.py <espn> <ncaab.pkl> <papel>   Lista de árbitros que sostiene la regla: examen en los años anteriores y paseo 2018-26
import os,collections
a_=os.path.dirname(os.path.abspath(__file__)); exec(compile(open(a_+'/afinado.py').read().replace("aqui=os.path.dirname(os.path.abspath(__file__))","aqui=a_"),'af','exec'))
print('\n=== LISTA')
def prep(x):
    x=x[(x.p<=u)&(x.abs_sp<18)].sort_values(['fecha','id']).copy(); x['refs']=[[' '.join(y.split()) for y in q.split('|')] for q in x.ofic_s]
    for c,k,o in (('r',0,1.87),('r2',2,1.70),('r4',4,1.60),('rm',-1,1.87)): x[c]=np.where(x.pts<x.to+k,o-1,np.where(x.pts>x.to+k,-1.,0))
    return x
def paseo(x,U,k=10,minimo=300):
    w=[]; T=set(); n=sum(len(v) for v in U.values())//3
    for f,g in x.groupby('fecha',sort=True):
        T=set(sorted(U,key=lambda y:-sum(U[y]))[:k]) if n>=minimo else None
        w+=[None if T is None else bool(T&set(q)) for q in g.refs]
        for q,r in zip(g.refs,g.r): [U[y].append(r) for y in q]
        n+=len(g)
    return pd.Series(w,x.index,dtype=object),T
def m(x,c='r'):
    if len(x)<5: return f'n {len(x)}'
    d=x.groupby('fecha')[c].agg(['sum','size']); e=d['sum']-x[c].mean()*d['size']; return f'n {len(x):4d} acierta {100*(x[c]>0).sum()/(x[c]!=0).sum():.1f}% {100*x[c].mean():+5.1f}% z {x[c].sum()/np.sqrt((e**2).sum()):+.2f}'
def informe(x,w,nom):
    c,s=x[w==True],x[w==False]; print(nom,'\n   CON lista  normal',m(c),'| +2',m(c,'r2'),'| +4',m(c,'r4'),'| un punto peor',m(c,'rm'),'\n   SIN lista  normal',m(s),'| +2',m(s,'r2'),'| +4',m(s,'r4'))
    for t,g in x[w.notna()].groupby('temp'): print('     ',t,'con',m(g[w[g.index]==True]),'| sin',m(g[w[g.index]==False]))
X0=prep(A); U=collections.defaultdict(list); w0,_=paseo(X0,U); print('sin lista todavía',w0.isna().sum()); informe(X0,w0,'EXAMEN hasta 15/12/2018')
X1=prep(B); w1,T=paseo(X1,collections.defaultdict(list),minimo=0); g=X1.temp>=2021; informe(X1[g],w1[g],'2021-26, lista empezada en dic-2018 (ya visto)')
w2,T2=paseo(X1,U); informe(X1,w2,'2018-26, lista con toda la historia desde 2007 (informativo)')
print('lista hoy desde 2018:',sorted(T),'\nlista hoy desde 2007:',sorted(T2))
import pickle; pickle.dump((X1[['id','fecha','temp','refs','r','r2','r4','pts','to','sp']],w1,w2),open(PAP+'/lista.pkl','wb'))
