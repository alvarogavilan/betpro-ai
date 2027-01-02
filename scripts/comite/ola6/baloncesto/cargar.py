# Carga propia desde los ficheros crudos de ESPN. Uso: cargar.py <dir lib> <salida.pkl>
import sys,gzip,json,glob,re,pandas as pd
from zoneinfo import ZoneInfo
ET=ZoneInfo('America/New_York')
def f(x):
    try: return float(x)
    except (TypeError,ValueError): return None
def lin(d,k):   # d = open/close/current; total en 'american' o 'alternateDisplayValue'
    t=((d or {}).get('total') or {}); v=t.get('american') or t.get('alternateDisplayValue') or t.get('value')
    return f(re.sub('[oOuU]','',str(v))) if v is not None else None
def dec(a):
    a=f(a); return None if not a else (1+a/100 if a>0 else 1-100/a)
G=[];C=[]
for p in sorted(glob.glob(sys.argv[1]+'/nbaest__espn_ncaab_*.jsonl.gz')):
    for l in gzip.open(p,'rt'):
        r=json.loads(l); e=r.get('eq') or {}; h,a=e.get('home') or {},e.get('away') or {}; b=r.get('box') or {}; bh,ba=b.get('home') or {},b.get('away') or {}
        ft=lambda x:f(str(x.get('freeThrowsMade-freeThrowsAttempted','')).split('-')[-1])
        s=r.get('sede') or {}; i=str(r['id'])
        G.append(dict(id=i,utc=r['fecha'],h=h.get('id'),a=a.get('id'),hn=h.get('nom'),an=a.get('nom'),ph=f(h.get('pts')),pa=f(a.get('pts')),neu=r.get('neutral'),conf=r.get('conf'),tipo=r.get('tipo'),sede=s.get('id'),pista=s.get('nom'),ciudad=s.get('ciudad'),
            refs='|'.join(o['n'] for o in r.get('ofic') or [] if o.get('n')),fta=(ft(bh)+ft(ba)) if ft(bh) is not None and ft(ba) is not None else None,fou=(f(bh.get('fouls'))+f(ba.get('fouls'))) if f(bh.get('fouls')) is not None and f(ba.get('fouls')) is not None else None))
        for q in r.get('core') or []:
            pv=q.get('provider') or {}; o,c,u=q.get('open'),q.get('close'),q.get('current')
            C.append(dict(id=i,casa=pv.get('name'),pid=pv.get('id'),ou=f(q.get('overUnder')),qu=dec(q.get('underOdds')),qo=dec(q.get('overOdds')),ap=lin(o,0),ci=lin(c,0),cu=lin(u,0),sp=f(q.get('spread')),quc=f(((c or {}).get('under') or {}).get('value')),qua=f(((o or {}).get('under') or {}).get('value'))))
G=pd.DataFrame(G).drop_duplicates('id'); G['utc']=pd.to_datetime(G.utc,utc=True); G['dia']=G.utc.dt.tz_convert(ET).dt.tz_localize(None).dt.normalize()
C=pd.DataFrame(C); pd.to_pickle((G,C),sys.argv[2]); print(len(G),len(C)); print(C.groupby('casa')[['ou','ap','ci','cu','qu']].count())
