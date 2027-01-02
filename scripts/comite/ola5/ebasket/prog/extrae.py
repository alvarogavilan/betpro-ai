# resultados de ganador de los esport de Kalshi (copia abierta pdata, CC-BY): partido, jugadores, ganador
import duckdb,re,pickle,collections,datetime,zoneinfo
NY=zoneinfo.ZoneInfo('America/New_York'); ME={m:i+1 for i,m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
c=duckdb.connect(); c.execute("set memory_limit='1GB';set threads=1")
P="'/home/user/ag_datos/ola5/ebasket/pdata/r.parquet'"
for S in ('KXEBASKETBALLGAME','KXEFOOTBALLGAME'):
    R=c.execute(f"select event_id,market_id,event_title,market_title,result,last_price,event_closed_at,last_price_since,notional_volume from {P} where market_id like '{S}-%'").fetchall()
    E=collections.defaultdict(list); [E[r[0]].append(r) for r in R]; L=[]; mal=collections.Counter()
    for e,ms in E.items():
        m=re.match(rf'{S}-(\d\d)([A-Z]{{3}})(\d\d)(\d\d)(\d\d)',e)
        if len(ms)!=2 or not m: mal['forma']+=1; continue
        t=datetime.datetime(2000+int(m[1]),ME[m[2]],int(m[3]),int(m[4]),int(m[5]),tzinfo=NY).timestamp()
        tt=re.match(r'[^:]+: (.*?) \((.*?)\) vs\.? (.*?) \((.*?)\)$',ms[0][2] or '')
        if not tt: mal['titulo']+=1; continue
        g={x[3]:x for x in ms}; a,b=f'{tt[1]} ({tt[2]})',f'{tt[3]} ({tt[4]})'
        if a not in g or b not in g: mal['lados']+=1; continue
        if {g[a][4],g[b][4]}!={'yes','no'}: mal['res '+str((g[a][4],g[b][4]))]+=1; continue
        L.append(dict(ev=e,t=t,ea=tt[1],a=tt[2],eb=tt[3],b=tt[4],ga=int(g[a][4]=='yes'),pa=g[a][5],pb=g[b][5],cie=g[a][6],ps=g[a][7],vol=(g[a][8] or 0)+(g[b][8] or 0)))
    L.sort(key=lambda r:r['t']); pickle.dump(L,open(f'/home/user/ag_datos/ola5/ebasket/res_{S}.pkl','wb'))
    d=collections.Counter(datetime.datetime.fromtimestamp(r['t'],NY).strftime('%m-%d') for r in L)
    print(S,len(E),len(L),mal); print(sorted(d.items())[:3],sorted(d.items())[-30:]); J=collections.Counter(x for r in L for x in (r['a'],r['b'])); print(len(J),J.most_common(40)); print(L[100],L[-5])
