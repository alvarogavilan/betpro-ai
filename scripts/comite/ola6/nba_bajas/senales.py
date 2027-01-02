import numpy as np,pandas as pd
from entrenadores import C
b=pd.read_parquet('datos/base.parquet'); G=pd.read_pickle('datos/G.pkl'); m=pd.read_pickle('datos/V.pkl'); J=pd.read_pickle('datos/J.pkl')
pos=J.groupby('j').athlete_position_abbreviation.agg(lambda s:s.mode().iloc[0] if len(s.mode()) else ''); m['pos']=m.j.map(pos)
m['fuera']=~m.ju&(m.gp>=8)&(m.falt<=29)
m['est']=m.fuera&(m.am>=28)&(m.v>=1.5); m['tit']=m.fuera&(m.stt>=.6)&(m.am>=20)
# último equipo anterior (de otras temporadas o esta): historial de equipos por jugador
jug=m[m.ju][['gi','j','e','r_' if 0 else 'temp']].sort_values('gi'); jug['ant']=jug.groupby('j').e.shift(1); jug['camb']=(jug.ant.notna())&(jug.ant!=jug.e); jug['exq']=jug.ant.where(jug.camb); jug['exq']=jug.groupby('j').exq.ffill(); jug['st']=jug.groupby('j').camb.cumsum(); jug['gp2']=jug.groupby(['j','st']).cumcount()
rv=G.r.values; jug['r']=rv[jug.gi.values]; jug['es_ex']=jug.exq==jug.r; jug['nex']=jug.groupby(['j','st']).es_ex.cumsum()
m=m.merge(jug[['gi','j','gp2','camb','st','es_ex','nex']],on=['gi','j'],how='left')
m['deb']=m.ju&(m.gp<5)&(m.ys>m.gp)&(m.ag>=24)&(m.st>0); m['ex']=m.ju&(m.ag>=28)&(m.es_ex==True)&(m.nex==1)
m['vta']=m.ju&(m.gp>=8)&(m.am>=28)&(m.v>=1.5)&(m.falt>=5)
g=lambda c:np.bincount(m.gi,c.astype(float),len(G))
G['E1']=g(m.est&(m.falt==0)); G['E23']=g(m.est&m.falt.between(1,2)); G['E4']=g(m.est&(m.falt>=3)); G['T2']=g(m.tit)>=2
G['DEF']=g(m.fuera&(m.am>=24)&(m.vd_m<=-1.5)); G['BASE']=g(m.fuera&(m.stt>=.6)&(m.am>=24)&(m.pos=='PG')); G['VTA']=g(m.vta)
G['per']=(G.om_emn-G.dm_emn)-(G.om_em-G.dm_em); G['pert']=(G.ot_emn+G.dt_emn)-(G.ot_em+G.dt_em)
G['SUP']=(g(m.fuera&(m.stt>=.6)&(m.am>=26))>0)&(G.per<.5); G['nd']=g(m.ju&(m.av>=12)); G['CORTO']=G.nd<=7
G['TRA']=g(m.deb); G['EX']=g(m.ex); G['nbaja']=g(m.fuera&(m.am>=12))
G['dia']=G.t.dt.tz_convert('America/New_York').dt.tz_localize(None).dt.normalize(); G['prev']=G.groupby('e').dia.shift(1); G['b2b']=(G.dia-G.prev).dt.days==1
G['B2B']=(G.E1>0)&G.b2b; fr=G[G.season_type==2].groupby('temp').dia.max(); G['FIN']=(G.season_type==2)&((G.temp.map(fr)-G.dia).dt.days<14)&(G.per>=3)
ab=pd.concat([b[['hid','habr']].set_axis(['e','a'],axis=1),b[['aid','aabr']].set_axis(['e','a'],axis=1)]).drop_duplicates(); AB={a:int(e) for e,a in ab.values}; AB.setdefault('NJ',AB['BKN'])
G['n_eq']=G.groupby(['e','temp']).cumcount(); G['ENT']=False
for a,f in C:
    k=np.flatnonzero((G.e==AB[a])&(G.dia>=f)&(G.dia<=pd.Timestamp(f)+pd.Timedelta(days=45)))[:10]; G.loc[G.index[k],'ENT']=True
S=['E1','E23','E4','T2','DEF','BASE','VTA','SUP','CORTO','TRA','EX','B2B','FIN','ENT','per','pert','nd','nbaja','e','b2b']
h=G[G.casa==1].set_index('id'); a=G[G.casa==0].set_index('id'); X=h[['temp','season_type','dia','mpred','tpred']].join(h[S].add_prefix('h_')).join(a[S].add_prefix('a_'))
b=b.set_index('id'); X=X.join(b[['ph','pa','nper','sp_o','sp_c','to_o','to_c','q_o','q_u','fuente','neutral']],how='inner')
# ganador: SBR y ESPN
s=pd.read_parquet('datos/sbr_nba.parquet'); s['k']=s.fecha.dt.strftime('%Y%m%d')+'_'+s.pl.astype(int).astype(str)+'_'+s.pv.astype(int).astype(str); s=s.drop_duplicates('k',keep=False).set_index('k')
k=X.dia.dt.strftime('%Y%m%d')+'_'+X.ph.astype(int).astype(str)+'_'+X.pa.astype(int).astype(str); dec=lambda x:np.where(x>0,1+x/100,1-100/x)
for c,o in(('ml_l','ml_h'),('ml_v','ml_a')): z=s[c].reindex(k.values).values.astype(float); z[np.abs(z)<100]=np.nan; X[o]=dec(z)
import gzip,json,glob
L={}
for f in sorted(glob.glob('/home/user/ag_datos/mapa/us/nbaest__espn_nba_*.jsonl.gz')):
    for ln in gzip.open(f,'rt'):
        r=json.loads(ln); q=r['eq']; 
        try: p1=[float(v) for v in q['home']['lin'][:2]]; p2=[float(v) for v in q['away']['lin'][:2]]
        except Exception: p1=p2=[np.nan]*2
        ml=(np.nan,np.nan)
        for it in r.get('core') or []:
            if 'live' in it['provider']['name'].lower(): continue
            try: ml=(float(it['homeTeamOdds']['moneyLine']),float(it['awayTeamOdds']['moneyLine'])); break
            except Exception: pass
        L[r['id']]=(sum(p1),sum(p2))+ml
E=pd.DataFrame.from_dict(L,orient='index',columns=['h1','a1','x','y']); X=X.join(E); 
for o,c in(('ml_h','x'),('ml_a','y')): z=X[c].values; z=np.where(np.abs(z)>=100,z,np.nan); X[o]=X[o].fillna(pd.Series(dec(z),index=X.index))
bad=(1/X.ml_h+1/X.ml_a); X.loc[~bad.between(1.,1.12),['ml_h','ml_a']]=np.nan
X['epo']=np.where(X.temp<=2014,1,np.where(X.temp<=2019,2,3)); X=X[X.temp>=2007].sort_values('dia'); X.to_pickle('datos/X.pkl')
print(len(X),X.groupby('epo')[['sp_c','to_c','ml_h','mpred']].count()); 
for c in S[:14]: print(c,X.groupby('epo')[['h_'+c,'a_'+c]].agg(lambda v:(v>0).sum()).sum(axis=1).to_dict())
