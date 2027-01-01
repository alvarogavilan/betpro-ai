"""Une los partidos de Kalshi (solo ganador) con el calendario real (ESPN o MLB StatsAPI) y saca el precio de compra de la última vela horaria cerrada >= 1 h antes del inicio."""
import pandas as pd,numpy as np,gzip,json,glob,re,unicodedata,collections,os,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
D='/home/user/ag_datos/ola3_poco_vigilado/'
AL={'acereros de monclova':'acereros del norte','tecolotes de los dos laredos':'tecos de los dos laredos','leones de caracas':'leones del caracas','navegantes de magallanes':'navegantes del magallanes','army black':'army black knights','army west point':'army black knights','penn':'pennsylvania','umass':'massachusetts','umass lowell':'umass lowell','massachusetts lowell':'umass lowell','hobart and william smith':'hobart','queens nc':'queens university','rutgers scarlet':'rutgers','long island':'long island university','liu':'long island university','detroit':'detroit mercy','connecticut':'uconn','miami':'miami oh','omaha':'omaha mavericks','alaska':'alaska bulldogs','tigres del mexico':'x',
 'algodoneros de union laguna':'algodoneros union laguna','caliente de durango':'caliente de durango','leones de barranquilla':'leones de barranquilla'}
AL.update({'southern methodist':'smu','texas christian':'tcu','miami florida':'miami hurricanes','american uni':'american university','western kentucky university':'western kentucky','florida st':'florida state','north carolina state':'nc state','central florida':'ucf','southern california':'usc','arkansas university at little rocks':'little rock','maryland baltimore county':'umbc','alabama birmingham':'uab','california riverside':'uc riverside','california state bakersfield':'cal state bakersfield','missouri kansas city':'kansas city','missuori kansas city':'kansas city','california state fullerton':'cal state fullerton','california davis':'uc davis','north carolina greensboro':'unc greensboro','citadel':'the citadel','texas am corpus christi':'texas a and m corpus christi','university of texas rio grande valley':'ut rio grande valley','texas am commerce':'east texas a and m','houston baptist':'houston christian','virginia commonwealth':'vcu','nebraska omaha':'omaha','miami university':'miami oh','grambling state':'grambling','sacramento st':'sacramento state','mcneese state':'mcneese','austin peay state':'austin peay','albany':'ualbany','nicholls state':'nicholls','usc upstate':'south carolina upstate','tennessee martin skyhawks':'ut martin','old dominion university':'old dominion','new orleans':'lsu new orleans','iupui':'iu indianapolis','ut san antonio':'utsa','louisiana lafayette':'louisiana ragin cajuns','appalachian state':'app state','queens charlotte':'queens university','illinois chicago':'uic','southeastern louisiana':'se louisiana','lindenwood university':'lindenwood','iona college':'iona','middle tennessee state':'middle tennessee','siena college':'siena','bucknell university':'bucknell','louisiana monroe':'ul monroe','university of north carolina wilmington':'unc wilmington','stonehill college':'stonehill','sam houston state':'sam houston','university of akron':'akron','sacred heart university':'sacred heart','arkansas fayetteville':'arkansas razorbacks','texas am':'texas a and m aggies'})
def N(s): return re.sub(r'\s+',' ',re.sub(r"[^a-z0-9 ]",' ',unicodedata.normalize('NFKD',(s if isinstance(s,str) else '').replace("'",'').replace('&',' and ')).encode('ascii','ignore').decode().lower())).strip()
def espn(l,f='pocovig__espn.jsonl.gz'):
    L=[]
    try:
        for x in gzip.open(D+f,'rt'):
            d=json.loads(x)
            if d['l']==l: L.append(d)
    except EOFError: pass
    d=pd.DataFrame(L); d=d[d.est.eq('STATUS_FINAL')].copy(); d['t']=pd.to_datetime(d.t,utc=True); return d
def mlb(sp):
    d=pd.DataFrame(map(json.loads,gzip.open(D+'pocovig__beisbol.jsonl.gz','rt'))).drop_duplicates('pk'); d=d[d.sp.isin(sp)].copy(); d['t']=pd.to_datetime(d.t,utc=True); d['sede']=d.sn; d['gh'],d['ga'],d['neu'],d['id']=d.rh,d.ra,False,d.pk; return d.drop(columns=['ph','pa'])
def kalshi(series,G,tz='America/New_York',h=1,tol=1):
    """-> una fila por partido: ids de G, ask y resultado de local y visitante"""
    E=collections.defaultdict(list)
    for f in glob.glob(D+'hockeybeis__kalshi_*.gz'):
        if any(s in f for s in series):
            for l in gzip.open(f,'rt'):
                r=json.loads(l)
                if r['serie'] in series and N(r['yes_sub_title']) not in('tie',''): E[r['event_ticker']].append(r)
    G=G.copy(); G['dl']=G.t.dt.tz_convert(tz).dt.date; G['nh'],G['na']=G.h.map(N),G.a.map(N); P=collections.defaultdict(list)
    for r in G.itertuples(): P[r.dl].append(r)
    al=sorted(set(G.nh)|set(G.na)); M={}
    def eq(n):
        n=AL.get(n,n)
        if n not in M: c=[a for a in al if a==n or a.startswith(n+' ')]; M[n]=min(c,key=len) if c else None
        return M[n]
    o=[]; fal=collections.Counter(); usados=set()
    for k,L in E.items():
        if len(L)!=2: fal['lados']+=1; continue
        u=[eq(N(x['yes_sub_title'])) for x in L]
        if None in u: fal['nombre '+str([x['yes_sub_title'] for x in L if eq(N(x['yes_sub_title'])) is None])]+=1; continue
        m=re.search(r'-(\d\d[A-Z]{3}\d\d)(\d{4})?',k); d=pd.to_datetime(m[1],format='%y%b%d').date(); c=[g for j in(0,-tol,tol) for g in P[d+pd.Timedelta(days=j)] if {g.nh,g.na}=={u[0],u[1]} and (j==0 or m[2])]
        if m[2] and c:
            t=pd.Timestamp(f'{d} {m[2][:2]}:{m[2][2:]}',tz='America/New_York'); c=[g for g in c if abs((g.t-t).total_seconds())<4*3600]; c.sort(key=lambda g:abs((g.t-t).total_seconds()))
        elif len({g.id for g in c})>1: fal['doble']+=1; continue
        if not c: fal['sin partido']+=1; continue
        g=c[0]
        if g.id in usados: fal['repe']+=1; continue
        usados.add(g.id); T=g.t.timestamp(); r=dict(id=g.id,k=k)
        for x,n in zip(L,u):
            q='h' if n==g.nh else 'a'; v=[w for w in x['velas'] or [] if T-25*3600<=w[0]<=T-h*3600 and w[2] is not None]; r['y'+q]=x['result']=='yes'; r['p'+q]=v[-1][2] if v else np.nan; r['b'+q]=v[-1][1] if v else np.nan; r['v'+q]=sum(w[4] for w in x['velas'] or [] if w[0]<=T-h*3600)
            w0=[w for w in x['velas'] or [] if w[0]<=T-20*3600 and w[2] is not None]; r['p0'+q]=w0[-1][2] if w0 else np.nan
        o.append(r)
    K=pd.DataFrame(o).merge(G,on='id').sort_values('t').reset_index(drop=True); K['ok']=(K.ph+K.pa).between(.9,1.15)
    K['ok']&=K.ph.between(.03,.97)&K.pa.between(.03,.97)&(K.yh!=K.ya); print(series[0],'eventos',len(E),'unidos',len(K),'con precio válido',int(K.ok.sum()),dict(fal.most_common(6)),flush=True)
    return K
def roi(p,y): c=p+.07*p*(1-p); return np.where(y,1/c-1,-1.)
def fases(K): n=len(K); return np.array(['EN','EL','CI'])[np.minimum(np.arange(n)*3//max(n,1),2)]
def res(r,d):
    if not len(r): return 'n 0'
    s=pd.Series(r).groupby(np.asarray(d)).agg(['sum','size']); m=np.mean(r); e=np.sqrt(((s['sum']-m*s['size'])**2).sum())/len(r); return f'{100*m:+.1f}% n {len(r)} z {m/e if e>0 else 0:.2f}'
