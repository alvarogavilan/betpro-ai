"""T.pkl = apuestas de los siete métodos con sus variables; A.pkl = TODOS los partidos de cada deporte (línea, resultado, cuota). Las señales salen de ola4/importe/tablas.py y de ola5/adelantador."""
import os,sys,io,json,gzip,glob,contextlib,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
W='/home/user/ag_datos/ola6/escalones/'; C='/home/user/betpro-ai/scripts/comite/'; AD='/home/user/ag_datos/'; SC='/tmp/claude-0/s/121186258727/scratchpad/'; O=[]; A={}
IMP=pd.read_pickle(AD+'ola4/importe/T.pkl')   # apuestas ya reproducidas de los métodos aprobados
V=['m','id','dia','y','lin','pts','lado','q']
def pon(d,**k): d=d.copy(); O.append(d); print(f"{d.m.iat[0]:10s} n {len(d):5d} ROI línea publicada {100*np.where((d.pts-d.lin)*d.lado>0,d.q-1,np.where(d.pts==d.lin,0,-1)).mean():+.1f} % | años",d.groupby('y').size().to_dict())
dec=lambda a:np.where(a>0,1+a/100,np.where(a<0,1-100/a,np.nan))
# 1 viento NFL
g=pd.read_csv(AD+'gefs/games.csv',low_memory=False).drop_duplicates('game_id').set_index('game_id'); g2=pd.read_csv(SC+'nvp/games.csv',low_memory=False).drop_duplicates('game_id').set_index('game_id')
v=IMP[IMP.m=='viento'].copy(); v['hand']=g2.spread_line.reindex(v.id).abs().values; v['viento']=v.s; oo=pd.Series(dec(g2.over_odds.reindex(v.id).astype(float).values)); uu=pd.Series(dec(g2.under_odds.reindex(v.id).astype(float).values)); v['mo']=(1/oo+1/uu).values; pon(v)
n=g2[g2.total_line.notna()&g2.total.notna()&(g2.season>=2006)]; A['viento']=pd.DataFrame(dict(y=n.season,lin=n.total_line,pts=n.total,hand=n.spread_line.abs()))
# 2 calor: 2011-19 (GEFS, apertura SBR) de ola4; 2021-26 con el empuje del motor (temperatura y viento) y apertura de Bet365 (ESPN en 2026)
c=IMP[(IMP.m=='calor')&(IMP.y<=2019)].copy(); c['tr']=c.s; c['vr']=np.nan; M=pd.read_pickle(AD+'ola5/adelantador/m1_tiempo.pkl')
M['lin']=np.where(M.temp<=2025,M.ap,M.eap); M['q']=np.where(M.temp<=2025,M.ao,M.eqo); M['mo']=1/M.q+1/np.where(M.temp<=2025,M.au,M.equ); M=M[M.lin.between(5,16)&M.pts.notna()] if 'pts' in M else M[M.lin.between(5,16)&M.runs.notna()]; M['q']=M.q.where(M.q.between(1.6,2.4)).fillna(1.89)
k=M[M.C>=.1522]; c2=pd.DataFrame(dict(m='calor',id=k.pk.astype(str).values,dia=pd.to_datetime(k.fecha).dt.strftime('%Y-%m-%d').values,y=k.temp.values,lin=k.lin.values,pts=k.runs.values,lado=1,q=k.q.values,tr=k['dt'].values,vr=k.dw.values,mo=k.mo.values)); pon(pd.concat([c,c2],ignore_index=True))
F=pd.read_pickle(AD+'trara/f1.pkl'); f=F[F.temp<=2019]; A['calor']=pd.concat([pd.DataFrame(dict(y=f.temp,lin=f.ap,pts=f.runs)),pd.DataFrame(dict(y=M.temp,lin=M.lin,pts=M.runs,tr=M['dt'],vr=M.dw))],ignore_index=True).dropna(subset=['lin','pts'])
# 3-5 universitario
U=pd.read_pickle(AD+'trara/uni_x.pkl'); U=U[U.op.notna()&U.pts.notna()]; A['uni']=pd.DataFrame(dict(y=U.y,lin=U.op,pts=U.pts,tr=U.x)); E=pd.concat([pd.read_pickle(AD+f) for f in('vuni/x2.pkl','ola3_campos67/x3.pkl','campos33/x14.pkl')]).drop_duplicates('id'); E['vr']=E.dv; E['tr2']=E.dt/1.8
au=pd.read_pickle(AD+'ola4/auditor/uni.pkl'); au['k']=au.id.astype(str); au=au.drop_duplicates('k').set_index('k'); ov=(1/au.ao+1/au.au)
for m in('raro','contra','suma'):
    d=IMP[IMP.m==m].copy(); e=E.drop_duplicates('id').set_index('id'); d['vr']=e.vr.reindex(d.id).values; d['tr']=(-d.s if m=='raro' else e.tr2.reindex(d.id).values); d['mo']=np.where(d.real,ov.reindex(d.id.str.lstrip('up')).values,1.0695); pon(d)
A['uni_rango']=E[E.op.notna()][['op','vr','tr2']]
# 6 primavera
os.chdir(C+'linea_rara_primavera'); H={}
with contextlib.redirect_stdout(io.StringIO()): exec(open('examen.py').read(),H)
os.chdir(W); D=H['D']; D['pts']=D.gl+D.gv; D['cen']=H['c']; d=D[D.F<=-1]; pon(pd.DataFrame(dict(m='primavera',id=d.id.astype(str).values,dia=pd.to_datetime(pd.Series(d.dia.astype(str).values)).dt.strftime('%Y-%m-%d').values,y=d.y.values,lin=d.to.values,pts=d.pts.values,lado=-1,q=d.qu.values,mo=(1/d.qu+1/d.qo).values if 'qo' in d else np.nan,dl=(d.to-d.cen).values,tr=d['dt'].values,vr=d.dw.values,s=-d.F.values)))
A['primavera']=pd.DataFrame(dict(y=D.y,lin=D.to,pts=D.pts))
# 7 gran favorito
sys.path.insert(0,C+'estudios_eeuu'); import comun; c=comun.cfb(); c['I']=(c['T']-c.H.abs())/2; c=c[c.uO.notna()]; d=c[c.I<=7]; x=IMP[IMP.m=='cero'].set_index('id'); d=d.set_index('gid').loc[x.index]; x=x.reset_index(); x['hand']=d.H.abs().values; x['deb']=d.I.values; x['mo']=(1/d.q1o+1/d.q1u).values; x['eq']=(d.h.astype(str)+'|'+d.a.astype(str)).values; pon(x)
A['cero']=pd.DataFrame(dict(y=c.temp,lin=c['T'],pts=c.pts,hand=c.H.abs(),deb=c.I))
T=pd.concat(O,ignore_index=True); T.to_pickle('T.pkl'); pd.to_pickle(A,'A.pkl'); print({k:len(v) for k,v in A.items()}); print([c for c in comun.cfb().columns][:60])
