import json,gzip,re,collections,datetime,zoneinfo,sys,os,pickle
import numpy as np
NY=zoneinfo.ZoneInfo('America/New_York'); ME={m:i+1 for i,m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
D='/home/user/ag_datos/ola5/ebasket/'
def lee(f): return (json.loads(l) for l in gzip.open(f,'rt'))
def iso(s):
    try: return datetime.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
    except Exception: return None
def carga(S='KXEBASKETBALLGAME',dd=D+'kal/'):
    ev=collections.defaultdict(list); [ev[m['event_ticker']].append(m) for m in lee(dd+f'mercados_{S}.jsonl.gz')]
    H={h['ev']:h for h in lee(dd+f'hitos_{S}.jsonl.gz')}; V={t:np.array([[np.nan if x is None else x for x in c] for c in v],float) for t,v in map(tuple,lee(dd+f'velas_{S}.jsonl.gz'))}
    # fallo de la descarga: las velas del archivo histórico venían ya en dólares y se dividieron entre 100 otra vez
    nx=0
    for t,v in V.items():
        if len(v) and np.nanmax(v[:,2])<=.0101: v[:,1:6]*=100; nx+=1
    print('mercados con la escala corregida',nx,'de',len(V))
    L=[]; mal=collections.Counter()
    for e,ms in ev.items():
        m=re.match(S+r'-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)',e)
        if not m or len(ms)!=2: mal['forma']+=1; continue
        if {x['result'] for x in ms}!={'yes','no'}: mal['anulado']+=1; continue
        prog=datetime.datetime(2000+int(m[1]),ME[m[2]],int(m[3]),int(m[4]),int(m[5]),tzinfo=NY).timestamp(); h=H.get(e) or {}
        t=re.match(r'(?:[^:]+: )?(.*?) \((.*?)\) vs\.? (.*?) \((.*?)\)',h.get('tit') or ms[0]['title'] or '')
        nm={x['yes_sub_title']:x for x in ms}
        if t and f'{t[1]} ({t[2]})' in nm and f'{t[3]} ({t[4]})' in nm: A=nm[f'{t[1]} ({t[2]})']; B=nm[f'{t[3]} ({t[4]})']
        else: A,B=ms; mal['orden']+=1
        j=lambda x:(re.match(r'(.*?) \((.*?)\)',x['yes_sub_title'] or '') or [None,None,x['yes_sub_title']])
        pa,pb=j(A),j(B); viv=h.get('vivo') or {}; q=lambda k:[v for _,v in sorted((viv.get(k) or {}).items())]
        L.append(dict(ev=e,t=prog,ini=iso(h.get('ini') or ''),fin=iso(A['close_time'] or ''),ea=pa[1],a=pa[2],eb=pb[1],b=pb[2],ga=int(A['result']=='yes'),ta=A['ticker'],tb=B['ticker'],va=V.get(A['ticker']),vb=V.get(B['ticker']),hq=q('home_periods'),aq=q('away_periods'),hs=viv.get('home_score'),as_=viv.get('away_score'),est=viv.get('status'),vol=float(A.get('volume_fp') or A.get('volume') or 0)+float(B.get('volume_fp') or B.get('volume') or 0)))
    L.sort(key=lambda r:r['t']); return L,mal
