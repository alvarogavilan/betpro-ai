"""Corre en Actions: precio horario de Kalshi (compra/venta) en las 40 h previas, solo líneas cercanas y partidos de lista.json (sin resultados dentro).
Uso: descarga.py <trozo> <trozos> → apertura__ncaab_<trozo>.jsonl.gz: {id, t (cierre del mercado), m:[{L, y, v:[[ts,bid,ask,vol]…]}]}"""
import sys,os,json,gzip,re,threading,zlib
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
from datetime import datetime
A=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,A+'/../nba_fondo'); from red import kal,kal_pag,log,STATS
T,N=int(sys.argv[1]),int(sys.argv[2]); LI=json.load(open(A+'/lista.json')); S='KXNCAAMBTOTAL'; ts=lambda s:int(datetime.fromisoformat(s.replace('Z','+00:00')).timestamp())
M={}
for p,q in(('/historical/markets',{}),('/markets',dict(status='settled'))):
    for m in kal_pag(p,'markets',series_ticker=S,limit=1000,**q): m['_h']=p[1]=='h'; M[m['ticker']]=m
G=defaultdict(list); EV=defaultdict(list); FE=defaultdict(dict); PA=defaultdict(list); CR={}
for m in M.values(): EV[m['event_ticker']].append(m)
for e in EV:
    z=re.match(r'(\d\d[A-Z]{3}\d\d)(\d{4})?([A-Z0-9]+)$',e.split('-')[1])
    if z: FE[str(datetime.strptime(z[1].title(),'%y%b%d').date())][e]=z[3]
for x in LI: PA[x[0]].append((x,*x[1].split('|')))
for f,ps in PA.items():      # primero siglas iguales; luego una de las dos igual y la otra parecida, si no hay duda
    ev=dict(FE.get(f,{})); re_=[]
    for x,a,h in ps:
        c=[e for e,k in ev.items() if k in(a+h,h+a)]
        if len(c)==1: CR[c[0]]=x; ev.pop(c[0])
        else: re_.append((x,a,h))
    def cuadra(k,a,h):
        for p,q in((a,h),(h,a)):
            if k.startswith(p) and len(k)>len(p) and k[len(p)]==q[0]: return True
            if k.endswith(q) and len(k)>len(q) and k[0]==p[0]: return True
        return False
    pos={x[4]:[e for e,k in ev.items() if cuadra(k,a,h)] for x,a,h in re_}; cu=defaultdict(int)
    for c in pos.values():
        for e in c: cu[e]+=1
    for x,a,h in re_:
        c=pos[x[4]]
        if len(c)==1 and cu[c[0]]==1: CR[c[0]]=x
vis=set(x[4] for x in CR.values())
for e,x in CR.items():
    if zlib.crc32(x[4].encode())%N==T: G[x[4]]=[m for m in EV[e] if x[2]-5<=float(m.get('floor_strike') or -1)<=x[3]+5]
G={k:v for k,v in G.items() if v}
log('mercados',len(M),'partidos de la lista',len(vis),'de',len(LI),'en este trozo',len(G)); f=gzip.open(f'apertura__ncaab_{T}.jsonl.gz','wt'); L=threading.Lock(); n=[0]
def c(d): v=(d or {}).get('close_dollars'); v=(d or {}).get('close') if v is None else v; return None if v is None else float(v)
def uno(i):
    ms=G[i]; e=max(ts(m['close_time']) for m in ms); o=[]; viv=[m for m in ms if not m['_h']]; V={}
    if viv:
        d=kal('/markets/candlesticks',market_tickers=','.join(m['ticker'] for m in viv[:40]),start_ts=e-40*3600,end_ts=e,period_interval=60) or {}; V={q.get('market_ticker') or q.get('ticker'):q.get('candlesticks') for q in d.get('markets') or []}
    for m in ms:
        v=V.get(m['ticker']) if not m['_h'] else (kal(f'/historical/markets/{m["ticker"]}/candlesticks',start_ts=e-40*3600,end_ts=e,period_interval=60) or {}).get('candlesticks')
        o.append(dict(L=m.get('floor_strike'),y=m.get('settlement_value_dollars') or m.get('result'),v=[[x['end_period_ts'],c(x.get('yes_bid')),c(x.get('yes_ask')),x.get('volume_fp') or x.get('volume')] for x in v or []]))
    with L:
        f.write(json.dumps(dict(id=i,t=e,m=o),separators=(',',':'))+'\n'); n[0]+=1
        if n[0]%100==0: log(n,dict(STATS))
with ThreadPoolExecutor(8) as ex: list(ex.map(uno,G))
f.close(); log('fin',n,dict(STATS))
