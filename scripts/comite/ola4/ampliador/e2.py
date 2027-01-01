import sys,numpy as np,pandas as pd; sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/ncaab_arbitros'); import afinada as af; from comun import *
D=pd.read_pickle('/home/user/ag_datos/ncaab_lineas.pkl').sort_values(['fecha','t']).reset_index(drop=True); D['pts']=D.ph+D.pa; U=af.COEF['umbral']; af.NMIN=0; E=af.nuevo(); P=[];NM=[]
D['refs']=[[x for x in str(s).split('|') if x and x!='nan'] if isinstance(s,str) else [] for s in D.ofic_s]
for (f,t),g in D.groupby(['fecha','temp'],sort=True):
    for r in g.itertuples():
        n=min((E['ref'].get(x,[0]*8)[1] for x in r.refs),default=-1); p=None
        if r.to==r.to and r.sp==r.sp and len(r.refs)>=2: p=af.prediccion(E,r.refs,[r.h,r.a],r.to,r.sp,t)
        P.append((r.Index,p,n))
    af.dia(E,[dict(refs=r.refs,fta=r.fta,fou=r.fouls,eq=[r.h,r.a]) for r in g.itertuples()],t,f)
P=pd.DataFrame(P,columns=['i','p','nm']).set_index('i'); D=D.join(P); D.to_pickle('e2_d.pkl')
