"""Uso: copas.py <J.pkl> <ligas.pkl o -> [ciego]   Sin «ciego» solo enseña ENTRENO y ELEGIR."""
import sys,numpy as np,pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
J=pd.read_pickle(sys.argv[1]).reset_index(drop=True); CI='ciego' in sys.argv; J['dif']=((J.el-J.er)+np.where(J.casa==1,65,-65))/100; J['f']=np.select([J.season<=2017,J.season<=2021],['ENTRENO','ELEGIR'],'CIEGO')
D=lambda s,p:pd.get_dummies(s,prefix=p,dtype=float)
base=pd.concat([np.log(J.r90).rename('r'),J.rep.astype(float).rename('rep'),J[['casa','dif','ida','vta','gru','qf','sf']].astype(float),J.dif.abs().rename('ad'),J.lleva.clip(upper=4).astype(float),np.log1p(J.pj).rename('pj'),D(J.pos,'p'),D(J.competition_id,'c'),D(J.season,'s'),(J.ida*J.dif).rename('id'),(J.ida*J.casa).rename('ic'),(J.vta*J.casa).rename('vc')],axis=1)
def ajusta(K,y,extra=None):
    X=base if extra is None else pd.concat([base,extra],axis=1); X=X.loc[K]; l=J.libre[K].values; s=StandardScaler().fit(X[l]); return pd.Series(LogisticRegression(C=1,max_iter=300).fit(s.transform(X[l]),J.loc[K,y][l]).predict_proba(s.transform(X))[:,1],X.index)
J['e']=ajusta(J.index[J.tit],'y')
for m in(70,80):
    a=(J.agg0.fillna(0)+J[f'm{m}']).clip(-4,4); J[f'a{m}']=a; J[f'e{m}']=ajusta(J.index[J[f'en{m}']],f'y{m}',pd.concat([D(J[f'm{m}'].clip(-3,3),'m'),D(J.vta*a,'a'),(m-J.ini).rename('jug'),J.tit.astype(float)],axis=1))
def S(m):
    d=J[f'm{m}'] if m else None; ida,vta=J.ida==1,(J.vta==1)&J.agg0.notna()
    if not m: return {'A0':ida&(J.dif>=1.5),'B1':(J.pen==1)&(J.dentro0==1),'D0':ida&((J.el-J.er).abs()<100)}
    dn,fu,a=J[f'dentro{m}']==1,J[f'fuera{m}']==1,J[f'a{m}']
    return {'A1':ida&(d>=2),'A2':ida&(d>=1),'B1':(J.pen==1)&dn,'B2':(J.ult==1)&dn,'B3':(J.ult==1)&fu,'C1':vta&(a>=3),'C2':vta&(a<=-3),'D1':ida&d.between(-1,0),'D2':vta&a.between(-1,1)}
SG={'A':1,'B1':1,'D':-1,'B2':-1,'B3':0,'C':0}; sg=lambda n:SG.get(n,SG.get(n[0]))
def co(k,m):
    y,e,en=(f'y{m}',f'e{m}',f'en{m}') if m else('y','e','tit'); a=J[k&J[en]]; n,s=len(a),a[y].sum()
    if not n: return 0,0,0,0,np.nan,0
    E=a[e].sum(); return n,s,E,s/n*100,s/E,(s-E)/np.sqrt((a[e]*(1-a[e])).sum())
f=lambda t:f'n {t[0]:4d} real {t[1]:3.0f} esp {t[2]:5.1f} ×{t[4]:.2f} z {t[5]:+.1f} acierto {t[3]:4.1f}%'
CO={'todos':J.ap|True,'grande':J.top,'peso':J.peso,'muchas':J.rep}; FA=['ENTRENO','ELEGIR']+(['CIEGO'] if CI else []); V=J if CI else J[J.f!='CIEGO']; pasa=[]; nc=0
CI or print('apercibidos en general:',{(m or 'todo'):f(co(J.ap&J.f.isin(FA),m)) for m in(0,70,80)})
for m in(0,70,80):
    for n,s in S(m).items():
        if CI and (n,m) not in(("B1",70),("B1",80),("D0",0)): continue
        print(f'\n## {n} {m or "todo"}')
        for c,q in CO.items():
            nc+=1; r=[co(J.ap&s&q&(J.f==g),m) for g in FA[:2]]; si=sg(n)and all(t[5]*sg(n)>1 for t in r); pasa+=[(n,m,c)] if si else []; print(f'  {c:7s}',' | '.join(f(t) for t in r),'<<< PASA' if si else '')
            if CI and si: print('          CIEGO',f(co(J.ap&s&q&(J.f=='CIEGO'),m)))
        d=J.lleva-J.umb; print('  testigos',{t:f(co(J.libre&s&(d==k)&J.f.isin(FA),m)) for t,k in(('una menos',-1),('dos menos',-2),('una más',1))})
        print('  juntas',f(co(J.ap&s&J.f.isin(FA),m)),'| casos por temporada',(J[J.ap&s&J[f'en{m}' if m else 'tit']].groupby('season').size()).to_dict())
        if CI: print('  CIEGO partido: 2022-23 (grupos)',f(co(J.ap&s&J.season.isin([2022,2023]),m)),'| 2024-25 (liguilla)',f(co(J.ap&s&(J.season>=2024),m))); print('  testigos en CIEGO',{t:f(co(J.libre&s&(d==k)&(J.f=='CIEGO'),m)) for t,k in(('una menos',-1),('dos menos',-2))})
        if CI: print('  las tres épocas:',{g:f(co(J.ap&s&(J.f==g),m)) for g in FA},'\n  sin contar previas:',f(co(J.ap&s&~J.competition_id.isin(['CLQ','ELQ','ECLQ']),m)),'\n  CIEGO',{c:f(co(J.ap&s&q&(J.f=='CIEGO'),m)) for c,q in CO.items()})
print('\nceldas',nc,'pasan',pasa)
if CI: J.to_pickle(sys.argv[1]+'.e')
