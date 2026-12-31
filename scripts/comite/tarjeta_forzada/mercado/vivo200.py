"""Solo descarga: en partidos grandes ya jugados, ¿qué cuotas de jugador guardó ESPN del proveedor 200 («DraftKings - Live Odds») y a qué hora fue el último cambio? Uso: vivo200.py <dir>"""
import sys,os
A=sys.argv[:]; sys.argv=[A[0],A[1],'0']; src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'vivo.py')).read(); exec(src[:src.index('# 1) Kalshi')])
from collections import Counter
C=Counter(); T=Counter(); n=0
for l in 'eng.1 esp.1 ita.1 ger.1 fra.1 uefa.champions uefa.europa eng.2 sco.1'.split():
    E=[]
    for d in(8,9,10,12,13,19,20,21,26,27,28,30):
        r=g(f'{S}/{l}/scoreboard?dates=202612{d:02d}&limit=300'); E+=r.get('events') or []
        if r.get('_err'): print(l,d,'error',r['_err'])
    E=[e for e in E if e.get('status',{}).get('type',{}).get('state')=='post'][-14:]
    for e in E:
        o,er=props(l,e['id'],'200'); k=Counter(x['k'] for x in o); n+=1; C[l]+=bool(o); T.update(k.keys()); t=[x for x in o if 'ard' in str(x['k'])]; w(dict(l=l,ev=e['id'],f=e['date'],n=e['name'],er=er,tipos=k,tarj=t,u=sorted({x['u'] for x in o if x['u']})[-2:]))
        if t: print('TARJETA EN DIRECTO',l,e['name'],e['date'],[(x['k'],x['a'],x['u'],x['c']) for x in t][:6])
    print(l,'partidos',len(E),'con cuotas en directo guardadas',C[l],flush=True)
print('total',n,'tipos de cuota en directo (nº de partidos):',T.most_common()); sal.close()
