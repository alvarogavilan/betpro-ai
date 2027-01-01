import pickle,sys,numpy as np,pandas as pd
sys.argv=['x','10']
ck=lambda p:p+.01+.07*p*(1-p)
V=['A1 min12 0.85-0.95','A1 min9 0.85-0.95','A1 min15 0.7-0.85','A7 >=0.9 ganador']
def st(x):
    d=pd.DataFrame(x,columns=['e','d','p','y','s','ev']); g=d.y/ck(d.p)-1; s=(g-g.mean()).groupby(d.d).sum(); return f'n {len(d)} ROI {100*g.mean():+.1f} z {g.mean()*len(d)/max((s**2).sum()**.5,1e-9):+.2f} paga {d.p.mean():.3f} gana {d.y.mean():.3f}'
for lat in (10,30,60):
    B=pickle.load(open(f'/home/user/ag_datos/ola5/mesa/bets_{lat}.pkl','rb')); print('retraso',lat)
    for v in V: print('  ',v,'|',' | '.join(st([z for z in B[v] if z[0]==i]) for i in ((0,1,2) if 1 else ())))
