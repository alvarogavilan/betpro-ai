"""Tabla de partidos: football-data 2012-26, hora de inicio UTC (football-data o ESPN), sede, techo y exclusiones por sede cambiada.
Uso: python3 -I partidos.py <dir datos>   (dir/fd/*.csv, dir/espn_cal.jsonl.gz) → dir/partidos.pkl"""
import sys,os,glob,json,gzip,re,collections
import pandas as pd,numpy as np
D=sys.argv[1]; AQ=os.path.dirname(os.path.abspath(__file__))
PAIS={'E':'England','EC':'England','SC':'Scotland','D':'Germany','I':'Italy','SP':'Spain','F':'France','N':'Netherlands','B':'Belgium','P':'Portugal','T':'Turkey','G':'Greece'}
NU={'ARG':'Argentina','AUT':'Austria','BRA':'Brazil','CHN':'China','DNK':'Denmark','FIN':'Finland','IRL':'Ireland','JPN':'Japan','MEX':'Mexico','NOR':'Norway','POL':'Poland','ROU':'Romania','RUS':'Russia','SWE':'Sweden','SWZ':'Switzerland','USA':'United States'}
SL={'E0':'eng.1','E1':'eng.2','E2':'eng.3','E3':'eng.4','EC':'eng.5','SC0':'sco.1','SC1':'sco.2','SC2':'sco.3','SC3':'sco.4','D1':'ger.1','D2':'ger.2','I1':'ita.1','I2':'ita.2','SP1':'esp.1','SP2':'esp.2','F1':'fra.1','F2':'fra.2','N1':'ned.1','B1':'bel.1','P1':'por.1','T1':'tur.1','G1':'gre.1'}
C1=['PSH','PSD','PSA','B365H','B365D','B365A','AvgH','AvgD','AvgA','BbAvH','BbAvD','BbAvA','PSCH','PSCD','PSCA','B365CH','B365CD','B365CA','AvgCH','AvgCD','AvgCA','BFECH','BFECD','BFECA',
 'B365>2.5','B365<2.5','P>2.5','P<2.5','Avg>2.5','Avg<2.5','BbAv>2.5','BbAv<2.5','B365C>2.5','B365C<2.5','PC>2.5','PC<2.5','AvgC>2.5','AvgC<2.5','BFEC>2.5','BFEC<2.5',
 'BbAHh','BbAvAHH','BbAvAHA','AHh','B365AHH','B365AHA','AvgAHH','AvgAHA','PAHH','PAHA','AHCh','B365CAHH','B365CAHA','PCAHH','PCAHA','AvgCAHH','AvgCAHA','BFECAHH','BFECAHA',
 'HTHG','HTAG','HS','AS','HST','AST','HC','AC','HF','AF','HY','AY','HR','AR','Referee']
T=[]
for f in sorted(glob.glob(D+'/fd/*.csv')):
    b=os.path.basename(f)[:-4]; n=b in NU
    try: x=pd.read_csv(f,encoding='utf-8-sig',on_bad_lines='skip',low_memory=False)
    except UnicodeDecodeError: x=pd.read_csv(f,encoding='latin-1',on_bad_lines='skip',low_memory=False)
    except pd.errors.EmptyDataError: continue
    x=x.rename(columns={'HomeTeam':'local','AwayTeam':'visit','FTHG':'gl','FTAG':'gv','Home':'local','Away':'visit','HG':'gl','AG':'gv'})
    if 'local' not in x: print('sin columnas',b); continue
    x['div']=b if n else b.split('_')[0]; d=x['div'].iloc[0]; x['tipo']='nueva' if n else 'europa'
    x['pais']=NU[b] if n else PAIS[re.match('EC|[A-Z]+',d).group()]
    T.append(x.reindex(columns=['div','pais','tipo','Date','Time','local','visit','gl','gv']+C1).dropna(subset=['local','visit','gl','gv']))
F=pd.concat(T,ignore_index=True); F['fecha']=pd.to_datetime(F.Date,dayfirst=True,format='mixed',errors='coerce'); F=F[F.fecha>='2012-07-01'].reset_index(drop=True)
for c in C1[:-1]+['gl','gv']: F[c]=pd.to_numeric(F[c],errors='coerce')
for c in('local','visit'): F[c]=F[c].astype(str).str.strip().str.replace(r'^Preu.*nster$','Preussen Munster',regex=True)
ok=F.Time.astype(str).str.match(r'^\d{1,2}:\d{2}$'); F['hora_ok']=ok
h=F.Time.where(ok,np.where(F.fecha.dt.dayofweek>=5,'15:00','19:45'))
F['ini']=pd.to_datetime(F.fecha.dt.strftime('%Y-%m-%d')+' '+h.astype(str)).dt.tz_localize('Europe/London',ambiguous=True,nonexistent='shift_forward').dt.tz_convert('UTC').dt.tz_localize(None)
# ---- ESPN: hora y sede; el emparejado de nombres se aprende con fecha+marcador
E=[json.loads(l) for l in gzip.open(D+'/espn_cal.jsonl.gz','rt')]
E=pd.DataFrame([dict(slug=e['slug'],t=e['fecha'],h=e['h']['nom'],a=e['a']['nom'],gh=e['h']['g'],ga=e['a']['g'],sede=e['sede'],ciudad=e['ciudad'],neutral=e['neutral']) for e in E if e['fin']])
E['t']=pd.to_datetime(E.t,utc=True).dt.tz_localize(None); E['f']=(E.t.dt.tz_localize('UTC').dt.tz_convert('Europe/London')).dt.tz_localize(None).dt.normalize()
E[['gh','ga']]=E[['gh','ga']].apply(pd.to_numeric,errors='coerce'); F['ini_espn']=pd.NaT; F['sede']=None; F['ciudad']=None
for dv,sl in SL.items():
    g=F[F['div']==dv]; e=E[E.slug==sl]
    if e.empty: continue
    v=collections.Counter(); k=collections.defaultdict(list)
    for r in e.itertuples(): k[(r.f,r.gh,r.ga)].append(r)
    for r in g.itertuples():
        for q in k.get((r.fecha,r.gl,r.gv),[]): v[(r.local,q.h)]+=1; v[(r.visit,q.a)]+=1
    m={}; u=set()
    for (x,y),c in v.most_common():
        if x not in m and y not in u: m[x]=y; u.add(y)
    ix={(r.h,r.a,r.f):r for r in e.itertuples()}; n=0; dif=[]
    for r in g.itertuples():
        for o in(0,1,-1):
            q=ix.get((m.get(r.local),m.get(r.visit),r.fecha+pd.Timedelta(days=o)))
            if q is not None and q.gh==r.gl and q.ga==r.gv:
                n+=1; F.at[r.Index,'ini_espn']=q.t; F.at[r.Index,'sede']=q.sede; F.at[r.Index,'ciudad']=q.ciudad
                if r.hora_ok: dif.append(abs((q.t-r.ini).total_seconds())/3600)
                break
    print(dv,'football-data',len(g),'ESPN',n,'| hora igual (±15 min) donde hay las dos:',round(np.mean(np.array(dif)<=.25),3) if dif else '-')
F['hora_src']=np.where(F.hora_ok,'fd',np.where(F.ini_espn.notna(),'espn','supuesta')); F['ini']=F.ini.where(F.hora_ok|F.ini_espn.isna(),F.ini_espn)
# ---- sede
S=json.load(open(AQ+'/../sedes.json')); S={tuple(k.split('||')):v for k,v in S.items()}; N=json.load(open(AQ+'/sedes_extra.json')); S.update({tuple(k.split('||')):v for k,v in N['nuevas'].items()})
p=[S.get((a,b)) for a,b in zip(F.pais,F.local)]; F['lat']=[x[0] if x else np.nan for x in p]; F['lon']=[x[1] if x else np.nan for x in p]
print('sin sede:',F[F.lat.isna()].groupby(['pais','local']).size().to_dict())
F['excl']=False
for pais,eq,a,b,mot in N['excluir']: F.loc[(F.pais==pais)&((F.local==eq)|(eq=='*'))&F.fecha.between(a,b),'excl']=True
for pais,eq,a,b,la,lo in N['cambios']: F.loc[(F.pais==pais)&(F.local==eq)&F.fecha.between(a,b),['lat','lon']]=la,lo
for dv,eq,c,la,lo in N['estadio_real']: F.loc[(F['div']==dv)&(F.local==eq)&(F.ciudad.astype(str).str.split(',').str[0]==c),['lat','lon']]=la,lo
F['techo']=False
for pais,eq,a,b in N['techo']: F.loc[(F.pais==pais)&(F.local==eq)&F.fecha.between(a,b),'techo']=True
print(len(F),'partidos | hora',F.groupby(['tipo','hora_src']).size().to_dict(),'| excluidos',F.excl.sum(),'techo',F.techo.sum())
F.to_pickle(D+'/partidos.pkl')
