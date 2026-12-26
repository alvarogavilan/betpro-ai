# Carga y rasgos (solo días anteriores). Se usa con exec desde estudio.py
import sys,os,numpy as np,pandas as pd
A=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,A); from marcas import marca
D=pd.read_pickle(sys.argv[1]); B=pd.read_pickle(sys.argv[2]); D['id']=D.id.astype(int); D=D.join(B,on='id')
D['fecha']=pd.to_datetime(D.fecha); D=D.sort_values(['fecha','t']).reset_index(drop=True); D['neu']=D.neu.astype(bool); D['h']=D.h.astype(int); D['a']=D.a.astype(int)
D['pts']=D.ph+D.pa; D['dia']=(D.fecha-pd.Timestamp('2000-01-01')).dt.days; dia=D.dia.values; n=len(D)
val=D.to.between(90,220)&(D.pts>=70)&D.sp.notna(); D['z']=(D.pts-D.to).clip(-45,45).where(val); D['zs']=(D.ph-D.pa+D.sp).clip(-45,45).where(val)
q=lambda c:D[c].where(D[c].between(1.6,2.3),1.909); m=D.ph-D.pa+D.sp
g=lambda x,c:np.where(~val,np.nan,np.where(x>0,q(c)-1,np.where(x<0,-1.,0)))
D['uM']=g(D.to-D.pts,'qu'); D['uO']=g(D.pts-D.to,'qo'); D['uH']=g(m,'qh'); D['uA']=g(-m,'qa')
D['f']=np.where(D.temp<=2015,1,np.where(D.temp<=2019,2,3)); mes=D.fecha.dt.month; dm=D.fecha.dt.day
sed=D.sede.map(lambda x:None if x is None or x!=x else str(x))
def memo(k,v,vm,K,crudo=False):
    H={}; o=np.full(n,np.nan); N0=np.zeros(n); k=np.asarray(k,dtype=object); v=np.asarray(v,float); i=0
    while i<n:
        j=i
        while j<n and dia[j]==dia[i]: j+=1
        for r in range(i,j):
            if k[r] is not None and k[r] in H: S,N,d=H[k[r]]; w=.5**((dia[i]-d)/vm); o[r]=S*w/(N*w+K); N0[r]=N*w
        for r in range(i,j):
            if k[r] is not None and v[r]==v[r]: S,N,d=H.get(k[r],(0,0,dia[i])); w=.5**((dia[i]-d)/vm); H[k[r]]=(S*w+v[r],N*w+1,dia[i])
        i=j
    return (o,N0) if crudo else o
# tabla por equipo y partido
L=[]
for s,o in (('h','a'),('a','h')):
    x=pd.DataFrame(dict(r=D.index,lado=s,eq=D[s],riv=D[o],temp=D.temp,dia=D.dia,sede=sed,neu=D.neu,est=D.est,m3=D[s+'_3m'],a3=D[s+'_3a'],ftm=D[s+'_ftm'],fta=D[s+'_fta'],fgm=D[s+'_fgm'],fga=D[s+'_fga'],o3m=D[o+'_3m'],o3a=D[o+'_3a'],oftm=D[o+'_ftm'],ofta=D[o+'_fta'],top6=D[s+'_top6'])); L.append(x)
L=pd.concat(L).sort_values(['r','lado']).sort_values(['eq','dia','r'],kind='stable').reset_index(drop=True)
L['fga']=L.fga.where(L.fga>=25); L.loc[L.fga.isna(),['m3','a3','ftm','fta','fgm','o3m','o3a','oftm','ofta']]=np.nan
G=L.groupby(['eq','temp']); ca=lambda c:G[c].transform(lambda s:s.fillna(0).cumsum().shift(1)).fillna(0); L['nj']=G.cumcount(); L['ok']=L.fga.notna().astype(float); nk=ca('ok')
# medias de liga: temporada anterior+esta serían ideales; se usan constantes de la temporada anterior
lg=D.groupby('temp').agg(m3=('h_3m','sum'),a3=('h_3a','sum'),ftm=('h_ftm','sum'),fta=('h_fta','sum'),fgm=('h_fgm','sum'),fga=('h_fga','sum')); T3=(lg.m3/lg.a3).shift(1).bfill(); TF=(lg.ftm/lg.fta).shift(1).bfill(); T2=((lg.fgm-lg.m3)/(lg.fga-lg.a3)).shift(1).bfill()
t3,tf,t2=L.temp.map(T3),L.temp.map(TF),L.temp.map(T2)
L['e3']=(ca('m3')+100*t3)/(ca('a3')+100); L['ef']=(ca('ftm')+60*tf)/(ca('fta')+60); L['m2']=L.fgm-L.m3; L['a2']=L.fga-L.a3; L['e2']=(ca('m2')+150*t2)/(ca('a2')+150)
L['x3']=3*(L.m3-L.a3*L.e3); L['xf']=L.ftm-L.fta*L.ef; L['xt']=L.x3+L.xf+2*(L.m2-L.a2*L.e2)     # puntos de tiro sobre lo esperado
L['su']=3*(L.o3a*t3-L.o3m)+(L.ofta*tf-L.oftm)                                           # suerte defensiva
L['su_t']=(ca('su')/nk.where(nk>=6)); L['su_5']=G.su.transform(lambda s:s.rolling(5,min_periods=5).mean().shift(1))
L['r3']=ca('a3')/ca('fga').where(nk>=5); L['b6']=G.top6.transform(lambda s:s.expanding(5).mean().shift(1))
ant=G.dia.shift(1); L['des']=L.dia-ant; L['seg']=0; d=L.des.values; k=np.zeros(len(L))
for i in range(1,len(L)): k[i]=k[i-1]+1 if d[i]==1 else 0
L['seg']=k
# sede habitual (en casa, no neutral) hasta ayer; esta temporada o la anterior
hab=[None]*len(L); nue=np.zeros(len(L)); C={}; pr={}; ult={}; ult_t=np.full(len(L),9999.); esp=L['eq'].values; se=L.sede.values; te=L.temp.values; ne=L.neu.values; la=L.lado.values; di=L.dia.values
for i in range(len(L)):
    e,s,t=esp[i],se[i],te[i]
    if s is not None:
        if (e,s) in ult: ult_t[i]=di[i]-ult[(e,s)]
        ult[(e,s)]=di[i]
    if la[i]=='h' and not ne[i] and s is not None:
        c={}
        for y in (t,t-1):
            for a,b in C.get((e,y),{}).items(): c[a]=c.get(a,0)+b
        if sum(c.values())>=5: hab[i]=max(c,key=c.get)
        a=C.get((e,t-1),{}); nue[i]=1 if sum(a.values())>=5 and s not in a and s not in C.get((e,t-2),{}) else 0
        x=C.setdefault((e,t),{}); x[s]=x.get(s,0)+1
L['hab']=hab; L['nue']=nue; L['ult']=ult_t
z0=L[L.lado=='h'].groupby('eq').est.agg(lambda s:s.dropna().mode().iloc[0] if s.notna().any() else None); L['casa_est']=L['eq'].map(z0)
for s in 'ha':
    x=L[L.lado==s].set_index('r')
    for c in ['x3','xf','xt','su_t','su_5','r3','b6','des','seg','hab','nue','ult','casa_est','nj']: D[s+'_'+c]=x[c]
D['pub']=pd.to_numeric(D.publico,errors='coerce'); D['afo']=np.nan; H={}; i=0; pv=D['pub'].values; af=np.full(n,np.nan); sv=sed.values
while i<n:
    j=i
    while j<n and dia[j]==dia[i]: j+=1
    for r in range(i,j): af[r]=H.get(sv[r],np.nan)
    for r in range(i,j):
        if sv[r] is not None and pv[r]==pv[r]: H[sv[r]]=max(H.get(sv[r],0),pv[r])
    i=j
D['afo']=af
def inf(u):
    u=u[~np.isnan(u)]; return (len(u),100*(u>0).sum()/max(1,(u!=0).sum()),100*u.mean(),u.mean()/(u.std(ddof=1)/len(u)**.5)) if len(u)>=20 else (len(u),0.,0.,0.)
tx=lambda r:f'n {r[0]:5d} {r[1]:.1f}% {r[2]:+5.1f}% z {r[3]:+.2f}'
