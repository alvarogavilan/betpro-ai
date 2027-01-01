"""Registro en papel: totales de Kalshi de LMP, LIDOM y LVBP con la fórmula congelada (invierno.json). Solo lectura de la API pública; una fila por partido, el primer aviso vale.
Uso: invierno_papel.py <invierno.json> <registro.jsonl>. Necesita numpy, eccodes. Sin dinero y sin Telegram."""
import sys,os,re,json,time,urllib.request,urllib.parse,datetime as dt,collections
from zoneinfo import ZoneInfo
J=json.load(open(sys.argv[1])); R=sys.argv[2]; UA={'User-Agent':'research-client','Accept':'application/json'}; K='https://api.elections.kalshi.com/trade-api/v2'
# sede habitual del local (código final del ticker); si no se reconoce, temperatura = 0
S=dict(MOC='Chevron Park',NAY='Coloso del Pacifico',HMO='Estadio Fernando Valenzuela',CUL='Estadio Juan Ley Fong',NAV='Estadio Manuel Ciclon Echeverria',MXL='Estadio Nido de los Aguilas',JAL='Estadio Panamericano de los Charros',CDJ='Estadio Panamericano de los Charros',MAZ='Estadio Teodoro Mariscal',OBR='Estadio de los Yaquis',GSV='Kuroda Park',AGU='Estadio Cibao',TOR='Estadio Francisco Micheli',GIG='Estadio Julian Javier',LIC='Estadio Quisqueya Juan Marichal',ESC='Estadio Quisqueya Juan Marichal',EST='Estadio Tetelo Vargas',ARA='Estadio Jose Perez Colmenares',LAR='Estadio Antonio Herrera Gutierrez',MAG='Estadio Jose Bernardo Perez',ANZ='Estadio Alfonso Carrasquel',ZUL='Estadio Luis Aparicio',MAR='Estadio Nueva Esparta',LAG='Estadio Universitario',CAR='Monumental Simon Bolivar')
def get(p,q):
    with urllib.request.urlopen(urllib.request.Request(f'{K}{p}?'+urllib.parse.urlencode(q),headers=UA),timeout=40) as r: return json.loads(r.read())   # 403/429: se para, no se insiste
def temp(la,lo,ini):
    """GFS de 12 UTC de la víspera, a las 02 UTC; None si falla"""
    try:
        import eccodes as ec; d=(ini-dt.timedelta(hours=9)).date(); r=d-dt.timedelta(days=1); U=f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{r:%Y%m%d}/12/atmos/gfs.t12z.pgrb2.0p25.f038'
        L=[l.split(':') for l in urllib.request.urlopen(U+'.idx',timeout=40).read().decode().splitlines()]; j=next(j for j,l in enumerate(L) if l[3]=='TMP' and l[4]=='2 m above ground')
        g=ec.codes_new_from_message(urllib.request.urlopen(urllib.request.Request(U,headers={'Range':f'bytes={L[j][1]}-{int(L[j+1][1])-1}'}),timeout=40).read()); Z=ec.codes_get_values(g).reshape(721,1440); y,x=(90-la)*4,(lo%360)*4; m,n=int(y),int(x); p,s=y-m,x-n
        return float(Z[m,n]*(1-p)*(1-s)+Z[m+1,n]*p*(1-s)+Z[m,(n+1)%1440]*(1-p)*s+Z[m+1,(n+1)%1440]*p*s-273.15),d
    except Exception as e: print('sin tiempo',repr(e)[:80]); return None
def inicio(e):
    m=re.search(r'-(\d\d[A-Z]{3}\d\d)([012]\d[0-5]\d)',e); return m and dt.datetime.strptime(m[1].title()+m[2],'%y%b%d%H%M').replace(tzinfo=ZoneInfo('America/New_York')).astimezone(dt.timezone.utc)
V=[json.loads(l) for l in open(R)] if os.path.exists(R) else []; ya={v['ev'] for v in V}; now=dt.datetime.now(dt.timezone.utc)
for v in V:    # liquidar
    if v.get('gana') is None and now>dt.datetime.fromisoformat(v['ini'])+dt.timedelta(hours=5):
        m=get('/markets',dict(tickers=v['ticker'])).get('markets') or [{}]
        if m[0].get('result') in('yes','no'): v['gana']=m[0]['result']=='no'; v['pnl']=round(1/v['coste']-1 if v['gana'] else -1.,4)
for lg in('LMP','LIDOM','LVBP'):
    E=collections.defaultdict(list)
    for m in get('/markets',dict(series_ticker=f'KX{lg}TOTAL',status='open',limit=1000)).get('markets') or []: E[m['event_ticker']].append(m)
    T=sorted((inicio(e),e) for e in E if inicio(e)); print(lg,'partidos con total abierto:',len(E),'| próximos:',[f'{x:%d/%m %H:%M} {e}' for x,e in T if x>now][:4])
    for e,L in E.items():
        t=inicio(e)
        if e in ya or not t or not dt.timedelta(hours=1)<=t-now<=dt.timedelta(hours=6): continue
        c=[]
        for m in L:
            b,a=float(m.get('yes_bid_dollars') or 0),float(m.get('yes_ask_dollars') or 1)
            if b>0 and a<1 and a-b<.25: c.append((abs((a+b)/2-.5),float(m['floor_strike']),b,a,m['ticker']))
        if not c: print(lg,e,'sin compra y venta a menos de 25 céntimos, se deja'); continue
        d,l,b,a,tk=min(c); cod=re.sub(r'G\d$','',e.split('-')[1][11:])[-3:]; sd=S.get(cod); x=0.; f=J['campos'].get(sd)
        if f:
            z=temp(f['lat'],f['lon'],t)
            if z: i=(z[1]-dt.date(z[1].year,1,1)).days; x=z[0]-f['normal'][i] if i<len(f['normal']) else 0.
        P=-.1448-.4397*(l-J['centro'][lg])+.5422*x/5; p=1-b; co=p+.07*p*(1-p); print(lg,e,l,round(x,1),round(P,2))
        V.append(dict(ev=e,ticker=tk,liga=lg,ini=t.isoformat(),visto=now.isoformat(),sede=sd,linea=l,bid=b,ask=a,dT=round(x,2),P=round(P,3),aviso=P<=-1,coste=round(co,4),gana=None))
open(R,'w').writelines(json.dumps(v,ensure_ascii=False)+'\n' for v in V); q=[v for v in V if v['aviso'] and v['gana'] is not None]; print('avisos liquidados',len(q),'ROI',round(100*sum(v['pnl'] for v in q)/len(q),1) if q else '-')
