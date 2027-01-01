"""Auditor · universitario desde crudos (beisuni + beisuni3): líneas y marcador propios; tiempo: GFS y normales ya guardados (x, dv), comprobados aparte"""
import gzip,json,glob,re,numpy as np,pandas as pd
def num(x):
    try: return float(x)
    except: return np.nan
def dec(s):
    if s is None or s=='' : return np.nan
    if str(s).upper()=='EVEN': return 2.
    m=num(s); return 1+m/100 if m>=100 else 1-100/m if m<=-100 else np.nan
g={}
for f in sorted(glob.glob('/home/user/ag_datos/beis/beisuni__*.gz'))+sorted(glob.glob('/home/user/ag_datos/ola3_uni_mercados/beisuni3__*.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); z=g.setdefault(r['id'],{}); z.update({k:v for k,v in r.items() if k not in('od','eq')}); z.setdefault('od',[]).extend(r.get('od') or []); 
        if r.get('eq') and (not z.get('eq') or len(r['eq']['home'].get('lin') or [])>len(z['eq']['home'].get('lin') or [])): z['eq']=r['eq']
al=lambda o,k,c:((o.get(k) or {}).get(c)); 
def val(x): return x.get('alternateDisplayValue') or x.get('american') if isinstance(x,dict) else x
OR=['ESPN BET','DraftKings','DraftKings (old)','MGM','BetfairSportsbook','Caesars Sportsbook','Caesars Sportsbook (Colorado)','Caesars Sportsbook (New Jersey)','Caesars Sportsbook (Tennessee)']; R=[]
for i,z in g.items():
    e=z['eq']; h,a=num(e['home'].get('pts')),num(e['away'].get('pts'))
    if h!=h or a!=a: continue
    d=dict(id=i,t=pd.Timestamp(z['t']),h=e['home']['nom'],a=e['away']['nom'],gl=h,gv=a,per=z.get('per'),lh=e['home'].get('lin') or [],lv=e['away'].get('lin') or [],neu=z.get('neu'),live=any('Live' in o['c'] for o in z['od']))
    os=sorted([o for o in z['od'] if 'live' not in o['c'].lower()],key=lambda o:OR.index(o['c']) if o['c'] in OR else 99)
    for o in os:
        if 'fin' not in d and 5<=num(o.get('to'))<=30: d.update(fin=num(o['to']),fu=dec(o.get('qu')),fo=dec(o.get('qo')),cf=o['c'])
        for k,s in(('op','a'),('cl','c')):
            T=num(re.sub('[^0-9.]','',str(val(al(o,k,'total')) or ''))); 
            if 'L'+s not in d and 5<=T<=30: d.update({'L'+s:T,s+'u':dec(val(al(o,k,'under'))),s+'o':dec(val(al(o,k,'over'))),s+'k':o['c']})
    R.append(d)
U=pd.DataFrame(R); U['y']=U.t.dt.year; U['tot']=U.gl+U.gv; loc=U.t-pd.Timedelta(hours=8); U['dia']=loc.dt.strftime('%Y-%m-%d'); print('partidos',len(U),U.groupby('y')[['fin','La','Lc']].count().to_dict('index'))
T=pd.read_pickle('/home/user/ag_datos/trara/uni_x.pkl'); T['k']=T.id.str.lstrip('up'); T=T.drop_duplicates('k').set_index('k'); S=pd.read_pickle('/home/user/ag_datos/ola3_uni_mercados/t.pkl'); S['k']=S.id.str.lstrip('up'); S=S.drop_duplicates('k').set_index('k')
for c in('ap','cl','pts','x','qu_','per','nor','Tf','lat','lon'): U['s_'+c]=U.id.map(T[c])
U['dv']=U.id.map(S.dv); U['hid']=U.id.map(T.hid); k=U.s_ap.notna(); print('con apertura suya',int(k.sum()),'| mi apertura igual',round(U.La[k].eq(U.s_ap[k]).mean(),4))
U.to_pickle('uni.pkl')
