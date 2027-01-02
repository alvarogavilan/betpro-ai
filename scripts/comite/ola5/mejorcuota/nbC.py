import json,numpy as np,pandas as pd
D=pd.read_pickle('N.pkl'); S=pd.read_pickle('SN.pkl')
x=S[(S.mk=='total')&(S.ep<3)]; y=S[(S.mk=='handicap')&(S.ep<3)]; print('RELOJ (sin ganancias): distancia al cierre, casa apartada ≥1 / mediana: total',(x.to-x.cto).abs().mean().round(2),(x.Cto-x.cto).abs().mean().round(2),'| hándicap',(y.sp-y.csp).abs().mean().round(2),(y.Csp-y.csp).abs().mean().round(2))
B=D[(D.g=='Betfair')&D.to.notna()]; o=D[(D.g!='Betfair')&D.to.notna()&D.id.isin(B.id)]; print('margen del total Betfair / resto por año',(1/B.qo+1/B.qu-1).groupby(B.y).mean().round(3).to_dict(),(1/o.qo+1/o.qu-1).groupby(o.y).mean().round(3).to_dict())
u=pd.read_pickle('C.pkl'); u=u[(u.dep=='uni')&u.to.notna()]; print('béisbol univ. margen',(1/u.qo+1/u.qu-1).groupby(u.g).mean().round(3).to_dict()); k=pd.read_pickle('C.pkl'); k=k[k.dep.isin(['mlb','nhl'])&k.to.notna()]; print('MLB/NHL margen',(1/k.qo+1/k.qu-1).groupby([k.dep,k.g]).mean().round(3).unstack(0).loc[['B365','BF','KAMBI','MGM']].to_dict())
P=pd.read_pickle('/home/user/datos_bh/ncaab.pkl').drop_duplicates('id'); P['id']=P.id.astype(str); P=P.set_index('id')
G=D[D.to.notna()].groupby(['id','g']).to.median().groupby('id').agg(['count','max','min']); G=G[G['count']>=4]; X=G.join(P[['to','qu','ph','pa','fecha','neu']],how='inner').dropna(subset=['to']); X['dia']=pd.to_datetime(X.fecha).dt.strftime('%Y-%m-%d'); X['sep']=np.where(X['max']-X['min']<=1,'juntas ≤1','separadas >1'); q=X.qu.where(X.qu.between(1.6,2.3),1.909); r=X.ph+X.pa; X['u']=np.where(r<X.to,q-1,np.where(r>X.to,-1,0)); d=np.sort(X.dia.values); a,b=d[int(.4*len(d))],d[int(.7*len(d))]; X['ep']=np.where(X.dia<=a,1,np.where(X.dia<=b,2,3)); print('épocas',a,b,len(X),X.sep.value_counts().to_dict())
def e(x):
    n=len(x)
    if n<5: return f'n {n}'
    m=x.u.mean(); s=(x.u-m).groupby(x.dia).sum(); return f'{100*m:+.1f}% (n {n}, z {m*n/np.sqrt((s**2).sum()):.1f})'
pis=set(json.load(open('ids_pista.json'))); arb=set(json.load(open('ids_arb.json')))
for n,Z in(('PISTA',X[X.index.isin(pis)]),('ÁRBITROS',X[X.index.isin(arb)]),('todos los Menos neutral',X[X.neu]),('todos los Menos',X)):
    for s in('juntas ≤1','separadas >1'): z=Z[Z.sep==s]; print(f'{n:24s} {s:13s} todo {e(z)} |',' | '.join(f'época {i} {e(z[z.ep==i])}' for i in(1,2,3)))
