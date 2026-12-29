"""Precio real horas antes. Uso: kalshi.py <mlb_ap.pkl.todos> <carpeta con *mlb_kalshi_*.gz> [lista.json: escribe los partidos que faltan, sin resultados]"""
import sys,io,json,gzip,glob,contextlib,pathlib
A=sys.argv[:]
with contextlib.redirect_stdout(io.StringIO()): exec(open(pathlib.Path(__file__).with_name('tumbar.py')).read())
Y=X[X.f==3].copy(); Y['s']=M[Y.index]; Y['p']=S[Y.index]; Y['t0']=pd.to_datetime(Y.hora,utc=True); Y['ny']=Y.t0.dt.tz_convert('America/New_York').dt.date.astype(str)
Y['k']=list(zip(Y.ny,Y.vis+Y['loc'])); Y=Y[~Y.k.duplicated(keep=False)]; I={k:i for i,k in Y.k.items()}; R=[]; vis=set(); mal=malr=0
for f in sorted(glob.glob(A[2]+'/*mlb_kalshi_*.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); k=(str(pd.Timestamp(r['t'],unit='s',tz='UTC').tz_convert('America/New_York').date()),r['e'].split('-')[1][11:])
        if k not in I or I[k] in vis: mal+=1; continue
        g=Y.loc[I[k]]; t0=g.t0.timestamp()
        if abs(t0-r['t'])>5400: mal+=1; continue
        vis.add(I[k])
        for h in(24,18,12,9,6,3,1):
            o=[]
            for m in r['m']:
                v=[x for x in m['v'] if x[0]<=t0-h*3600 and x[0]>t0-(h+6)*3600 and x[1] and x[2]]
                if v and m['y'] in('yes','no'):
                    b,a=float(v[-1][1]),float(v[-1][2])
                    if 0<b<a<1 and a-b<=.0601: o.append((abs((a+b)/2-.5),m['k'],b,a,m['y']))
            if not o: continue
            for ex in(0,1,2):   # línea central y una o dos carreras más segura (para Menos, más alta)
                c=[z for z in o if abs(z[1]-(min(o)[1]+ex))<.01]
                if not c: continue
                _,ka,b,a,y=c[0]
                if (y=='yes')!=(g.runs>ka): malr+=ex==0 and h==12; continue
                p=1-b; c=p+.07*p*(1-p); R.append(dict(i=I[k],h=h,ex=ex,k=ka,q=1/c,u=(y=='no')/c-1,s=g.s,temp=g.temp,ap=g.ap,fecha=g.fecha))
R=pd.DataFrame(R); n=Y[Y.temp.isin(R.temp.unique())]; print('sin cruce',mal,'resultado distinto',malr,'| señales con precio',R[R.s].i.nunique(),'de',n.s.sum(),'| por año',R[R.s].groupby('temp').i.nunique().to_dict(),'control',R[~R.s].i.nunique())
for h in(24,18,12,9,6,3,1):
    x=R[R.h==h]; c=x[x.ex==0]; print(f'{h:2d} h: señal',fm(inf(c[c.s].u)),{int(y):fm(inf(z.u)) for y,z in c[c.s].groupby('temp')},'| resto',fm(inf(c[~c.s].u)),'| línea−apertura',round((c[c.s].k-c[c.s].ap).mean(),2),'| segura +1',fm(inf(x[x.s&(x.ex==1)].u)),'cuota',x[x.s&(x.ex==1)].q.mean().round(2),'+2',fm(inf(x[x.s&(x.ex==2)].u)),x[x.s&(x.ex==2)].q.mean().round(2))
if len(A)>3:
    f=Y[(Y.temp>=2025)&~Y.index.isin(vis)]; f=f[f.s|(f.pk%4==0)]; json.dump(dict(sedes={},partidos=[[*k,float(a)] for k,a in zip(f.k,f.ap)]),open(A[3],'w')); print('faltan',len(f),'señal',f.s.sum())
