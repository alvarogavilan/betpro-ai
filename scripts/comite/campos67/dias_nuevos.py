import pandas as pd,numpy as np,json
S='/tmp/claude-0/s/121186258727/scratchpad'; V=pd.read_pickle('/home/user/ag_datos/vuni/x2.pkl'); X=pd.read_pickle(S+'/x3b.pkl'); A=json.load(open('scripts/comite/viento_uni/az1.json'))
V['g']=np.where(V.hid.astype(str).isin(A),1,2); X['g']=3; T=pd.concat([V,X],ignore_index=True); T['dd']=pd.to_datetime(T.dd.astype(str)); T['u']=np.where(T.pts<T.ap,.87,np.where(T.pts>T.ap,-1.,0)); T['sem']=T.dd.dt.to_period('W'); D=T[T.dv<=-10]
def tx(d):
    if len(d)<5: return f'n {len(d)}'
    g=d.groupby('dd').u.agg(['sum','count']); r=d.u.mean(); return f'n {len(d)} ac {(d.u>0).sum()/(d.u!=0).sum()*100:.1f}% ROI {r*100:+.1f}% z {r*len(d)/np.sqrt(((g["sum"]-r*g["count"])**2).sum()):+.2f}'
print('grupos',{g:tx(d) for g,d in D.groupby('g')}); d1=set(D[D.g==1].dd); d12=set(D[D.g<=2].dd)
n2=D[D.g==2]; n3=D[D.g==3]; cer=lambda d,s:d.dd.map(lambda x:any(x+pd.Timedelta(days=k) in s for k in(-1,0,1)))
print('2.º grupo en días NO usados por el 1.º',tx(n2[~n2.dd.isin(d1)]),'| mismos días',tx(n2[n2.dd.isin(d1)])); print('3.º grupo en días NO usados antes',tx(n3[~n3.dd.isin(d12)]),'| mismos',tx(n3[n3.dd.isin(d12)])); print('  sin día anterior/siguiente',tx(n2[~cer(n2,d1)]),'|',tx(n3[~cer(n3,d12)]))
new=pd.concat([n2[~n2.dd.isin(d1)],n3[~n3.dd.isin(d12)]]); print('campos nuevos en días nuevos, juntos',tx(new))
# control: en los MISMOS días, campos sin viento en contra → Menos
k=T[T.dd.isin(set(D.dd))&(T.dv>-10)]; print('mismos días, campos donde el viento no va en contra → Menos',tx(k)); print('   de ellos a favor ≥ 5',tx(k[k.dv>=5]))
# efecto dentro del día: comparación emparejada
m=T.groupby('dd').u.transform('mean'); q=T.copy(); q['x']=q.u-m; d=q[q.dv<=-10]; print('ventaja dentro del mismo día',round(d.x.mean()*100,1),'z',round(d.x.mean()/d.x.std()*len(d)**.5,2))
for c,nm in(('sem','semana'),): g=D.groupby(c).u.agg(['sum','count']); r=D.u.mean(); print('z agrupado por',nm,round(r*len(D)/np.sqrt(((g['sum']-r*g['count'])**2).sum()),2))
