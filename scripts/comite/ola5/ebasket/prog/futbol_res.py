# resultados de eSoccer de Kalshi desde pdata, sin tocar su last_price
import duckdb,re,collections,datetime,zoneinfo,pickle
NY=zoneinfo.ZoneInfo('America/New_York'); ME={m:i+1 for i,m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
c=duckdb.connect(); c.execute("set memory_limit='800MB';set threads=1")
R=c.execute("select event_id,event_title,market_title,result,event_closed_at from '/home/user/ag_datos/ola5/ebasket/pdata/r.parquet' where market_id like 'KXESOCCERGAME-%'").fetchall()
E=collections.defaultdict(list); [E[r[0]].append(r) for r in R]; L=[]; mal=collections.Counter()
for e,ms in E.items():
    m=re.match(r'KXESOCCERGAME-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)',e); t=re.match(r'[^:]+: (.*) \((.*?)\) vs\.? (.*) \((.*?)\)$',ms[0][1] or ''); g={x[2]:x[3] for x in ms}
    if not m or not t or len(ms)!=3: mal['forma']+=1; continue
    v=[g.get(f'{t[1]} ({t[2]})'),g.get('Tie'),g.get(f'{t[3]} ({t[4]})')]
    if v.count('yes')!=1: mal[str(v)[:40]]+=1; continue
    L.append((datetime.datetime(2000+int(m[1]),ME[m[2]],int(m[3]),int(m[4]),int(m[5]),tzinfo=NY).timestamp(),t[2],t[4],t[1],t[3],v.index('yes'),ms[0][4],e))
L.sort(); pickle.dump(L,open('/home/user/ag_datos/ola5/ebasket/res_KXESOCCERGAME.pkl','wb'))
print(len(E),len(L),mal); d=collections.Counter(datetime.datetime.fromtimestamp(x[0],NY).strftime('%m-%d') for x in L); print(sorted(d.items())[::6])
J=collections.Counter(p for x in L for p in x[1:3]); print(len(J),J.most_common(70)); print(L[0],L[-1]); print('1X2',[round(sum(x[5]==k for x in L)/len(L),4) for k in(0,1,2)])
