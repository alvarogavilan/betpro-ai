"""Regla del frío con la temperatura prevista 1 y 2 días antes. Uso: examen_previo.py <dir datos> <beisuni_previo.json>"""
import sys,io,os,json,contextlib
d,pj=sys.argv[1:3]; A=json.load(open(pj)); os.chdir(os.path.dirname(os.path.abspath(__file__))); sys.argv=['x',d,'ciego']; b=io.StringIO()
with contextlib.redirect_stdout(b): exec(open('examen.py').read())
D['t1']=D.id.map(lambda i:(A.get(i) or [None,None])[0]).astype(float); D['t2']=D.id.map(lambda i:(A.get(i) or [None,None])[1]).astype(float); r=lambda k:inf(D.uM[k])
print('con previsión del día antes',D.t1.notna().sum(),'de',(D['T']<=17).sum(),'| error típico',(D.t1-D['T']).std().round(2),'sesgo',(D.t1-D['T']).mean().round(2))
for n,k in (('día antes ≤10',D.t1<=10),('2 días antes ≤10',D.t2<=10),('las dos ≤10',(D.t1<=10)&(D.t2<=10)),('solo una',(D.t1<=10)^(D.t2<=10)),('día antes ≤8',D.t1<=8),('día antes ≤12',D.t1<=12),('día antes ≤14',D.t1<=14)):
    g=D[k].groupby('d').uM.agg(['sum','size']); m=D.uM[k].mean(); print(f'{n:18s}',r(k),'z días %.2f'%(m/(((g['sum']-m*g['size'])**2).sum()**.5/k.sum())),{y:r(k&(D.y==y)) for y in (2024,2025,2026)})
k=(D.t1<=10); print('por mes',{m:r(k&(D.d.str[5:7]==m)) for m in ('02','03','04','05')}); z=D.z[k]
print('línea alternativa (acierta, cuota justa)',{f'+{s}':(round(((z-s)<0).sum()/((z-s)!=0).sum(),3)) for s in (0,.5,1,1.5,2,3)}); g=D[k].groupby('d').uM.agg(['sum','size']); print('días',len(g),'verdes',(g['sum']>0).mean().round(2),'por mes',D[k].groupby(D.d.str[:7]).uM.agg(['size','sum']).round(1).T.to_dict())
