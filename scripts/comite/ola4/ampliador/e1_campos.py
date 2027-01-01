"""E1: campos conocidos por nombre para partidos en sede ajena. Sin ganancias. Salida e1.pkl"""
import json,re,sys,unicodedata,numpy as np,pandas as pd
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/viento_uni'); from orien import eje
S='/home/user/betpro-ai/radar-betfair/src/'; A='/home/user/ag_datos/'; nz=lambda s:re.sub('[^a-z0-9]','',unicodedata.normalize('NFD',str(s or '')).encode('ascii','ignore').decode().lower())
km=lambda a,b,c,d:np.hypot((a-c)*110.5,(b-d)*111.3*np.cos(np.radians(a)))
V=json.load(open(S+'beisbol-uni-viento.json')); PR=json.load(open(S+'beisbol-primavera.json'))['campos']; U=pd.read_pickle('censo_uni.pkl'); O=json.load(open(A+'vuni/osm.json'))
F=[('uni',v[0],v[1],v[2],v[3],k) for k,v in V.items()]+[('prim',v[0],v[1],v[2],v[3],k) for k,v in PR.items()]
TECHO={'globelifefield','daikinpark','minutemaidpark','usbankstadium','loandepotpark','chasefield','americanfamilyfield'}
X=U[(U.q!='cubierto')&U.sn.notna()].copy(); res={}
def busca(sn,la,lo):
    a=nz(sn)
    if a in TECHO: return ('techo',)*3+(np.nan,)*1
    c=[f for f in F if nz(f[1]) and (a==nz(f[1]) or (min(len(a),len(nz(f[1])))>8 and (a in nz(f[1]) or nz(f[1]) in a))) and km(la,lo,f[2],f[3])<40]
    if c: f=min(c,key=lambda f:km(la,lo,f[2],f[3])); return (f[0],f[1],f[5],f[4])
    for e in O['estadios']:
        if e['p'][0] is None or km(la,lo,*e['p'])>40: continue
        if any(nz(n)==a or (min(len(a),len(nz(n)))>8 and (a in nz(n) or nz(n) in a)) for n in e['n']):
            g=[(w,eje(w['g'])) for w in O['campos'] if len(w['g'])>3 and km(e['p'][0],e['p'][1],*np.mean(w['g'],axis=0))<.4]; g=[(w,q) for w,q in g if q]
            ok=[(w,q) for w,q in g if q[1]>=.92 and q[2]>=.03]
            if len(ok)==1: return ('osm',e['n'][0],str(ok[0][0]['id']),float(ok[0][1][0]))
            if g: return ('osm-dudoso',e['n'][0],str([(q[0],q[1],q[2]) for _,q in g]),np.nan)
    return ('no','','',np.nan)
for (sn,la,lo),g in X.groupby(['sn','lat','lon']): res[sn,la,lo]=busca(sn,la,lo)
r=[res[k] for k in zip(X.sn,X.lat,X.lon)]; X['o_tipo'],X['o_nom'],X['o_id'],X['az']=zip(*r)
print(X.groupby(['o_tipo','y']).size().unstack(fill_value=0)); print(X[X.o_tipo.isin(['osm','osm-dudoso'])].groupby(['sn','o_tipo','o_id','az'],dropna=False).size().to_string()); print(X[X.o_tipo=='no'].groupby('sn').size().sort_values(ascending=False).head(25).to_string())
X.to_pickle('e1.pkl')
