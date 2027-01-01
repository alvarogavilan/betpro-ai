import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
import comun
from scipy.stats import poisson
comun.FASES.update(F7=('2025-01-01','2026-01-01'))
K=np.arange(14)
# tablas: parte ganada W y perdida L por línea
LG=np.linspace(.8,6.5,229);PT=np.stack([poisson.pmf(np.arange(20),l) for l in LG])
def wl(v,w):  # v: margen+línea por resultado; w: prob
    a=np.zeros(w.shape[0]);b=a.copy()
    return a,b
def parte(x):
    """x = resultado + línea (array); devuelve fracción ganada y perdida"""
    q4=np.round(x*4);half=(q4%2==1);f=lambda y:((y>1e-9)*1.,(y<-1e-9)*1.)
    w1,l1=f(x-.25);w2,l2=f(x+.25);w0,l0=f(x);return np.where(half,(w1+w2)/2,w0),np.where(half,(l1+l2)/2,l0)
TT={}
for h in np.arange(1,6.01,.25):w,l=parte(np.arange(20)-h);TT[round(h,2)]=(PT@w,PT@l)
LT=np.arange(1.6,4.41,.2);SG=np.linspace(-3.6,3.6,145);HH=np.arange(-4,4.01,.25);TH={}
for lt in LT:
    a=np.maximum((lt+SG)/2,.08);b=np.maximum((lt-SG)/2,.08);PA=np.stack([poisson.pmf(K,x) for x in a]);PB=np.stack([poisson.pmf(K,x) for x in b])
    M=np.zeros((len(SG),27))
    for i in K:
        for j in K:M[:,i-j+13]+=PA[:,i]*PB[:,j]
    for h in HH:w,l=parte(np.arange(-13,14)+h);TH[(round(lt,1),round(h,2))]=(M@w,M@l)
def bt(x):return np.round(np.clip(np.round((np.nan_to_num(x,nan=2.6)-1.6)/.2)*.2+1.6,1.6,4.4),1)
def inv_t(lin,p):
    o=np.full(len(lin),np.nan)
    for h in TT:k=(np.round(lin,2)==h)&np.isfinite(p);W,L=TT[h];o[k]=np.interp(p[k],W/(W+L),LG)
    return o
def inv_h(lin,p,lt):
    o=np.full(len(lin),np.nan);B=bt(lt)
    for (t,h),(W,L) in TH.items():
        k=(np.round(lin,2)==h)&(B==t)&np.isfinite(p)
        if k.any():o[k]=np.interp(p[k],W/(W+L),SG)
    return o
def ev_t(lin,la,qo,qu):
    a=np.full(len(lin),np.nan);b=a.copy()
    for h,(W,L) in TT.items():
        k=(np.round(lin,2)==h)&np.isfinite(la);w=np.interp(la[k],LG,W);l=np.interp(la[k],LG,L);a[k]=w*(qo[k]-1)-l;b[k]=l*(qu[k]-1)-w
    return a,b
def ev_h(lin,S,lt,qh,qa):
    a=np.full(len(lin),np.nan);b=a.copy();B=bt(lt)
    for (t,h),(W,L) in TH.items():
        k=(np.round(lin,2)==h)&(B==t)&np.isfinite(S)
        if k.any():w=np.interp(S[k],SG,W);l=np.interp(S[k],SG,L);a[k]=w*(qh[k]-1)-l;b[k]=l*(qa[k]-1)-w
    return a,b
from collections import defaultdict
def fuerzas(d,v1,enc):
    N=len(d);ps=np.full(N,np.nan);pl=ps.copy();u=np.zeros((N,4));mn=np.zeros(N)
    R={};Kc=defaultdict(int);mu=defaultdict(lambda:(2.6,.3));U={}
    L=list(zip(d.f.values,d['div'],d.h,d.a,d.S.values,d.lam.values,d.m.values,d.g.values));i=0
    while i<N:
        j=i
        while j<N and L[j][0]==L[i][0]:j+=1
        for x in range(i,j):
            _,v,h,a,*_r=L[x];k=min(Kc[h],Kc[a]);mn[x]=k
            if k>=4:ps[x]=R[h][0]-R[a][0]+mu[v][1];pl[x]=mu[v][0]+R[h][1]+R[a][1]
            u[x,:2]=U.get(h,(0,0));u[x,2:]=U.get(a,(0,0))
        for x in range(i,j):
            _,v,h,a,S,l,m,g=L[x]
            if S==S and l==l:
                rh,ra=R.get(h,(0.,0.)),R.get(a,(0.,0.));m0,m1=mu[v];es=S-(rh[0]-ra[0]+m1);el=l-(m0+rh[1]+ra[1])
                b=max(v1,1/(Kc[h]+2));c=max(v1,1/(Kc[a]+2))
                R[h]=(rh[0]*enc+b*es/1.3,rh[1]*enc+b*el/2);R[a]=(ra[0]*enc-c*es/1.3,ra[1]*enc+c*el/2);mu[v]=(m0+.01*el,m1+.01*es);Kc[h]+=1;Kc[a]+=1
                U[h]=(np.clip(m-S,-3,3),np.clip(g-l,-3,3));U[a]=(-np.clip(m-S,-3,3),np.clip(g-l,-3,3))
        i=j
    return ps,pl,u,mn
def arma():
    e=pd.read_pickle(O+'e2.pkl').drop(columns=['casa','ps','pl']);po,_=potencia(e.qo,e.qu);ph,_=potencia(e.qh,e.qa);e['lam']=inv_t(e.to.values,po);e['S']=inv_h(e.sp.values,ph,e.lam.values)
    base=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl');base=base[(base.dep=='soccer')].copy();base['f']=pd.to_datetime(base.d);base['h'],base['a']=base.h.astype(str),base.a.astype(str)
    e=e.merge(base[['liga','f','h','a','id']].rename(columns={'liga':'div'}),on=['div','f','h','a'],how='left').drop_duplicates(['div','id']);e['id']=e.id.astype(str)
    A=pd.read_pickle(O+'ap.pkl');P=A[A.casa.isin(['Bet365','ESPN BET','DraftKings'])&A.to0.notna()].copy();P['pr']=P.casa.map({'Bet365':0,'ESPN BET':1,'DraftKings':2});P=P.sort_values('pr').drop_duplicates(['liga','id'])
    z=e.merge(P[['liga','id','casa','to0','qo0','qu0','sp0','qh0','qa0']],left_on=['div','id'],right_on=['liga','id'],how='left').drop(columns='liga').sort_values(['f','t'],kind='stable').reset_index(drop=True)
    for a,b in(('qo0','qu0'),('qh0','qa0')):k=z[a].between(1.1,7)&z[b].between(1.1,7);z.loc[~k,[a,b]]=np.nan
    po,_=potencia(z.qo0,z.qu0);ph,_=potencia(z.qh0,z.qa0);z['lam0']=inv_t(z.to0.values,po);z['S0']=inv_h(z.sp0.values,ph,z.lam0.values)
    z['aO'],z['aU'],z['aH'],z['aA']=ah(z.g,-z.to0,z.qo0),ah(-z.g,z.to0,z.qu0),ah(z.m,z.sp0,z.qh0),ah(-z.m,-z.sp0,z.qa0);return z
if __name__=='__main__':
    z=arma();t=(z.f>='2023-10-01')&(z.f<'2025-01-01');print('control λ S',z[['lam','S','lam0','S0','g','m']].mean().round(3).to_dict())
    me=None
    for v1 in(.06,.1,.15,.22):
        ps,pl,u,mn=fuerzas(z,v1,1.);k=t.values&np.isfinite(ps)&np.isfinite(pl)&z.S.notna().values&z.lam.notna().values;s=((z.S-ps)[k]**2).mean()**.5+((z.lam-pl)[k]**2).mean()**.5;print('   velocidad',v1,'error',round(s,4))
        if me is None or s<me[0]:me=(s,v1,ps,pl,u,mn)
    _,v1,ps,pl,u,mn=me;z['ps'],z['pl'],z['mn']=ps,pl,mn
    for i,c in enumerate(('uhm','uhg','uam','uag')):z[c]=u[:,i]
    ml=z[t].groupby('div')[['lam0','S0']].mean();z['ml']=z['div'].map(ml.lam0).fillna(ml.lam0.mean())
    def recta(y,cols):
        X=z[cols].astype(float);k=t&y.notna()&X.notna().all(axis=1);B=np.c_[np.ones(len(z)),X.fillna(0)];w,*_=np.linalg.lstsq(B[k.values],y[k].values,rcond=None);p=pd.Series(B@w,index=z.index).where(X.notna().all(axis=1));print('   coef',dict(zip(['cte']+cols,w.round(3))),'R',np.corrcoef(p[k],y[k])[0,1].round(3));k2=(z.f>='2025-01-01')&(z.f<'2026-01-01')&y.notna()&p.notna();print('   R en ELEGIR',np.corrcoef(p[k2],y[k2])[0,1].round(3));return p
    z['dl'],z['ds']=z.pl-z.lam0,z.ps-z.S0
    print('total');z['mvl']=recta((z.lam-z.lam0).clip(-1,1),['dl','ds','lam0','S0','ml','uhg','uag'])
    print('hándicap');z['mvs']=recta((z.S-z.S0).clip(-1,1),['ds','dl','S0','lam0','uhm','uam'])
    z['eO'],z['eU']=ev_t(z.to0.values,(z.lam0+z.mvl).values,z.qo0.values,z.qu0.values);z['eH'],z['eA']=ev_h(z.sp0.values,(z.S0+z.mvs).values,(z.lam0+z.mvl).values,z.qh0.values,z.qa0.values)
    z['cO'],z['cU']=ev_t(z.to0.values,z.lam.values,z.qo0.values,z.qu0.values);z['cH'],z['cA']=ev_h(z.sp0.values,z.S.values,z.lam.values,z.qh0.values,z.qa0.values)
    z.to_pickle(O+'ap2.pkl');zz=z[z.f>='2023-10-01']
    for nom,(a,b) in(('total',('O','U')),('hándicap',('H','A'))):
        q={'O':'qo0','U':'qu0','H':'qh0','A':'qa0'}
        for u in(0,.02,.04):
            y=pd.concat([pd.DataFrame({'f':zz.f,'r':zz['a'+s],'s':s,'q':zz[q[s]],'ev':zz['e'+s],'cl':zz['c'+s],'liga':zz['div'],'h':zz.h,'casa':zz.casa,'i':zz.index})[zz['e'+s]>=u] for s in(a,b)]);prueba(f'AP2 {nom} ganancia prevista >= {u}','F7',y.f,y.r,{c:y[c] for c in('s','q','ev','cl','liga','h','casa','i')})
            for ph,k in(('T',y.f<'2025-01-01'),('E',(y.f>='2025-01-01')&(y.f<'2026-01-01'))):w=est(y.f[k&y.cl.notna()],y.cl[k&y.cl.notna()]);print(f'        contra el cierre {ph}: {100*w[1]:+.2f}%')
    cierra('ap2')
