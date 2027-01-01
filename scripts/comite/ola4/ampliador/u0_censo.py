"""Censo (sin ganancias): partidos universitarios de béisbol con línea que los métodos de viento NO cubren, y por qué."""
import json,gzip,re,unicodedata,pandas as pd,numpy as np
D='/home/user/ag_datos/'; V=json.load(open('/home/user/betpro-ai/radar-betfair/src/beisbol-uni-viento.json'))
U=pd.read_pickle(D+'trara/uni_x.pkl'); print(U.shape,list(U.columns)); S={}
for y in range(2023,2027):
    for l in gzip.open(f'{D}beis/beisuni__{y}.jsonl.gz','rt'):
        g=json.loads(l); S['u'+str(g['id']) if str(U.id.iloc[0]).startswith('u') else str(g['id'])]=(g.get('sede') or {}, g.get('geo'), g.get('not_'))
nz=lambda s:re.sub('[^a-z0-9]','',unicodedata.normalize('NFD',str(s or '')).lower())
U['sn']=[ (S.get(i,({},))[0] or {}).get('fullName') for i in U.id]; U['sc']=[json.dumps((S.get(i,({},))[0] or {}).get('address')) for i in U.id]
U['hid']=U.hid.astype(str); km=lambda a,b,c,d:(((a-c)*110.5)**2+((b-d)*88)**2)**.5
def cl(r):
    c=V.get(r.hid)
    if c is None: q='local sin campo orientado'
    elif r.neu: q='neutral'
    elif r.sn and not (nz(r.sn) in nz(c[0]) or nz(c[0]) in nz(r.sn)): q='otro nombre, '+('cerca' if km(r.lat,r.lon,c[1],c[2])<25 else 'lejos')
    elif not r.sn: q='sin sede'
    else: q='cubierto'
    return q
U['q']=[cl(r) for r in U.itertuples()]
print(pd.crosstab(U.q,U.y)); x=U[U.q=='otro nombre, cerca']; print(x.groupby(['hn','sn','y']).size().sort_values(ascending=False).head(60).to_string())
x=U[U.q=='otro nombre, lejos']; print(x.groupby(['sn','sc','y']).size().sort_values(ascending=False).head(70).to_string())
x=U[U.q=='local sin campo orientado']; print(x.groupby(['hid','hn']).size().sort_values(ascending=False).head(50).to_string())
U.to_pickle(D+'ola4/ampliador/censo_uni.pkl')
