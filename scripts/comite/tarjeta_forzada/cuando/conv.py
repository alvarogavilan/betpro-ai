"""Segunda etapa: cuánto suma la conveniencia sobre el modelo base. Ajuste en ENTRENO, elección en ELEGIR."""
import sys,numpy as np,pandas as pd; sys.path.insert(0,'.')
from comun import *
lg=lambda p:np.log(p/(1-p)); sg=lambda x:1/(1+np.exp(-x))
def newton(X,y,off,sd=.7):
    w=np.zeros(X.shape[1])
    for _ in range(30): p=sg(off+X@w); w=w-np.linalg.solve((X*(p*(1-p))[:,None]).T@X+np.eye(len(w))/sd**2,X.T@(p-y)+w/sd**2)
    return w
def rasgos(B):
    t=B.top.astype(float); a=(~B.pos.isin(['EXT','DEL','POR'])).astype(float); c2,c6,c8,c9=(B[c].astype(float) for c in('C2','C6','C8','C9')); r=(B.tasa+1.6); g2=(B.gd>=2).astype(float); g1=(B.gd>=1).astype(float); me=B.jor.between(13,25).astype(float)
    return dict(una=t*0+1,una_top=t,sig_gr=c6,sig_gr_top=c6*t,sin_sig=c8,le_conv=c2*(1-t),jug=c2*t,jug_atr=c2*t*a,jug_tasa=c2*t*r,jug_g2=c2*t*g2,jug_medio=c2*t*me,le9=c9*(1-t),le9t=c9*t)
MOD={'M0 nada':[],'M1 una':['una'],'M2 +grande, sig grande, sin sig':['una','una_top','sig_gr','sig_gr_top','sin_sig'],'M3 M2+jugada':['una','una_top','sig_gr','sig_gr_top','sin_sig','le_conv','jug'],'M3b M2+C9':['una','una_top','sig_gr','sig_gr_top','sin_sig','le9','le9t'],'M4 M3+defensa o medio':['una','una_top','sig_gr','sig_gr_top','sin_sig','le_conv','jug','jug_atr'],'M5 M4+tasa':['una','una_top','sig_gr','sig_gr_top','sin_sig','le_conv','jug','jug_atr','jug_tasa'],'M6 M4+gana de 2':['una','una_top','sig_gr','sig_gr_top','sin_sig','le_conv','jug','jug_atr','jug_g2'],'M7 M4+jornada 13-25':['una','una_top','sig_gr','sig_gr_top','sin_sig','le_conv','jug','jug_atr','jug_medio'],'M8 M5+jornada 13-25':['una','una_top','sig_gr','sig_gr_top','sin_sig','le_conv','jug','jug_atr','jug_tasa','jug_medio']}
if __name__=='__main__':
    B=pd.read_pickle(D+'B.pkl'); B=B[B.valida&(B.una==1)]; tot={}
    for m in [0]+MS:
        F=B[B.m==m]; R=pd.DataFrame(rasgos(F)); e=(F.season<=2018).values; o=lg(F.p.values); y=F.ok.values
        for n,c in MOD.items():
            if m==0 and 'gana' in n: continue
            w=newton(R[c].values[e],y[e],o[e]) if c else []; p=sg(o[~e]+(R[c].values[~e]@w if c else 0)); L=-2*np.sum(y[~e]*np.log(p)+(1-y[~e])*np.log(1-p)); tot[n,m]=L
            j=(R.jug.values[~e]==1); 
            if n.startswith(('M3 ','M4','M5')): print(f'm {m} {n:26s} jugada ELEGIR: real {y[~e][j].mean()*100:.1f} % prometido {p[j].mean()*100:.1f} % ·',' '.join(f'{a}{b:+.2f}' for a,b in zip(c,w)))
    T=pd.Series(tot).unstack(); print('\nmejora de -2logL en ELEGIR frente a M0 (positivo = mejor)'); print((T.loc['M0 nada']-T).round(1).to_string())
