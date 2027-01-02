import numpy as np,pandas as pd,sys
from scipy.stats import norm
X=pd.read_pickle('datos/X.pkl'); ABRE=sys.argv[1:]
mg=(X.ph-X.pa).values; tt=(X.ph+X.pa).values
qo=X.q_o.values.astype(float); qo=np.where(np.abs(qo)>=100,np.where(qo>0,1+qo/100,1-100/np.where(qo==0,1,qo)),1.909); qu=X.q_u.values.astype(float); qu=np.where(np.abs(qu)>=100,np.where(qu>0,1+qu/100,1-100/np.where(qu==0,1,qu)),1.909); qo=np.where(np.isfinite(qo)&(qo>1.5)&(qo<2.6),qo,1.909); qu=np.where(np.isfinite(qu)&(qu>1.5)&(qu<2.6),qu,1.909)
liq=lambda r,q:np.where(np.isfinite(r),np.where(r>0,q-1,np.where(r<0,-1.,0.)),np.nan)
def pagos(sp,to,pe=0.):
    return dict(H=liq(mg+sp-pe,1.909),A=liq(-mg-sp-pe,1.909),O=liq(tt-to-pe,qo),U=liq(to-tt-pe,qu),MH=np.where(X.ml_h.notna(),np.where(mg>0,X.ml_h-1,-1.),np.nan),MA=np.where(X.ml_a.notna(),np.where(mg<0,X.ml_a-1,-1.),np.nan))
W=pagos(X.sp_c.values,X.to_c.values); WO=pagos(X.sp_o.values,X.to_o.values); sp=X.sp_c.values; to=X.to_c.values
V={}  # nombre -> (u_cierre, u_apertura, mascara)
def pon(n,lado_h,lado_a,tipo='H',):
    """lado_h: apostar al local; lado_a: al visitante"""
    a,b=('H','A') if tipo=='H' else ('MH','MA'); f=lambda w:np.where(lado_h,w[a],np.where(lado_a,w[b],np.nan)); V[n]=(f(W),f(WO))
def tot(n,o,u): f=lambda w:np.where(o,w['O'],np.where(u,w['U'],np.nan)); V[n]=(f(W),f(WO))
no=np.zeros(len(X),bool); eh=X.mpred.values+sp; et=X.tpred.values-to
SE={}
def fam(n,sh,sa,ap,sh2=None,sa2=None):
    sh=np.asarray(sh);sa=np.asarray(sa); s1=sh&~sa if sa2 is None else sh&~sa2; s2=sa&~sh if sh2 is None else sa&~sh2; SE[n]=(s1,s2)
    if 'c' in ap: pon(n+' contra',s2,s1)
    if 'f' in ap: pon(n+' a favor',s1,s2)
    t=sh|sa if sa2 is None else s1|s2
    if 'U' in ap: tot(n+' Menos',no,t)
    if 'O' in ap: tot(n+' Más',t,no)
hp,ap_=X.h_per.values,X.a_per.values; baj=(hp>=2)|(ap_>=2)
for c in(2,3.5): pon(f'M hándicap ≥{c}',eh>=c,eh<=-c); pon(f'MB hándicap ≥{c}',baj&(eh>=c),baj&(eh<=-c))
for c in(3,5): tot(f'M total ≥{c}',et>=c,et<=-c); tot(f'MB total ≥{c}',baj&(et>=c),baj&(et<=-c))
pH=norm.cdf(X.mpred.values/12); gh=pH*X.ml_h.values>=1.05; ga=(1-pH)*X.ml_a.values>=1.05; pon('MG ganador valor',gh,ga&~gh,'M')
fam('P pérdida≥4',hp>=4,ap_>=4,'cfUO',hp>=2,ap_>=2)
B=lambda c:(X['h_'+c].values>0,X['a_'+c].values>0)
for c,a in(('E1','cfUO'),('E23','cfUO'),('E4','cfUO'),('T2','cfUO'),('DEF','cO'),('BASE','cfU'),('VTA','cfUO'),('SUP','cf'),('CORTO','cfUO'),('TRA','cf'),('ENT','cf'),('EX','cf'),('FIN','cfUO'),('B2B','cfU')): fam(c,*B(c),a)
d=(hp>=2.5)&(ap_>=2.5); tot('DOS Menos',no,d); tot('DOS Más',d,no); SE['DOS']=(d,no)
eh_=(X.h_E1+X.h_E23+X.h_E4).values>0; ea=(X.a_E1+X.a_E23+X.a_E4).values>0; pon('GE ganador contra estrella fuera',ea&~eh_,eh_&~ea,'M')
epo=X.epo.values; dia=X.dia.values
def res(u,k):
    k=k&np.isfinite(u); n=k.sum()
    if n<5: return n,np.nan,np.nan
    x=u[k]; m=x.mean(); s=pd.Series(x-m).groupby(dia[k]).sum(); return n,100*m,m*n/np.sqrt((s**2).sum())
if __name__=='__main__':
    print(len(V),'variantes'); pas=[]
    for n,(u,uo) in V.items():
        r1,r2=res(u,epo==1),res(u,epo==2); o1,o2=res(uo,epo==1),res(uo,epo==2); ok=all(r[0]>=100 and r[1]>0 and r[2]>=1 for r in(r1,r2)); pas+= [n] if ok else []
        t=f'{n:34s} {r1[0]:5d} {r1[1]:+6.1f}% z{r1[2]:+5.2f} | {r2[0]:5d} {r2[1]:+6.1f}% z{r2[2]:+5.2f} | ciego '
        t+= '{} {:+.1f}% z{:+.2f}'.format(*res(u,epo==3)) if n in ABRE else f'n {(np.isfinite(u)&(epo==3)).sum()} tapado'
        print(t+f'   [apertura, info: {o1[1]:+.1f} / {o2[1]:+.1f}]'+('  <== PASA' if ok else ''))
    print('pasan:',pas)
