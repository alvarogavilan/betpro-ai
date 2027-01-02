import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
u=cargar(); R=[]
net=lambda q:1+(q-1)*(1-COM)
b=u[u.back.notna()&(u.vb>=5)]
# todas las salidas del mismo mercado: solo si la liquidación completa es exhaustiva (2 salidas, o 3+ con suma de puntos medios>.95)
g=b.groupby('mid').agg(dep=('dep','first'),tipo=('tipo','first'),ev=('ev','first'),n=('cid','size'),ns=('nsel','first'),c=('back',lambda s:(1/net(s)).sum()),ss=('p','sum'),mn=('mn','first'),ep=('ep','first'),vb=('vb','min'))
g=g[(g.n==g.ns)&(g.n>1)]; print('mercados completos',len(g)); print('coste mediano compra de todo:',g.groupby('dep').c.median().round(3).to_dict())
x=g[g.c<1]; print('suma<1:',len(x)); print(x.sort_values('c').head(12)[['dep','mn','n','c','ss','vb']].to_string())
# escaleras
o=b[b.linea.notna()&(b.nsel==2)].copy()
TOT=o[o.cs.isin(['over','under'])].copy(); TOT['k']=TOT.ev.astype(str)+'|'+TOT.mn.str.replace(r'[+-]?\d+(\.\d+)?(?=\D*$)','#',regex=True)
n=0;S=[]
for k,x in TOT.groupby('k'):
    a=x[x.cs=='over'];c=x[x.cs=='under']
    if a.mid.nunique()<2: continue
    A,C=a.linea.values,c.linea.values; co=(1/net(a.back.values))[:,None]+(1/net(c.back.values))[None,:]; co=np.where(A[:,None]<=C[None,:],co,9); n+=1
    i,j=np.unravel_index(co.argmin(),co.shape)
    if co[i,j]<1: S.append((x.dep.iloc[0],x.tipo.iloc[0],x.ep.iloc[0],x.ev.iloc[0],A[i],C[j],a.back.values[i],c.back.values[j],co[i,j],a.y.values[i]*net(a.back.values[i])/net(a.back.values[i]),min(a.vb.values[i],c.vb.values[j])))
s=pd.DataFrame(S,columns='dep tipo ep ev L1 L2 q1 q2 coste yo vb'.split()); print('escaleras de totales',n,'con cruce seguro',len(s)); print(s.sort_values('coste').head(12).to_string())
H=o[~o.cs.isin(['over','under'])].copy(); H['eq']=H.cn.str.replace(r'[+-]\d+(\.\d+)?','',regex=True).str.strip(); n=0;S=[]
for (ev,t),x in H.groupby(['ev','tipo']):
    e=x.eq.__call__ if False else x['eq'].unique()
    if len(e)!=2 or x.mid.nunique()<2: continue
    a=x[x['eq']==e[0]];c=x[x['eq']==e[1]]; n+=1
    co=(1/net(a.back.values))[:,None]+(1/net(c.back.values))[None,:]; co=np.where(a.linea.values[:,None]+c.linea.values[None,:]>=0,co,9); i,j=np.unravel_index(co.argmin(),co.shape)
    if co[i,j]<1: S.append((x.dep.iloc[0],t,x.ep.iloc[0],ev,a.cn.values[i],c.cn.values[j],a.back.values[i],c.back.values[j],co[i,j]))
s=pd.DataFrame(S,columns='dep tipo ep ev a b q1 q2 coste'.split()); print('escaleras de hándicap',n,'cruce seguro',len(s)); print(s.sort_values('coste').head(12).to_string())
# ganar + hándicap 0,5 / gana en tiempo reglamentario implica gana
W=b[(b.nsel==2)&b.tipo.isin(['Winner (including overtime)','Match winner','Winner (including overtime & shootout)','Winner'])]
z=W.merge(H[H.tipo.isin(['T # / T # (including overtime)','T # / T #','T # / T # sets','T # / T # frames'])&(H.linea>=.5)],on='ev',suffixes=('','h')); z=z[[h!=w and h[:6]!=w[:6] for h,w in zip(z['eq'],z.cn)]]
z['c']=1/net(z.back)+1/net(z.backh); print('ganador + rival con hándicap: pares',len(z),'<1:',(z.c<1).sum()); print(z[z.c<1].sort_values('c').groupby('ev').head(1)[['dep','cn','back','cnh','backh','c']].head(10).to_string())
