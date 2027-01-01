import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('examen.py').read())
X=pd.read_pickle(P+'tabla.pkl'); print('tabla',X.shape,list(X.columns)); print('años con línea',X[X.to.notna()].groupby('y').size().to_dict(),'| con cuota',X[X.qu.notna()].groupby('y').size().to_dict())
B=D.copy(); q=[]
for r0 in B.itertuples():
    h=B[(B.sede==r0.sede)&(B.y<r0.y)&((B.d-r0.d).abs()<=12)]; e=B[B.y<r0.y]
    q.append((r0.w-h.w.mean(),r0.T-h['T'].mean(),e.to.mean()) if len(h)>=6 else (np.nan,)*3)
B[['w1','t1','c1']]=q; B['F1']=-0.1448-0.4397*(B.to-B.c1)+0.5422*B.t1/5+1.3194*B.w1.clip(-20,20)/10; V=B[B.F1<=-1]; print('1 solo años anteriores: con dato',int(B.F1.notna().sum()),r(V),{int(y):r(v) for y,v in V.groupby('y')})
x=Q.uM; db=x.groupby(Q.dia).sum().nlargest(5).index; hb=x.groupby(Q.sede).sum().nlargest(3).index; print('2',r(Q[~Q.dia.isin(db)&~Q.sede.isin(hb)]),'| solo sin días',r(Q[~Q.dia.isin(db)]))
ari=Q.lon<-100 if 'lon' in Q else Q.sede.astype(str).map(lambda s:O.get(s,{}).get('lon',0)<-100); print('3 Arizona',r(Q[ari]),'| Florida',r(Q[~ari]))
l=-0.4397*(D.to-c.loc[D.index]); t=0.5422*D['dt']/5; w=1.3194*D.dw.clip(-20,20)/10; print('4 sin línea',r(D[-.1448+t+w<=-1]),'| sin temp',r(D[-.1448+l+w<=-1]),'| sin viento',r(D[-.1448+l+t<=-1]),'| solo línea',r(D[-.1448+l<=-1])); print('  lo que el viento absoluto no avisaba',r(Q[Q.w>-6]),'| lo que sí',r(Q[Q.w<=-6]))
rg=np.random.default_rng(3); k=(D.F<=-1).values; U=D.uM.values; idx=[i for i in D.reset_index(drop=True).groupby([D.sede.values,D.y.values]).indices.values()]; sm=[]
for _ in range(1000):
    p=np.zeros(len(D),bool)
    for i in idx: p[i]=k[rg.permutation(i)]
    sm.append(U[p].mean())
print('5 azar mismo campo y año: media %.1f%% máx %.1f%% lo igualan %.1f%%'%(100*np.mean(sm),100*max(sm),100*np.mean(np.array(sm)>=x.mean())))
print('6',r(Q[Q.qu<=2.05]),'cuota',Q.qu.describe().round(2).to_dict()); 
for col in X.columns:
    if X[col].dtype==object and X[col].nunique()<30 and col in Q: print('  ',col,{a:r(b) for a,b in Q.groupby(col) if len(b)>=15})
print('7',{k:r(D[D.F<=k]) for k in(-.5,-.75,-1.25,-1.5)}); z=Q.gl+Q.gv; print('acierta +2,+1,0',[round(100*(z<Q.to+j).sum()/(z!=Q.to+j).sum(),1) for j in(2,1,0)],'cualquiera',[round(100*((D.gl+D.gv)<D.to+j).sum()/((D.gl+D.gv)!=D.to+j).sum(),1) for j in(2,1,0)]); print('días verdes/rojos',int((x.groupby(Q.dia).sum()>0).sum()),int((x.groupby(Q.dia).sum()<0).sum()))
