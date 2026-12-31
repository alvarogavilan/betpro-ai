"""P2 (mejor control): ¿llega al número más de lo que decía su propio reparto de partidos? Última jornada y penúltima, y salto justo en el número."""
import warnings; warnings.filterwarnings('ignore')
import pandas as pd,numpy as np,sys; sys.path.insert(0,'.'); 
exec(open('nfl_hitos.py').read().split("if __name__")[0])
S['td']=('td',None,[10],.35); S['sack']=('def_sacks',None,[10],.4)
rng=np.random.default_rng(3); T=[]
for k,(y,v,H,mn) in S.items():
    q=(d[(d[y].fillna(0)>0)|(d[v].fillna(0)>0)] if v else d[d.position_group.isin(['DL','LB'])] if k=='sack' else d[d.position_group.isin(['RB','WR','TE'])]).copy()
    q[y]=q[y].fillna(0); q=q.sort_values(['player_id','season','week']); hs=np.array(H)
    for (p,s),g in q.groupby(['player_id','season']):
        x=g[y].values; w=g.week.values; c=np.cumsum(x)
        if len(x)<8: continue
        for i in range(7,len(x)):
            m=c[i-1]/i
            if m<mn: continue
            j=np.searchsorted(hs,c[i-1],side='right'); f=hs[j]-c[i-1] if j<len(hs) else np.nan
            T.append((k,p,g.player_display_name.iloc[0],s,w[i],g.ult.iloc[0]-w[i],i,m,f,f/m,x[i],x[:i]))
T=pd.DataFrame(T,columns='est p nom s w rest n m falta r y prev'.split()); T.to_pickle(D+'hitos.pkl')
def pp(prev,f): return (np.sum(prev>=f)+.5)/(len(prev)+1)
T['real']=(T.r>.1)&(T.r<=1.5)
R=T[T.real].copy(); R['p']=[pp(a,b) for a,b in zip(R.prev,R.falta)]; R['h']=(R.y>=R.falta)*1.
# control: el resto de la misma jornada con un número falso (r sacado de los casos reales)
N=T[~T.real&~(T.r<=.1)].copy(); 
for k in S: 
    m=N.est==k; N.loc[m,'r']=rng.choice(R.r[R.est==k].values,m.sum())
N['falta']=N.r*N.m; N.loc[N.est.isin(['rec','td','sack']),'falta']=np.ceil(N.falta); N=N[N.falta>0]
N['p']=[pp(a,b) for a,b in zip(N.prev,N.falta)]; N['h']=(N.y>=N.falta)*1.
def l(q,nom):
    e=q.h-q.p; a=z(e,q.p_ if 'p_' in q else q['p'].index if False else q.jug); return f'{nom} n={a[0]} llega {q.h.mean():.3f} propio {q.p.mean():.3f} dif {a[1]:+.3f} (z {a[2]:+.1f})'
for q in(R,N): q['jug']=T.loc[q.index,'p'] if False else T.p.reindex(q.index).values
R['jug']=T.p.reindex(R.index); N['jug']=T.p.reindex(N.index)
for k in list(S)+['TODO']:
    a=R if k=='TODO' else R[R.est==k]; b=N if k=='TODO' else N[N.est==k]
    print('==',k)
    for re_ in(0,1,2,3):
        print('  faltan',re_,'jornadas |',l(a[a.rest==re_],'REAL'),'|',l(b[b.rest==re_],'FALSO'))
    print('  resto (4-9)       |',l(a[a.rest.between(4,9)],'REAL'),'|',l(b[b.rest.between(4,9)],'FALSO'))
U=R[R.rest==0]
print('épocas última:',{str(e):l(g,'') for e,g in U.groupby(pd.cut(U.s,[1998,2008,2016,2020,2026]))})
print('por cercanía:',{str(e):l(g,'') for e,g in U.groupby(pd.cut(U.r,[.1,.4,.7,1,1.25,1.5]))})
u=U[U.est.isin(['recyd','ruyd'])]; e=u.y-u.falta; print('salto yardas: 0-9 por encima',((e>=0)&(e<10)).sum(),' 1-10 por debajo',((e<0)&(e>=-10)).sum())
u=U[U.est=='rec']; e=u.y-u.falta; print('recepciones: justo el número',(e==0).sum(),'una menos',(e==-1).sum(),'una más',(e==1).sum())
v=N[(N.rest==0)&(N.est=='rec')]; e=v.y-v.falta; print('   falso: justo',(e==0).sum(),'una menos',(e==-1).sum(),'una más',(e==1).sum())
