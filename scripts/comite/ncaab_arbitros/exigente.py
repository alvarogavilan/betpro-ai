# Uso: exigente.py <espn> <ncaab.pkl> <papel>
import os
a=os.path.dirname(os.path.abspath(__file__)); exec(compile(open(a+'/afinado.py').read().replace("aqui=os.path.dirname(os.path.abspath(__file__))","aqui=a"),'af','exec'))
print('\n=== EXIGENCIA')
MG=(0,4,6,8,10); K=[]
for l in open(PAP+'/picks.jsonl'):
    p=json.loads(l); lp=(p.get('linea_pre') or {}).get('total'); q=sorted((z['linea'],z['no_ask'],z['yes_ask']) for z in p.get('mercados',[]) if z.get('f')=='kalshi' and z.get('linea') and 0<(z.get('no_ask') or 0)<1 and z.get('yes_ask'))
    if len(q)<4: continue
    m=[(b+1-c)/2 for _,b,c in q]; x=[t[0] for t in q]
    if not min(m)<.5<max(m): continue
    j=np.interp(.5,np.maximum.accumulate(m),x)      # línea justa EN ESE MOMENTO: el margen se mide desde ahí
    if abs(j-lp)<=8: K.append([np.interp(j+k,x,[t[1] for t in q]) if x[0]<=j+k<=x[-1] else np.nan for k in MG])
K=np.nanmean(np.array(K),axis=0); C=dict(zip(MG,K+.07*K*(1-K))); print('precio real con comisión',{k:f'{v:.3f} (cuota {1/v:.2f})' for k,v in C.items()})
def m(x,k,c=None):
    w=(x.pts<x.to+k); n=(x.pts!=x.to+k); r=np.where(w,1/C[k]-1,np.where(n,-1,0)); d=pd.Series(r).groupby(x.fecha.values).sum(); me=pd.Series(r).groupby(x.fecha.dt.strftime('%Y-%m').values).agg(['sum','size']); me=me[me['size']>=5]; te=pd.Series(r).groupby(x.temp.values).sum()
    return f'n {len(x):4d} ({len(x)/x.temp.nunique():.0f}/temp) acierta {100*w.sum()/n.sum():.1f}% ROI {100*r.mean():+.1f}% z {r.mean()/(r.std()/len(r)**.5):.1f} · días verdes {100*(d>0).mean():.0f}% · meses {100*(me["sum"]>0).mean():.0f}% · temp {(te>0).sum()}/{len(te)}'
for q in(.10,.05,.03,.02,.01):
    u=A.p.quantile(q)
    for k in MG: print(f'{q:.0%} +{k:<2d} (pred ≤ {u:.2f}) ANTES',m(A[A.p<=u],k),'\n                      DESPUÉS',m(B[B.p<=u],k))
print('tope diario, 5 % y +4 / 10 % y +4')
for q in(.05,.10):
    u=A.p.quantile(q)
    for t in(1,2,3): f=lambda x:x[x.p<=u].sort_values('p').groupby('fecha').head(t).sort_values('fecha'); print(q,'tope',t,'ANTES',m(f(A),4),'\n        DESPUÉS',m(f(B),4))
print('\n=== TOPE REAL (las primeras del día por hora, día de España)')
H=pd.read_pickle(sys.argv[2])[['id','t']].astype({'id':str}).drop_duplicates('id').set_index('id').t
for x in(A,B):
    t=pd.to_datetime(x.id.astype(str).map(H),utc=True,errors='coerce'); x['hora']=t; x['dia']=(t.dt.tz_convert('Europe/Madrid')-pd.Timedelta(hours=8)).dt.strftime('%Y-%m-%d')
print('sin hora',A.hora.isna().mean(),B.hora.isna().mean())
for q in(.10,.05,.03):
    u=A.p.quantile(q)
    for k in(0,4):
        for t in(1,2,3,99):
            f=lambda x:x[(x.p<=u)&x.hora.notna()].sort_values('hora').groupby('dia').head(t).assign(fecha=lambda y:pd.to_datetime(y.dia))
            print(f'{q:.0%} +{k} tope {t}: ANTES',m(f(A),k),'\n     DESPUÉS',m(f(B),k))
