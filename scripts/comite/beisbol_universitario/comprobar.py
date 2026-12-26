import sys,io,contextlib,json,gzip,glob
import os; DIR=sys.argv[1]; os.chdir(os.path.dirname(os.path.abspath(__file__))); sys.argv=['x',DIR]; b=io.StringIO()
with contextlib.redirect_stdout(b): exec(open('examen.py').read())
raw={}
for f in glob.glob(DIR+'/beisuni__202[345].jsonl.gz'):
    for l in gzip.open(f,'rt'): g=json.loads(l); raw[g['id']]=g
V=D[D.f<3].copy(); V['u']=V.uM; r=lambda k:inf(V.u[k])
print('entradas',V.per.value_counts().to_dict()); 
for p in (5,6,7,8,9,10,11): k=V.per==p; print(p,r(k),'z medio',V.z[k].mean().round(2),'línea',V.to[k].mean().round(1),'pts',V.pts[k].mean().round(1)) if k.sum()>9 else 0
fr=V['T']<=10; pb=V.mem<=q1; print('q1',q1)
for n,k in (('todo',V.z.notna()),('frío',fr),('pista baja',pb)):
    print('==',n); print(' solo 9+ entradas',r(k&(V.per>=9)),'| 7-8 (paliza o partido corto)',r(k&V.per.between(7,8)),'| <7',r(k&(V.per<7)))
    print(' por casa',{c:r(k&(V.casa==c)) for c in V.casa.value_counts().index[:5]}); print(' con cuota real',V.qu[k].between(1.6,2.3).mean().round(2),'cuota media',V.qu[k].where(V.qu[k].between(1.6,2.3)).mean().round(3)); print(' por año',{y:r(k&(V.y==y)) for y in (2023,2024,2025)})
    g=V[k].groupby('d').u.agg(['sum','size']); m=V.u[k].mean(); print(' z por días',round(m/(((g['sum']-m*g['size'])**2).sum()**.5/k.sum()),2),'días',len(g))
    # línea de apertura y mejor/peor casa
    A=[]
    for i in V.index[k]:
        od=[o for o in raw[V.id[i]]['od'] if 'live' not in o['c'].lower() and 5<=(o['to'] or 0)<=30]; T=[o['to'] for o in od]
        def lin(o,q):
            t=(o.get(q) or {}).get('total') or {}
            try: x=float(t.get('american') or t.get('alternateDisplayValue') or 'nan')
            except: x=float('nan')
            return x if 5<=x<=30 else np.nan
        A.append((min(T),max(T),np.nanmean([lin(o,'op') for o in od] or [np.nan]),np.nanmean([lin(o,'cl') for o in od] or [np.nan]),V.pts[i]))
    A=np.array(A,float); w=lambda L,p:f'n {np.isfinite(L).sum()} acierta {100*((p<L)[np.isfinite(L)&(p!=L)]).mean():.1f}%'
    print(' línea más baja de las casas',w(A[:,0],A[:,4]),'| más alta',w(A[:,1],A[:,4]),'| apertura',w(A[:,2],A[:,4]),'| cierre',w(A[:,3],A[:,4]),'| dif cierre-apertura',np.nanmean(A[:,3]-A[:,2]).round(2))
print('mes',{m:r((V.d.str[5:7]==m)) for m in ('02','03','04','05','06')}); print('hora UTC',{h:r(V.t.str[11:13].isin(h.split())) for h in ('15 16 17 18','19 20 21','22 23','00 01 02 03')})
print('línea',{str(a):r(V.to.between(a,a+1.9)) for a in (7,9,11,13,15,17)}); print(V.z.describe().round(2).to_dict())
