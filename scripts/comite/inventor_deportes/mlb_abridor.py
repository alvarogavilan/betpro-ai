"""P53 mismo abridor contra el mismo rival en <=14 días; P60 abridor con >=110 lanzamientos en la salida anterior. Línea previa 2017-26."""
import gzip,json; from equipo import *; from equipo import B as X
D='/home/user/ag_datos/ola2_inventor_deportes/'
g=pd.DataFrame([{k:r.get(k) for k in('pk','tipo','temp','fecha','hora','loc_n','vis_n','loc_id','vis_id','pl','pv','rl','rv')} for r in map(json.loads,gzip.open(D+'partidos.jsonl.gz','rt'))]); bx={r['pk']:r for r in map(json.loads,gzip.open(D+'box.jsonl.gz','rt'))}
g=g[g.tipo.isin(['R','F','D','L','W'])&g.pl.notna()&g.pv.notna()].drop_duplicates('pk').copy(); g['t']=pd.to_datetime(g.hora,utc=True); g['f']=pd.to_datetime(g.fecha)
def np_(pk,p):
    b=bx.get(pk); 
    if not b: return np.nan
    for x in (b.get('pl') or [])+(b.get('pv') or []):
        if x[0]==p: return x[1]
    return np.nan
a=pd.concat([g[['pk','t','f','temp','pl','vis_id','rv']].set_axis(['pk','t','f','temp','p','riv','rc'],axis=1).assign(l='h'),g[['pk','t','f','temp','pv','loc_id','rl']].set_axis(['pk','t','f','temp','p','riv','rc'],axis=1).assign(l='a')]).sort_values('t')
a['np']=[np_(x,y) for x,y in zip(a.pk,a.p)]; q=a.groupby(['temp','p']); a['np1']=q.np.shift(1); a['d1']=(a.f-q.f.shift(1)).dt.days
a['m']=(q.rc.cumsum()-a.rc)/q.cumcount().replace(0,np.nan); a['n']=q.cumcount(); u=a.groupby(['temp','p','riv']).f.shift(1); a['drep']=(a.f-u).dt.days
r=a[a.n>=5]; e=r.rc-r.m; 
for n,c in(('repite rival <=14 d',r.drep<=14),('repite <=7 d',r.drep<=7),('>=110 lanz. antes',r.np1>=110),('>=115',r.np1>=115)): print('paso 1',n,'n%d carreras del rival menos media %+.2f (resto %+.2f) z%.1f'%(c.sum(),e[c].mean(),e[~c].mean(),(e[c].mean()-e[~c].mean())/(e.std()/np.sqrt(c.sum()))))
w=a.pivot(index='pk',columns='l',values=['drep','np1','d1']); w.columns=[f'{y}_{x}' for x,y in w.columns]; g=g.merge(w,left_on='pk',right_index=True)
N=lambda s:str(s).split()[-1]
x=X[X.liga=='mlb'][['t','hn','an','ph','pa']].reset_index(); x['kh']=x.hn.map(N); x['ka']=x.an.map(N); x['t']=x.t.astype('datetime64[ns, UTC]'); g['kh']=g.loc_n.map(N); g['ka']=g.vis_n.map(N); g['t']=g.t.astype('datetime64[ns, UTC]')
j=pd.merge_asof(x.sort_values('t'),g.sort_values('t')[['t','kh','ka','rl','rv','h_drep','a_drep','h_np1','a_np1']],on='t',by=['kh','ka'],direction='nearest',tolerance=pd.Timedelta('5h')); j=j[(j.ph==j.rl)&(j.pa==j.rv)].set_index('index'); print('cruzados',len(j),'de',len(x))
for c in('h_drep','a_drep','h_np1','a_np1'): X[c]=j[c]
m1=(X.h_drep<=14)|(X.a_drep<=14); m2=(X.h_drep<=14)&(X.a_drep<=14)
prueba('P53 MLB un abridor repite rival en <=14 días → Más',[(m1,'mas')]); prueba('P53b los dos repiten → Más',[(m2,'mas')])
h=X.h_np1>=110; a_=X.a_np1>=110; prueba('P60 abridor >=110 lanz. la vez anterior → Más',[(h|a_,'mas')]); prueba('P60b en contra de ese equipo',[(h&~a_,'a_ml'),(a_&~h,'h_ml')])
prueba('  control: Más en todos',[(X.liga.eq('mlb'),'mas')])
prueba('R8 MLB un abridor repite rival en <=7 días → Más',[((X.h_drep<=7)|(X.a_drep<=7),'mas')]); prueba('R8 → en contra del que repite',[((X.h_drep<=7)&~(X.a_drep<=7),'a_ml'),((X.a_drep<=7)&~(X.h_drep<=7),'h_ml')])
