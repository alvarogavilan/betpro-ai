import pandas as pd,numpy as np,sys,math
B='/home/user/ag_datos/ola6/mesa/'; D=pd.read_pickle(B+'base.pkl')
ep=np.where(D.dia<='2026-10-17','ENTRENO',np.where(D.dia<='2026-10-22','ELEGIR','CIEGO')); D['ep']=ep
CIEGO=sys.argv[1:]            # nombres de variantes a abrir; vacío = CIEGO cerrado
if not CIEGO: D=D[D.ep!='CIEGO'].reset_index(drop=True)
n=len(D); o=D[['u0','u1']].values; y=np.c_[D.y,1-D.y]; z=np.zeros(n)
qm=(1/o)/(1/o).sum(1,keepdims=True); lg=lambda p:np.log(p/(1-p))
elo=np.clip(np.c_[D.elo,1-D.elo],.02,.98); exp=(D.n0>=30)&(D.n1>=30); exp=exp.values
# mezcla
X=np.c_[lg(qm[:,0]),lg(elo[:,0])]; t=(D.ep=='ENTRENO').values&exp; w=np.zeros(2); Xt=X[t]; yt=y[t,0]
for _ in range(50):
    p=1/(1+np.exp(-Xt@w)); w+=np.linalg.solve(Xt.T@(Xt*(p*(1-p))[:,None])+1e-6*np.eye(2),Xt.T@(yt-p))
pm=1/(1+np.exp(-X@w)); pm=np.c_[pm,1-pm]
qs=np.linspace(.01,.99,981); pb=qs**3*(1+3*(1-qs)+6*(1-qs)**2); q=np.interp(pm,pb,qs); m15=q**3*(1+3*(1-q)); p15=1-m15[:,::-1]
# hándicap: cuota y resultado por lado y signo
ho=D[['h0','h1']].values; hl=np.c_[D.hl,-D.hl]; g=D[['g0','g1']].values.astype(float)
okh=(np.abs(hl[:,0])==1.5)&np.isfinite(g).all(1)&np.isin(g,[0,1]).all(1)
hy=np.where(hl==-1.5,g,1-g[:,::-1]); hp=np.where(hl==-1.5,m15,p15)
S=o[:,0]!=o[:,1]; fav=np.c_[o[:,0]<o[:,1],o[:,1]<o[:,0]]; dog=fav[:,::-1]; of=o.min(1)
V={}
def G(nm,m): V[nm]=('ml',m)          # m: n×2 booleana
def Hh(nm,m): V[nm]=('h',m&okh[:,None])
for i,(a,b) in enumerate([(1.01,1.3),(1.3,1.5),(1.5,1.7),(1.7,1.83),(1.83,2.1),(2.1,2.6),(2.6,3.5),(3.5,99)]): G(f'S{i+1}',(o>=a)&(o<b))
c=lambda v:np.asarray(v)[:,None]
Hh('H1',fav&(hl==-1.5)&c(of<1.5));Hh('H2',fav&(hl==-1.5)&c(of>=1.5));Hh('H3',dog&(hl==1.5)&c(of<1.5));Hh('H4',dog&(hl==1.5)&c(of>=1.5))
U=np.ones((n,2),bool); P0=U.copy();P0[:,1]=0;P1=~P0; G('L1',P0);G('L2',P1)
set_=D.gr.str.startswith('SETKA').values; val=o*elo-1
for i,k in enumerate((0,.05,.10)): G(f'E{i+1}',(val>k)&c(exp)); G(f'E{i+4}',(val>k)&c(exp&set_))
vb=o*pm-1; G('B1',(vb>0)&c(exp));G('B2',(vb>.03)&c(exp)); vh=ho*hp-1; Hh('K1',(vh>0)&c(exp));Hh('K2',(vh>.05)&c(exp))
def par(a,b,m): G(a,m);G(b,m[:,::-1])
s=D[['ses0','ses1']].values; de=D[['des0','des1']].values; r=lambda a:a[:,::-1]
par('F1','F2',s-r(s)>=2);par('F3','F4',(s>=3)&(r(s)<=1));par('F5','F6',(de<=65)&((r(de)>=de+20)));par('F7','F8',(s==0)&(r(s)>=1))
hu=np.c_[D.hult==1,D.hult==0]; par('C1','C2',hu&c(D.hhace<=12));par('C3','C4',hu&c(D.hhace<=168)); hw=np.c_[D.hw,D.hn-D.hw]/np.maximum(D.hn.values,1)[:,None]; par('C5','C6',(hw>=.65)&c(D.hn>=5))
G('N1',fav&c(D.hprog==0));G('N2',dog&c(D.hprog==0)); nn=D[['n0','n1']].values; par('N3','N4',(nn<30)&(r(nn)>=30))
hr=pd.to_datetime(D.ini,unit='s').dt.hour.values
for i in range(4): G(f'T{2*i+1}',fav&c(hr//6==i));G(f'T{2*i+2}',dog&c(hr//6==i))
pr=D[['p0','p1']].values; G('M1',(o<=pr*.97));G('M2',(o<=pr*.97)[:,::-1])
q5=((D.q50+D.q51)/2).values; Hh('X1',dog&(hl==1.5)&c(q5>=.35));G('X2',dog&c(q5>=.35));Hh('X3',fav&(hl==-1.5)&c(q5<=.25));G('X4',fav&c(q5<=.25))
G('I1',P0&c(~S));G('I2',P1&c(~S));G('I3',(elo>.5)&c(~S&exp))
tt=np.c_[D.over,D.under]; ty=np.c_[D.pts>D.tl,D.pts<D.tl].astype(float); okt=(D.pts.notna()&D.tl.notna()).values; df=((D.pt0+D.pt1)/2-D.tl).values
md=np.c_[df>=3,df<=-3]; V['P1']=('t',P0&c(okt));V['P2']=('t',P1&c(okt));V['P3']=('t',md&c(okt));V['P4']=('t',r(md)&c(okt))
f5=D[['f50','f51']].values; par('R1','R2',(f5>=4)&(r(f5)<=2))
for i,k in enumerate(('SETKA_UA','SETKA_CZ','ELITE','INT')): G(f'G{2*i+1}',fav&c(D.gr==k));G(f'G{2*i+2}',dog&c(D.gr==k))
def apuestas(nm,f=1.0):
    t,m=V[nm]; od,yy=dict(ml=(o,y),h=(ho,hy),t=(tt,ty))[t]; va=vh if t=='h' else (val if nm[0]=='E' else vb)
    L=m.sum(1)>0; sd=np.where(m.all(1),va.argmax(1),m.argmax(1)); i=np.where(L)[0]; oo=od[i,sd[i]]; oo=1+(oo-1)*f
    return pd.DataFrame(dict(i=i,lado=sd[i],o=oo,g=oo*yy[i,sd[i]]-1,dia=D.dia.values[i],ep=D.ep.values[i],gr=D.gr.values[i]))
def res(b):
    if len(b)<2: return len(b),np.nan,np.nan,np.nan
    m=b.g.mean(); v=((b.g-m).groupby(b.dia).sum()**2).sum(); return len(b),100*m,m*len(b)/math.sqrt(v) if v>0 else np.nan,b.o.mean()
if __name__=='__main__':
    print('coeficientes mezcla precio/Elo',w.round(3),'variantes',len(V)); pas=[]
    for nm in (CIEGO or V):
        b=apuestas(nm); R=[res(b[b.ep==x]) for x in (('ENTRENO','ELEGIR','CIEGO') if CIEGO else ('ENTRENO','ELEGIR'))]
        ok=all(x[0]>=100 and x[1]>0 and x[2]>=1 for x in R[:2]); pas+=[nm]*ok; ev=all(x[0]>=100 for x in R[:2])
        print(f'{nm:3s}',' | '.join('n %4d ROI %+6.1f z %+5.2f c %.2f'%x for x in R),'PASA' if ok else '' if ev else '(poca muestra)')
    print('PASAN',pas)
