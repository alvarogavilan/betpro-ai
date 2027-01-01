"""Datos del motor: normales por campo y día (todos los años del examen, 2021-25) y centro de la línea → radar-betfair/src/beisbol-primavera.json"""
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()): exec(open('examen.py').read())
DD=range(50,92); J={}
for s,q in D.groupby('sede'):
    n=[[round(v,2) if len(h)>=8 else None for v in (h.w.mean(),h['T'].mean())] for d in DD for h in [q[(q.d-d).abs()<=12]]]
    if all(x[0] is None for x in n): continue
    z=q.iloc[-1]; J[str(s)]=[z.sn,round(float(z.lat),5),round(float(z.lon),5),round(float(az[str(s)]),1),[x[0] for x in n],[x[1] for x in n]]
json.dump(dict(centro=round(float(D.to.mean()),3),dia0=50,campos=J),open('../../../radar-betfair/src/beisbol-primavera.json','w'),ensure_ascii=False,separators=(',',':')); print(len(J),'campos',sorted(v[0] for v in J.values()),'centro',D.to.mean().round(3))
m=(Q.t-pd.Timedelta(hours=8)).dt.month; print('al mes',(m.value_counts()/5).to_dict(),'últimos tres años',{k:round(v/3,1) for k,v in m[Q.y>=2023].value_counts().items()})
# el motor usa también el propio año: comprobar que la regla da casi lo mismo así
i=[(int(r0.d)-50,str(r0.sede)) for r0 in D.itertuples()]; f=lambda a,k:J[a[1]][k][a[0]] if a[1] in J and 0<=a[0]<42 and J[a[1]][k][a[0]] is not None else np.nan
D['Fm']=-0.1448-0.4397*(D.to-D.to.mean())+0.5422*(D['T']-[f(a,5) for a in i])/5+1.3194*(D.w-[f(a,4) for a in i]).clip(-20,20)/10; print('con las normales del motor',r(D[D.Fm<=-1]),{int(y):r(v) for y,v in D[D.Fm<=-1].groupby('y')},'coinciden',int(((D.Fm<=-1)&(D.F<=-1)).sum()))
json.dump([dict(t=str(x.t),sede=str(x.sede),to=x.to,T=x['T'],w=x.w,Fm=round(x.Fm,4)) for _,x in D[D.Fm.notna()].sample(40,random_state=1).iterrows()],open('/tmp/claude-0/s/121186258727/scratchpad/prim40.json','w'))
