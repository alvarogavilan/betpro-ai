"""Sondeo (no mira resultados): qué ligas de verano tienen línea de TOTAL en ESPN (año a año, casa, apertura, árbitros, sede) y qué series de totales tiene Kalshi.
Corre en Actions (verano-datos.yml, tarea=sonda). Salida: verano__sonda.json.gz"""
import json,gzip,time,sys,urllib.request,urllib.error,datetime as dt,collections
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) research-script'}
ERR=collections.Counter()
def get(u,n=3):
    for i in range(n):
        try: return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read())
        except urllib.error.HTTPError as e:
            ERR[(u.split('/')[2],e.code)]+=1
            if e.code in(400,404,500): return None
            time.sleep(10*(i+1) if e.code==429 else 2*(i+1))
        except Exception as e: ERR[(u.split('/')[2],type(e).__name__)]+=1; time.sleep(2*(i+1))
S='soccer/'
LG=[S+x for x in 'usa.1 usa.nwsl usa.usl.1 usa.usl.l1 usa.open bra.1 bra.2 bra.3 arg.1 arg.2 mex.1 mex.2 jpn.1 chn.1 nor.1 swe.1 den.1 fin.1 irl.1 rus.1 aut.1 sui.1 col.1 chi.1 uru.1 per.1 ecu.1 par.1 bol.1 ven.1 crc.1 gua.1 hon.1 slv.1 aus.1 conmebol.libertadores conmebol.sudamericana concacaf.leagues.cup concacaf.champions uefa.champions_qual uefa.europa_qual uefa.europa.conf_qual club.friendly fifa.friendly fifa.world uefa.euro conmebol.america concacaf.gold fifa.cwc eng.1 eng.2 eng.league_cup ger.2 ned.1 bel.1 sco.1 por.1 tur.1'.split()]+\
 ['baseball/college-softball','softball/college-softball','baseball/college-baseball','baseball/mlb','baseball/minor-league','baseball/dominican-winter-league','baseball/caribbean-series','baseball/world-baseball-classic','lacrosse/pll','lacrosse/mens-college-lacrosse','lacrosse/womens-college-lacrosse','lacrosse/nll','football/cfl','football/ufl','australian-football/afl','rugby-league/3','rugby/244293','rugby/242041','rugby/289234','basketball/wnba','basketball/nba-summer-las-vegas','basketball/nba-summer-california','basketball/nba-summer-utah','field-hockey/womens-college-field-hockey','volleyball/womens-college-volleyball','cricket/8048']
def liga(l):
    o=dict(l=l,y={})
    for y in range(2017,2027):
        ds=[dt.date(y,6,1)+dt.timedelta(days=(5-dt.date(y,6,1).weekday())%7+k) for k in (0,4,14,18,28,32,49,53,63,67,77,81)]; ev=[]
        for a in ds:
            j=get(f'https://site.api.espn.com/apis/site/v2/sports/{l}/scoreboard?dates={a:%Y%m%d}&limit=300')
            ev+=[(e['id'],((e['competitions'][0].get('venue') or {}).get('address') or {}).get('city')) for e in (j or {}).get('events') or [] if e.get('competitions')]
        if not ev: continue
        r=collections.Counter(); ej=None; paso=max(1,len(ev)//12); mu=ev[::paso][:10]
        for i,c in mu:
            q=get(f'https://sports.core.api.espn.com/v2/sports/{l.split("/")[0]}/leagues/{l.split("/")[1]}/events/{i}/competitions/{i}/odds'); it=(q or {}).get('items') or []
            pre=[x for x in it if x.get('overUnder') and 'ive' not in ((x.get('provider') or {}).get('name') or '')]
            r['ciudad']+=bool(c); r['odds']+=bool(it); r['total']+=bool(pre); r['abre']+=any((x.get('open') or {}).get('total') for x in pre)
            for x in pre: r['casa:'+x['provider']['name']]+=1
            if pre: ej=pre[0]
            if pre and r['arb_n']<3:
                r['arb_n']+=1; a=get(f'https://sports.core.api.espn.com/v2/sports/{l.split("/")[0]}/leagues/{l.split("/")[1]}/events/{i}/competitions/{i}/officials'); r['arb']+=bool((a or {}).get('items'))
        o['y'][y]=dict(ev=len(ev),mu=len(mu),**r); o['ej']=ej or o.get('ej')
    print(l,{y:(v['ev'],f"{v.get('total',0)}/{v['mu']}",v.get('abre',0),[k[5:]for k in v if k.startswith('casa')],v.get('arb',0)) for y,v in o['y'].items()},flush=True); return o
def kalshi():
    K='https://api.elections.kalshi.com/trade-api/v2'; s=(get(f'{K}/series?category=Sports&limit=5000') or {}).get('series') or []; print('series',len(s)); o=[]
    for x in s:
        t=x['ticker']
        if 'TOTAL' not in t or any(k in t for k in('NCAA','NFL','NHL','TEAMTOTAL','MAPS','CS2','NBA') if not t.startswith('KXWNBA')): continue
        m=[]; c=''
        for _ in range(4):
            j=get(f'{K}/historical/markets?series_ticker={t}&limit=1000&cursor={c}') or {}; m+=j.get('markets') or []; c=j.get('cursor') or ''; time.sleep(.15)
            if not c or not j.get('markets'): break
        if m: o.append(dict(s=t,t=x.get('title'),n=len(m),mas=bool(c),ev=len({k['event_ticker'] for k in m}),a=min(k['close_time'] for k in m)[:10],b=max(k['close_time'] for k in m)[:10],vol=round(sum(float(k.get('volume_fp') or k.get('volume') or 0) for k in m)))); print('K',o[-1],flush=True)
    return o
with ThreadPoolExecutor(14) as ex: k=ex.submit(kalshi); L=list(ex.map(liga,LG)); K=k.result()
json.dump(dict(espn=L,kalshi=K),gzip.open('verano__sonda.json.gz','wt'))
print(ERR)
