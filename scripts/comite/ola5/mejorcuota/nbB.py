import numpy as np,pandas as pd,pickle
D=pd.read_pickle('N.pkl'); r=D.h+D.a; m=D.h-D.a; pg=lambda z,q:np.where(z>0,q-1,np.where(z<0,-1.,0.)); S=[]; CO={}
def ep(c):
    f=D[D['n'+c]>=4].drop_duplicates('id').dia.sort_values().values; a,b=f[int(.4*len(f))],f[int(.7*len(f))]; CO[c]=(a,b,len(f)); return np.where(D.dia<=a,1,np.where(D.dia<=b,2,3))
EP={c:ep(c) for c in('to','sp','ph')}; print('cortes y partidos',CO)
def mete(k,c,mk,X,l,u,uc): z=D.loc[k,['id','dia','casa','g','to','sp','cto','csp','Cto','Csp','neu']].copy(); z['ep']=EP[c][k.values]; z['mk']=mk; z['X']=X; z['l']=l; z['u']=u[k.values]; z['uc']=uc[k.values]; S.append(z)
N=1/1.1
for X in(1,2):
    b=(D.nto>=4)&D.Cto.notna()&D.to.notna(); mete(b&(D.to<=D.Cto-X),'to','total',X,'Mas',pg(r-D.to,D.qo),np.where(D.cto.isna(),np.nan,pg(r-D.cto,1+N))); mete(b&(D.to>=D.Cto+X),'to','total',X,'Menos',pg(D.to-r,D.qu),np.where(D.cto.isna(),np.nan,pg(D.cto-r,1+N)))
    b=(D.nsp>=4)&D.Csp.notna()&D.sp.notna(); mete(b&(D.sp>=D.Csp+X),'sp','handicap',X,'local',pg(m+D.sp,D.sh),np.where(D.csp.isna(),np.nan,pg(m+D.csp,1+N))); mete(b&(D.sp<=D.Csp-X),'sp','handicap',X,'visita',pg(-m-D.sp,D.sa),np.where(D.csp.isna(),np.nan,pg(-m-D.csp,1+N)))
for X in(.02,.05):
    b=(D.nph>=4)&D.Cph.notna()&D.mh.notna(); nan=np.full(len(D),np.nan); mete(b&(D.mh*D.Cph>=1+X),'ph','ganador',X,'local',pg(m,D.mh),nan); mete(b&(D.ma*(1-D.Cph)>=1+X),'ph','ganador',X,'visita',pg(-m,D.ma),nan)
S=pd.concat(S,ignore_index=True); S.to_pickle('SN.pkl')
def e(x,c='u'):
    x=x[x[c].notna()]; n=len(x)
    if n<2: return n,np.nan,np.nan
    a=x[c].mean(); s=(x[c]-a).groupby(x.dia).sum(); return n,round(100*a,1),round(a*n/np.sqrt((s**2).sum()+1e-9),2)
W=[]; tot=ab=0
for (mk,X),x in S.groupby(['mk','X']):
    for c in['*CUALQUIERA']+sorted(x.casa.unique()):
        y=x.drop_duplicates(['id','l']) if c[0]=='*' else x[x.casa==c]; a,b=e(y[y.ep==1]),e(y[y.ep==2]); tot+=1; j=a[0]>=50 and b[0]>=50; ab+=j; ok=j and a[2]>=1 and b[2]>=1
        if c[0]=='*' or j: print(mk,X,c,'ENTRENO',*a,'ELEGIR',*b,'  <== PASA' if ok else '')
        if ok: W.append((mk,X,c))
print('reglas',tot,'con muestra',ab,'pasan',len(W),W); pickle.dump(W,open('WN.pkl','wb'))
