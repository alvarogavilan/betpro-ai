"""«Menos» con viento ≥10 y puntos de más: aciertos, cuota de equilibrio y cuota que pondría una casa. Uso: lineas_viento.py <dir nfl-viento-plus>"""
import os,io,contextlib,sys
s=open(os.path.dirname(os.path.abspath(__file__))+'/../nfl_viento_estadio/estudio.py').read()
with contextlib.redirect_stdout(io.StringIO()): exec(s[:s.index('def r(d)')])
G['dif']=G.total-G.total_line; W=G[(G.season>=2009)&(G.bruto>=10)]; A=G[G.season>=2009]   # A: todos los partidos al aire libre, lo que «sabe» la casa sin mirar el viento
def gana(d,k): x=d.dif-k; v=x[x!=0]; return (v<0).mean(),(x==0).mean(),len(d)
print('puntos de más | acierta con viento | en todos | cuota de equilibrio | cuota típica de casa (margen 5 %) | rinde | 2009-15 / 2016-20 / 2021-26 acierta | temporadas verdes | peor racha de fallos')
for k in(0,1,2,3,4,5,6,7,8,10,12,14):
    p,e,n=gana(W,k); q,_,_=gana(A,k); o=1/(q*1.05); x=np.where(W.dif<k,o-1,np.where(W.dif==k,0,-1)); f=(W.sort_values('gameday').dif>k).values; r=m=0
    for b in f: r=r+1 if b else 0; m=max(m,r)
    t=' / '.join(f'{gana(W[W.fase==z],k)[0]:.0%}' for z in 'ELC'); g=W.assign(x=x).groupby('season').x.sum(); print(f'+{k:2d} | {p:.1%} | {q:.1%} | {1/p:.2f} | {o:.2f} | {100*x.mean():+.1f}% z {x.mean()/(x.std()/n**.5):+.2f} | {t} | {(g>0).sum()}/{len(g)} | {m}')
