import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('quinteto.py').read())
f=np.digitize(P.falt.values,[1,2,3,5]); tr=(G.temp.values[gi]<=2015)&ok; M=B&J5&~ti; W=np.zeros(len(P)); print('prob. de no jugar (2007-15) según perdidos 0,1,2,3-4,5+')
for h in (True,False):
    o=[]
    for b in range(5): k=M&(hab==h)&(f==b); p=1-ju[k&tr].mean(); W[k]=p; o.append(f'{p:.2f} (luego {1-ju[k&(G.temp.values[gi]>2020)&ok].mean():.2f})')
    print('titular habitual' if h else 'suplente       ',o)
x=pd.Series(np.bincount(gi,P.ef_t.values*W,n)).groupby(GID).sum().reindex(gid).values
for c in (3,2,2.5,4):
    s=np.where(x>=c,-1,np.where(x<=-c,1,0))
    for d in (0,.5,1) if c==3 else (0,): print(f'W ≥{c} {d} peor |',' | '.join(res(pag(s,d),ep==e,dia) for e in(1,2,3)))
s=np.where(x>=3,-1,np.where(x<=-3,1,0)); u=pag(s); print('temporadas',' '.join(f'{y}:{res(u,X.temp.values==y,dia)}' for y in sorted(X.temp.unique()))); print('nivel',{v:[res(u,(X.niv.values==v)&(ep==e),dia) for e in(1,2,3)] for v in(1,2,3)}); print('Menos',[res(u,(s<0)&(ep==e),dia) for e in(1,2,3)],'Más',[res(u,(s>0)&(ep==e),dia) for e in(1,2,3)])
mv=-s*(X.too.values.astype(float)-to)*-1
print('línea ya movida ≥1 a favor',[res(u,(s!=0)&(s*(to-X.too.values.astype(float))>=1)&(ep==e),dia) for e in(1,2,3)]); X.assign(W=x,sW=s)[['temp','dia','h','a','to','sp','W','sW','epo','niv']].to_pickle('datos/W_m.pkl')
