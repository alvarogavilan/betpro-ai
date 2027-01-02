"""Una vez, en casa: regla.json (con los cortes del 5 %) y estado_inicial.json.gz hasta el 14/12/2026, y casos.json para comprobar contra ESPN."""
import json,gzip,pickle,numpy as np,pandas as pd,sys
A='/home/user/ag_datos/'; D=A+'ola6/vivo_ligas/'; R=json.load(open(D+'regla_masculino.json')); P=pd.read_parquet(D+'dat/pred_m.parquet'); e=P[P.ses<=2025]
for m,g in e.groupby('m'): z=R['momentos'][str(m)]; z['bajo5'],z['alto5']=float(g.E.quantile(.05)),float(g.E.quantile(.95)); z.pop('medias_365_dias')
json.dump(R,open('regla.json','w'),ensure_ascii=False,separators=(',',':'))
N=pd.read_pickle(A+'ncaab_lineas.pkl').rename(columns={'fouls':'fou'}); N['id']=N.id.astype(int); N['fecha']=pd.to_datetime(N.fecha); N=N.drop_duplicates('id').sort_values(['fecha','id'])
di=N.groupby('fecha')[['fta','fou']].agg(['sum','count']).rolling('120D',closed='left').sum(); S=dict(fta={},fou={},N={})
q={c:(di[(c,'sum')]/di[(c,'count')].where(di[(c,'count')]>100)).to_dict() for c in('fta','fou')}
for r in N.itertuples():
    rr=r.ofic_s.split('|') if isinstance(r.ofic_s,str) and r.ofic_s else []
    for c in('fta','fou'):
        x=getattr(r,c)-q[c][r.fecha]
        if x!=x: continue
        for y in rr:
            a=S[c].get(y,[0.,0.]); S[c][y]=[a[0]*.985+x,a[1]*.985+1]
            if c=='fta': S['N'][y]=S['N'].get(y,0)+1
tl=N.groupby('fecha')[['fta','fou']].agg(['sum','count']); tl={str(k.date()):[float(v) for v in x] for k,x in zip(tl.index,tl.values) if k>pd.Timestamp('2025-11-01')}
ST=['fga','fgm','tpa','tpm','fta','ftm','ore','dre','tov','pf','pts']; dias={}; li=N.set_index('id').to
for y in(2026,2027):
    z=np.load(A+f'basket_vivo/t2/m{y}.npz'); X=z['X'].astype(float); M=z['M'].astype(float); f=pd.to_datetime(z['f']); to=li.reindex(z['ids'].astype(int)).values
    for k in(10,20,30):
        s={c:X[:,k,:,i].sum(1) for i,c in enumerate(ST)}; I=X[:,20 if k>20 else 0]; U=X[:,k-5]; d=X[:,k]-U; s['q']=(X[:,k]-I)[:,:,9].sum(1); s['u']=(d[:,:,0]-d[:,:,6]+d[:,:,8]+.44*d[:,:,4]).sum(1); s['pos']=s['fga']-s['ore']+s['tov']+.44*s['fta']
        ok=(z['n']>150)&(s['tov']>0)&(s['fga']>5)&(abs(s['pts']-M[:,k].sum(1))<=3); V=pd.DataFrame({c:s[c] for c in ['tpm','tpa','fgm','fga','ftm','fta','pos','tov','ore','pf','q','u']}); V['n']=1.; V['to']=np.nan_to_num(to); V['nto']=(~np.isnan(to)).astype(float)
        for a,g in V[ok].groupby(f[ok]):
            if pd.Timestamp('2025-11-01')<a<=pd.Timestamp('2026-12-14'): dias.setdefault(str(a.date()),{})[str(k)]=[round(float(v),3) for v in g.sum()]
E=dict(ultimo='2026-12-14',dias=dias,tl=tl,**S)
with gzip.open('estado_inicial.json.gz','wt') as o: json.dump(E,o,separators=(',',':'))
T=pd.read_parquet(D+'dat/pred_m.parquet'); T=T[(T.ses==2027)&(pd.to_datetime(T.f)>='2026-12-08')&(pd.to_datetime(T.f)<='2026-12-14')]; i=np.random.default_rng(1).choice(T.id.unique(),60,replace=False); T=T[T.id.isin(i)]
json.dump([dict(id=int(r.id),f=str(r.f)[:10],m=int(r.m),E=round(float(r.E),3),to=float(r.to),sp=float(r.sp)) for r in T.itertuples()],open('casos.json','w'),separators=(',',':')); print(list(T.columns),len(T))
