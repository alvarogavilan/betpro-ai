"""Junta football-data (Europa y países extra) con árbitro/estadio/entrenador de transfermarkt. Uso: python3 -I datos.py <dir trabajo>"""
import sys,os,io,urllib.request,unicodedata,re,json,difflib
import numpy as np,pandas as pd
W=sys.argv[1]; B='/home/user/betpro-ai/biblioteca_datos/futbol/'; F=os.path.join(W,'fresco'); os.makedirs(F,exist_ok=True)
def baja(u,f):
    p=os.path.join(F,f)
    if not os.path.exists(p):
        with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'research-script/1.0'}),timeout=60) as r: open(p,'wb').write(r.read())
    return pd.read_csv(p,encoding='utf-8-sig',on_bad_lines='skip',encoding_errors='replace')
E=pd.read_parquet(B+'fd_europa_2005_2027.parquet'); E['Date']=pd.to_datetime(E.Date)
N=[]
for dv in sorted(E.Div.unique()):
    for s,t in(('2526','2025-2026'),('2627','2026-2027')):
        try: d=baja(f'https://www.football-data.co.uk/mmz4281/{s}/{dv}.csv',f'{dv}_{s}.csv')
        except Exception as e: print(dv,s,e); continue
        d=d[d.HomeTeam.notna()].copy(); d['Season']=t; d['Date']=pd.to_datetime(d.Date,dayfirst=True,format='mixed'); N.append(d)
N=pd.concat(N,ignore_index=True); E=pd.concat([E[~E.Season.isin(['2025-2026','2026-2027'])],N],ignore_index=True)
X=[]
for c in 'ARG AUT BRA CHN DNK FIN IRL JPN MEX NOR POL ROU RUS SWE SWZ USA'.split():
    d=baja(f'https://www.football-data.co.uk/new/{c}.csv',f'{c}.csv'); d=d[[k for k in d.columns if not k.startswith('Unnamed')]]; d=d[d.Home.notna()].copy(); d['Date']=pd.to_datetime(d.Date,dayfirst=True,format='mixed'); d['Div']='X_'+c; X.append(d)
X=pd.concat(X,ignore_index=True).rename(columns={'Home':'HomeTeam','Away':'AwayTeam','HG':'FTHG','AG':'FTAG'}); X['Season']=X.Season.astype(str)
D=pd.concat([E,X],ignore_index=True); D=D[D.FTHG.notna()&D.FTAG.notna()].copy()
for c in('HomeTeam','AwayTeam'): D[c]=D[c].astype(str).str.strip()
D=D.drop_duplicates(['Div','Date','HomeTeam','AwayTeam']).sort_values(['Date','Div','HomeTeam']).reset_index(drop=True)
n=lambda k:pd.to_numeric(D[k],errors='coerce').astype(float).where(lambda x:x>1) if k in D else pd.Series(np.nan,D.index)
def prim(*tr):
    o=pd.DataFrame(np.nan,D.index,range(len(tr[0])))
    for t in tr:
        q=pd.concat([n(k) for k in t],axis=1); q.columns=o.columns; ok=q.notna().all(axis=1)&o.isna().any(axis=1); o[ok]=q[ok]
    return o
def potencia(q):  # p_i=(1/q_i)^k con suma 1
    q=1/q.values; lo=np.full(len(q),.3); hi=np.full(len(q),3.)
    for _ in range(45):
        k=(lo+hi)/2; s=(q**k[:,None]).sum(1); lo=np.where(s>1,k,lo); hi=np.where(s>1,hi,k)
    return np.where(np.isnan(q).any(1)[:,None],np.nan,q**((lo+hi)/2)[:,None])
G=pd.DataFrame({'div':D.Div,'temp':D.Season,'fecha':D.Date,'hora':D.Time,'h':D.HomeTeam,'a':D.AwayTeam,'gh':D.FTHG.astype(int),'ga':D.FTAG.astype(int),'ref':D.Referee})
p=potencia(prim(('PSCH','PSCD','PSCA'),('AvgCH','AvgCD','AvgCA'),('BbAvH','BbAvD','BbAvA'),('AvgH','AvgD','AvgA'),('B365H','B365D','B365A'))); G['pH'],G['pD'],G['pA']=p.T
p=potencia(prim(('PC>2.5','PC<2.5'),('AvgC>2.5','AvgC<2.5'),('BbAv>2.5','BbAv<2.5'),('Avg>2.5','Avg<2.5'))); G['pO']=p[:,0]
from math import exp
l=np.linspace(.3,8,8000); po=1-np.exp(-l)*(1+l+l*l/2); G['lam']=np.interp(G.pO,po,l); G.loc[G.pO.isna(),'lam']=np.nan
G['ln']=pd.to_numeric(D.AHCh,errors='coerce').fillna(pd.to_numeric(D.AHh,errors='coerce')).fillna(pd.to_numeric(D.BbAHh,errors='coerce'))
for k,c in dict(oH='B365CH',oD='B365CD',oA='B365CA',sH='PSCH',sD='PSCD',sA='PSCA',eH='BFECH',eD='BFECD',eA='BFECA',oO='B365C>2.5',oU='B365C<2.5',eO='BFEC>2.5',eU='BFEC<2.5',oL='B365CAHH',oV='B365CAHA',eL='BFECAHH',eV='BFECAHA',mO='BbAv>2.5',mU='BbAv<2.5',pvH='B365H',pvD='B365D',pvA='B365A').items(): G[k]=n(c)
G['lnC']=pd.to_numeric(D.AHCh,errors='coerce')
# ── transfermarkt
T=pd.read_csv(os.path.join(W,'games.csv.gz'),low_memory=False)
LG=dict(GB1='E0',ES1='SP1',L1='D1',IT1='I1',FR1='F1',NL1='N1',PO1='P1',BE1='B1',SC1='SC0',GR1='G1',TR1='T1',DK1='X_DNK',RU1='X_RUS',A1='X_AUT',C1='X_SWZ',PL1='X_POL',RO1='X_ROU',NO1='X_NOR',SE1='X_SWE',ARG1='X_ARG',BRA1='X_BRA',MEX1='X_MEX',MLS1='X_USA',JAP1='X_JPN')
T=T[T.competition_id.isin(LG)].copy(); T['div']=T.competition_id.map(LG); T['fecha']=pd.to_datetime(T.date); T=T[T.home_club_goals.notna()]
def nm(s): s=unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower(); return re.sub(r'\b(fc|cf|ac|sc|club|de|football|calcio|sv|the|ssc|as|us|sk|fk|if|bk)\b','',re.sub(r'[^a-z ]',' ',s)).strip()
res=[]; G['tm']=np.nan
for dv,t in T.groupby('div'):
    g=G[(G['div']==dv)&(G.fecha>='2012-06-01')]; voto={}
    k={}
    for i,r in zip(g.index,g[['fecha','gh','ga','h','a']].values): k.setdefault((r[1],r[2],r[0]),[]).append((i,r[3],r[4]))
    for r in t[['fecha','home_club_goals','away_club_goals','home_club_id','away_club_id']].values:
        for dd in(-1,0,1):
            c=k.get((int(r[1]),int(r[2]),r[0]+pd.Timedelta(days=dd)),[])
            for i,h,a in c: voto.setdefault(r[3],{}).setdefault(h,0); voto[r[3]][h]+=1/len(c); voto.setdefault(r[4],{}).setdefault(a,0); voto[r[4]][a]+=1/len(c)
    mp={c:max(v,key=v.get) for c,v in voto.items() if max(v.values())>=2.5}
    q={}
    for i,r in zip(g.index,g[['fecha','h','a']].values): q[(r[1],r[2],r[0])]=i
    ok=0
    for j,r in zip(t.index,t[['fecha','home_club_id','away_club_id']].values):
        for dd in(0,-1,1,2,-2):
            i=q.get((mp.get(r[1]),mp.get(r[2]),r[0]+pd.Timedelta(days=dd)))
            if i is not None: G.at[i,'tm']=j; ok+=1; break
    print(dv,'tm',len(t),'cruzados',ok,'fd',len(g),'equipos',len(mp),'| goles iguales',np.mean([G.gh[i]==T.home_club_goals[int(j)] for i,j in G.tm[g.index].dropna().items()]).round(3))
for c,k in dict(tref='referee',est='stadium',eh='home_club_manager_name',ea='away_club_manager_name',pub='attendance').items(): G[c]=G.tm.map(T[k])
# coordenadas ya sacadas por estudios anteriores
S=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','futbol_tiempo','sedes.json'))); G.to_pickle(os.path.join(W,'G.pkl')); print(len(S),list(S)[:3],{k.split('||')[0] for k in S}); print(G.shape); print(G.groupby('div')[['tref','est','eh','ref','pO','ln','oO','oH','sH']].count().assign(n=G.groupby('div').size()).to_string())
