"""Une lo bajado de ESPN, la sede de selecciones (martj42) y las sedes de liga (base.pkl). Salida: una fila por partido entre países.
Uso: base.py <carpeta altpaises> <base.pkl> <salida.pkl>. Casa: primera de PREF; nunca «Live»."""
import re,sys,os,glob,gzip,json,collections,numpy as np,pandas as pd; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from alturas import *
DIR,BP,OUT=sys.argv[1:4]; PREF=['ESPN BET','ESPN Bet','DraftKings','Bet365','Bet 365','DraftKings (old)','Unibet','BetfairSportsbook','FanDuel','consensus','Consensus']; OPIN={'teamrankings','numberfire','accuscore','accuScore','TeamRankings','numberFire'}
def num(x):
    try: x=float(str(x).replace('EVEN','100').replace('+','')); return x if np.isfinite(x) else np.nan
    except Exception: return np.nan
def dec(a): a=num(a); return np.nan if not a==a or abs(a)<100 else 1+(a/100 if a>0 else 100/-a)
def elige(o,k):
    v=[x for x in o if x['c'] and 'live' not in x['c'].lower() and x['c'] not in OPIN and x[k]==x[k]]; return min(v,key=lambda x:PREF.index(x['c']) if x['c'] in PREF else 99) if v else {}
SEL=('fifa.','conmebol.america','concacaf.gold','concacaf.nations','caf.nations','afc.cupq','afc.asian')
F=[]
for f in sorted(glob.glob(DIR+'/altpaises__*.jsonl.gz')):
    for r in map(json.loads,gzip.open(f,'rt')):
        if r['s']!='soccer' or not r['eq'].get('home') or not r['eq'].get('away'): continue
        h,a=r['eq']['home'],r['eq']['away']; ph,pa=num(h['pts']),num(a['pts']); L=[[num(x) for x in e['lin']] for e in(h,a)]; fin=r['fin'] and r['st'] in('STATUS_FULL_TIME','STATUS_FINAL','STATUS_FINAL_AET','STATUS_FINAL_PEN'); g=[]
        for d in r['det']:
            if d[4] and not d[8] and d[0] is not None: g.append((int(re.match(r'\d+',str(d[1]) or '0').group()) if re.match(r'\d+',str(d[1])) else d[0]/60,d[1],d[2]==h['id']))
        if r['st'] in('STATUS_FINAL_AET','STATUS_FINAL_PEN'):
            if min(map(len,L))>=2: ph,pa=sum(L[0][:2]),sum(L[1][:2])
            elif len(g)==ph+pa: ph,pa=float(sum(x[0]<=90 and x[2] for x in g)),float(sum(x[0]<=90 and not x[2] for x in g))
            else: ph=pa=np.nan
        o=[dict(c=x['c'],to=num(x['to']),qo=dec(x['qo']),qu=dec(x['qu']),sp=num(x['sp']),qh=dec(x['h'].get('so')),qa=dec(x['a'].get('so')),mh=dec(x['h'].get('ml')),mx=dec(x['em']),ma=dec(x['a'].get('ml'))) for x in r.get('od') or []]; T_,S_,M_=elige(o,'to'),elige(o,'sp'),elige(o,'mh')
        F.append(dict(l=r['l'],sel=r['l'].startswith(SEL),id=r['id'],t=r['t'],fin=fin,neu=bool(r['neu']),fase=r['fase'],vn=r['vn'],vc=r['vc'],vp=r['vp'],h=h['id'],a=a['id'],hn=h['nom'],an=a['nom'],ph=ph if fin else np.nan,pa=pa if fin else np.nan,h1=L[0][0] if fin and min(map(len,L))>=2 else np.nan,a1=L[1][0] if fin and min(map(len,L))>=2 else np.nan,gol=g,
            to=T_.get('to',np.nan),qo=T_.get('qo',np.nan),qu=T_.get('qu',np.nan),sp=S_.get('sp',np.nan),qh=S_.get('qh',np.nan),qa=S_.get('qa',np.nan),mh=M_.get('mh',np.nan),mx=M_.get('mx',np.nan),ma=M_.get('ma',np.nan),cml=M_.get('c'),csp=S_.get('c')))
X=pd.DataFrame(F); ok=X.fin&X.h1.isna()&(X.gol.map(len)==X.ph+X.pa); X.loc[ok,'h1']=X[ok].gol.map(lambda g:float(sum(x[0]<=45 and x[2] for x in g))); X.loc[ok,'a1']=X[ok].gol.map(lambda g:float(sum(x[0]<=45 and not x[2] for x in g))); X['t']=pd.to_datetime(X.t,utc=True); X=X.sort_values('t').drop_duplicates('id').reset_index(drop=True); X['d']=(X.t-pd.Timedelta(hours=6)).dt.strftime('%Y-%m-%d')
# sede de selecciones desde martj42 cuando ESPN no la da (mismo día ±1 y mismos equipos)
m=pd.read_csv(DIR+'/intl/results.csv'); ALI={'united states':'usa','ivory coast':'cote d ivoire','turkey':'turkiye','dr congo':'congo dr','czech republic':'czechia','republic of ireland':'ireland'}; nn=lambda s:ALI.get(no(s),no(s)); S={}; NE={}
for d,h,a,c,p,n in zip(m.date,m.home_team,m.away_team,m.city,m.country,m.neutral):
    if d>='2008': S[(d,nn(h),nn(a))]=(c,p,bool(n))
c=0
for i,r in X[X.sel].iterrows():
    for k in(0,-1,1):
        z=S.get(((r.t-pd.Timedelta(hours=6)+pd.Timedelta(days=k)).strftime('%Y-%m-%d'),nn(r.hn),nn(r.an)))
        if z:
            c+=1; X.at[i,'neu']=z[2]
            X.at[i,'vc'],X.at[i,'vp']=z[0],z[1]; break
print('partidos',len(X),'selecciones',int(X.sel.sum()),'con sede de martj42',c)
# altura habitual
B=pd.read_pickle(BP); B=B[B.dep=='soccer'][['liga','t','h','a','hn','an','ciu','ven','neu']]
X['als']=[alt(c,p) if c else np.nan for c,p in zip(X.vc,X.vp)]
import re
BAJO=re.compile(r'^(barcelona sc|emelec|guayaquil city|orense|delfin|manta)'); dom=B[B.liga.str.match(r'^[a-z]{3}\.(1|2|usl)')&~B.neu].copy(); dom['al']=[alt(c) if c else np.nan for c in dom.ciu]; dom.loc[dom.hn.map(no).str.match(BAJO),'al']=10; dom=dom[~(dom.hn.map(no).str.startswith('utc'))|(dom.al>1000)]
q=dom.groupby('h').al.agg(['median','count']); lig=dom.groupby('h').liga.agg(lambda s:s.mode()[0][:3]); cu=X[~X.neu&X.als.notna()].groupby('h').als.agg(['median','count']); hab={}
for i in set(X.h)|set(X.a):
    a_,b_=q.loc[i] if i in q.index else (np.nan,0),cu.loc[i] if i in cu.index else (np.nan,0); a_,b_=tuple(a_),tuple(b_)
    hab[i]=a_[0] if a_[1]>=5 else b_[0] if b_[1]>=1 else a_[0]
X['hh']=X.h.map(hab); X['hv']=X.a.map(hab)
bh=X.hn.map(no).str.match(BAJO)&~X.sel; X.loc[bh&~X.vn.fillna('').map(no).str.contains('atahualpa|casa blanca|paz delgado|gonzalo pozo'),'als']=10   # ESPN pone «Quito» a los de Guayaquil
X.loc[X.vn.fillna('').map(no).str.contains('banco pichincha|capwell'),'als']=10; X['asig']=X.als.isna(); X['als']=X.als.fillna(X.hh); 
pais=lambda i:lig.get(i); vpm=X[~X.neu&X.vp.notna()].groupby('h').vp.agg(lambda s:s.mode()[0]).to_dict(); X['ph_']=[vpm.get(i) for i in X.h]; X['pv_']=[vpm.get(i) for i in X.a]; X['lh']=[lig.get(i) for i in X.h]; X['lv']=[lig.get(i) for i in X.a]
ig=((X.lh==X.lv)&X.lh.notna())|((X.ph_==X.pv_)&X.ph_.notna()&(X.lh.isna()|X.lv.isna())); X['otro']=X.sel|~ig
X['hvf']=X.hv.isna(); X['hv']=X.hv.fillna(100); X['D']=X.als-X.hv
# historial de alturas y descanso del visitante (todas las sedes conocidas, liga incluida)
dx=pd.concat([dom[['t','h','a','al']],X[X.t<pd.Timestamp('2027-01-01',tz='UTC')][['t','h','a','als']].rename(columns={'als':'al'})]); H=collections.defaultdict(list)
for t,h,a,al in dx.sort_values('t').itertuples(index=False): H[h].append((t,al)); H[a].append((t,al))
pv,ds=[],[]
for t,a in zip(X.t,X.a):
    L=[(u,z) for u,z in H[a] if u<t-pd.Timedelta(hours=12)]; pv.append(not any(z>=2500 and (t-u).days<=730 for u,z in L)); ds.append((t.normalize()-max(u for u,_ in L).normalize()).days if L else np.nan)
X['prim']=pv; X['desc']=ds
# vuelta: mismos equipos, campos cambiados, misma competición, 35 días antes
idx={}; vu=[]; 
for l,t,h,a,ph,pa in zip(X.l,X.t,X.h,X.a,X.ph,X.pa):
    z=idx.get((l,a,h)); vu.append(bool(z) and (t-z).days<=35); idx[(l,h,a)]=t
X['vuelta']=vu; X.loc[X.fase.fillna('').str.contains('group|league|regular')|X.l.str.contains('worldq|nations_qual|cupq'),'vuelta']=False
X.to_pickle(OUT)
k=X[(X.D>=2000)&X.otro&~X.neu]; print('D≥2000',len(k),'con cuota',int(k.mh.notna().sum()),'sede asignada por habitual',int(k.asig.sum())); print(k[k.mh.notna()].groupby('l').size().to_dict())
print('fases con vuelta',X[X.vuelta].fase.value_counts().head(12).to_dict())
print('locales con D≥2000',k.groupby(['hn','vc'],dropna=False).size().sort_values(ascending=False).head(90).to_dict()); print('visitantes sin altura habitual con D≥2000',k[k.hvf].an.value_counts().head(40).to_dict())
z=X[(X.hh>=2000)&(X.als<1500)&~X.neu&~X.asig]; print('equipo alto que sale jugando abajo',z.groupby(['hn','vc','vn']).size().sort_values(ascending=False).head(60).to_dict()); print('guayaquil',X[bh].groupby(['hn','vc','vn'],dropna=False).als.agg(['size','max']).to_string())
print('ciudades sin altura en tabla (con más partidos)',X[X.vc.notna()&~X.vc.map(lambda c:no(c) in A)].groupby(['vc','vp'],dropna=False).size().sort_values(ascending=False).head(260).to_dict())
