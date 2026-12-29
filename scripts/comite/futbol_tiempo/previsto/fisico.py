"""Efecto FÍSICO del tiempo previsto (previsión A), sin dinero. Uso: fisico.py <dir datos>"""
import sys,warnings; warnings.filterwarnings('ignore'); sys.path.insert(0,__file__.rsplit('/',1)[0]); from base import *
T=pd.read_pickle(sys.argv[1]+'/T.pkl'); T=T[T.vA.notna()&T.l0.notna()&(T.tipo=='europa')].copy(); T['tem']=T.fecha.dt.year-(T.fecha.dt.month<7)
T['g1']=T.HTHG+T.HTAG; T['tiros']=T.HS+T.AS; T['tpuerta']=T.HST+T.AST; T['corners']=T.HC+T.AC; T['faltas']=T.HF+T.AF; T['amar']=T.HY+T.AY; T['rojas']=T.HR+T.AR; T['g2']=T.g-T.g1; T['emp']=(T.gl==T.gv)*1.
S=['g','g1','g2','tiros','tpuerta','corners','faltas','amar','rojas','emp']
b=T.groupby(['div','fase']); T['e_g']=T.l0*b.g.transform('sum')/b.l0.transform('sum'); G=[T['div'],T.tem]
for s in S[1:]:
    v=T[s].notna()&T.groupby(['div','tem'])[s].transform('count').gt(60); y=T[s].where(v); X=np.c_[T.l0,(T.ph-T.pa).abs(),T.pd,T.fecha.dt.month.isin([11,12,1,2])*0.]; m=y.groupby(G).transform('mean')
    Xd=np.c_[[pd.Series(X[:,j],index=T.index).where(v).pipe(lambda c:c-c.groupby(G).transform('mean')) for j in range(3)]].T; k=v.values&np.isfinite(Xd).all(1)
    w=np.linalg.lstsq(Xd[k],(y-m).values[k],rcond=None)[0]; T['e_'+s]=np.where(k,m+Xd@w,np.nan)
def fila(n,q):
    o=f'{n:24s} {len(q):6d}'
    for s in S:
        d=(q[s]-q['e_'+s]); k=d.notna(); 
        if k.sum()<30: o+=f' {"-":>13s}'; continue
        _,m,z=zd(d[k],q.fecha[k]); o+=f' {100*d[k].sum()/q["e_"+s][k].sum():+6.1f}%({z:+.1f})'
    print(o)
N=T[~T.techo]; C=cond(N,'A')
print('% frente a lo esperado por liga-temporada y cuota (z agrupando por día) · Europa',len(N),'partidos\n'+' '*31+''.join(f'{s:>14s}' for s in S)); fila('todos',N)
for n,m in C.items(): fila(n,N[m.values])
fila('calma <8 km/h y seco',N[(N.vA<8)&(N.rA<.1)]); fila('art. (todo)',N[N.art==1])
print('\nPor fase, goles y córners');
for n in('viento≥25','viento≥35','racha≥65','lluvia≥5','pesado≥30','nieve/hielo','≤0°C','≥27°C','temporal','mar+viento≥25'):
    for f in 'ELC': fila(f'{n} {f}',N[C[n].values&(N.fase==f).values])
print('\nCONTROL: campos con techo'); K=T[T.techo]; fila('techo todos',K); 
for n,m in cond(K,'A').items():
    if m.sum()>=60: fila('techo '+n,K[m.values])
print('\nLigas poco vigiladas frente a grandes'); P=~N['div'].isin(['E0','SP1','I1','D1','F1'])
for n in('viento≥25','viento≥35','lluvia≥5','pesado≥30'): fila(n+' poco vig.',N[C[n].values&P.values]); fila(n+' grandes',N[C[n].values&~P.values])
print('\nViento por tramos'); 
for a,b_ in((0,8),(8,15),(15,20),(20,25),(25,30),(30,35),(35,40),(40,99)): fila(f'{a}-{b_} km/h',N[N.vA.between(a,b_,inclusive='left')])
q=pd.read_csv(sys.argv[1]+'/ft.csv.gz',usecols=['div','fecha','local','viento','lluvia','temp'],low_memory=False); q['fecha']=pd.to_datetime(q.fecha); J=N.merge(q,on=['div','fecha','local'],how='inner')
print('\nPrevisión frente a estación (misma fila de partido):',{x:round(J[a].corr(J[x]),3) for a,x in(('vA','viento'),('rA','lluvia'),('tA','temp'))},'n',len(J)); print('previsión B:',{x:round(J[a].corr(J[x]),3) for a,x in(('vB','viento'),('rB','lluvia'),('tB','temp'))}); print(J.groupby('fase')[['vA','viento']].mean().round(1))
