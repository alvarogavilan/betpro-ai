import pandas as pd,numpy as np,pickle
D='/home/user/ag_datos/ola6/nba_directo/'; S=pd.read_parquet(D+'dat/S.parquet'); CUT=pickle.load(open(D+'dat/cut.pkl','rb'))[0]
cost=lambda p:p+.07*p*(1-p)
def juega(x,s,c='2'):
    p=np.where(s>0,x['a'+c],100-x['b'+c])/100; g=np.where(s>0,x.fin>x.L,x.fin<x.L); return g/cost(p)-1
def m(x,s,c='2'):
    r=juega(x,s,c); d=pd.Series(r-r.mean(),index=x.dia.values).groupby(level=0).sum(); return f'n {len(r):4d} acierta {100*(r>0).mean():.0f}% {100*r.mean():+.1f}% z {r.sum()/np.sqrt((d**2).sum()):+.2f}'
J=S[S.juega&S.m.isin(['M1','M2','M3','M4'])].copy(); print('ret señal→vela:',(0),' partidos',J.id.nunique())
J['s']=0
for k,c in CUT.items():
    if k in ('M1','M2','M3','M4'): z=J.m==k; J.loc[z,'s']=np.where(J.E[z]>=c['E'][3],1,np.where(J.E[z]<=c['E'][2],-1,0))
a=J[J.s!=0].sort_values(['id','w']).drop_duplicates('id'); print('su regla   ',m(a,a.s.values),'| por fase',[m(a[a.fa==f],a.s[a.fa==f].values) for f in (1,2,3)]); print('  por momento',{k:m(g,g.s.values) for k,g in a.groupby('m')}); print('  por mes',{k:m(g,g.s.values) for k,g in a.groupby(a.dia.str[:7])})
# señal mía sin modelo: ritmo y faltas a pelo, percentiles de 2013-25
P=pd.read_parquet(D+'dat/pred.parquet'); print([c for c in P.columns if c in ('rit','d_pf','trio','d_q','bon','d_fta')])
H=P[P.ses.between(2013,2025)]; J['q']=0.
for k in ('M1','M2','M3','M4'):
    h=H[H.m==k]; z=J.m==k
    f=lambda x:(x.rit-h.rit.mean())/h.rit.std()+(x.d_pf-h.d_pf.mean())/h.d_pf.std()
    lo,hi=f(h).quantile([.1,.9]); v=f(J[z]); J.loc[z,'q']=np.where(v>=hi,1,np.where(v<=lo,-1,0))
for nm,M in (('todos',['M1','M2','M3','M4']),('M1-M3',['M1','M2','M3'])):
    b=J[(J.q!=0)&J.m.isin(M)].sort_values(['id','w']).drop_duplicates('id'); print('mía a pelo ',nm,m(b,b.q.values),[m(b[b.fa==f],b.q[b.fa==f].values) for f in (1,2,3)])
