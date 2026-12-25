# Reparto de importes. Se ELIGE con lo anterior al examen de cada regla y se CONFIRMA una vez con lo posterior.
import sys,os,itertools; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
# --- árbitros: anterior por validación cruzada de temporadas (ajuste propio), posterior con los coeficientes congelados
D=pd.read_pickle(S+'arb.pkl'); F=['r_fta_rec','r_fou_rec','r_fta_car','r_fou_car','e_r_fta','e_r_fou','to','abs_sp','x1','x2']; A0=pd.Timestamp('2018-12-16')
V=D[D.val].copy(); A=V[V.dia<A0].copy(); A['p']=np.nan
for t in A.temp.unique():
    a=A[A.temp!=t]; X=a[F].values; mu,sd=X.mean(0),X.std(0); X=(X-mu)/sd; y=a.z.clip(-45,45).values; b=np.linalg.solve(X.T@X+200*np.eye(10),X.T@(y-y.mean())); k=A.temp==t; A.loc[k,'p']=y.mean()+((A.loc[k,F].values-mu)/sd)@b
A=A[A.p<=A.p.quantile(.10)]; B=V[(V.dia>=A0)&(V.p<=-1.1217897481493453)]
def fila(x,regla,lin,q0,seg,ks): return pd.DataFrame(dict(dia=x.dia.values,utc=x.utc.values if 'utc' in x else x.dia.values,regla=regla,u0=liq(x.pts,x[lin],q0),us=liq(x.pts,x[lin]+ks,seg)))
P=pd.read_pickle(S+'pista.pkl'); P=P[P.m<=-3.19]; N=pd.read_pickle(S+'nfl.pkl'); N=N[N.aire].copy(); N['v']=N.wind.fillna(N.f0); N=N[N.v>=10]; N['pts']=N.total
Q0={'a':1.88,'p':1.91,'v':1.87}; QS={'a':1.57,'p':1.57,'v':1.60}; KS={'a':4,'p':4,'v':3}; Qk=lambda r,c:Q0[r] if c=='u0' else QS[r]
an=pd.concat([fila(A,'a','to',Q0['a'],QS['a'],4),fila(P[P.temp<=2019],'p','to',Q0['p'],QS['p'],4),fila(N[(N.season<=2020)],'v','total_line',Q0['v'],QS['v'],3)]); an=an[an.dia>='2009-08-01']; an=an[an.dia<'2020-08-01']
de=pd.concat([fila(B,'a','to',Q0['a'],QS['a'],4),fila(P[P.temp>=2020],'p','to',Q0['p'],QS['p'],4),fila(N[(N.season>=2021)],'v','total_line',Q0['v'],QS['v'],3)]); de=de[de.dia>='2020-08-01']
for n,x in(('ANTES',an),('DESPUÉS',de)): print(n,'por regla',{r:(len(g),f'{100*g.u0.mean():+.1f}% / segura {100*g.us.mean():+.1f}%',f'{100*(g.us>0).mean():.0f}%') for r,g in x.groupby('regla')})
print('duplicados árbitros+pista mismo día',len(set(A.id)&set(P.id))+len(set(B.id)&set(P.id)))
# ventajas encogidas SOLO con lo anterior: previa N(−3 %, 4 %)
ve={}
for c in('u0','us'):
    for r_,g in an.groupby('regla'):
        s=g[c].std()/len(g)**.5; w=16e-4/(16e-4+s*s); ve[r_,c]=-.03+w*(g[c].mean()+.03)
print('ventaja encogida con lo anterior',{k:f'{100*v:+.1f}%' for k,v in ve.items()})
def simula(x,c,peso,tope):
    x=x.sort_values('utc',kind='stable').copy(); 
    if peso=='plano 100/50/50': x['w']=np.where(x.regla=='v',2.,1.)
    elif peso=='igual': x['w']=1.
    elif peso=='ventaja': x['w']=[max(.25,ve[r_,c]/.04) for r_ in x.regla]
    elif peso=='Kelly': x['w']=[max(.25,ve[r_,c]/(Qk(r_,c)-1)/.06) for r_ in x.regla]
    if tope=='3 al día': x=x[x.groupby('dia').cumcount()<3]
    if tope=='bolsa diaria': x['w']=x.w/x.groupby('dia').w.transform('sum').clip(lower=1)**.5     # el total del día crece con la raíz del nº de apuestas
    g=x[c]*x.w; esc=100/x.w.mean(); d=(g.groupby(x.dia).sum()*esc); m=d.groupby(d.index.to_period('M')).sum(); w=d.groupby(d.index.to_period('W')).sum(); cu=d.cumsum(); dd=(cu.cummax().clip(lower=0)-cu).max(); neg=(d<0).astype(int); racha=neg.groupby((neg==0).cumsum()).sum().max(); an_=(x.dia.max()-x.dia.min()).days/365.25
    return dict(roi=100*g.sum()/x.w.sum(),gan=d.sum()/an_,verde=100*(d>0).mean(),sem=100*(w>0).mean(),mes=100*(m>0).mean(),bache=dd,racha=int(racha),rel=d.sum()/an_/max(dd,1),n=len(x)/an_)
T=[]
for c,p,t in itertools.product(('u0','us'),('plano 100/50/50','igual','ventaja','Kelly'),('sin tope','3 al día','bolsa diaria')):
    a,b=simula(an,c,p,t),simula(de,c,p,t); T.append(dict(linea={'u0':'normal','us':'segura'}[c],peso=p,tope=t,**{k+'_A':v for k,v in a.items()},**{k+'_D':v for k,v in b.items()}))
T=pd.DataFrame(T).round(1); pd.set_option('display.width',250); print('24 esquemas (importe medio 100 €): roi %, gan = €/año, verde = % días, sem, mes, bache €, racha días rojos, rel = ganancia anual/bache')
print(T[[c for c in T if not c.endswith('_D')]].to_string()); print('--- CONFIRMACIÓN (posterior)'); print(T[['linea','peso','tope']+[c for c in T if c.endswith('_D')]].to_string())
# dobles: en días con ≥2 apuestas, parejas frente a sencillas, mismo dinero
for n,x in(('ANTES',an),('DESPUÉS',de)):
    for c in('u0','us'):
        s=[];d2=[];ds=[];dd=[]
        for dia,g in x.groupby('dia'):
            u=g[c].values
            if len(u)<2: continue
            f=u+1; k=len(u); pares=(f.sum()**2-(f**2).sum())/2/(k*(k-1)/2)-1; s.append(u.mean()); d2.append(pares)
        s,d2=np.array(s),np.array(d2); print(f'dobles {n} línea {c}: días {len(s)} · sencillas {100*s.mean():+.1f}% por € verdes {100*(s>0).mean():.0f}% · dobles {100*d2.mean():+.1f}% verdes {100*(d2>0).mean():.0f}% desv {d2.std()/s.std():.1f}× · 75/25 {100*(.75*s+.25*d2).mean():+.1f}% verdes {100*((.75*s+.25*d2)>0).mean():.0f}%')
nn=de.groupby('dia').size(); print('apuestas por día (posterior)',nn.value_counts().sort_index().to_dict())
