import pickle,re,math,numpy as np,pandas as pd,datetime as dt
from zoneinfo import ZoneInfo
cat,sK,sP,ti,res,fot=pickle.load(open('/tmp/claude-0/s/121186258727/scratchpad/dm/libro.pkl','rb'))
M={m:i+1 for i,m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}
R=[]
for i,x in cat.items():
    if x['f']!='kalshi' or i not in res or i not in fot or re.search('SAUDI|COPADEL',x['serie']): continue
    m=re.search(r'-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)',x['ev'])   # hora de Nueva York en el ticker; «inicio» del registro es el FINAL previsto
    if not m or m[2] not in M: continue
    ini=dt.datetime(2000+int(m[1]),M[m[2]],int(m[3]),int(m[4]),int(m[5]),tzinfo=ZoneInfo('America/New_York')).timestamp()
    f=[z for z in fot[i] if z[0]<=ini-60]; w={'yes':1,'no':0}.get(res[i])
    if not f or w is None or x['inicio']<ini: continue
    b,a=f[-1][1],f[-1][2]
    if not a or not b or a-b>.10: continue
    for l,p,v in(('sí',a,w),('no',1-b,1-w)):
        if .01<=p<=.99: R.append(dict(g=x['serie'],ev=x['ev'],l=l,p=p,ret=v/(p+.07*p*(1-p))-1,ini=ini,d=(x['inicio']-ini)/3600))
d=pd.DataFrame(R).sort_values('ini'); print(len(d),d.groupby('g').d.median().to_dict())
def s(x):
    k=x.ev.nunique(); q=x.groupby('ev').ret.agg(['sum','size'])
    if k<3: return (k,np.nan,np.nan)
    m=q['sum'].sum()/q['size'].sum(); r=q['sum']-m*q['size']; se=math.sqrt((r**2).sum())/q['size'].sum(); return (k,round(m,3),round(m/se,2) if se else np.nan)
o=[]
d['gg']=np.where(d.g.isin(['KXT20MATCH','KXODIMATCH','KXWODIMATCH','KXWT20MATCH','KXTESTMATCH','KXWTESTMATCH','KXBBLGAME']),'CRÍQUET ganador',d.g)
e=d.drop_duplicates(['gg','ev']); fe={}
for g,x in e.groupby('gg'):
    for j,z in enumerate(x.ev): fe[z]='T' if j<len(x)/2 else 'E' if j<len(x)*.75 else 'C'
d['f']=d.ev.map(fe)
for g in list(d.gg.unique())+['KXT20MATCH','KXODIMATCH']:
    x=d[(d.gg==g)|(d.g==g)]
    for a,b in((0,1),(0,.2),(.2,.4),(.4,.6),(.6,.8),(.8,1)):
        y=x[(x.p>=a)&(x.p<b)]
        if y.ev.nunique()>=20: o.append([g,f'{a}-{b}']+[z for q in 'TEC' for z in s(y[y.f==q])]+list(s(y)))
print(pd.DataFrame(o,columns=['serie','precio','nT','roiT','zT','nE','roiE','zE','nC','roiC','zC','n','roi','z']).to_string())
print(d.groupby('g').ev.nunique().to_dict())
import collections
RX=re.compile(r'cric|t20|odi|test|rugby|urc|nrl|afl|volley|handb|lacros|nll|pll|softb|pickle|badmin|squash|padel|curl|chess|sumo|bowl|netb|gael|hurl|futsal|floorb|bandy|polo|ufl|cfl|poker|surf|swim|athlet|marath|cycl|ski|biath|sail|wrestl|lpbc|liga|kbo|npb|darts|snooker|450|motocross|cornhole|table|wtt|setka',re.I)
print(len(sK),len(sP)); print([(s,len(v),ti.get('K'+s)) for s,v in sorted(sK.items(),key=lambda x:-len(x[1])) if RX.search(s+' '+str(ti.get('K'+s))) and not re.search('LALIGA|NBA|NCAA|SPREAD|TOTAL|BTTS|LIGAPORT|1H$|LIGAMX',s)])
print([(s,len(v)) for s,v in sorted(sP.items(),key=lambda x:-len(x[1])) if re.search(r'^cric|t20|bash|^hb|^vb|rugby|^ru\w+-games|nrl|afl|mlp|ppa|pll|nll|chess|curl|darts|snooker|padel|badmin|wtt|setka|bandy|floorb|futsal|polo',s)])
