"""Anexo B2: la regla congelada con la previsión de la víspera (B2a) y a precio real de Kalshi (B2b). Uso: python3 mlb_b2.py <mlb_ap.pkl> <dir datos>"""
import sys,os,json,gzip,glob,re,numpy as np,pandas as pd
J=pd.read_pickle(sys.argv[1]); D=sys.argv[2]; CO=J[J.f==1].pm.quantile(.95); A=os.path.dirname(os.path.abspath(__file__))
X=lambda o,t:np.c_[np.ones(len(o)),o,t]; b,_,_,_=np.linalg.lstsq(X(J.out,J.ta),J.pm,rcond=None); assert abs(X(J.out,J.ta)@b-J.pm).max()<1e-6
OR={int(k):(v['orient'] if isinstance(v,dict) else v) for k,v in json.load(open(os.path.join(A,'..','mlb_fisico','orientacion_estadios.json'))).items() if v is not None}
P=json.load(gzip.open(D+'/verano__mlb_previa.json.gz','rt')); d=J[J.temp>=2024].copy(); d['nor']=d.tf-d.ta; ix={k:{t:i for i,t in enumerate(v['time'])} for k,v in P.items() if v.get('time')}
for n in(1,2):
    tp=[];ou=[]
    for v,y,t in zip(d.venue,d.temp,d.t):
        k=f'{int(v)},{y}'; i=ix.get(k,{}).get(t.floor('h').strftime('%Y-%m-%dT%H:00')); g=lambda c:np.nan if i is None or P[k][f'{c}_previous_day{n}'][i] is None else P[k][f'{c}_previous_day{n}'][i]
        T,w,a=g('temperature_2m'),g('wind_speed_10m'),g('wind_direction_10m'); tp.append(T*9/5+32); ou.append(w*np.cos(np.radians(a+180-OR.get(int(v),np.nan))))
    d[f'T{n}'],d[f'o{n}']=tp,ou; d[f'pm{n}']=X(d[f'o{n}'],d[f'T{n}']-d.nor)@b
def inf(u): u=np.asarray(u,float); return f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):4.1f}% {100*u.mean():+5.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
print('sin previsión de la víspera',d.pm1.isna().groupby(d.temp).mean().round(3).to_dict(),'corr temp víspera-oficial',d.T1.corr(d.w_temp).round(3),'sesgo',(d.T1-d.w_temp).mean().round(2))
print('B2a referencia (previsión archivada)',inf(d[d.pm>=CO].uM))
for n in(1,2):
    s=d[f'pm{n}']>=CO; print(f'B2a previsión {n} día(s) antes',inf(d[s].uM),{int(y):inf(x.uM) for y,x in d[s].groupby('temp')}); 
    if n==1:
        print('  jun-ago',inf(d[s&d.mes.between(6,8)].uM),'| cuota −3 %',inf(np.where(d[s].uM>0,d[s].qo*.97-1,d[s].uM)),'| media carrera peor',inf(np.where(d[s].runs>d[s].ap+.5,d[s].qo-1,np.where(d[s].runs<d[s].ap+.5,-1,0))),'| al cierre',inf(np.where(d[s].runs>d[s].ci,d[s].c_mas.fillna(1.9)-1,np.where(d[s].runs<d[s].ci,-1,0))),'| movimiento',d[s].mov.mean().round(2))
        for q in(.9,.93,.97): print(f'  vecino p{q}',inf(d[d.pm1>=J[J.f==1].pm.quantile(q)].uM))
        for c in('fecha','loc'): z=d[s]; h=z.groupby(c).uM.sum().nlargest(3).index; print('  sin 3 mejores',c,inf(z[~z[c].isin(h)].uM))
d.to_pickle(D+'/mlb_b2.pkl')
fs=sorted(glob.glob(D+'/verano__mlb_kalshi_*.gz'))
if not fs: sys.exit()
M={(str(t.tz_convert('America/New_York').date()),v+l):i for i,t,v,l in zip(d.index,d.t,d.vis,d['loc'])}; dup=pd.Series([(str(t.tz_convert('America/New_York').date()),v+l) for t,v,l in zip(d.t,d.vis,d['loc'])]).duplicated(keep=False).sum(); print('dobles jornadas (fuera)',dup); q=pd.Series(list(zip(d.t.dt.tz_convert('America/New_York').dt.date.astype(str),d.vis+d['loc']))); M={k:v for k,v in M.items() if k not in set(q[q.duplicated(keep=False)])}; malr=0
R=[]; mal=0
for f in fs:
    for l in gzip.open(f,'rt'):
        r=json.loads(l); s=r['e'].split('-')[1]; k=(str(pd.Timestamp(r['t'],unit='s',tz='UTC').tz_convert('America/New_York').date()),s[11:])
        if k not in M: mal+=1; continue
        g=d.loc[M[k]]; t0=g.t.timestamp()
        if abs(t0-r['t'])>5400: mal+=1; continue
        for h in(24,18,12,6,3,1):
            o=[]
            for m in r['m']:
                v=[x for x in m['v'] if x[0]<=t0-h*3600 and x[0]>t0-(h+6)*3600 and x[1] and x[2]]
                if v and m['y'] in('yes','no'):
                    bi,a=float(v[-1][1]),float(v[-1][2])
                    if 0<bi<a<1 and a-bi<=.0601: o.append((abs((a+bi)/2-.5),m['k'],bi,a,m['y']))
            if o:
                _,ka,bi,a,y=min(o)
                if (y=='yes')!=(g.runs>ka): malr+=1; print('resultado distinto, fuera',r['e'],y,g.runs,ka) if h==12 else None; continue
                c=a+.07*a*(1-a); R.append(dict(i=M[k],h=h,k=ka,a=a,esp=a-bi,u=(y=='yes')/c-1,temp=g.temp,mes=g.mes,s=g.pm1>=CO,s0=g.pm>=CO,pm1=g.pm1,fecha=g.fecha,ap=g.ap))
R=pd.DataFrame(R); print('eventos sin cruce',mal,'cruzados',R.i.nunique(),'por año',R.groupby('temp').i.nunique().to_dict())
for h in(24,18,12,6,3,1):
    x=R[R.h==h]; print(f'B2b {h:2d} h antes: señal',inf(x[x.s].u),{int(y):inf(z.u) for y,z in x[x.s].groupby('temp')},'| control',inf(x[~x.s&(x.pm1<.09)].u),'| línea−apertura',(x[x.s].k-x[x.s].ap).mean().round(2),'horquilla',x[x.s].esp.mean().round(3))
x=R[(R.h==12)&R.s]; print('jun-ago',inf(x[x.mes.between(6,8)].u))
