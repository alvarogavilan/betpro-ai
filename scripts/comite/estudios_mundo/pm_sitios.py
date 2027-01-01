"""Sitios (redondeo 0,25°) y partidos para la contaminación prevista. Escribe J.pkl (partidos) y S.npy (sitios)."""
import json,unicodedata,numpy as np,pandas as pd
D='/home/user/ag_datos/'; O=D+'ola3_estudios_mundo/'
n=lambda s:unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower().strip()
T=pd.read_pickle(D+'futbol-tiempo/T.pkl'); T=T[(T.fecha>='2020-10-01')&(T.tipo=='europa')&T.lat.notna()&(T.techo!=True)]
P={'min':'B365C<2.5'}
g=lambda r,*c:None
A=pd.DataFrame(dict(dep='fut_eur',liga=T['div'],t=pd.to_datetime(T.ini,utc=True),lat=T.lat,lon=T.lon,pts=T.gl+T.gv,to=2.5,qu=T['B365C<2.5'].fillna(T['B365<2.5']),qo=T['B365C>2.5'].fillna(T['B365>2.5'])))
b=pd.read_pickle(D+'mapa/base.pkl'); b=b[(b.d>='2020-10-01')&b.to.notna()&b.qu.notna()&b.ph.notna()]
E22='eng.1 eng.2 eng.3 eng.4 eng.5 sco.1 sco.2 ger.1 ger.2 ita.1 ita.2 esp.1 esp.2 fra.1 fra.2 ned.1 bel.1 por.1 tur.1 gre.1'.split()
s=b[(b.dep=='soccer')&~b.liga.isin(E22)].copy()
gc=json.load(open('/tmp/claude-0/s/121186258727/scratchpad/gnc/geonamescache/data/cities5000.json'))
PA=dict(arg='AR',aus='AU',aut='AT',bol='BO',bra='BR',chi='CL',chn='CN',col='CO',crc='CR',den='DK',ecu='EC',gua='GT',hon='HN',ind='IN',irl='IE',jpn='JP',ksa='SA',mex='MX',nor='NO',par='PY',per='PE',rsa='ZA',rus='RU',slv='SV',sui='CH',swe='SE',uru='UY',usa='US',ven='VE',eng='GB',sco='GB',ger='DE',ita='IT',esp='ES',fra='FR',ned='NL')
K={}
for c in (gc.values() if isinstance(gc,dict) else gc):
    for nm in {n(c['name']),*[n(x) for x in c.get('alternatenames',[]) if x and x.isascii()]}:
        k=(c['countrycode'],nm)
        if k not in K or K[k][2]<c['population']: K[k]=(c['latitude'],c['longitude'],c['population'])
def sit(l,c):
    p=PA.get(l.split('.')[0]); 
    if p is None or c in('','none','nan'): return None
    return K.get((p,n(c).split(',')[0].strip()))
u=s[['liga','ciu']].drop_duplicates(); u['x']=[sit(a,str(c)) for a,c in u.values]; s=s.merge(u,on=['liga','ciu'],how='left'); s=s[~s.neu.astype(bool)]
print('otras ligas: partidos',len(s),'con sitio',s.x.notna().mean().round(3)); s=s[s.x.notna()]
B=pd.DataFrame(dict(dep='fut_otras',liga=s.liga,t=s.t,lat=[x[0] for x in s.x],lon=[x[1] for x in s.x],pts=s.ph+s.pa,to=s.to,qu=s.qu,qo=s.qo))
c=pd.read_pickle(D+'cfb/base.pkl')[['gid','lat','lon','cub']]; c['id']=c.gid.astype(str)
f=b[(b.liga=='college-football')].copy(); f['id']=f.id.astype(str); print('ids',f.id.iloc[-1],c.id.iloc[-1]); f=f.merge(c,on='id'); f=f[f.lat.notna()&(f.cub!=True)]
C=pd.DataFrame(dict(dep='ncaaf',liga='ncaaf',t=f.t,lat=f.lat,lon=f.lon,pts=f.ph+f.pa,to=f.to,qu=f.qu,qo=f.qo))
v=pd.read_csv(D+'gefs/nfl.csv'); v['h']=v.id.str.split('_').str[-1]; v=v.groupby('h')[['lat','lon']].agg(lambda x:x.mode().iloc[0]).reset_index()
gm=pd.read_csv(D+'gefs/games.csv',usecols=['game_id','roof','location'])
f=b[b.liga=='nfl'].merge(v,on='h').merge(gm,left_on='id',right_on='game_id',how='left'); f=f[(f.roof=='outdoors')&(f.location=='Home')]
C2=pd.DataFrame(dict(dep='nfl',liga='nfl',t=f.t,lat=f.lat,lon=f.lon,pts=f.ph+f.pa,to=f.to,qu=f.qu,qo=f.qo))
u=pd.read_pickle(D+'trara/uni_x.pkl'); u=u[~u.neu.astype(bool)&u.lat.notna()]
U=pd.DataFrame(dict(dep='beis_uni',liga='uni',t=u.t,lat=u.lat,lon=u.lon,pts=u.pts,to=u.to,qu=u.cu,qo=u.co))
J=pd.concat([A,B,C,C2,U],ignore_index=True); J['t']=pd.to_datetime(J.t,utc=True)
J['iy']=((90-J.lat)*4).round().astype(int); J['ix']=((J.lon%360)*4).round().astype(int)%1440
S=J[['iy','ix']].drop_duplicates().reset_index(drop=True); S['s']=S.index; J=J.merge(S,on=['iy','ix'])
J.to_pickle(O+'J.pkl'); S.to_pickle(O+'S.pkl'); print(J.groupby('dep').agg(n=('t','size'),a=('t','min'),z=('t','max'),qu=('qu','count')).to_string(),len(S))
