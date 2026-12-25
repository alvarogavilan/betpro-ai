"""¿Línea normal o +3 como apuesta principal? A las cuotas mínimas reales (1,87 y 1,60), con viento de modelo ≥10. Días, meses, rachas y dobles. Uso: segura_principal.py <dir nfl-viento-plus>"""
import os,io,contextlib,sys,itertools
s=open(os.path.dirname(os.path.abspath(__file__))+'/../nfl_viento_estadio/estudio.py').read()
with contextlib.redirect_stdout(io.StringIO()): exec(s[:s.index('def r(d)')])
W=G[(G.season>=2009)&(G.bruto>=10)].copy(); W['dif']=W.total-W.total_line; W=W.sort_values('gameday')
for n,k,q in(('normal 1,87',0,1.87),('normal 1,92',0,1.92),('+3 a 1,55',3,1.55),('+3 a 1,60',3,1.60),('+3 a 1,65',3,1.65),('+5 a 1,48',5,1.48)):
    x=np.where(W.dif<k,q-1,np.where(W.dif==k,0,-1)); W['x']=x; d=W.groupby('gameday').x.sum(); t=W.groupby('season').x.sum(); m=W.groupby(W.gameday.astype(str).str[:7]).x.sum(); c=np.cumsum(x); b=(np.maximum.accumulate(np.r_[0,c])-np.r_[0,c]).max(); r=mx=0
    for v in x: r=r+1 if v<0 else 0; mx=max(mx,r)
    print(f"{n:12s} n {len(x)} acierta {(x>0).sum()/(x!=0).sum():.1%} rinde {100*x.mean():+.1f}% z {x.mean()/(x.std()/len(x)**.5):+.2f} | días verdes {(d>0).mean():.0%} meses {(m>0).mean():.0%} temporadas {(t>0).sum()}/{len(t)} | peor bache {b:.1f} importes, racha de fallos {mx} | por fase {' / '.join(f'{100*W[W.fase==z].x.mean():+.1f}%' for z in 'ELC')}")
for n,k,q in(('dobles normal 1,87',0,1.87),('dobles +3 a 1,60',3,1.60)):
    p=[]
    for _,g in W.groupby('gameday'):
        v=[q if a<k else 1 if a==k else 0 for a in g.dif]; p+=[(a*b-1) for a,b in itertools.combinations(v,2)]
    p=np.array(p); print(f'{n}: {len(p)} parejas, acierta {(p>0).mean():.1%}, rinde {100*p.mean():+.1f}%')
v=np.array([(1.48 if a<5 else 1 if a==5 else 0) for a in W.dif]); p=[]
for _,ix in W.reset_index().groupby('gameday').groups.items(): p+=[a*b-1 for a,b in itertools.combinations(v[list(ix)],2)]
p=np.array(p); print(f'dobles +5 a 1,48: {len(p)} parejas, acierta {(p>0).mean():.1%}, rinde {100*p.mean():+.1f}%')
