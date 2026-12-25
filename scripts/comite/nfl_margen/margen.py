import sys,numpy as np,pandas as pd
g=pd.read_csv(sys.argv[1]).dropna(subset=['result','spread_line','total_line'])
# spread_line > 0: local favorito. m = margen del no favorito; s = puntos que recibe
g=g[g.spread_line!=0]; s=g.spread_line.abs(); m=np.where(g.spread_line>0,-g.result,g.result)
d=pd.DataFrame(dict(y=g.season,s=s,t=g.total_line,m=m,loc=(g.spread_line<0)))
fase=lambda y:np.where(y<=2012,'99-12',np.where(y<=2019,'13-19','20-26'))
d['f']=fase(d.y)
from math import erf
# precio justo de una casa: distribución empírica del error (m+s) de partidos parecidos (otras temporadas, |s-s0|<=1.5, |t-t0|<=4) y también normal según total
def justa(r,extra,ancho_t):
    o=d[(d.y!=r.y)&((d.s-r.s).abs()<=1)&((d.t-r.t).abs()<=ancho_t)]
    x=o.m+o.s+extra; return ((x>0).sum()+.5*(x==0).sum())/len(o)
if __name__=='__main__':
  for nom,q in {'PRINCIPAL +1,5/+2,5 total<45':d[d.s.between(1.5,2.5)&(d.t<45)],'mismo, total>=45':d[d.s.between(1.5,2.5)&(d.t>=45)],'+1 a +3 total<45':d[d.s.between(1,3)&(d.t<45)],'+3 total<45':d[(d.s==3)&(d.t<45)],'+3,5 a +6 total<45':d[d.s.between(3.5,6)&(d.t<45)]}.items():
    for e in (5,6,7):
      out=[]
      for f in ['99-12','13-19','20-26']:
        a=q[q.f==f]; x=a.m+a.s+e; w=(x>0).sum(); l=(x<0).sum(); p=w/(w+l); out.append(f'{f}: {w+l} {100*p:.1f}%')
      x=q.m+q.s+e; w=(x>0).sum(); l=(x<0).sum(); p=w/(w+l)
      print(f'{nom:30s} +{e} | '+' | '.join(out)+f' | todo {100*p:.1f}% cuota de equilibrio {1/p:.3f}')
  # curva de casa: todas las cercanías de hándicap sin mirar el total
  q=d[d.s.between(1.5,2.5)&(d.t<45)]
  for f in ['99-12','13-19','20-26']:
    a=q[q.f==f]; j=np.mean([justa(r,6,99) for r in a.itertuples()]); j2=np.mean([justa(r,6,3) for r in a.itertuples()]); x=a.m+a.s+6; p=((x>0).sum()/(x!=0).sum()); print(f, 'real',round(p,3),'| curva por hándicap',round(j,3),'cuota justa',round(1/j,3),'| por hándicap y total',round(j2,3),round(1/j2,3))
  print(q[q.y>=2015].assign(w=(q.m+q.s+6>0)).groupby('y').w.agg(['size','mean']).round(2).T.to_string())
