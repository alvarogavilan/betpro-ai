"""Segunda ronda (PROTOCOLO.md): 11 variantes sobre señales que repiten. Uso: causas2.py <base.pkl> [--ciego]"""
import sys,os
A=os.path.dirname(os.path.abspath(__file__)); s=open(A+'/causas.py').read(); s=s[:s.index("N=prep('nba-pret")].replace('__file__',repr(A+'/x')); exec(s)
def inf(u): u=np.asarray(u,float); return (len(u),100*u.mean(),u.mean()/(u.std(ddof=1)/len(u)**.5)) if len(u)>4 else (len(u),0.,0.)
T=prep('ncaaw','total'); td=T.t.values.astype('datetime64[D]').astype(int); r=(T.ph+T.pa-T.lj).values; T['ma_']=previa([[(x,1) for x in v] for v in T.arb],r,td)[0]
X=np.column_stack([np.ones(len(T)),T.mv,T.me,T.ma_,T.t.dt.month==11]).astype(float); e=(T.f==1).values; b=np.linalg.lstsq(X[e],r[e],rcond=None)[0]; T['pr']=X@b; print('coeficientes (constante, pista, equipos, árbitros, noviembre):',b.round(2),' desviación de la ventaja prevista',round(T.pr[e].std(),2))
for k in(2,3,4): ap(f'H1 femenino conjunto ≥{k}',T,T.pr>=k,'M',T.pr<=-k,'m')
F_=prep('fra.1','total')
for k in(.2,.3): ap(f'H2 Francia equipos ±{k}',F_,F_.me>=k,'M',F_.me<=-k,'m')
N=prep('ncaab','ganador'); fav('H3 NCAAB fav ≥0,80',N,.8); fav('H3 NCAAB fav ≥0,90',N,.9); ap('H3 NCAAB local fav ≥0,80',N,N.p>=.8,'H')
M=prep('mex.2','ganador'); ap('H4 México 2.ª local',M,M.p>0,'H')
Y=pd.concat([prep(l,'ganador') for l in 'tur.1 ksa.1 ita.2 ita.1 crc.1 por.1 conmebol.libertadores'.split()],ignore_index=True)
for k in(.5,.6): fav(f'H5 7 ligas fav ≥{k}',Y,k)
P=[]
for n,t in V:
    a=[inf(t.u[t.f==f]) for f in(1,2)]; ok=all(x[1]>0 and x[2]>1 for x in a); P+=[(n,t)]*ok
    print(f'{n:28s}',*[f'n {x[0]:5d} {x[1]:+6.1f}% z {x[2]:+.2f} |' for x in a],'cuota',round(t.q[t.f<3].mean(),2),'<<< PASA' if ok else '')
print('variantes',len(V),'pasan',[n for n,_ in P])
if CI:
    for n,t in P: x=inf(t.u[t.f==3]); print('CIEGO',n,'n',x[0],f'{x[1]:+.1f}% z {x[2]:+.2f}')
