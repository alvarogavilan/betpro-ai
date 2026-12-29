"""Intentos de tumbar «mov previsto ≥ p95 → Más a la apertura». Uso: python3 mlb_robustez.py <mlb_ap.pkl>"""
import sys,numpy as np,pandas as pd
J=pd.read_pickle(sys.argv[1]); c=J[J.f==1].pm.quantile
def inf(u): u=np.asarray(u,float); return f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):4.1f}% {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
def dia(d,u): g=d.groupby('fecha')[u].agg(['sum','count']); r=g['sum'].sum()/g['count'].sum(); return r/(np.sqrt(((g['sum']-r*g['count'])**2).sum())/g['count'].sum())
def U(d,lin,q): return np.where(d.runs>lin,q-1,np.where(d.runs<lin,-1,0))
F=(1,2,3); s=J.pm>=c(.95); print('corte',c(.95).round(3)); P=J[s]
def L(n,m,u=lambda d:d.uM): print(f'{n:34s}',' | '.join(inf(u(J[m&(J.f==f)])) for f in F))
for p in(.88,.90,.92,.94,.95,.96,.97,.98): L(f'percentil {p}',J.pm>=c(p))
L('cuota −3 %',s,lambda d:U(d,d.ap,d.qo*.97)); L('media carrera peor',s,lambda d:U(d,d.ap+.5,d.qo)); L('al CIERRE, cuota de cierre',s,lambda d:U(d,d.ci,d.c_mas.fillna(1.9)))
L('línea media entre apertura y cierre',s,lambda d:U(d,(d.ap+d.ci)/2,d.qo)); L('jun-ago',s&J.mes.between(6,8)); L('abr-may',s&J.mes.isin([3,4,5])); L('sep-oct',s&(J.mes>=9))
L('sin Wrigley',s&(~J['loc'].isin(['CHC','CUB']))); L('solo línea que ya subió',s&(J.mov>0)); L('línea que no subió',s&(J.mov<=0))
for f in F: d=P[P.f==f]; print('fase',f,'z por día',round(dia(d,'uM'),2),'mov medio',d.mov.mean().round(2),'% sube/baja',(d.mov>0).mean().round(2),(d.mov<0).mean().round(2),'carreras−apertura',(d.runs-d.ap).mean().round(2),'carreras−cierre',(d.runs-d.ci).mean().round(2),'temp−normal',d.ta.mean().round(1),'viento',d.out.mean().round(1),'cuota',d.qo.mean().round(3))
for col in('fecha','loc'):
    for f in F: d=P[P.f==f]; b=d.groupby(col).uM.sum().nlargest(3).index; print(f'sin los 3 mejores {col} fase {f}',inf(d[~d[col].isin(b)].uM))
print('por año',{int(y):inf(d.uM) for y,d in P.groupby('temp')}); print('sedes',P.groupby('loc').uM.agg(['size','mean']).round(2).sort_values('size').tail(12).T.to_string())
r=np.random.default_rng(1)
for f in F:
    d=J[J.f==f]; real=d[d.pm>=c(.95)].uM.mean(); k=0; N=2000; g=d.groupby(['temp','mes','loc']).indices; b=(d.pm>=c(.95)).values; u=d.uM.values; ms=[]
    for _ in range(N):
        t=b.copy()
        for ix in g.values(): t[ix]=b[r.permutation(ix)]
        ms.append(u[t].mean())
    print(f'fase {f} barajado dentro de sede-mes-año: real {real:+.3f}, azar media {np.mean(ms):+.3f}, igualan {np.mean(np.array(ms)>=real):.4f}')
