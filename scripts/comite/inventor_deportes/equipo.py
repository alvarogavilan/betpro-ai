"""Pruebas de partido (total, ganador, hándicap) con la línea previa y cuota de mapa/base.pkl. Fases 50/25/25 por fecha en cada liga. CIEGO solo con 'ciego' y si z>1 en las dos primeras."""
import pandas as pd,numpy as np,sys,warnings; warnings.filterwarnings('ignore')
from zoneinfo import ZoneInfo
B=pd.read_pickle('/home/user/ag_datos/mapa/base.pkl')
B=B[B.liga.isin(['mlb','nhl','nba','nfl','ncaab','ncaaw','wnba','college-football'])&B.ph.notna()].sort_values('t').reset_index(drop=True)
B['ph']=B.ph.astype(float); B['pa']=B.pa.astype(float); B['neu']=B.neu.fillna(False).astype(bool)
E,C,M,P='America/New_York','America/Chicago','America/Denver','America/Los_Angeles'
TZC={'Phoenix':'America/Phoenix','Glendale':'America/Phoenix','Tempe':'America/Phoenix','Denver':M,'Salt Lake City':M,'Calgary':M,'Edmonton':M,'Mexico City':'America/Mexico_City','Tokyo':'Asia/Tokyo','Seoul':'Asia/Seoul','London':'Europe/London','Paris':'Europe/Paris','Stockholm':'Europe/Stockholm','Prague':'Europe/Prague','Helsinki':'Europe/Helsinki','Tampere':'Europe/Helsinki'}
for c in 'Los Angeles|Anaheim|San Diego|San Francisco|Oakland|Sacramento|Seattle|San Jose|Vancouver|Las Vegas|Portland|Stateline|Inglewood|Santa Clara'.split('|'): TZC[c]=P
for c in 'St. Louis|Minneapolis|Arlington|Chicago|Milwaukee|Houston|Kansas City|Saint Paul|Dallas|Nashville|Winnipeg|San Antonio|Memphis|New Orleans|Oklahoma City|Omaha|Dyersville|Birmingham'.split('|'): TZC[c]=C
TZE={**{s:P for s in('CA','WA','OR','NV')},'AZ':'America/Phoenix',**{s:M for s in('CO','UT','NM','WY','MT','ID')},**{s:C for s in('TX','OK','KS','NE','SD','ND','MN','IA','MO','AR','LA','MS','AL','TN','WI','IL')},'HI':'Pacific/Honolulu','AK':'America/Anchorage'}
S={}
for f in('ncaab','ncaaw'):
    d=pd.read_pickle(f'/home/user/datos_bh/{f}.pkl')[['sede','est','h','a','neu']]; S.update({str(k):v for k,v in d.dropna(subset=['est','sede']).drop_duplicates('sede').set_index('sede').est.items()})
    e=d[(~d.neu.astype(bool))&d.est.notna()].groupby('h').est.agg(lambda x:x.mode()[0]); S.update({(f,str(k)):v for k,v in e.items()})
NFLT={**{k:P for k in('SF','LA','LAR','LAC','SEA','LV','OAK','SD')},'ARI':'America/Phoenix','DEN':M,**{k:C for k in('DAL','HOU','KC','CHI','GB','MIN','NO','TEN','STL')}}
def tz(r):
    if r.liga in('ncaab','ncaaw'):
        e=S.get(str(r.ven)); return TZE.get(e,E) if e else None
    if r.liga=='nfl': return None if r.neu else NFLT.get(r.hn,E)
    if r.liga=='college-football': return None
    return TZC.get(r.ciu,E) if isinstance(r.ciu,str) else None
B['tz']=[tz(r) for r in B[['liga','ven','neu','hn','ciu']].itertuples()]
def loc(t,z): return pd.Series(pd.NaT,index=t.index) if z is None else t.dt.tz_convert(ZoneInfo(z)).dt.tz_localize(None)
B['tl']=pd.NaT; B['tl']=B.tl.astype('datetime64[us]')
for z_,ix in B[B.tz.notna()].groupby('tz').groups.items(): B.loc[ix,'tl']=B.loc[ix,'t'].dt.tz_convert(ZoneInfo(z_)).dt.tz_localize(None)
B['hl']=B.tl.dt.hour+B.tl.dt.minute/60; B['fl']=B.tl.dt.normalize().fillna((B.t-pd.Timedelta(hours=6)).dt.tz_localize(None).dt.normalize()); B['dow']=B.fl.dt.dayofweek
# zona de casa del visitante
hz=B[(~B.neu)&B.tz.notna()].groupby(['liga','h']).tz.agg(lambda x:x.mode()[0]).to_dict(); B['tza']=[hz.get(x) for x in zip(B.liga,B.a)]; B['tzh']=[hz.get(x) for x in zip(B.liga,B.h)]
B['hla']=np.nan
for z_,ix in B[B.tza.notna()].groupby('tza').groups.items():
    x=B.loc[ix,'t'].dt.tz_convert(ZoneInfo(z_)); B.loc[ix,'hla']=x.dt.hour+x.dt.minute/60
B['temp']=np.where(B.liga.isin(['mlb','wnba']),B.fl.dt.year,np.where(B.fl.dt.month>=8,B.fl.dt.year,B.fl.dt.year-1)); B.loc[(B.liga.isin(['nba','nhl']))&(B.fl>='2020-07-25')&(B.fl<='2020-10-15'),'temp']=2019
B['fase']=B.groupby('liga').t.rank(pct=True).map(lambda x:'E' if x<=.5 else 'L' if x<=.75 else 'C')
# registro acumulado (temporada regular) y anterior
B['reg']=B.tipo.fillna(2).eq(2); long=pd.concat([B[['liga','temp','t','fl','reg','h','a','ph','pa','ven','per']].rename(columns={'h':'eq','a':'riv','ph':'pf','pa':'pc'}).assign(casa=1,i=B.index),B[['liga','temp','t','fl','reg','h','a','ph','pa','ven','per']].rename(columns={'a':'eq','h':'riv','pa':'pf','ph':'pc'}).assign(casa=0,i=B.index)]).sort_values(['liga','eq','t'],kind='stable')
long['g']=(long.pf>long.pc)*1.; G=long.groupby(['liga','temp','eq']); long['nj']=G.cumcount(); long['gan']=G.g.cumsum()-long.g; long['pct']=long.gan/long.nj.where(long.nj>0)
for c in('riv','casa','fl','per','i'): long['p_'+c]=G[c].shift(1)
for s,k in(('h',1),('a',0)):
    q=long[long.casa==k].set_index('i')
    for c in('nj','pct','gan','p_riv','p_casa','p_fl','p_per','p_i'): B[f'{s}_{c}']=q[c].reindex(B.index)
def roi(q,lado):
    if lado in('mas','menos'):
        q=q[q.to.notna()&q.qo.notna()]; T=q.ph+q.pa; c=q.qo if lado=='mas' else q.qu; r=np.where(T==q.to,0,np.where((T>q.to)==(lado=='mas'),c-1,-1))
    elif lado in('h_ml','a_ml'):
        c=q.mh if lado[0]=='h' else q.ma; q=q[c.notna()]; c=c[c.notna()]; g=(q.ph>q.pa) if lado[0]=='h' else (q.pa>q.ph); r=np.where(q.ph==q.pa,0,np.where(g,c-1,-1))
    else:
        q=q[q.sp.notna()&q.qh.notna()]; m=q.ph-q.pa+q.sp; c=q.qh if lado[0]=='h' else q.qa; r=np.where(m==0,0,np.where((m>0)==(lado[0]=='h'),c-1,-1))
    r=pd.Series(r,index=q.index,dtype=float); return r,q.fl
def res(r,d):
    n=len(r); 
    if n<2: return n,np.nan,np.nan
    s=(r-r.mean()).groupby(d.values).sum(); v=np.sqrt((s**2).sum())/n; return n,r.mean(),r.mean()/v if v>0 else np.nan
OUT=[]
def prueba(nom,partes,todo=False):
    """partes: lista de (mascara, lado). Se juntan."""
    rs=[];ds=[]
    for m,l in partes:
        r,d=roi(B[m.fillna(False)],l); rs.append(r); ds.append(d)
    r=pd.concat(rs); d=pd.concat(ds); f=B.fase.reindex(r.index)
    x={k:res(r[f==k],d[f==k]) for k in 'ELC'}; pasa=x['E'][2]>1 and x['L'][2]>1; pocos=len(r)<100
    t=f'{nom:58s} E n{x["E"][0]} {x["E"][1]*100:+.1f}% z{x["E"][2]:+.1f} | L n{x["L"][0]} {x["L"][1]*100:+.1f}% z{x["L"][2]:+.1f}'
    if pocos: a=res(r,d); t+=f' | POCOS, todo n{a[0]} {a[1]*100:+.1f}% z{a[2]:+.1f}'
    elif pasa:
        if 'ciego' in sys.argv: t+=f' | CIEGO n{x["C"][0]} {x["C"][1]*100:+.1f}% z{x["C"][2]:+.1f}'
        else: t+=' | PASA A CIEGO'
    OUT.append((nom,pasa,pocos)); print(t,flush=True); return r,d
