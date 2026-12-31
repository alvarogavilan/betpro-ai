"""Uso: grandes.py <dir tm>"""
import sys,numpy as np,pandas as pd
A=pd.read_pickle(sys.argv[1]+'/A.pkl'); A['top']=A.el>=A.groupby(['competition_id','season']).el.transform(lambda s:s.quantile(.8)); f=(A.q1>=.5)&(A.rk2<4)&A.top
def co(k,v='y'): a=A[k]; e=a['e_'+v].sum(); return f'{a[v].sum()/e:.2f} (z {(a[v].sum()-e)/np.sqrt((a["e_"+v]*(1-a["e_"+v])).sum()):+.1f}, n {len(a)}, {a[v].mean()*100:.1f} %)' if len(a) else '-'
for t,l in(('lleva 4',A.lleva==4),*((f'control {j}',A.lleva==j) for j in(0,1,2,3,5,6,7))): print(f'{t:10s} todas {co(f&l)} | min ≥70 {co(f&l,"tarde")} | rara {co(f&l,"rara")}')
k=f&(A.lleva==4); print('época',{p:co(k&A.season.between(*p)) for p in((2012,2016),(2017,2020),(2021,2025))}); print('liga',{l:co(k&(A.competition_id==l)) for l in A.competition_id.unique()}); g=(A[k].y-A[k].e_y).groupby(A[k].club).sum().sort_values(); print('sin los 3 clubes que más suman',co(k&~A.club.isin(g.index[-3:])),list(g.index[-3:]))
print('grandes con 4, siguiente grande',co(A.top&(A.lleva==4)&(A.rk1<4)),'| grandes con 4, cualquier calendario',co(A.top&(A.lleva==4)),'| siguiente fácil y después no grande',co(A.top&(A.lleva==4)&(A.q1>=.5)&(A.rk2>=4))); print('tasa alta ≥0,25',co(k&(np.exp(A.tasa)*90>=.25)),'| baja',co(k&(np.exp(A.tasa)*90<.25)),'| en casa',co(k&(A.casa==1)),'| fuera',co(k&(A.casa==0)))
Z=A[f&A.lleva.between(1,7)]; r=np.random.default_rng(1); ix=[z.index.values for _,z in Z.groupby(['club','season'])]; L=Z.lleva.eq(4); y,e=Z.y,Z.e_y; real=y[L].sum()/e[L].sum(); s=[]
pos={i:n for n,i in enumerate(Z.index)}; ixn=[np.array([pos[i] for i in q]) for q in ix]; Lv,yv,ev=L.values,y.values,e.values
for _ in range(2000):
    a=b=0.
    for q in ixn: c=Lv[q].sum(); w=r.choice(q,c,replace=False); a+=yv[w].sum(); b+=ev[w].sum()
    s.append(a/b)
print('azar: media',round(np.mean(s),2),'supera al real',round(np.mean(np.array(s)>=real)*100,2),'%')
