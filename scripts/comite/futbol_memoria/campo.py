"""Bloque 5: local fuera de su casa y sin público. Uso: python3 -I campo.py <dir trabajo>"""
import sys,numpy as np,pandas as pd
from collections import Counter
W=sys.argv[1]; P=pd.read_pickle(W+'/M.pkl'); G,U,Ub,F1,F2,Z=(P[k] for k in('G','U','Ub','F1','F2','Z'))
def inf(u): u=u[~np.isnan(u)]; return (len(u),100*u.mean(),u.mean()/(u.std()/len(u)**.5)) if len(u)>20 else (len(u),0.,0.)
tx=lambda r:f'n {r[0]:5d} {r[1]:+6.1f}% z {r[2]:+.2f}'
def campos(H):  # H: fecha,div,club,estadio en orden → etiqueta por fila
    usa={}; hist={}; o={}
    for f,g in H.groupby('fecha',sort=True):
        for i,c,e in zip(g.index,g.c,g.e):
            h=hist.get(c,[])[-19:]
            if len(h)<10: continue
            hb,k=Counter(h).most_common(1)[0]
            if e==hb: o[i]='casa'
            elif k/len(h)>=.6: o[i]='prestado' if usa.get(e,set())-{c} else('nuevo' if h.count(e)<10 else None)
        for c,e in zip(g.c,g.e): hist.setdefault(c,[]).append(e); usa.setdefault(e,set()).add(c)
    return pd.Series(o)
def informe(G,E,U,Ub,F1,F2,Z,lista=False):
    n=0
    for t in E.dropna().unique():
        s=(E==t).reindex(G.index,fill_value=False).values
        r=Z[s&(F2<3)&(F2>0)]; print(f'\n[{t}] partidos {s.sum()} · residuos sin ciego: '+' '.join(f'{c} {r[c].mean():+.3f} (z {r[c].mean()/r[c].std()*r[c].notna().sum()**.5:+.1f})' for c in Z))
        for l in U:
            F=F1 if l in('Más','Menos','AH local','AH visitante') else F2; n+=1; b=[inf(U[l].values[s&(F==f)]) for f in(1,2)]; pa=all(x[2]>1 and x[0]>=40 for x in b); w=s&(F==3)
            print(f'  {l:13s}',tx(b[0]),'|',tx(b[1]),('| CIEGO '+tx(inf(U[l].values[w]))+' Betfair '+tx(inf(Ub[l].values[w])))if pa else '')
    print('variantes',n)
if __name__=='__main__':
    x=G[G.est.notna()]; E=campos(pd.DataFrame({'fecha':x.fecha,'c':x['div'].str[:2]+x.h,'e':x.est.str.strip()})); print(E.value_counts().to_dict())
    print(G.loc[E.index[E=='prestado'],['div','fecha','h','est']].sample(12,random_state=1).to_string())
    cov=G[G.tm.notna()].assign(p=lambda d:d['pub'].fillna(0)>0).groupby(['div','temp']).p.mean(); cv=pd.Series([cov.get(k,0) for k in zip(G['div'],G.temp)],G.index); pand=G.fecha.between('2020-03-08','2021-08-31'); sp=G.tm.notna()&(G['pub'].fillna(0)<=0)&(cv>=.9)&~pand; print('sin público',sp.sum(),G[sp]['div'].value_counts().to_dict())
    E=pd.concat([E[E!='casa'],pd.Series('sin público',G.index[sp])]); 
    for t in E.unique(): informe(G,E[E==t],U,Ub,F1,F2,Z)
