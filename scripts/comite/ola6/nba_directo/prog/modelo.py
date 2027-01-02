"""Modelo de puntos que quedan (sin precios). Ajuste ≤ 2024-25. Validación dejando fuera cada temporada. → dat/mod.pkl y dat/pred.parquet"""
import pandas as pd,numpy as np,json,gzip,glob,pickle,sys,warnings; warnings.filterwarnings('ignore')
D='/home/user/ag_datos/ola6/nba_directo/'
T=pd.read_parquet(D+'dat/T.parquet')
# línea previa que falta (15-21/12/2026): ESPN pickcenter
pk={}
for f in glob.glob(D+'tmp/espn_*.jsonl.gz'):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); p=(r.get('pick') or [{}])[0]
        if p.get('overUnder'): pk[int(r['id'])]=(float(p['overUnder']),p.get('spread'))
n0=T.to.notna().mean(); c=T[T.to.notna()&T.id.isin(pk)].drop_duplicates('id'); print('ESPN pick frente a base: igual',(c.to==c.id.map(lambda i:pk[i][0])).mean(),len(c))
q=T.to.isna()&T.id.isin(pk); T.loc[q,'to']=T.id[q].map(lambda i:pk[i][0]); T.loc[q,'sp']=pd.to_numeric(T.id[q].map(lambda i:pk[i][1])); print('recuperados',T[q].id.nunique())
T['asp']=T.sp.abs(); T['to_f']=T.to*(2880-T.el)/2880; T['dp']=T.pts-T.to*T.el/2880; T['rit']=T.pos-T.m_posr*T.el*(T.to/T.m_to)**.6
T['trio0']=T.trio.isna(); T['tf']=T.r_fta_rec.fillna(T.r_fta_rec.mean()); T['tu']=T.r_fou_rec.fillna(T.r_fou_rec.mean()); T['z']=T.rem-T.to_f
T['tpost']=(T.tipo==3).astype(int); dm=T.mar+T.sp*T.el/2880; T['adm']=dm.abs(); T['fvm']=np.where(T.sp<0,T.mar,-T.mar)
for a in (3,6,10,15,20,25): T[f'am{a}']=(T.am-a).clip(lower=0)
T['tier']=T.to-T.m_to
T['sp']=T.sp.fillna(0); T=T[T.sp.notna()&T.asp.notna()&T.m_to.notna()&T.ok&T.rit.notna()&T.s3.notna()&(T.dp.abs()<60)&(T.rem>=0)]
NA=['dp','tier','am','am3','am6','am10','am15','am20','am25','asp','fvm','adm','tpost','el']
CA=['rit','s3','s2','sL','d_tpa','d_fta','d_tov','d_ore','d_pf','d_q','bon','d_upos','d_nst','d_ast','tf','tu']
FU=[x for x in NA if x!='dp']+CA
def ridge(d,F,y,w,l=30.):
    X=d[F].values.astype(float); mu,sd=X.mean(0),X.std(0)+1e-9; X=(X-mu)/sd; t=y; m=np.average(t,weights=w); xm=np.average(X,axis=0,weights=w); Xc=X-xm; b=np.linalg.solve((Xc*w[:,None]).T@Xc+l*np.eye(len(F)),(Xc*w[:,None]).T@(t-m)); return dict(F=F,mu=mu,sd=sd,xm=xm,b=b,m=m)
def pr(M,d): return M['m']+((d[M['F']].values.astype(float)-M['mu'])/M['sd']-M['xm'])@M['b']
OUT=[];MOD={}
for m in ('M1','M2','MH','M3','M4'):
    g=T[T.m==m].copy(); e=g[g.ses.between(2013,2025)]; w=lambda d:0.93**(2025-d.ses.values)
    for nm,F in (('pn',NA),('pf',FU)):
        g[nm]=np.nan; M=ridge(e,F,e.z.clip(-45,45).values,w(e)); MOD[(m,nm)]=M; g[nm]=pr(M,g)
        for s in e.ses.unique(): tr=e[e.ses!=s]; g.loc[g.ses==s,nm]=pr(ridge(tr,F,tr.z.clip(-45,45).values,w(tr)),g[g.ses==s])
    e=g[g.ses.between(2013,2025)]; r=g[g.ses>=2026]; f=lambda d,c:np.sqrt(((d.z-d[c])**2).mean())
    print(f"\n{m} n={len(e)} | error típico: línea previa sola {f(e.assign(c0=0),'c0'):.2f} · marcador {f(e,'pn'):.3f} · todo {f(e,'pf'):.3f} || 2025-27 (sin precio): marcador {f(r,'pn'):.3f} todo {f(r,'pf'):.3f} | corr (todo−marcador) con lo que falla el marcador: {np.corrcoef(e.pf-e.pn,e.z-e.pn)[0,1]:.3f} / {np.corrcoef(r.pf-r.pn,r.z-r.pn)[0,1]:.3f} | desv (todo−marcador) {(e.pf-e.pn).std():.2f}")
    M=MOD[(m,'pf')]; print('  puntos que quedan por cada desviación típica:',{a:round(float(b),2) for a,b in zip(M['F'],M['b'])}); 
    print('  por unidad:',{a:round(float(b/s),3) for a,b,s in zip(M['F'],M['b'],M['sd']) if a in('rit','s3','s2','sL','d_tpa','d_fta','d_pf','d_q','bon','d_nst','tf','tu')})
    OUT.append(g)
P=pd.concat(OUT); P.to_parquet(D+'dat/pred.parquet'); pickle.dump(MOD,open(D+'dat/mod.pkl','wb'))
