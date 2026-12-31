"""Pruebas del PROTOCOLO.md. Uso: estudio.py <carpeta> [ciego]"""
import sys,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
from sklearn.linear_model import LogisticRegression
from scipy.stats import norm
T=pd.read_pickle(sys.argv[1]+'/tabla.pkl'); T=T[T.k.notna()&(T.pj>=10)].reset_index(drop=True); T['temp']=T.groupby('k').f.transform('min').dt.year
T=T[~((T.l=='col.1')&(T.jor>17))&~((T.l=='usa.1')&(T.bon>0))&~((T.l=='arg.copa_lpf')&(T.temp==2022))].reset_index(drop=True)   # correcciones de la comprobación del reglamento
T.loc[(T.l=='mex.1')&(T.f<'2021-07-01'),'ap']=False
T['l_']=T.l.replace({'arg.copa_lpf':'arg.1','conmebol.libertadores':'conmebol','conmebol.sudamericana':'conmebol'}); T['top']=T.qc<.2
g=T.q1.notna()&T.q2.notna(); T['S1']=(T.q1>=.5)&(T.q2<.2)&g; T['S2']=T.q1<.2; T['S3']=T.s1.notna(); u4=T.l_.isin(['bra.1','arg.1','col.1']); T['S4']=u4&(T.cont==1); T['S4b']=u4&(T.contel==1)
EN=T.temp<=2022; EL=T.temp.between(2023,2024); CI=T.temp>=2025
def X(d,v):
    c=[d[['tasa','ts','casa','arb']],((d.ec-d.er)/100).rename('dif'),(d.jor/20).rename('jor'),pd.get_dummies(d.l_,dtype=float),pd.get_dummies(d.temp,prefix='a',dtype=float),pd.get_dummies(d.pos,prefix='p',dtype=float),((d.ec-d.er).abs()/100).rename('ad')]
    if v!='T': m=int(v[1:]); q=d[f'dif{m}'].clip(-2,2); c+=[pd.get_dummies(q,prefix='g',dtype=float),(d.tit==0).astype(float).rename('sup'),(d.en.fillna(0)/90).rename('en')]
    return pd.concat(c,axis=1).fillna(0)
VE={'T':(T.tit==1,'y'),'D70':(T.d70==1,'yd70'),'D80':(T.d80==1,'yd80')}
for v,(w,y) in VE.items():
    d=T[w]; Z=X(d,v); na=(~d.ap).values
    m=LogisticRegression(C=10,max_iter=1500).fit(Z[na],d[y][na]); T.loc[w,'e_'+v]=m.predict_proba(Z)[:,1]
    Zp=Z.drop(columns=[c for c in Z if c.startswith('a_')]); tr=na&(d.temp<=2024).values; m=LogisticRegression(C=10,max_iter=1500).fit(Zp[tr],d[y][tr]); T.loc[w,'p_'+v]=m.predict_proba(Zp)[:,1]
def n3(k,v,e='e_'):
    w,y=VE[v]; a=T[k&w]; 
    if len(a)<15: return None
    s=a[e+v].sum(); return dict(n=len(a),real=int(a[y].sum()),esp=s,c=a[y].sum()/s,z=(a[y].sum()-s)/np.sqrt((a[e+v]*(1-a[e+v])).sum()),p=a[y].mean())
def tx(r): return f"n {r['n']:5d} real {r['real']:4d} esp {r['esp']:6.1f} ×{r['c']:.2f} z {r['z']:+.1f} acierto {r['p']*100:4.1f} %" if r else '-'
def azar(cal,v,N=1000,ex=None):
    w,y=VE[v]; a=T[cal&w&(ex if ex is not None else True)]; L=a.ap.values; yv,ev=a[y].values,a['e_'+v].values; r0=yv[L].sum()/ev[L].sum(); G=pd.factorize(a.k+'_'+a.c.astype(str))[0]; r=np.random.default_rng(1); s=[]
    o=np.argsort(G,kind='stable'); Go=G[o]; cnt=np.bincount(G,weights=L).astype(int); ini=np.searchsorted(Go,np.arange(len(cnt))); rk=np.arange(len(Go))-ini[Go]; sel=rk<cnt[Go]
    for _ in range(N): p=np.lexsort((r.random(len(G)),G)); q=p[sel]; s.append(yv[q].sum()/ev[q].sum())
    return f'azar: media {np.mean(s):.2f}, supera al real {np.mean(np.array(s)>=r0)*100:.1f} %'
if __name__=='__main__':
    print('filas',len(T),dict(T.groupby('l_').size())); print('tasas por ventana',{v:round(T[w][y].mean(),3) for v,(w,y) in VE.items()}); tl=pd.Series(True,index=T.index); ligas=~T.l_.isin(['conmebol','col.1'])
    print('\n== Principales'); P=[('P1 ligas, equipos grandes, S1, D70',T.S1&T.top&ligas),('P2 Brasil A, todos, S1, D70',T.S1&(T.l_=='bra.1')),('P3 Brasil A, todos, S4, D70',T.S4&(T.l_=='bra.1'))]
    for t,f in P:
        r=n3(f&T.ap,'D70'); print(t,'|',tx(r),f'| p una cola {1-norm.cdf(r["z"]):.4f}\n    mismos calendarios, no apercibidos:',tx(n3(f&~T.ap,'D70')),'|',azar(f,'D70')); print('    fases:',' / '.join(tx(n3(f&T.ap&h,'D70')) for h in(EN,EL,CI)))
    print('\n== Secundarias (ciego oculto salvo que pase el filtro)'); nv=0
    for S in('S1','S2','S3','S4','S4b'):
        for e,te in(('todos',tl),('grandes',T.top)):
            for v in VE:
                for l in ['todas','bra.1','bra.2','arg.1','col.1','mex.1','usa.1','conmebol']:
                    f=T[S]&te&T.ap&((T.l_==l) if l!='todas' else ligas)
                    if l=='conmebol' and S!='S3': continue
                    a,b=n3(f&EN,v),n3(f&EL,v)
                    if not a or not b: continue
                    nv+=1; s=-1 if S=='S2' else 1; ok=all((r['c']<=.87 if s<0 else r['c']>=1.15) and s*r['z']>1 for r in(a,b)); t=n3(f&(EN|EL),v)
                    if l=='todas' or ok or (S in('S1','S3','S4') and e=='todos' and v!='D80'): print(f'{S} {e:7s} {v:3s} {l:8s} 2019-24 {tx(t)} | control {tx(n3(T[S]&te&~T.ap&((T.l_==l) if l!="todas" else ligas)&(EN|EL),v))}',('  >>> PASA a ciego: '+tx(n3(f&CI,v))) if ok else '')
    print('variantes secundarias miradas',nv)
