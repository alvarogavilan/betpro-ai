# Uso: examen.py <dir con beisuni__*.jsonl.gz> [ciego]    (PROTOCOLO.md; sin «ciego» no enseña 2026)
import sys,gzip,json,glob,re,numpy as np,pandas as pd
R=[]
for f in sorted(glob.glob(sys.argv[1]+'/beisuni__*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        g=json.loads(l); od=[o for o in g['od'] if 'live' not in o['c'].lower() and 5<=(o['to'] or 0)<=30]
        if not od: continue
        o=sorted(od,key=lambda x:(x.get('cl') is None,-(abs(x.get('qu') or 0)>0)))[0]; T=np.median([x['to'] for x in od]); o=min(od,key=lambda x:abs(x['to']-T)); d=lambda m:1+m/100 if m and m>0 else 1+100/abs(m) if m else np.nan
        pr=g.get('prev') or {}; v=lambda k,w=pr:np.mean([x for x in (w.get(k) or []) if x is not None] or [np.nan]); e=g.get('era5') or {}
        try: pts=float(g['eq']['home']['pts'])+float(g['eq']['away']['pts'])
        except Exception: continue
        R.append(dict(id=g['id'],y=int(g['d'][:4]),d=g['d'],t=g['t'],casa=o['c'],to=o['to'],qu=d(o.get('qu')),qo=d(o.get('qo')),pts=pts,per=g.get('per'),w=v('wind_speed_10m'),dirw=v('wind_direction_10m') if 0 else (pr.get('wind_direction_10m') or [np.nan])[0],T=v('temperature_2m'),ll=v('precipitation'),wm=v('wind_speed_10m',e),sede=(g['sede'] or {}).get('id') or (g['sede'] or {}).get('fullName') or 'eq'+str(g['eq']['home']['id']),nom=g['eq']['home']['nom']))
D=pd.DataFrame(R).drop_duplicates('id').sort_values('t').reset_index(drop=True); D['dirw']=D.dirw.astype(float); D['z']=D.pts-D.to
D['fuera']=D.w*np.cos(np.radians(D.dirw+180-50)); D['uO']=np.where(D.z>0,D.qo.where(D.qo.between(1.6,2.3),1.87)-1,np.where(D.z<0,-1,0)); D['uM']=np.where(D.z<0,D.qu.where(D.qu.between(1.6,2.3),1.87)-1,np.where(D.z>0,-1,0))
H={}; mem=[]; dd=pd.to_datetime(D.d)
for f,g in D.groupby('d',sort=True):
    for i in g.index:
        h=H.get(D.sede[i]); mem.append((i,h[0]*.5**((dd[i]-h[2]).days/730)/(h[1]*.5**((dd[i]-h[2]).days/730)+10) if h else np.nan))
    for i in g.index:
        a,b,c=H.get(D.sede[i],(0,0,dd[i])); w=.5**((dd[i]-c).days/730); H[D.sede[i]]=(a*w+np.clip(D.z[i],-15,15),b*w+1,dd[i])
D['mem']=pd.Series(dict(mem)); D['f']=np.where(D.y<=2024,1,np.where(D.y==2025,2,3)); CI='ciego' in sys.argv; V=D if CI else D[D.f<3]
print('partidos',D.groupby('y').size().to_dict(),'con tiempo',round(D.w.notna().mean(),2),'casas',D.casa.value_counts().head(5).to_dict()); E=D[D.f==1]
print('línea media',round(V.to.mean(),2),'residuo medio',V.groupby('y').z.mean().round(2).to_dict(),'| correlación con el residuo:',{k:round(V[[k,'z']].corr().iloc[0,1],3) for k in('fuera','w','T','mem')},'| con la línea:',{k:round(V[[k,'to']].corr().iloc[0,1],3) for k in('fuera','w','T')})
inf=lambda u:f'n {len(u):4d} {100*(u>0).sum()/max(1,(u!=0).sum()):.1f}% ROI {100*u.mean():+.1f}% z {u.mean()/(u.std()/len(u)**.5):+.2f}' if len(u)>9 else f'n {len(u)}'
q1,q9=E.mem.quantile(.1),E.mem.quantile(.9)
for n,m,l in(('todo',D.z.notna(),'uO'),('todo',D.z.notna(),'uM'),('1 fuera≥10',D.fuera>=10,'uO'),('2 dentro≥10',D.fuera<=-10,'uM'),('3 viento≥15',D.w>=15,'uO'),('4 viento≥15',D.w>=15,'uM'),('5 ≥29°',D['T']>=29,'uO'),('6 ≤10°',D['T']<=10,'uM'),('7 fuera≥8 y ≥24°',(D.fuera>=8)&(D['T']>=24),'uO'),('8 dentro≥8 y ≤15°',(D.fuera<=-8)&(D['T']<=15),'uM'),('9 pista baja',D.mem<=q1,'uM'),('10 pista alta',D.mem>=q9,'uO')):
    print(f'{n:20s} {"Más" if l=="uO" else "Menos":5s} | entreno {inf(D[l][m&(D.f==1)])} | elegir {inf(D[l][m&(D.f==2)])}'+(f' | CIEGO {inf(D[l][m&(D.f==3)])}' if CI else ''))
