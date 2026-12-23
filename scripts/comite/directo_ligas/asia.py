import sys,os,pandas as pd,numpy as np
sys.argv=['x',sys.argv[1],'',sys.argv[2],sys.argv[3]]; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import busca
h=pd.read_pickle(sys.argv[3]); n=pd.DataFrame(busca.fich(sys.argv[4]+'/ops_poly_0.jsonl.gz'),columns='id ini grupo liga merc lado min est p y'.split()).drop_duplicates(['id','merc','lado','min','est'])
h=h[~h.id.astype(str).isin(n.id.astype(str))]; d=pd.concat([h.assign(f='antes'),n.assign(f='nuevo')]); d['y']=d.y.astype(float)
def ln(t,x,ex=.01):
    c=x.p+ex+.05*x.p*(1-x.p); g=x.y/c-1; print(f'{t:44} n {len(x):4} cuota {1/x.p.mean():.2f} acierto {100*x.y.mean():.0f}% necesita {100*c.mean():.0f}% ROI {100*g.mean():+.1f}% z {g.mean()/g.std()*len(x)**.5:+.2f}')
A=d[(d.grupo=='asia_africa_oceania')&(d.lado=='u')&(d.est=='0')&(d.merc=='ft1.5')]
E=A[A['min']==31]
ln('min 31 todo',E); ln('  antes',E[E.f=='antes']); ln('  nuevo',E[E.f=='nuevo']); ln('  pagando 5 puntos peor (como una casa)',E,.05)
for l,x in E.groupby('liga'):
    if len(x)>14: ln('  '+l,x)
for lo,hi in((0,.33),(.33,.45),(.45,.6),(.6,1)):
    x=E[(E.p>=lo)&(E.p<hi)]; ln(f'  precio {lo}-{hi}',x)
for m in range(6,70,5):
    x=A[A['min']==m]
    if len(x)>20: ln(f'min {m}',x)
print('mismo minuto 31, otros tipos de liga'); 
for g,x in d[(d.lado=='u')&(d.est=='0')&(d.merc=='ft1.5')&(d['min']==31)].groupby('grupo'): ln('  '+g,x)
