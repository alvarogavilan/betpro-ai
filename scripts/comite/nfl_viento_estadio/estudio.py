"""Uso: python3 estudio.py <dir con games.csv, era5.jsonl.gz, prev.jsonl.gz>"""
import sys,gzip,json,numpy as np,pandas as pd
D=sys.argv[1]+'/'; jl=lambda n:{r['game_id']:r['h'] for r in map(json.loads,gzip.open(D+n,'rt')) if r.get('h')}
G=pd.read_csv(D+'games.csv',low_memory=False); G=G[(G.season>=2006)&G.total.notna()&G.total_line.notna()&(G.location=='Home')&G.roof.isin(['outdoors','open'])].copy(); E,P=jl('era5.jsonl.gz'),jl('prev.jsonl.gz')
def rasgo(h): 
    try: return h['wind_speed_10m'][0],h['wind_gusts_10m'][0]
    except Exception: return None,None
for n,T in(('e',E),('p',P)): G[n+'v'],G[n+'g']=zip(*[rasgo(T.get(i)) for i in G.game_id])
G=G.apply(lambda c:pd.to_numeric(c) if c.name in('ev','eg','pv','pg','wind') else c); G['x']=np.where(G.total<G.total_line,.87,np.where(G.total==G.total_line,0,-1.))
print('partidos',len(G),'medido',G.wind.notna().sum(),'ERA5',G.ev.notna().sum(),'previsión',G.pv.notna().sum())
def dis(d,v,g,est,anc): # intercepto + pendiente por estadio, encogidos (ridge)
    A=[np.ones(len(d)),d[v],d[g]]; pen=[0,0,0]
    for s in est: m=(d.stadium_id==s).values; A+= [m*1.,m*(d[v]-anc)]; pen+=[25.,600.]
    return np.column_stack(A).astype(float),np.array(pen)
G['w']=np.nan
for y in range(2009,2027):
    tr=G[(G.season<y)&G.wind.notna()&G.ev.notna()]; te=G[G.season==y]; usa=te.pv.notna()&(y>=2022); est=sorted(tr.stadium_id.unique()); A,pen=dis(tr,'ev','eg',est,8); b=np.linalg.solve(A.T@A+np.diag(pen+1e-6),A.T@tr.wind.values)
    # la previsión y ERA5 tienen escala distinta: se iguala la media con temporadas anteriores que tengan las dos
    q=G[(G.season<y)&G.pv.notna()&G.ev.notna()]; dv,dg=((q.ev-q.pv).mean(),(q.eg-q.pg).mean()) if len(q)>100 else (0,0)
    t=te.assign(v=np.where(usa,te.pv+dv,te.ev),g=np.where(usa,te.pg+dg,te.eg)); t=t[t.v.notna()]; G.loc[t.index,'w']=dis(t,'v','g',est,8)[0]@b
G['bruto']=np.where((G.season>=2022)&G.pv.notna(),G.pv,G.ev); G['fase']=np.where(G.season<2009,'-',np.where(G.season<=2015,'E',np.where(G.season<=2020,'L','C')))
def r(d): 
    n=len(d); 
    return f'{100*d.x.mean():+.1f}% (n {n}, acierta {(d.x>0).mean():.1%}, z {d.x.mean()/(d.x.std()/n**.5):.2f})' if n>4 else f'n {n}'
fs=[('E','ENTRENO'),('L','ELEGIR'),('C','CIEGO')]; M=G[G.wind.notna()]
for f,n in fs: d=M[(M.fase==f)&M.w.notna()&M.bruto.notna()]; print(n,'error frente al medido: bruto',round((d.bruto-d.wind).abs().mean(),2),'corregido',round((d.w-d.wind).abs().mean(),2),'| correlación',round(d.bruto.corr(d.wind),3),round(d.w.corr(d.wind),3),'| medido ≥10 entre los elegidos: bruto',round((d[d.bruto>=10].wind>=10).mean(),2),len(d[d.bruto>=10]),'corregido',round((d[d.w>=10].wind>=10).mean(),2),len(d[d.w>=10]))
fila=lambda et,m:print(f'{et:34s}',' | '.join(n+' '+r(G[(G.fase==f)&m]) for f,n in fs))
fila('REGLA VIGENTE (bruto ≥10)',G.bruto>=10); fila('medido ≥10 (ideal)',G.wind>=10)
for t in(9,10,11): fila(f'corregido ≥{t}',G.w>=t)
fila('los dos ≥10',(G.w>=10)&(G.bruto>=10)); fila('solo bruto ≥10',(G.w<10)&(G.bruto>=10)); fila('solo corregido ≥10',(G.w>=10)&(G.bruto<10)); fila('ninguno',(G.w<10)&(G.bruto<10))
print('ciego por temporada, vigente / corregido ≥10'); 
for y in range(2021,2027): d=G[G.season==y]; print('  ',y,r(d[d.bruto>=10]),'/',r(d[d.w>=10]))
rng=np.random.default_rng(1); n=44; W=rng.random((40000,n))
print('SALDO: temporada de',n,'apuestas a 1,87 con 57 % de aciertos')
for p in(.57,.535):
  for B in(360,1000,2000,5000):
    o=[]
    for st in(20,25,50,100):
        s=np.full(40000,float(B)); vivo=np.ones(40000,bool); mn=s.copy()
        for k in range(n): vivo&=s>=st; s=np.where(vivo,s+np.where(W[:,k]<p,.87*st,-st),s); mn=np.minimum(mn,s)
        o.append(f'{st} €: sin saldo {1-(vivo&(s>=st)).mean():.0%}, a la mitad en algún momento {(mn<B/2).mean():.0%}, media {s.mean()-B:+.0f} €')
    print(f'  acierto {p:.1%}, saldo {B}:',' · '.join(o))
