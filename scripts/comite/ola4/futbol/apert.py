import gzip,json,glob,sys;sys.path.insert(0,'/home/user/ag_datos/ola4/futbol')
from comun import *
import collections
def num(x):
    try:x=float(str(x).replace('EVEN','100').replace('even','100').replace('+',''));return x if np.isfinite(x) else np.nan
    except Exception:return np.nan
def dec(a):
    a=num(a);return np.nan if not a==a or abs(a)<100 else 1+(a/100 if a>0 else 100/-a)
def lin(f):
    try:
        for l in gzip.open(f,'rt'):yield l
    except EOFError:print('cortado',f)
R=[];C=collections.Counter()
for f in sorted(glob.glob('/home/user/ag_datos/mapa/ligas/*.gz')+glob.glob('/home/user/ag_datos/mapa/verano/*.gz')):
    ve='verano/' in f
    for l in lin(f):
        try:r=json.loads(l)
        except ValueError:continue
        if not ve and r.get('s')!='soccer':continue
        h,a=r['eq'].get('home'),r['eq'].get('away')
        if not h or not a:continue
        od=r.get('od') or []
        if ve and C['ve']<1:C['ve']+=1;print(json.dumps(od)[:900])
        for x in od:
            if not x.get('c'):continue
            C[x['c']]+=1
            if 'live' in x['c'].lower():continue
            if ve:
                o=x.get('open') or {};R.append((r['l'],str(r['id']),x['c'],num(x.get('to')),dec(x.get('qo')),dec(x.get('qu')),num(x.get('sp')),dec(x.get('qh')),dec(x.get('qa')),num(o.get('to')),dec(o.get('qo')),dec(o.get('qu')),num(o.get('sp')),dec(o.get('qh')),dec(o.get('qa')),dec(x.get('mh')),dec(x.get('md')),dec(x.get('ma')),dec(o.get('mh')),dec(o.get('ma')),json.dumps(o) if C['o']<3 else None))
            else:
                o=x.get('ap') or {};oh=x['h'].get('ap') or {};oa=x['a'].get('ap') or {};R.append((r['l'],str(r['id']),x['c'],num(x['to']),dec(x['qo']),dec(x['qu']),num(x['sp']),dec(x['h'].get('so')),dec(x['a'].get('so')),num(o.get('total')),dec(o.get('over')),dec(o.get('under')),num(oh.get('pointSpread')),dec(oh.get('spread')),dec(oa.get('spread')),dec(x['h'].get('ml')),dec(x.get('em')),dec(x['a'].get('ml')),dec(oh.get('moneyLine')),dec(oa.get('moneyLine')),None))
A=pd.DataFrame(R,columns='liga id casa to qo qu sp qh qa to0 qo0 qu0 sp0 qh0 qa0 mh mx ma mh0 ma0 dbg'.split()).drop(columns='dbg');print(C.most_common(25))
b=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl');b=b[b.dep=='soccer'][['liga','id','d','h','a','ph','pa']];b['id']=b.id.astype(str)
A=A.merge(b,on=['liga','id']).drop_duplicates(['liga','id','casa']);A['f']=pd.to_datetime(A.d);A.to_pickle(O+'ap.pkl')
print(len(A));A['y']=A.f.dt.to_period('Q');print(A.groupby(['casa','y'])[['to','qo','to0','qo0','sp0','qh0','mh','mh0']].count().loc[lambda x:x['to']>200].to_string())
