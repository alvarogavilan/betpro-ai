"""Corre en Actions: precio horario de Kalshi (compra/venta) en las 40 h previas, solo líneas cercanas y partidos de lista.json (sin resultados dentro).
Uso: descarga.py <trozo> <trozos> → apertura__ncaab_<trozo>.jsonl.gz: {id, t (cierre del mercado), m:[{L, y, v:[[ts,bid,ask,vol]…]}]}"""
import sys,os,json,gzip,re,threading
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
from datetime import datetime
A=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,A+'/../nba_fondo'); from red import kal,kal_pag,log,STATS
T,N=int(sys.argv[1]),int(sys.argv[2]); LI={(x[0],x[1]):x for x in json.load(open(A+'/lista.json'))}; S='KXNCAAMBTOTAL'; ts=lambda s:int(datetime.fromisoformat(s.replace('Z','+00:00')).timestamp())
M={}
for p,q in(('/historical/markets',{}),('/markets',dict(status='settled'))):
    for m in kal_pag(p,'markets',series_ticker=S,limit=1000,**q): m['_h']=p[1]=='h'; M[m['ticker']]=m
G=defaultdict(list); vis=set()
for m in M.values():
    s=re.match(r'(\d\d[A-Z]{3}\d\d)(\d{4})?([A-Z0-9]+)$',m['event_ticker'].split('-')[1])
    if not s: continue
    f=str(datetime.strptime(s[1].title(),'%y%b%d').date()); x=LI.get((f,s[3]))
    if x: vis.add(x[4])
    if x and int(x[4])%N==T and x[2]-5<=float(m.get('floor_strike') or -1)<=x[3]+5: G[x[4]].append(m)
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
with ThreadPoolExecutor(6) as ex: list(ex.map(uno,G))
f.close(); log('fin',n,dict(STATS))
