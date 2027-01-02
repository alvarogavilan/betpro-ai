"""Pruebas para tumbar el resultado del masculino (DESPUÉS de abrir; no aprueban nada, solo pueden quitar)."""
import sys,gzip,json,glob,pickle,bisect,numpy as np,pandas as pd; sys.dont_write_bytecode=True; sys.path.insert(0,'/home/user/ag_datos/ola6/vivo_ligas/prog'); from examen import *; from examen import primera,precio,paga,est
from modelo_f import ridge,pr,NA,CA
f=lambda x:'n %4d ROI %+5.1f%% z %+4.2f'%est(x.u.values,x.dia.values); T=pd.read_parquet(D+'dat/T.parquet'); M=T[T.liga=='m'].copy().reset_index(drop=True); R=primera(M)
print('1 otros precios: los de c_kalshi.pkl (programa antiguo, mercado de la 2.ª parte al descanso) con MI señal del minuto 20')
k=pd.read_pickle(A+'cruces/c_kalshi.pkl'); k['id']=k.id.astype(int); h=M[M.m==20].merge(k[['id','mas','men','pm']],on='id'); h['u']=np.where(h.s>0,h.mas,h.men); print('  ',f(h[(h.s!=0)&h.u.notna()]),'| Más',f(h[(h.s>0)&h.u.notna()]),'| Menos',f(h[(h.s<0)&h.u.notna()]),'| corr(E, modelo antiguo)',round(h[['E','pm']].corr().iloc[0,1],2))
print('2 por extremo de E (todas las fotos, sin elegir la primera)')
P=pd.read_parquet(D+'dat/pred_m.parquet'); e=P[P.ses<=2025]
for lo,hi in ((0,.05),(.05,.1),(.1,.15),(.15,.2),(.2,.3)):
    x=M.copy(); q={m:(g.E.quantile([lo,hi]).values,g.E.quantile([1-hi,1-lo]).values) for m,g in e.groupby('m')}; a=np.array([[*q[m][0],*q[m][1]] for m in x.m]); x['s']=np.where((x.E>a[:,2])&((x.E<=a[:,3])|(lo==0)),1,np.where((x.E<=a[:,1])&((x.E>a[:,0])|(lo==0)),-1,0)); print(f'   {lo:.0%}-{hi:.0%}',f(primera(x)))
print('3 barajar E entre partidos del mismo mes y momento'); r=np.random.default_rng(3); o=[]; M['mes']=M.dia.str[:7]; ix=list(M.groupby(['mes','m']).indices.values()); real=R.u.mean(); pm,pl=paga(M,pd.Series(1,M.index)),paga(M,pd.Series(-1,M.index)); ids=M.id.values; mm=M.m.values; od=np.lexsort((mm,ids))
for _ in range(1000):
    s=M.s.values.copy()
    for i in ix: s[i]=s[r.permutation(i)]
    u=np.where(s>0,pm,np.where(s<0,pl,np.nan))[od]; kk=~np.isnan(u); d=pd.Series(u[kk]).groupby(ids[od][kk]).first(); o.append(d.mean())
print('   media',round(np.mean(o)*100,1),'% · iguala o supera',sum(v>=real for v in o),'de 1000')
print('4 sin árbitros / sin puntería / solo ritmo (reajustado antes de 2025-26)'); 
for n,ca in (('sin árbitros',[c for c in CA if c not in('tf','tu')]),('sin faltas ni árbitros',['rit','s3','s2','sL','d_tpa','d_tov','d_ore','d_upos']),('solo ritmo',['rit'])):
    x=M.copy()
    for m in (10,20,30):
        t=e[e.m==m]; w=.93**(2025-t.ses.values.astype(float)); z=t.z.clip(-45,45).values; a,b=ridge(t,['dp']+NA,z,w),ridge(t,['dp']+NA+ca,z,w); E=pr(b,t)-pr(a,t); lo,hi=np.quantile(E,[.1,.9]); i=x.m==m; v=pr(b,x[i])-pr(a,x[i]); x.loc[i,'s']=np.where(v>=hi,1,np.where(v<=lo,-1,0))
    print('   ',n,f(primera(x)))
print('5 por temporada',{t:f(R[R.ses==t]) for t in (2026,2027)}); print('  momentos dentro de la regla',{m:f(R[R.m==m]) for m in (10,20,30)}); print('  sin las 3 mejores jornadas',f(R[~R.dia.isin(R.groupby('dia').u.sum().nlargest(3).index)]))
print('6 parte no mirada antes: sin descanso (min 10 y 30)',f(primera(M[M.m!=20])),'| y sin partidos de reglas activas',f(primera(M[(M.m!=20)&~M.activa&~M.desc])))
q=pd.qcut(R.v,3,labels=['poco','medio','mucho']); print('7 por volumen de los 10 min antes',{a:f(R[q==a])+f' mediana {R.v[q==a].median():.0f} contratos' for a in('poco','medio','mucho')}); print('  horquilla media ¢',(R.a2-R.b2).mean().round(2),'| con 1 ¢ peor',f(R.assign(u=[np.nan if p!=p else (1/(p+.01+.07*(p+.01)*(.99-p))-1 if g>0 else -1.) for p,g in zip(R.p,R.u)])))
print('8 comprar más tarde'); H=pd.read_pickle(A+'basket_vivo/h_m.pkl'); K={r.ev+'-'+str(r.L):0 for r in R.itertuples()}; VE={}
for g in glob.glob(A+'basket_vivo/k/bvivo__KXNCAAMBTOTAL_*.gz'):
    for s in gzip.open(g,'rt'):
        z=json.loads(s); a=z['k'].rsplit('-',1)[0]+'-'+str(float(z['L'] or 0))
        if a in K: VE[a]=([x[0] for x in z['m']],z['m'])
for ret in (30,90,150,210,300,420,600):
    u=[]
    for r_ in R.itertuples():
        t,v=VE[r_.ev+'-'+str(r_.L)]; j=bisect.bisect_right(t,-(-(r_.w+ret)//60)*60)-1; b,a=v[j][1],v[j][2]; p=np.nan if a is None or b is None or a-b>5 else (a if r_.s>0 else 100-b)/100; u.append(np.nan if not .05<=p<=.95 else ((1/(p+.07*p*(1-p))-1) if bool(r_.y)==(r_.s>0) else -1.))
    R['u_']=u; print(f'   {ret:3d} s',f(R.assign(u=u)),'| solo descanso',f(R[R.m==20].assign(u=R.u_[R.m==20])),'| min 10',f(R[R.m==10].assign(u=R.u_[R.m==10])))
