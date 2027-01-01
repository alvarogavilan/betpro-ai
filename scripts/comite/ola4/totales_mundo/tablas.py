"""Tabla común de todos los mercados: m (código), id, t, dia, L, res, qo, qu, dT (°C raros), dw (mph raros, + = más carreras/puntos), sede, fase (0 ENTRENO, 1 ELEGIR, 2 CIEGO), cerrado, act (ya avisado)."""
import sys,io,json,gzip,re,random,contextlib,collections,numpy as np,pandas as pd
D='/home/user/ag_datos/'; A='/home/user/ag_datos/ola4/totales_mundo/'; sys.path[:0]=[A,'/home/user/betpro-ai/scripts/comite/poco_vigilado']
from sedes import V
C=['m','id','t','dia','temp','L','res','qo','qu','dT','dw','sede','fase','cerrado','act','liga']; O=[]
am=lambda x:np.nan if x is None or x!=x else (1+x/100 if x>0 else 1-100/x) if abs(x)>=100 else x
S0=1.749; B=pd.read_pickle(D+'mapa/base.pkl')
def mete(d,m,liga=None,**k):
    d=d.copy(); d['m']=m; d['liga']=liga or d.get('liga',m)
    for c in C:
        if c not in d: d[c]=k.get(c,np.nan)
    d['t']=pd.to_datetime(d.t,utc=True); O.append(d[C].reset_index(drop=True)); print(m,len(d),flush=True)
# ---- C1 MLB
src=open('/home/user/betpro-ai/scripts/comite/temperatura_rara/ronda3.py').read().split("for n,k,mas in(")[0]; sys.argv=['x',D+'verano/mlb_ap.pkl.todos',D+'gefs',D+'trara']; G_={}
with contextlib.redirect_stdout(io.StringIO()): exec(src,G_)
sys.argv=['x']
M=G_['A']; todo=pd.read_pickle(D+'verano/mlb_ap.pkl.todos'); todo=todo[(todo.tipo=='R')&todo.ap.between(5,16)]; todo['f_']=pd.to_datetime(todo.fecha)
s=todo.groupby('f_').ap.agg(['sum','size']).asfreq('D',fill_value=0).rolling(365,min_periods=1).sum().shift(1); cM=(s['sum']/s['size']).where(s['size']>=100)
x=pd.DataFrame(dict(id=M.pk.astype(str),t=M.t,dia=M.fecha.astype(str),temp=M.temp,L=M.ap,res=M.runs,qo=M.qo.fillna(1.89),qu=M.qu.fillna(1.89),dT=M['dt']/1.8,dw=M.dw,sede=M.venue.astype(str),act=(M['dt']>=14.1)|(M.I>=29.7),cierre=M.ci))
x['c']=pd.to_datetime(x.dia).map(cM); x['fase']=np.where(x.temp<=2016,0,np.where(x.temp<=2019,1,2)); x['P']=-.1448-.4397*(x.L-x.c)+.5422*x['dT']/5+1.3194*x.dw.clip(-20,20)/10; C+=['c','sd','P','cierre']; mete(x[x.c.notna()],'C1 MLB')
# ---- C2 F5
b=pd.read_pickle(D+'ola3_props_tiempo/b_mlb.pkl'); b=b[b.v=='1 F5'].sort_values('fecha'); I=pd.read_pickle(D+'ola3_props_tiempo/idx.pkl').set_index('pk'); I=I[~I.index.duplicated()]; b['dw_']=b.pk.map(I.dw); b['t']=b.pk.map(I.t)
x=pd.DataFrame(dict(id=b.pk.astype(str),t=b.t,dia=b.fecha.astype(str),temp=b.temp,L=b.lo,res=b.y,qo=b.oo,qu=b.ou,dT=b['dt']/1.8,dw=b.dw_,sede=b.venue.astype(str),fase=b.fase.map(dict(ENTRENO=0,ELEGIR=1,CIEGO=2)))); x['cerrado']=x.fase==2
f=pd.to_datetime(x.dia); s=x.groupby(f).L.agg(['sum','size']).asfreq('D',fill_value=0).rolling(365,min_periods=1).sum().shift(1); cF=(s['sum']/s['size']).where(s['size']>=100); x['c']=f.map(cF); x.loc[x.cerrado,['res','qo','qu']]=np.nan
x['P']=-.1448-.4397*(x.L-x.c)*9/5+.5422*x['dT']/5+1.3194*x.dw.clip(-20,20)/10; mete(x[x.c.notna()&x.dw.notna()],'C2 F5')
# ---- línea en desviaciones
def centro(d,min_n=100):
    """365 días anteriores (≥100); si no, otras temporadas; si no hay, los demás de la misma"""
    d=d.sort_values('t').reset_index(drop=True); dd=pd.to_datetime(d.dia); g=pd.DataFrame(dict(a=d.L,b=d.L**2)).groupby(dd).agg(['sum','size']); g=pd.DataFrame(dict(n=g['a']['size'],a=g['a']['sum'],b=g['b']['sum'])).asfreq('D',fill_value=0).rolling(365,min_periods=1).sum().shift(1)
    n=dd.map(g.n); m=dd.map(g.a)/n; s=np.sqrt((dd.map(g.b)/n-m**2).clip(lower=0)); ok=(n>=min_n).values; m,s=m.where(ok),s.where(ok); modo=np.where(ok,'365 días','')
    for i in np.where(~ok)[0]:
        o=d.L[d.temp!=d.temp[i]]; z='otras temporadas'
        if len(o)<30: o=d.L.drop(d.index[i]); z='misma temporada'
        m[i],s[i]=o.mean(),o.std(); modo[i]=z
    d['c'],d['sd'],d['modo']=m,s,modo; return d
fP=lambda d:-.1448-.4397*(d.L-d.c)/d.sd*S0+.5422*d['dT'].fillna(0)/5+1.3194*d.dw.fillna(0).clip(-20,20)/10
# ---- C3 universitario de fútbol americano
m=pd.read_pickle(D+'ola3_ncaaf_viento/m.pkl'); m=m[(m.lg=='cfb')&m.L.notna()&m.pts.notna()]; d=centro(m); d=d[(d['mod']!='')&d.V.notna()&d.rV.notna()]; SS=sorted(set(m[(m['mod']!='')&m.V.notna()].sede_id)); RES=set(random.Random(20261231).sample(SS,len(SS)//3))
bo=B[B.liga=='college-football'].set_index('id').qo; bo=bo[~bo.index.duplicated()]; qo=d.id.map(bo); d['dT'],d['dw']=d.rT,-d.rV; d['P']=fP(d)
x=d.assign(res=d.pts,qu=d.q,qo=qo.where(qo.between(1.7,2.2),1.909),sede=d.sede_id,fase=np.where(d.sede_id.isin(RES)|(d.temp>=2024),2,np.where(d.temp<=2015,0,1))); x['cerrado']=x.fase==2; mete(x,'C3 NCAAF')
# ---- C4 fútbol americano menor
Z=np.load(A+'d/gfs_fut.npz'); F=pd.to_datetime(Z['F']); R=Z['R']; iv={k:i for i,k in enumerate(V)}; pos={str(k.date()):i for i,k in enumerate(F)}; doy=F.dayofyear.values; yy=F.year.values
def tiempo(t,k,R=R,pos=pos,doy=doy,yy=yy,H=(20,26),inv=False):
    if k not in iv: return np.nan,np.nan
    q=t-pd.Timedelta(hours=9); dia=str(q.date()); i=pos.get(dia)
    if i is None: return np.nan,np.nan
    h=t.hour+(24 if str(t.date())!=dia else 0); j=int(np.argmin([abs(h-a) for a in H])); s=iv[k]; T=R[i,j,0,s]; W=np.hypot(R[i,j,1,s],R[i,j,2,s]); e=np.abs((doy-doy[i]+183)%366-183)<=12; e&=np.where(inv,np.abs((F_inv-F_inv[i]).days)>60,yy!=yy[i]) if inv else yy!=yy[i]
    if e.sum()<8: return np.nan,np.nan
    return T-np.nanmean(R[e,j,0,s]),-(W-np.nanmean(np.hypot(R[e,j,1,s],R[e,j,2,s])))
o=[]
p=json.load(gzip.open(A+'d/nfl_pretemporada__espn.json.gz','rt'))
for g in p:
    q=[c for c in g['cu'] if c.get('tot')]; q=sorted(q,key=lambda c:c.get('qu') is None)
    if not q or g['ph'] is None: continue
    c=q[0]; t=pd.Timestamp(g['f']); qo,qu=am(c.get('qo')),am(c.get('qu')); ok=1.6<(qu or 0)<2.4 and 1.6<(qo or 0)<2.4; o.append(dict(liga='pret. NFL',id='p'+g['id'],t=t,temp=g['temp'],L=float(c['tot']),res=g['ph']+g['pa'],qo=qo if ok else 1.909,qu=qu if ok else 1.909,sede=g['campo'],k=('n',g['campo']),casa=c['casa']))
u=B[B.liga.isin(['ufl','xfl'])&B.to.notna()&B.ph.notna()]
for g in u.itertuples(): o.append(dict(liga=g.liga.upper(),id=g.id,t=g.t,temp=g.t.year,L=g.to,res=g.ph+g.pa,qo=g.qo if 1.6<g.qo<2.4 else 1.909,qu=g.qu if 1.6<g.qu<2.4 else 1.909,sede=g.ciu,k=('u',g.ciu) if g.liga=='ufl' else None,casa=g.cto))
c=B[(B.liga=='cfl')&B.to.notna()]; print('CFL en base con cuota',len(c))
cp=pd.read_csv(A+'d/cfl_partidos.csv.gz'); cp=cp[(cp.liga=='cfl')&cp.total_linea.notna()]; ab=pd.read_csv(A+'d/cfl_apuestas_cfl.csv'); SE={'BC Place':'BC'}
for g in cp.itertuples():
    t=pd.Timestamp(g.ko); t=t if t.tzinfo else t.tz_localize('UTC'); qo,qu=am(g.cuota_over),am(g.cuota_under); ok=1.6<qu<2.4 and 1.6<qo<2.4
    o.append(dict(liga='CFL',id='c'+str(g.id),t=t,temp=t.year,L=g.total_linea,res=g.gl+g.gv,qo=qo if ok else 1.909,qu=qu if ok else 1.909,sede=g.sede,k=('ll',g.lat,g.lon,g.techo),casa=g.proveedor))
com=lambda y:y+.07*y*(1-y)
def compra(tr,ini,des=24*3600,has=600):
    """última compra real de cada lado: (precio del sí, precio del no)"""
    Y=N=None
    for a in tr:
        d=ini-pd.Timestamp(a[0]).timestamp(); y=float(a[1])
        if not has<=d<=des or not 0<y<1: continue
        if a[3]=='yes' and (Y is None or d<Y[0]): Y=(d,y)
        if a[3]=='no' and (N is None or d<N[0]): N=(d,1-y)
    return Y and Y[1],N and N[1]
def principal(L,ini,**k):
    """línea con precio más cercano a 0,5"""
    r=[]
    for x in L:
        Y,N=compra(x['tr'],ini,**k)
        if Y is None and N is None: continue
        if Y is not None and N is not None and not .9<=Y+N<=1.15: continue   # una de las dos compras es vieja: precio falso
        mid=np.mean([v for v in(Y,1-N if N is not None else None) if v is not None])
        if abs(mid-.5)<=.15 and all(v is None or .3<=v<=.75 for v in(Y,N)): r.append((abs(mid-.5),x['floor_strike'],Y,N,x))
    return min(r,key=lambda a:a[0]) if r else None
K=json.load(gzip.open(A+'d/cfl_kalshi_cfl.json.gz','rt')); ev=collections.defaultdict(list); vis=set()
for k in K:
    if 'KXCFLTOTAL' in k['event_ticker'] and k.get('floor_strike') is not None: ev[k['event_ticker']].append(dict(k,tr=k.get('trades') or []))
for e,L in ev.items():
    t=pd.Timestamp(L[0]['occurrence_datetime'])-pd.Timedelta(hours=3); r=principal(L,t.timestamp()); z=e.split('-')[1][7:]; loc=next((k for k in('BC','CGY','EDM','SSK','WPG','HAM','TOR','OTT','MTL') if z.endswith(k)),None)
    if r: 
        # res: +1 si fue Más; se guarda como línea±1 (Kalshi no siempre da el marcador)
        o.append(dict(liga='CFL',id=e,t=t,temp=t.year,L=r[1],res=r[1]+(1 if r[4]['result']=='yes' else -1),qo=1/com(r[2]) if r[2] else np.nan,qu=1/com(r[3]) if r[3] else np.nan,sede='cfl'+str(loc),k=('c',loc),casa='Kalshi')); vis.add(str((t-pd.Timedelta(hours=9)).date())+''.join(sorted(z)))
pc=json.load(gzip.open(A+'d/cfl_poly_cfl.json.gz','rt')); AB=dict(edm='EDM',bc='BC',cgy='CGY',ssk='SSK',wpg='WPG',ham='HAM',tor='TOR',ott='OTT',mtl='MTL')
for q in pc:
    if q['tipo']!='ou' or not q['cerrado'] or not q['trades']: continue
    t=pd.Timestamp(q['inicio']); tt=sorted(q['trades']); i=t.timestamp(); lad={}
    for a in tt:
        if 600<=i-a[0]<=24*3600: lad[a[1]]=a[2]
    sl=q['slug'].split('-'); z=str((t-pd.Timedelta(hours=9)).date())+''.join(sorted(AB.get(sl[1],sl[1].upper())+AB.get(sl[2],sl[2].upper())))
    pf=json.loads(q['precios_finales']); 
    if not lad or z in vis or pf[0] not in('0','1'): continue
    mid=np.mean([lad['o']] if 'u' not in lad else [1-lad['u']] if 'o' not in lad else [lad['o'],1-lad['u']])
    if abs(mid-.5)<=.15: o.append(dict(liga='CFL',id='y'+q['condition'],t=t,temp=t.year,L=q['linea'],res=q['linea']+(1 if pf[0]=='1' else -1),qo=1/lad['o'] if 'o' in lad else np.nan,qu=1/lad['u'] if 'u' in lad else np.nan,sede='cfl'+AB.get(sl[2],''),k=('c',AB.get(sl[2],sl[2].upper())),casa='Polymarket'))
d=pd.DataFrame(o); d['t']=pd.to_datetime(d.t,utc=True); d['dia']=(d.t-pd.Timedelta(hours=9)).dt.strftime('%Y-%m-%d')
co={k:v for k,v in V.items()}
def kk(k):
    if k and k[0]=='ll':
        if k[3]==1: return None
        c=[j for j in V if j[0]=='c' and abs(V[j][0]-k[1])<.3 and abs(V[j][1]-k[2])<.3]; return c[0] if c else None
    return k
w=[tiempo(t,kk(k)) if t.year>=2021 else (np.nan,np.nan) for t,k in zip(d.t,d.k)]; d['dT'],d['dw']=[a[0] for a in w],[a[1] for a in w]
d=pd.concat([centro(g) for _,g in d.groupby('liga')]); d['P']=fP(d); print(d.groupby('liga').agg(n=('L','size'),tiempo=('dw','count'),L=('L','mean'),sd=('L','std'),modo=('modo',lambda s:s.value_counts().to_dict()))); d['m0']=d.liga; mete(d,'C4 fútbol americano menor')
# ---- C5 Kalshi béisbol
from precios import mlb,kalshi
Zi=np.load(A+'d/gfs_inv.npz'); F_inv=pd.to_datetime(Zi['F']); Ri=Zi['R']; pi={str(k.date()):i for i,k in enumerate(F_inv)}; di=F_inv.dayofyear.values; Gm=mlb([17]); o=[]
for s_ in('LMP','LIDOM','LVBP'):
    Kx=kalshi([f'KX{s_}GAME'],Gm); J=Kx.set_index(Kx.k.str.split('-',n=1).str[1]); E=collections.defaultdict(list)
    for l in gzip.open([f for f in __import__('glob').glob(D+'ola3_poco_vigilado/hockeybeis__kalshi_*') if 'KXLMPTOTAL' in f][0],'rt'):
        r=json.loads(l)
        if r['serie']==f'KX{s_}TOTAL': E[r['event_ticker'].split('-',1)[1]].append(r)
    for k,L in E.items():
        if k not in J.index: continue
        g=J.loc[k]; o.append((s_,k,g.t,g.sede,L))
E=collections.defaultdict(list)
for l in gzip.open(D+'ola3_poco_vigilado/hockeybeis__kalshi_KXWBCTOTAL.KXWBCGAME.jsonl.gz','rt'):
    r=json.loads(l)
    if r['serie']=='KXWBCTOTAL': E[r['event_ticker']].append(r)
from zoneinfo import ZoneInfo
def it(e):
    m=re.search(r'-(\d\d)([A-Z]{3})(\d\d)([012]\d[0-5]\d)',e); return int(pd.Timestamp(pd.to_datetime(''.join(m.groups()),format='%y%b%d%H%M'),tz=ZoneInfo('America/New_York')).timestamp()) if m else None
for k,L in E.items(): o.append(('Clásico Mundial',k,pd.Timestamp(it(k),unit='s',tz='UTC'),'wbc',L))
q=[]
for s_,k,t,sd,L in o:
    c=[]; T=t.timestamp()
    for r in L:
        v=[w for w in r['velas'] or [] if T-25*3600<=w[0]<=T-3600 and w[1] is not None and w[2] is not None]
        if v and v[-1][2]-v[-1][1]<.25 and r['result'] in('yes','no'): c.append((abs((v[-1][1]+v[-1][2])/2-.5),r['floor_strike'],v[-1][1],v[-1][2],r['result']))
    if not c: continue
    c=min(c); a=(np.nan,np.nan)
    if ('i',sd) in iv:
        i=pi.get(str((t-pd.Timedelta(hours=9)).date())); e=(np.abs((di-di[i]+183)%366-183)<=12)&(np.abs((F_inv-F_inv[i]).days)>60) if i is not None else np.zeros(1); a=(Ri[i,0,0,iv[('i',sd)]]-Ri[e,0,0,iv[('i',sd)]].mean(),np.nan) if e.sum()>=8 else a
    q.append(dict(liga=s_,id=k,t=t,temp=2026,L=c[1],res=c[1]+(1 if c[4]=='yes' else -1),qo=1/com(c[3]),qu=1/com(1-c[2]),dT=a[0],dw=np.nan,sede=sd))
d=pd.DataFrame(q); d['dia']=(d.t-pd.Timedelta(hours=9)).dt.strftime('%Y-%m-%d'); d['c']=d.groupby('liga').L.transform(lambda v:(v.sum()-v)/(len(v)-1)); d['P']=-.1448-.4397*(d.L-d.c)+.5422*d['dT'].fillna(0)/5; print(d.groupby('liga').agg(n=('L','size'),L=('L','mean'),sd=('L','std'),dT=('dT','std'))); mete(d,'C5 béisbol invierno/Clásico')
# ---- C6 interior ESPN
for cod,l in(('a WNBA','wnba'),('b Las Vegas','nba-summer-las-vegas'),('c pret. NBA','nba-pretemporada'),('d NBL','nbl'),('e univ. femenino','ncaaw'),('f hockey univ.','mens-college-hockey'),('g pret. NHL','nhl-pretemporada')):
    d=B[(B.liga==l)&B.to.notna()&B.ph.notna()].copy(); d['L'],d['res'],d['sede'],d['dia']=d.to,d.ph+d.pa,d.ven,d.d.astype(str); d['temp']=(d.t-pd.Timedelta(days=0 if l=='wnba' or 'summer' in l else 200)).dt.year; d=centro(d); d['P']=fP(d.assign(**{'dT':0.,'dw':0.}))
    for q in('qo','qu'): d[q]=d[q].where(d[q].between(1.6,2.4),1.909)
    y=d.t.dt.year
    if l=='wnba': d['fase']=np.where(y<=2021,0,np.where(y<=2023,1,2)); d['cerrado']=d.fase==2
    elif l=='nba-pretemporada': d['fase']=np.where(y<=2022,0,np.where(y<=2024,1,2)); d['cerrado']=d.fase==2
    elif l=='ncaaw': k=d.t.rank(pct=True); d['fase']=np.where(k<=.5,0,np.where(k<=.75,1,2)); d['cerrado']=d.fase==2
    print(l,d.L.mean().round(1),d.sd.mean().round(2),d.modo.value_counts().to_dict()); mete(d,'C6'+cod)
# ---- C7 Kalshi baloncesto del mundo
E=collections.defaultdict(list)
for f in 'ab':
    for l in gzip.open(D+f'basket/basket__kalshi_totales_{f}.jsonl.gz','rt'): r=json.loads(l); E[r['event_ticker']].append(r)
q=[]
for k,L in E.items():
    i=it(k)
    if i is None: continue
    r=principal([x for x in L if x.get('floor_strike') is not None and x['result'] in('yes','no')],i,des=6*3600)
    if r: t=pd.Timestamp(i,unit='s',tz='UTC'); q.append(dict(liga=L[0]['serie'],id=k,t=t,temp=2026,L=r[1],res=r[1]+(1 if r[4]['result']=='yes' else -1),qo=1/com(r[2]) if r[2] else np.nan,qu=1/com(r[3]) if r[3] else np.nan,sede=L[0]['serie']))
d=pd.DataFrame(q); d['dia']=(d.t-pd.Timedelta(hours=5)).dt.strftime('%Y-%m-%d'); d=d[d.groupby('liga').L.transform('size')>=20]; d=pd.concat([centro(g) for _,g in d.groupby('liga')]); d['P']=fP(d.assign(**{'dT':0.,'dw':0.})); mete(d,'C7 baloncesto mundo Kalshi')
T=pd.concat(O,ignore_index=True); T['cerrado']=T.cerrado.fillna(False).astype(bool); T.to_pickle(A+'d/T.pkl'); print(T.groupby('m').agg(n=('L','size'),dT=('dT','count'),dw=('dw','count'),menos=('P',lambda p:(p<=-1).sum()),mas=('P',lambda p:(p>=1).sum())))
