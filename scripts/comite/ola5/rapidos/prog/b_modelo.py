import sys; sys.path.insert(0,"/home/user/ag_datos/ola5/rapidos/prog")
from util import *
import lightgbm as lgb,warnings; warnings.filterwarnings('ignore')
DEPS='basketball_match ice_hockey_match tennis_match american_football_match darts_match rugby_union_match cricket_match volleyball_match snooker_match'.split()
ML={'Winner (including overtime)','Match winner','Winner','Winner (including overtime & shootout)'}
HC={'T # / T # (including overtime)','T # / T #','T # / T # games','T # / T # points','Regular time T # / T #','T # / T # frames'}
TO={'Over/under # (including overtime)','Over/under #','Regular time over/under #','Over/under # sets','Over/under # frames'}
lg=lambda p:np.log(p/(1-p))
def prep(pref=''):
    u=cargar(); u=u[u.dep.isin(DEPS)].copy()
    bk,ly=('back','lay') if not pref else ('back0','lay0')
    u['pp']=(1/u[bk]+1/u[ly])/2
    s=u.groupby('mid').pp.transform('sum'); ok=u.groupby('mid').pp.transform(lambda s:s.notna().all())
    u=u[ok&(s>.8)&(s<1.4)&(u.nsel>1)].copy(); u['pj']=(u.pp/u.groupby('mid').pp.transform('sum')).clip(.003,.997)
    def eqs(nom):
        a=re.split(r' vs | at | @ | v ',nom); return (a+['',''])[:2] if len(a)>1 else ['','']
    N={n:eqs(n) for n in u.nombre.unique()}
    inv={n:(' @ ' in n or ' at ' in n) for n in N}
    def eq(n,t,cs,mn,tp):
        a=N[n]
        x=t if cs not in('over','under','yes','no') else mn
        i0,i1=(a[0] and a[0] in x),(a[1] and a[1] in x)
        if i0 and not i1: return 1
        if i1 and not i0: return 2
        for k in (0,1):
            p=a[k].split(' ')[-1]
            if len(p)>3 and p in x and not (a[1-k].split(' ')[-1] in x): return k+1
        return 0
    u['eqp']=[eq(*z) for z in zip(u.nombre,u.cn,u.cs,u.mn,u.tipo)]
    return u
def rasgos(u):
    R=[]
    for (ev),x in u[u.tipo.isin(ML|HC|TO)].groupby('ev'):
        f={'ev':ev}
        a=x[x.tipo.isin(ML)&(x.nsel==2)&(x.eqp==1)]
        if len(a): f['L']=lg(a.pj.iloc[0])
        for nm,T in(('S',HC),('T',TO)):
            a=x[x.tipo.isin(T)&x.linea.notna()&((x.eqp==1) if nm=='S' else (x.cs=='over'))&x.pj.between(.08,.92)]
            if len(a)>=2 and a.linea.nunique()>1:
                b,c=np.polyfit(a.linea,lg(a.pj),1)
                if b*(1 if nm=='S' else -1)>0: f[nm]=-c/b; f[nm+'b']=b
            elif len(a)==1: f[nm]=a.linea.iloc[0]
        R.append(f)
    r=pd.DataFrame(R)
    for c in 'L S T Sb Tb'.split():
        if c not in r: r[c]=np.nan
    return r
def modelo(u,entrena):
    """predice logit(pj) solo con precios; ENTRENO por días cruzados"""
    u['pm']=np.nan; X0=['L','S','T','Sb','Tb','linea','eqp','d1','d2','d3','csn']
    u['csn']=u.cs.astype('category').cat.codes if False else 0
    for (dep,tp),ix in u.groupby(['dep','tipo']).groups.items():
        x=u.loc[ix]
        if tp in TO or x[x.ep=='E'].ev.nunique()<30: continue
        codes={c:i for i,c in enumerate(x.cs.value_counts().index[:40])}
        gen=x.cs.isin(['over','under','yes','no','odd','even','draw','equal','home','away']).mean()>.3 or x.eqp.gt(0).mean()>.5
        if not gen: 
            if not re.search('range|score|etting|sets|time/full',tp): continue
        x=x.copy(); x['csn']=x.cs.map(codes).fillna(99) if not (x.eqp.gt(0).mean()>.9) else x.eqp
        sg=np.where(x.eqp==2,-1,1); x['d1']=x.L*sg; x['d2']=x.S*sg; x['d3']=x.linea-x['T']
        X=X0.copy()
        if tp in ML: X=[c for c in X if c not in('L','d1')]
        if tp in HC: X=[c for c in X if c not in('S','Sb','d2')]; 
        y=lg(x.pj); P=dict(n_estimators=250,learning_rate=.05,num_leaves=15,min_child_samples=15,subsample=.8,subsample_freq=1,colsample_bytree=.8,verbose=-1,n_jobs=2,random_state=1)
        E=x.ep=='E'; dias=sorted(x.dia[E].unique()); fold=x.dia.map({d:i%4 for i,d in enumerate(dias)})
        pm=pd.Series(np.nan,x.index)
        for k in range(4):
            tr,te=E&(fold!=k),E&(fold==k)
            if tr.sum()>40 and te.any(): pm[te]=lgb.LGBMRegressor(**P).fit(x.loc[tr,X],y[tr]).predict(x.loc[te,X])
        te=~E
        if te.any(): pm[te]=lgb.LGBMRegressor(**P).fit(x.loc[E,X],y[E]).predict(x.loc[te,X])
        u.loc[x.index,'pm']=1/(1+np.exp(-pm))
    return u
def escalera(u):
    u['pe']=np.nan
    a=u[u.linea.notna()&(u.nsel==2)].copy()
    a['k2']=np.where(a.cs.isin(['over','under']),a.cs+a.mn.str.replace(r'[+-]?\d+(\.\d+)?$','',regex=True).str.replace(r'\d+\.5','',regex=True),a.cn.str.replace(r'[+-]\d+(\.\d+)?','',regex=True))
    for _,x in a.groupby(['ev','tipo','k2']):
        x=x.drop_duplicates('linea'); n=len(x)
        if n<5: continue
        l=(x.linea-x.linea.mean())/max(1e-9,x.linea.std()); y=lg(x.pj).values; l=l.values
        V=np.c_[np.ones(n),l,l**2]
        try: H=V@np.linalg.pinv(V)
        except Exception: continue
        h=np.diag(H); res=(y-H@y)/np.clip(1-h,.05,None); yh=y-res
        ok=h<.9; u.loc[x.index[ok],'pe']=1/(1+np.exp(-yh[ok]))
    return u
if __name__=='__main__':
    for pref in ('','0'):
        u=prep(pref); r=rasgos(u); u=u.merge(r,on='ev',how='left'); u=modelo(u,None); u=escalera(u)
        u.to_parquet(D+f'_mod{pref}.parquet'); m=u[u.pm.notna()]; e=(lg(m.pj)-lg(m.pm))
        print(pref or 'ult',len(u),'con modelo',len(m),'R2',round(1-e[m.ep!='E'].var()/lg(m.pj)[m.ep!='E'].var(),3),'escalera',u.pe.notna().sum(),flush=True)
        q=m[m.ep!='E'].assign(e=e.abs()).groupby(['dep','tipo']).agg(n=('ev','nunique'),e=('e','median')); print(q[q.n>100].round(3).sort_values('e').to_string()[:3500] if not pref else '')
