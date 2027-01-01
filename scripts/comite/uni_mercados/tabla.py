"""Tabla de estudio. Uso: tabla.py <salida.pkl>. Une uni_x.pkl (totales, sedes), beisuni3 (cuotas de ganador y hándicap, calendario, cajas), GFS extra y normales, y la orientación de viento_uni (x2.pkl)."""
import sys,gzip,json,glob,random,collections,numpy as np,pandas as pd
D='/home/user/ag_datos/'; M=D+'ola3_uni_mercados/'
U=pd.read_pickle(D+'trara/uni_x.pkl'); U=U[U.y>=2023].drop(columns=['ll']).reset_index(drop=True); X2=pd.read_pickle(D+'vuni/x2.pkl').drop_duplicates('id').set_index('id')
U['az']=U.id.map(X2.az); U['dv']=U.id.map(X2.dv); U['fu']=U.id.map(X2.fu)
gid=lambda i:str(i).lstrip('up'); U['gid']=U.id.map(gid)
G={}
for f in sorted(glob.glob(M+'beisuni3*.gz')):
    for l in gzip.open(f,'rt'): g=json.loads(l); G[g['id']]=g
def dec(s):
    if s in(None,'','OFF'): return np.nan
    if s in('EVEN','even'): return 2.
    try: m=float(s)
    except ValueError: return np.nan
    return np.nan if abs(m)<100 else 1+m/100 if m>0 else 1+100/abs(m)
def num(s):
    if s in('PK','pk'): return 0.
    try: return float(s)
    except (TypeError,ValueError): return np.nan
OR=['ESPN BET','DraftKings','DraftKings (old)','MGM','BetfairSportsbook','Caesars Sportsbook','Caesars Sportsbook (Colorado)','Caesars Sportsbook (New Jersey)','Caesars Sportsbook (Tennessee)','SugarHouse','Unibet','PointsBet']; rk={c:i for i,c in enumerate(OR)}; R=[]
for i in U.gid:
    g=G.get(i); r={}
    for o in sorted([o for o in (g or {}).get('od',[]) if 'live' not in o['c'].lower()],key=lambda o:rk.get(o['c'],99)):
        for k,s in(('open','a'),('close','u')):
            h,a=o['h'].get(k) or {},o['a'].get(k) or {}; mh,ma=dec(h.get('moneyLine')),dec(a.get('moneyLine'))
            if f'mh_{s}' not in r and 1<1/mh+1/ma<1.15 if mh==mh and ma==ma else False: r[f'mh_{s}'],r[f'ma_{s}']=mh,ma
            sp,sa=num(h.get('pointSpread')),num(a.get('pointSpread')); qh,qa=dec(h.get('spread')),dec(a.get('spread'))
            if f'sp_{s}' not in r and sp==sp and sa==-sp and qh==qh and qa==qa and 1<1/qh+1/qa<1.15: r[f'sp_{s}'],r[f'qsh_{s}'],r[f'qsa_{s}']=sp,qh,qa
            t=o['op' if k=='open' else 'cl'] or {}; T=num(t.get('total')); q1,q2=dec(t.get('over')),dec(t.get('under'))
            if f'to_{s}' not in r and T==T and 5<=T<=30: r[f'to_{s}']=T; ok=q1==q1 and q2==q2 and 1<1/q1+1/q2<1.15; r[f'qo_{s}'],r[f'qu_{s}']=(q1,q2) if ok else (1.87,1.87); r[f'real_{s}']=ok
    R.append(r)
C=pd.DataFrame(R,index=U.index); U=pd.concat([U.drop(columns=[c for c in C if c in U]),C],axis=1)
# --- tiempo
P=np.load(M+'part.npz'); N=np.load(M+'norm.npz'); km={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(P['lat'],P['lon']))}; pi={(r,int(f)):i for i,(r,f) in enumerate(zip(P['r'],P['f']))}
W=dict(rh=P['rh'],pr=P['pr'],gu=P['gu'],ll=P['ll'],t=P['t'],u=P['u'],v=P['v']); nd=pd.to_datetime(N['r'],format='%Y%m%d'); nh=N['f']-12; nd=nd+pd.Timedelta(days=1); ny,nj=nd.year.values,nd.dayofyear.values; NN={k:N[k] for k in('rh','pr','gu','u','v')}
Z=[np.load(f) for f in sorted(glob.glob(D+'vuni/n_*.npz'))]; zR=np.concatenate([z['R'] for z in Z]); zy,zd,zh=(np.concatenate([z[k] for z in Z]) for k in('y','dia','h')); zk={(round(float(a),2),round(float(b),2)):i for i,(a,b) in enumerate(zip(Z[0]['lat'],Z[0]['lon']))}
GF=json.load(open(D+'trara/gfs.json')); t=pd.to_datetime(U.t,utc=True); run=(t-pd.Timedelta(hours=8)).dt.normalize()-pd.Timedelta(hours=12); ff=((t.dt.round('h')-run)/pd.Timedelta(hours=1)).astype(int); o=[]; mph=2.23694
casa=U.groupby('hid')[['lat','lon']].agg(lambda s:s.mode().iloc[0] if s.notna().any() else np.nan)
for i in U.index:
    d={}; o.append(d); la,lo=U.lat[i],U.lon[i]; T=U.t[i]; H=T.hour+24*(T.hour<9.5); hh=19 if H<21 else 23; dia=(T-pd.Timedelta(hours=8)).dayofyear; g=GF.get(U.id[i])
    kv=casa.loc[U.aid[i]] if U.aid[i] in casa.index else None  # normal en casa del visitante, misma hora
    if kv is not None and kv.lat==kv.lat:
        k=zk.get((round(kv.lat,2),round(kv.lon,2)))
        if k is not None: d['tv']=np.nanmean(zR[(abs(zd-dia)<=12)&(zy!=T.year)&(zh==hh)][:,0,k])
    k=km.get((round(la,2),round(lo,2))) if la==la else None; a=pi.get((run[i].strftime('%Y%m%d'),int(ff[i]))); b=pi.get((run[i].strftime('%Y%m%d'),int(ff[i])+3))
    if k is None or a is None or b is None or g is None: continue
    m=(abs(nj-dia)<=12)&(ny!=T.year); m1=m&(nh==hh); m2=m&(nh==(23 if H<21 else 26)); d.update(rh=W['rh'][a,k],pr=W['pr'][a,k]/100,gu=W['gu'][a,k]*mph,ll=np.nanmean([W['ll'][a,k],W['ll'][b,k]])*3600,Tg=g[0],ws=np.hypot(g[1],g[2]),ws3=np.hypot(W['u'][b,k],W['v'][b,k])*mph)
    d['drh']=d['rh']-np.nanmean(NN['rh'][m1,k]); d['dpr']=d['pr']-np.nanmean(NN['pr'][m1,k])/100; d['dgu']=d['gu']-np.nanmean(NN['gu'][m1,k])*mph; z=U.az[i]
    if z==z:
        s,c=np.sin(np.radians(z)),np.cos(np.radians(z)); z0=zR[(abs(zd-dia)<=12)&(zy!=T.year)&(zh==hh)][:,:,zk[(round(la,2),round(lo,2))]]; cr=lambda u,v:u*c-v*s
        d['cru']=abs(cr(g[1],g[2])); d['dcr']=d['cru']-np.nanmean(abs(cr(z0[:,1],z0[:,2]))); d['fu3']=(W['u'][b,k]*s+W['v'][b,k]*c)*mph
        n3=np.nanmean((zR[(abs(zd-dia)<=12)&(zy!=T.year)&(zh==23)][:,1,zk[(round(la,2),round(lo,2))]]*s+zR[(abs(zd-dia)<=12)&(zy!=T.year)&(zh==23)][:,2,zk[(round(la,2),round(lo,2))]]*c)) if H<21 else np.nanmean(NN['u'][m2,k]*s+NN['v'][m2,k]*c)*mph
        d['dv3']=d['fu3']-n3
U=pd.concat([U,pd.DataFrame(o,index=U.index)],axis=1)
# --- calendario y cajas: solo partidos que empezaron antes
F=sorted([g for g in G.values() if g['fin']],key=lambda g:g['t']); hist=collections.defaultdict(list)
def nf(x):
    try: return float(x)
    except (TypeError,ValueError): return np.nan
for g in F:
    for s in('home','away'):
        e=g['eq'][s]; b=(g.get('bx') or {}).get(e['id']) or {}; pc=sum(int(x[3]) for x in b.get('pit') or [] if str(x[3] or '').isdigit()); hr=nf((b.get('bat') or {}).get('HR')); per=g['per'] or 9
        hist[e['id']].append((pd.Timestamp(g['t']),per,pc if pc>=60 else 17*per,hr))
ti=pd.to_datetime(U.t,utc=True); dl=lambda x:(x-pd.Timedelta(hours=9)).normalize(); Q=[]
for i in U.index:
    d={}; T=ti[i]; hoy=dl(T)
    for s,k in(('h',U.hid[i]),('a',U.aid[i])):
        q=[x for x in hist.get(k,[]) if x[0]<T-pd.Timedelta(minutes=30) and x[0].year==T.year]; mis=[x for x in hist.get(k,[]) if dl(x[0])==hoy]; z=[x for x in q if 1<=(hoy-dl(x[0])).days<=3]
        d['n3'+s]=len(z); d['pc'+s]=sum(x[2] for x in z)+sum(x[2] for x in q if dl(x[0])==hoy); d['ay11'+s]=any(x[1]>=11 for x in q if (hoy-dl(x[0])).days==1); d['nhoy'+s]=len(mis); d['ant'+s]=sum(dl(x[0])==hoy for x in q); hr=[x[3] for x in q if x[3]==x[3]]; d['hr'+s]=np.mean(hr) if len(hr)>=8 else np.nan; d['nj'+s]=len(q)
    Q.append(d)
U=pd.concat([U,pd.DataFrame(Q,index=U.index)],axis=1)
ids=sorted(U.hid.astype(str).unique()); res=set(random.Random(20261231).sample(ids,len(ids)//3)); U['resv']=U.hid.astype(str).isin(res); U['fase']=np.where((U.y==2026)|U.resv,3,np.where(U.y==2025,2,1)); U['dd']=(ti-pd.Timedelta(hours=8)).dt.date
U.to_pickle(sys.argv[1]); print('partidos',len(U),'· equipos',len(ids),'reservados',len(res),'· fases',U.fase.value_counts().sort_index().to_dict())
print(U[['mh_a','sp_a','to_a','az','dv','rh','drh','dpr','dgu','ll','dcr','dv3','tv','hrh','hra']].notna().groupby(U.y).sum().T.to_string()); print('dobles',(U.nhoyh>=2).sum(),'2.º',(U.anth>=1).sum(),'· fav. local gana',((U.ph>U.pa)[U.mh_a<1.6]).mean().round(3))
