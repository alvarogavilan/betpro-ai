"""Tabla única de apuestas de los once métodos: T.pkl (m,id,dia,y,s,lin,pts,lado,q,u,post,real) y K.pkl (residuos de los partidos sin señal)."""
import os,sys,io,json,gzip,glob,contextlib,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
W='/home/user/ag_datos/ola4/importe/'; C='/home/user/betpro-ai/scripts/comite/'; AD='/home/user/ag_datos/'; SC='/tmp/claude-0/s/121186258727/scratchpad/'; O=[]; K={}
def pon(m,d,dia,y,s,lin,pts,lado,q,post,real,alt=None,qalt=None,ident=None):
    f=pd.DataFrame(dict(m=m,id=(d.index if ident is None else ident),dia=pd.to_datetime(pd.Series(np.asarray(dia))).dt.strftime('%Y-%m-%d').values,y=np.asarray(y),s=np.asarray(s,float),lin=np.asarray(lin,float),pts=np.asarray(pts,float),lado=lado,q=np.asarray(q,float),post=np.asarray(post),real=np.asarray(real)))
    f['alt']=np.nan if alt is None else np.asarray(alt,float); f['qalt']=np.nan if qalt is None else np.asarray(qalt,float)
    z=(f.pts-f.lin)*lado; f['u']=np.where(z>0,f.q-1,np.where(z<0,-1.,0.)); O.append(f); print(f'{m:10s} n {len(f):5d} ROI {100*f.u.mean():+.1f} %  entreno {int((~f.post).sum())} posterior {int(f.post.sum())}  cuota real {f.real.mean():.0%} media {f.q.mean():.3f}')
# 1. viento NFL
G=AD+'gefs'; sys.argv=['x',G]; X={'__file__':C+'viento_reforecast/examen.py','__name__':'x'}; exec(open(C+'viento_reforecast/examen.py').read(),X); N=X['N'].dropna(subset=['f1','f2']).copy()
dec=lambda a:np.where(a>0,1+a/100,np.where(a<0,1-100/a,np.nan)); g=pd.read_csv(SC+'nvp/games.csv',low_memory=False).drop_duplicates('game_id').set_index('game_id'); qn=lambda ix:pd.Series(dec(g.under_odds.reindex(ix).astype(float).values),ix).pipe(lambda q:q.where(q.between(1.6,2.3)))
N['gd']=g.gameday.reindex(N.index); N['q']=qn(N.index); N['s']=N[['f1','f2']].min(axis=1); N=N[N.ci.notna()&N.pts.notna()]; a=N[N.s>=10]; K['viento']=(N[N.s<10].pts-N[N.s<10].ci).values
R=[]
for l in gzip.open(SC+'nvp/runs.jsonl.gz','rt'): r=json.loads(l); h=r.get('h') or {}; R.append((r['game_id'],*[(h.get(f'wind_speed_10m_previous_day{k}') or [None])[0] for k in(2,1)]))
P=pd.DataFrame(R,columns=['g','d2','d1']).set_index('g').astype(float).join(g[['season','gameday','total','total_line','roof','location']]).dropna(subset=['total','total_line','d2','d1']); P=P[P.roof.isin(['outdoors','open'])&(P.location=='Home')]; P['q']=qn(P.index); P['s']=P[['d1','d2']].min(axis=1); b=P[P.s>=10]
print('Open-Meteo',P.season.min(),P.season.max(),len(P)); Z=pd.DataFrame(dict(dia=list(a.gd)+list(b.gameday),y=list(a.y)+list(b.season),s=list(a.s)+list(b.s),l=list(a.ci)+list(b.total_line),p=list(a.pts)+list(b.total),q=list(a.q)+list(b.q),alt=list(a.ap)+[np.nan]*len(b)),index=list(a.index)+list(b.index)); pon('viento',Z,Z.dia,Z.y,Z.s,Z.l,Z.p,-1,Z.q.fillna(1.87),Z.y>=2013,Z.q.notna(),Z.alt)
# 2. árbitros
A=pd.read_pickle(W+'arb.pkl'); d=A[A.sel]; pon('arbitros',d,d.fecha,d.temp,-d.p,d.to,d.pts,-1,d.q,d.post,(d.q-1.909).abs()>.002,ident=d.id.values); k=A[~A.sel]; K['arbitros']=(k.pts-k.to).values; idarb=set(d.id.astype(str))
# 3. pista
src=open(C+'auditor/base.py').read().split("S='/tmp")[0]+open(C+'auditor/base.py').read().split("ncaab.pkl'\n")[1]; B={'S':W+'crudo/','NCAAB':'/home/user/datos_bh/ncaab.pkl'}; exec(src,B); D,_=B['datos'](); val=D.to.between(90,220)&(D.pts>=70); D['q']=D.qu.where(D.qu.between(1.6,2.3),1.909); D['z']=(D.pts-D.to).clip(-45,45); us=(val&D.neu.astype(bool)&D.sede.notna()).values
D['m']=B['memoria'](D,D.z.values,D.sede.astype(str).values,us); d=D[D.m<=-3.19]; pon('pista',d,d.dia,d.temp,-d.m,d.to,d.pts,-1,d.q,d.temp>=2020,(d.q-1.909).abs()>.002,d.too.where(d.too.between(90,220)),ident=d.id.values); k=D[us&(D.m>-3.19)]; K['pista']=(k.pts-k.to).values
# 4. descanso: SBR y Kalshi
d=pd.read_pickle(W+'des.pkl'); e=d[d.sel]; h=pd.read_pickle(W+'desk.pkl'); j=h[h.sel&h.u0.notna()]; Z=pd.concat([pd.DataFrame(dict(id=e.id,f=e.fecha,y=e.temp,s=e.pm+e.trio/2,l=0.,p=e.z,q=1/1.1+1,post=e.temp>=2015,real=False)),pd.DataFrame(dict(id=j.id,f=j.fecha,y=np.where(j.fecha<'2026-08-01',2025,2026),s=j.pm+j.trio/2,l=0.,p=np.where(j.g0>0,1,-1),q=1/(j.p0+.07*j.p0*(1-j.p0)),post=True,real=True))]); pon('descanso',Z,Z.f,Z.y,Z.s,Z.l,Z.p,1,Z.q,Z.post,Z.real,ident=Z.id.values); K['descanso']=pd.concat([d[~d.sel].z,h[~h.sel].z]).dropna().values
# 5-6. calor y vuelo MLB
T=pd.read_pickle(AD+'verano/mlb_ap.pkl.todos'); T=T[(T.tipo=='R')&T.ab&(T.sched_ent!=7)].copy(); gg=T.groupby(['venue','mes','temp']).w_temp.agg(['sum','count']).reset_index(); NN={}
for (v,m),x in gg.groupby(['venue','mes']):
    for y in range(2010,2027): p=x[x.temp<y]; NN[v,m,y]=p['sum'].sum()/p['count'].sum() if p['count'].sum()>=15 else np.nan
C1=json.load(open(G+'/mlb1.json')); C2={}; [C2.update(json.load(open(f))) for f in glob.glob(AD+'mlb_gfs/20*.json')]; L=[]
for ys,f in((range(2010,2020),lambda i:C1.get(f'{i}|1',[np.nan])[0]),(range(2021,2027),lambda i:C2.get(str(i),np.nan))):
    Q=T[T.temp.isin(ys)].copy(); Q['T']=[f(i) for i in Q.pk]; Q['e']=Q['T']-Q.w_temp; s=Q.groupby(['venue','temp']).e.agg(['sum','count']); t=s.groupby('venue').sum(); nor=np.array([NN.get(q,np.nan) for q in zip(Q.venue,Q.mes,Q.temp)])
    ses=np.array([(t.loc[v,'sum']-s.loc[(v,y),'sum'])/max(1,t.loc[v,'count']-s.loc[(v,y),'count']) if t.loc[v,'count']>s.loc[(v,y),'count'] else 0. for v,y in zip(Q.venue,Q.temp)]); Q['x']=Q['T']-ses-nor; L.append(Q[Q.ap.between(5,16)])
M=pd.concat(L); ca=M[M.x>=14.1]; pon('calor',ca,ca.fecha,ca.temp,ca.x,ca.ap,ca.runs,1,ca.qo.fillna(1.89),ca.temp>=2016,ca.qo.notna(),ca.ci,ca.c_mas,ident=ca.pk.values)
F=pd.read_pickle(AD+'trara/f1.pkl'); hi=F[F.per=='2011-19'].I.quantile(.95); v=F[(F.I>=hi)&~F.pk.isin(ca.pk)]; pon('vuelo',v,v.fecha,v.temp,v.I,v.ap,v.runs,1,v.qo.fillna(1.89),v.temp>=2016,v.qo.notna(),v.ci,v.c_mas,ident=v.pk.values); k=F[(F.I<hi)&~F.pk.isin(ca.pk)]; K['calor']=K['vuelo']=(k.runs-k.ap).values; M[['pk','x']].merge(F[['pk','I']],how='outer').to_pickle(W+'mlb_s.pkl')
# 7-9. universitario
U=pd.read_pickle(AD+'trara/uni_x.pkl'); au=pd.read_pickle(AD+'ola4/auditor/uni.pkl'); au['k']=au.id.astype(str); au=au.drop_duplicates('k').set_index('k'); par=(1/au.ao+1/au.au).between(1,1.15); parf=(1/au.fo+1/au.fu).between(1,1.15)
def cu(d): i=d.id.str.lstrip('up'); return i.map(au.au.where(par&au.au.between(1.5,2.6))).where(i.map(au.La).values==d.op.values),i.map(au.fin.where(parf)),i.map(au.fu.where(parf))
U=U[U.op.notna()&U.x.notna()&U.pts.notna()]; d=U[U.x<=-7.8]; q,lf,qf=cu(d); loc=lambda d:(d.t-pd.Timedelta(hours=8)).dt.strftime('%Y-%m-%d'); pon('raro',d,loc(d),d.y,-d.x,d.op,d.pts,-1,q.fillna(1.87),d.y>=2025,q.notna(),lf,qf,ident=d.id.values); ir=set(d.id)
E=pd.concat([pd.read_pickle(AD+f) for f in('vuni/x2.pkl','ola3_campos67/x3.pkl','campos33/x14.pkl')]).drop_duplicates('id'); E=E[E.op.notna()&E.dv.notna()&E.dt.notna()&E.pts.notna()].copy(); E['S']=E.dv/10+E.dt/1.8/7.8
d=E[(E.dv<=-10)&~E.id.isin(ir)]; q,lf,qf=cu(d); pon('contra',d,loc(d),d.y,-d.dv,d.op,d.pts,-1,q.fillna(1.87),d.y>=2025,q.notna(),lf,qf,ident=d.id.values); ic=set(d.id)
d=E[(E.S<=-1)&(E.dv>-10)&(E.dt/1.8>-7.8)&~E.id.isin(ir)]; q,lf,qf=cu(d); pon('suma',d,loc(d),d.y,-d.S,d.op,d.pts,-1,q.fillna(1.87),d.y>=2025,q.notna(),lf,qf,ident=d.id.values); k=U[~U.id.isin(ir|ic|set(d.id))]; K['raro']=K['contra']=K['suma']=(k.pts-k.op).values
# 10. pretemporada MLB
os.chdir(C+'linea_rara_primavera'); H={}
with contextlib.redirect_stdout(io.StringIO()): exec(open('examen.py').read(),H)
os.chdir(W); D=H['D']; D['pts']=D.gl+D.gv; d=D[D.F<=-1]; pon('primavera',d,d.dia,d.y,-d.F,d.to,d.pts,-1,d.qu,d.y>=2023,d.qu.notna(),ident=d.id.values); k=D[D.F>-1]; K['primavera']=(k.pts-k.to).values
# 11. gran favorito
sys.path.insert(0,C+'estudios_eeuu'); import comun; c=comun.cfb(); c['I']=(c['T']-c.H.abs())/2; c=c[c.uO.notna()]; d=c[c.I<=7]; pon('cero',d,d.D,d.temp,-d.I,d['T'],d.pts,1,d.q1o,d.temp>=2020,(d.q1o-1.909).abs()>.002,ident=d.gid.values); k=c[(c.I>7)&(c.H.abs()>=21)]; K['cero']=(k.pts-k['T']).values
T=pd.concat(O,ignore_index=True); T.to_pickle(W+'T.pkl'); pd.to_pickle(K,W+'K.pkl'); print(T.groupby('m').agg(n=('u','size'),roi=('u','mean'),y0=('y','min'),y1=('y','max'),nans=('s',lambda x:x.isna().sum())))
