import numpy as np,pandas as pd,sys
P=pd.read_pickle('datos/V_m.pkl'); G=pd.read_pickle('datos/G_m.pkl'); X=pd.read_pickle('datos/X_m.pkl'); n=len(G); gi=P.gi.values; ok=G.ok.values[gi]
B=((P.gp>=8)&(P.am>=20)&(P.falt<=10)).values; ju=P.ju.values; ti=P.ti.values; hab=(P.stt>=.8).values
# el quinteto de hoy tiene que estar completo en la caja (5 titulares)
J5=np.bincount(gi,ti,n)[gi]==5
S={'R61 (jugó o no)':B&ok&~ju,'Q quinteto':B&hab&J5&~ti,'Q2 quinteto y ya faltaba':B&hab&J5&~ti}
print('titular habitual que no sale de inicio:',int(S['Q quinteto'].sum()),'acaba jugando %.0f%%'%(100*ju[S['Q quinteto']].mean()),'| si ya faltó el anterior %.0f%%'%(100*ju[S['Q quinteto']&(P.falt>=1).values].mean()),'| si jugó el anterior %.0f%%'%(100*ju[S['Q quinteto']&(P.falt==0).values].mean()),'| titulares vistos=5 en %.1f%% de equipos'%(100*(np.bincount(gi,ti,n)==5).mean()))
def res(u,k,dia):
    k=k&np.isfinite(u); v=u[k]; s=pd.Series(v-v.mean()).groupby(dia[k]).sum(); return f'n {len(v):4d} {100*v.mean():+5.1f}% z{v.sum()/np.sqrt((s**2).sum()):+.2f}'
to=X.to.values.astype(float); tt=(X.ph+X.pa).values.astype(float); qo,qu=X.qo.values,X.qu.values; dia=X.dia.values; ep=X.epo.values
def pag(s,d=0.):
    L=to-d*s*-1 if False else to+d*np.where(s<0,-1,1); return np.where(s<0,np.where(tt<L,qu-1,np.where(tt>L,-1.,0.)),np.where(s>0,np.where(tt>L,qo-1,np.where(tt<L,-1.,0.)),np.nan))
GID=G.g.values; gid=pd.Index(X.index)
def sen(m,gate=None):
    x=pd.Series(np.bincount(gi,np.where(m,P.ef_t,0.),n)).groupby(GID).sum().reindex(gid).values
    if gate is not None: x=np.where(pd.Series(np.bincount(gi,gate,n)).groupby(GID).sum().reindex(gid).values>0,x,0)
    return x
SE={k:sen(m,(m&(P.falt>=1).values) if k.startswith('Q2') else None) for k,m in S.items()}
for k,x in SE.items():
    for c in ((3,) if k.startswith('R') else (3,2,2.5,4)):
        s=np.where(x>=c,-1,np.where(x<=-c,1,0))
        for d in (0,.5,1) if c==3 else (0,): print(f'{k:26s} ≥{c} {d} peor','|',' | '.join(res(pag(s,d),ep==e,dia) for e in(1,2,3)))
x=SE['Q quinteto']; s=np.where(x>=3,-1,np.where(x<=-3,1,0)); u=pag(s); print('por temporada',' '.join(f'{y}:{res(u,X.temp.values==y,dia)}' for y in sorted(X.temp.unique())))
print('por nivel',{v:[res(u,(X.niv.values==v)&(ep==e),dia) for e in(1,2,3)] for v in(1,2,3)}); print('Menos',[res(u,(s<0)&(ep==e),dia) for e in(1,2,3)],'Más',[res(u,(s>0)&(ep==e),dia) for e in(1,2,3)])
mv=(to-X.too.values.astype(float))*-s*-1
pd.to_pickle((X.assign(Q=x),),'datos/Q_m.pkl')
