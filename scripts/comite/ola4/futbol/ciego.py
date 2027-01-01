import sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
G={**pd.read_pickle(O+'guarda_ab.pkl'),**pd.read_pickle(O+'guarda_cd.pkl')};V=pd.concat([pd.read_csv(O+f'var_{t}.csv') for t in('ab','cd')])
for x in V[V.ok].nom:
    b=G[x];c=b[b.fase=='C'];a=est(c.f,c.r);print(f'\n{x}: CIEGO n {a[0]} ROI {100*a[1]:+.1f}% z {a[2]:+.2f} cuota {c.q.mean():.2f} acierta {100*(c.r>0).mean():.0f}%')
    if 'cl' in b:k=c[c.cl.notna()];w=est(k.f,k.cl);print(f'   contra el cierre justo {100*w[1]:+.2f}% z {w[2]:+.1f} (n {w[0]})')
    t=c.f.dt.year+(c.f.dt.month>=7);print('   temporada',{int(k)-1:(len(v),round(100*v.r.mean(),1)) for k,v in c.groupby(t)})
    print('   lado',{k:(len(v),round(100*v.r.mean(),1)) for k,v in c.groupby('s')});dd=c.groupby('f').r.sum().sort_values();print('   sin 5 mejores días',round(100*c[~c.f.isin(dd.index[-5:])].r.mean(),1),'| cuota -3%',round(100*((c.r+1)*.97-1).where(c.r>0,c.r).mean(),1),'| una muesca ~ -2%',round(100*((c.r+1)*.98-1).where(c.r>0,c.r).mean(),1))
    print('   liga',{k:(len(v),round(100*v.r.mean(),1)) for k,v in c.groupby('div')})
