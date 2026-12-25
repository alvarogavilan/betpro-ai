"""¿Hasta cuándo conserva ESPN las cuotas de jugadores de fútbol y de qué casa? Un partido por liga y quincena."""
import os,sys,re,collections,datetime as dt,concurrent.futures as cf
a=open(os.path.dirname(os.path.abspath(__file__))+'/proximos.py').read(); sys.argv=['','/dev/null']; exec(a[:a.index('def cuo')])
def f(x):
    l,d=x
    for k in range(5):
        e=[e for e in g(f'{S}/{l}/scoreboard?dates={d+dt.timedelta(days=k):%Y%m%d}').get('events') or [] if e['status']['type'].get('completed')]
        if e: break
    else: return l,d,None
    i=e[0]['id']; o=g(f'{B}/{l}/events/{i}/competitions/{i}/odds?limit=20'); R=[]
    for p in o.get('items') or []:
        q=p['provider']; r=g(f'{B}/{l}/events/{i}/competitions/{i}/odds/{q["id"]}/propBets?limit=1000') if p.get('propBets') else {}
        c=collections.Counter((y.get('type') or {}).get('name') for y in r.get('items') or []); R.append((q['id'],q['name'],r.get('count'),{k:v for k,v in c.items() if re.search('Offside|Fouls|Goalscorer|Shots',str(k))}))
    return l,d,R
xs=[(l,dt.date(2024,8,17)+dt.timedelta(days=21*k)) for l in ('eng.1','esp.1','ita.1','usa.1') for k in range(36) if dt.date(2024,8,17)+dt.timedelta(days=21*k)<dt.date(2026,8,10)]
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(f,xs):
        if r[2]: print(*r)
