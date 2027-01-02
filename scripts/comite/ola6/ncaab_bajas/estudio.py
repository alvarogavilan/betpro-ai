"""Las 60 variantes. Uso: estudio.py  -> ENTRENO y ELEGIR (ciego tapado);  estudio.py CIEGO "nombre" ... -> abre solo esas."""
import numpy as np,pandas as pd,sys
AB=sys.argv[2:] if sys.argv[1:2]==['CIEGO'] else []
liq=lambda r,q:np.where(np.isfinite(r),np.where(r>0,q-1,np.where(r<0,-1.,0.)),np.nan)
class Liga:
    def __init__(s,L):
        X=s.X=pd.read_pickle(f'datos/X_{L}.pkl'); s.epo=X.epo.values; s.dia=X.dia.values; s.niv=X.niv.values; s.mg=(X.ph-X.pa).values.astype(float); s.tt=(X.ph+X.pa).values.astype(float)
    def t(s,k): return (s.X[f'h_{k}_t']+s.X[f'a_{k}_t']).values
    def m(s,k): return (s.X[f'h_{k}_m']-s.X[f'a_{k}_m']).values      # + = al local le falta más valor
    def uT(s,menos,mas,pe=0.,ap=False):
        l=s.X['too' if ap else 'to'].values.astype(float); qo,qu=(1.909,1.909) if ap else (s.X.qo.values,s.X.qu.values); return np.where(menos,liq(l-s.tt-pe,qu),np.where(mas,liq(s.tt-l-pe,qo),np.nan))
    def uH(s,loc,vis,pe=0.,ap=False):
        l=s.X['spo' if ap else 'sp'].values.astype(float); qh,qa=(1.909,1.909) if ap else (s.X.qh.values,s.X.qa.values); return np.where(loc,liq(s.mg+l-pe,qh),np.where(vis,liq(-s.mg-l-pe,qa),np.nan))
    def res(s,u,k):
        k=k&np.isfinite(u); n=int(k.sum())
        if n<5: return n,np.nan,np.nan
        x=u[k]; m=x.mean(); d=pd.Series(x-m).groupby(s.dia[k]).sum(); return n,100*m,m*n/np.sqrt((d**2).sum())
V={}  # nombre -> (liga, función(pe))
def tot(L,l,k,c,niv=None,signo=1,solo=None,ap=False,nom=None):
    x=l.t(k)*signo; f=np.isin(l.niv,niv) if niv else True
    me=(x>=c)&f&(solo!='Más'); ma=(x<=-c)&f&(solo!='Menos')
    V[nom or f'{L} TOTAL {k}≥{c}'+(f' niv{niv}' if niv else '')+(f' solo {solo}' if solo else '')+(' APERTURA' if ap else '')]=(l,lambda pe=0.:l.uT(me,ma,pe,ap),me|ma)
def han(L,l,k,c,niv=None,signo=1,ap=False):
    x=l.m(k)*signo; f=np.isin(l.niv,niv) if niv else True; lo=(x<=-c)&f; vi=(x>=c)&f    # al local le falta valor -> visitante
    V[f'{L} HCP {k}≥{c}'+(f' niv{niv}' if niv else '')+(' APERTURA' if ap else '')]=(l,lambda pe=0.:l.uH(lo,vi,pe,ap),lo|vi)
def corto(L,l,que,c=45):
    a=(l.X.h_corto>=c).values; b=(l.X.a_corto>=c).values; no=np.zeros(len(a),bool)
    if que in('contra','a favor'): h,v=(b&~a,a&~b) if que=='contra' else (a&~b,b&~a); V[f'{L} CORTO {que}']=(l,lambda pe=0.:l.uH(h,v,pe),h|v)
    else: V[f'{L} CORTO {que}']=(l,lambda pe=0.:l.uT(*((a|b,no) if que=='Menos' else (no,a|b)),pe),a|b)
M,W,N=Liga('m'),Liga('w'),Liga('wnba')
for c in(1.5,2.5): tot('UNI',M,'P',c)
for c in(2,3): tot('UNI',M,'A1',c)
for c in(2,3): tot('UNI',M,'A2',c)
for z in(3,2,1): tot('UNI',M,'A1',2,niv=[z])
for z in('Menos','Más'): tot('UNI',M,'A1',2,solo=z)
tot('UNI',M,'A1',2,ap=True)
for c in(2,3): tot('UNI',M,'E',c)
tot('UNI',M,'H',2)
tot('UNI',M,'H',2,niv=[1]); tot('UNI',M,'TODO',3)
tot('UNI',M,'R61',3)
tot('UNI',M,'V',1.5,signo=-1); tot('UNI',M,'V2',1.5,signo=-1)
corto('UNI',M,'Menos'); corto('UNI',M,'Más')
for c in(1,2): han('UNI',M,'P',c)
for c in(1.5,2.5): han('UNI',M,'A1',c)
han('UNI',M,'A2',1.5)
for z in(3,2,1): han('UNI',M,'A1',1.5,niv=[z])
han('UNI',M,'A1',1.5,ap=True)
for c in(1.5,2): han('UNI',M,'E',c)
han('UNI',M,'H',1.5); han('UNI',M,'H',1.5,niv=[1]); han('UNI',M,'TODO',2)
han('UNI',M,'V',1,signo=-1); han('UNI',M,'V2',1,signo=-1)
corto('UNI',M,'contra'); corto('UNI',M,'a favor')
for c in(1,1.5): tot('FEM',W,'P',c)
for k,c in(('A1',1.5),('H',1.5),('TODO',1.5)): tot('FEM',W,k,c)
han('FEM',W,'P',1.5)
for k,c in(('A1',1.5),('A1',2),('E',1.5),('H',1.5),('TODO',2)): han('FEM',W,k,c)
for c in(1,1.5): tot('WNBA',N,'P',c)
for k,c in(('A1',2),('H',1.5),('TODO',2)): tot('WNBA',N,k,c)
for k,c in(('P',1),('A1',1.5),('H',1.5),('TODO',1.5)): han('WNBA',N,k,c)
F=lambda r:f'{r[0]:5d} {r[1]:+6.1f}% z{r[2]:+5.2f}'
if __name__=='__main__':
    print(len(V),'variantes'); pas=[]
    for n,(l,f,k) in V.items():
        u=f(); r=[l.res(u,l.epo==e) for e in(1,2)]; ok=all(a[0]>=100 and a[1]>0 and a[2]>=1 for a in r); pas+=[n]*ok
        c=F(l.res(u,l.epo==3)) if n in AB else f'n {int((np.isfinite(u)&(l.epo==3)).sum())} tapado'; print(f'{n:34s} {F(r[0])} | {F(r[1])} | ciego {c}'+('  <== PASA' if ok else ''))
    print('pasan:',pas)
