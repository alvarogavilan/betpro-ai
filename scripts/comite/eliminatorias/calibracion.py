"""Comprobaciones: calibración de las cuotas ESPN por proveedor y línea de total, y empates de la vuelta según la ida.
Uso: python3 -I calibracion.py <elim_espn.jsonl.gz>"""
import sys, numpy as np
DATOS = sys.argv[1]; sys.argv = ['x', DATOS, '/dev/null']
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'eliminatorias.py')).read().split("# ── Familias ──")[0]
import io, contextlib
with contextlib.redirect_stdout(io.StringIO()):
    exec(src)
from collections import defaultdict
for prov in ('1001','58','100'):
    g=defaultdict(list)
    for b in B:
        p=b['pr']
        if not p or p['prov']!=prov or np.isnan(p['tl']): continue
        g[p['tl']].append((pago(b,'O'),pago(b,'U'),(1/p['O'])/(1/p['O']+1/p['U']), sum(b['g'][:2])>p['tl']))
    for tl in sorted(g):
        a=np.array(g[tl],float)
        if len(a)>=30: print(prov,tl,len(a),'ROI más %+.1f menos %+.1f  P(más) impl %.3f real %.3f'%(100*a[:,0].mean(),100*a[:,1].mean(),a[:,2].mean(),a[:,3].mean()))
# blind-period leg2 by provider
for prov in ('1001','58','100'):
    s=[b for b in V if b['pr']['prov']==prov and abs(b['d'])>=2]
    o=np.array([pago(b,'O') for b in s],float)
    print('vuelta |d|>=2',prov,len(s),'más %+.1f'%(100*np.nanmean(o)) if len(s) else '')
s=[b for b in V if abs(b['d'])>=2]
for y in sorted(set(b['fecha'][:4] for b in s)):
    t=[b for b in s if b['fecha'][:4]==y]; o=np.array([pago(b,'O') for b in t],float)
    print(y,len(t),'más %+.1f'%(100*np.nanmean(o)), 'goles %.2f línea %.2f'%(np.mean([sum(b['g'][:2]) for b in t]), np.nanmean([b['pr']['tl'] for b in t])))
print('--- empate en la vuelta según la ida ---')
for nom,c in (('d=0',lambda b:b['d']==0),('0-0',lambda b:b['ida']==(0,0)),('d=0 sin 0-0',lambda b:b['d']==0 and b['ida']!=(0,0)),('|d|=1',lambda b:abs(b['d'])==1),('|d|>=2',lambda b:abs(b['d'])>=2)):
    s=[b for b in V if c(b)]
    pd_=np.array([(1/b['pr']['D'])/(1/b['pr']['H']+1/b['pr']['D']+1/b['pr']['A']) for b in s]); e=np.array([b['g'][0]==b['g'][1] for b in s])
    x=np.array([pago(b,'D') for b in s])
    se=np.sqrt(pd_.mean()*(1-pd_.mean())/len(s))
    print(nom,len(s),'P(empate) impl %.3f real %.3f (z %.2f) ROI %+.1f'%(pd_.mean(),e.mean(),(e.mean()-pd_.mean())/se,100*x.mean()))
    for y in ('2019','2020','2021','2022','2023','2024','2025','2026'):
        t=[i for i,b in enumerate(s) if b['fecha'][:4]==y]
        if t: print('   ',y,len(t),'impl %.3f real %.3f ROI %+.1f'%(pd_[t].mean(),e[t].mean(),100*x[t].mean()))
# single-leg cup ties: draw
s=KO1
pd_=np.array([(1/b['pr']['D'])/(1/b['pr']['H']+1/b['pr']['D']+1/b['pr']['A']) for b in s]); e=np.array([b['g'][0]==b['g'][1] for b in s])
print('copa partido único',len(s),'impl %.3f real %.3f'%(pd_.mean(),e.mean()))
