"""Une relato (rel/*.gz) y actuaciones (sus.pkl) en una tabla por jugador y partido, con la historia de cada uno SOLO de días anteriores. Uso: base.py <carpeta de datos>"""
import sys,gzip,json,glob,numpy as np,pandas as pd
from collections import defaultdict
D=sys.argv[1]; r=[]; arb={}; h=lambda x:float(x) if x is not None else 0.
for fn in sorted(glob.glob(D+'/rel/*.gz')):
    for l in gzip.open(fn,'rt'):
        d=json.loads(l)
        if d.get('arb'):
            a=[n for n,c in d['arb'] if c and c.strip().lower() in('referee','center referee')] or [d['arb'][0][0]]; arb[d['ev']]=a[0]
        e=d['eq']
        for x in d.get('j') or []: r.append((d['ev'],d['l'],d['f'],x[0],x[1],x[2],e.get(x[2],[None])[0],x[3],x[4],x[5],x[8],x[9],h(x[6]),h(x[7])))
C='ev l f a nom ha eq tit pos sal fc fs ya ro'.split(); J=pd.DataFrame(r,columns=C); s=pd.read_pickle(D+'/sus.pkl')
J=pd.concat([J,s[~s.ev.isin(set(J.ev))][C]]).drop_duplicates(['ev','a']); J[['fc','fs','ya','ro']]=J[['fc','fs','ya','ro']].astype(float); J['ya']=J.ya.fillna(0); J['ro']=J.ro.fillna(0); J['y']=((J.ya+J.ro)>0).astype(int); J['arb']=J.ev.map(arb)
J=J.sort_values(['f','ev']).reset_index(drop=True); J['ok']=J.groupby('ev').fc.transform('sum')>0; J['pos']=J.pos.fillna('SUB'); p=J.pos.str.split('-').str[0]
J['gp']=np.select([p.eq('G'),p.eq('CD')|p.eq('SW'),p.isin(['LB','RB','LWB','RWB','WB']),p.isin(['DM','CM','M']),p.isin(['AM','LM','RM','LW','RW']),p.isin(['F','CF','LF','RF','ST'])],['por','cen','lat','med','ban','del'],'sup')
J['lado']=np.where(J.pos.str.match(r'^(L|.*-L)'),'I',np.where(J.pos.str.match(r'^(R|.*-R)'),'D','C'))
J['dia']=J.f.str[:10]
# tarjetas que tocan según puesto y faltas (solo temporadas viejas, hasta 30/06/2025, o todo lo anterior a abril de 2026 si no hay)
v=J[J.ok&(J.tit==1)&(J.f<'2025-07-01')]; v=v if len(v)>50000 else J[J.ok&(J.tit==1)&(J.f<'2026-04-10')]; T=v.groupby(['gp',v.fc.clip(upper=6)]).y.mean(); J['esp']=[T.get((g,min(x or 0,6)),np.nan) if o else np.nan for g,x,o in zip(J.gp,J.fc.fillna(0),J.ok)]
riv=J.groupby('ev')['eq'].unique().map(lambda e:dict([(e[0],e[1]),(e[1],e[0])]) if len(e)==2 else {}); J['riv']=[riv[e].get(q) for e,q in zip(J.ev,J['eq'])]
# acumulados previos por día (nada del mismo día)
def previo(K,d,cols,pre):
    g=d.groupby(K+['dia'])[cols].sum(); n=d.groupby(K+['dia']).size().rename('n'); g=g.join(n); c=g.groupby(level=list(range(len(K)))).cumsum()-g; c.columns=[pre+x for x in c.columns]; return c.reset_index()
t=J[J.ok&(J.tit==1)]; J=J.merge(previo(['a'],t,['fc','fs','y','esp'],'j_'),on=['a','dia'],how='left')
m=J[J.ok].groupby(['ev','l','dia','eq','riv']).agg(fc=('fc','sum'),fs=('fs','sum'),y=('y','sum')).reset_index(); x=m.groupby('ev').agg(l=('l','first'),dia=('dia','first'),fc=('fc','sum'),y=('y','sum')).reset_index(); x['arb']=x.ev.map(arb)
J=J.merge(previo(['eq'],m,['fc','fs','y'],'e_'),on=['eq','dia'],how='left').merge(previo(['eq'],m,['fc','fs','y'],'r_').rename(columns={'eq':'riv'}),on=['riv','dia'],how='left')
J=J.merge(previo(['arb'],x[x.arb.notna()],['fc','y'],'a_'),on=['arb','dia'],how='left').merge(previo(['l'],x,['fc','y'],'l_'),on=['l','dia'],how='left')
# apercibido: amarillas de liga en la temporada
J['temp']=np.where(J.l.isin(['usa.1','bra.1','arg.1']),J.f.str[:4],np.where(J.f.str[5:7]>='07',J.f.str[:4],(J.f.str[:4].astype(int)-1).astype(str)))
k=J.groupby(['a','l','temp','dia']).ya.sum(); J=J.merge((k.groupby(level=[0,1,2]).cumsum()-k).rename('am').reset_index(),on=['a','l','temp','dia'],how='left')
J.to_pickle(D+'/J.pkl'); print(J.shape,J.f.min(),J.f.max(),'partidos',J.ev.nunique(),'con árbitro',J[J.arb.notna()].ev.nunique()); print(T.unstack().round(3)); print(J[J.ok&(J.tit==1)].groupby(J.f.str[:4])[['fc','y']].mean())
