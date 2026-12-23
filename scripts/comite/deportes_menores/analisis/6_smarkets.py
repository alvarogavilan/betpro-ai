import json,gzip,collections,math,datetime as dt
import numpy as np,pandas as pd
R={}
for l in gzip.open('smkreg/resultados.jsonl.gz','rt'):
    x=json.loads(l);R[x['ev']]=x['res']
ev=json.load(open('smk_min.json')); rows=[]
for k,v in ev.items():
    if k not in R or v[0]['dep'] in('boxing_match','mma_match'): continue
    v=[x for x in v if x['faltan']>=0]
    if not v: continue
    u=min(v,key=lambda x:x['faltan'])
    for m in u['merc']:
        cs=m['c']; pri=[c['back'] for c in cs]
        ok=all(b and b>1.01 for b in pri); ov=sum(1/b for b in pri)-1 if ok else None
        for c in cs:
            r=R[k].get(c['id'])
            if r not in('winner','loser'): continue
            rows.append(dict(ev=k,dep=u['dep'],comp='/'.join(u['comp'].split('/')[2:4]),ini=u['inicio'],faltan=u['faltan'],mk=m['n'],ms=m['s'],c=c['n'],cs=c['s'],b=c['back'],vb=c['vb'],l=c['lay'],w=int(r=='winner'),ov=ov,nc=len(cs)))
d=pd.DataFrame(rows); d.to_pickle('smk.pkl')
print(d.groupby(['dep','mk']).agg(ev=('ev','nunique'),b=('b','count'),bm=('b','median'),l=('l','count'),ov=('ov','median'),w=('w','mean')).query('ev>=15').to_string())
d=d[(d.b>1.01)&(d.ov<np.where(d.dep=='handball_match',.25,.15))].copy(); d=d.sort_values('ini'); 
def est(x,col='ret'):
    s=x.groupby('ev')[col].agg(['sum','size']); 
    if len(s)<3: return (len(s),np.nan,np.nan)
    m=s['sum'].sum()/s['size'].sum(); r=s['sum']-m*s['size']; se=math.sqrt((r**2).sum())/s['size'].sum(); return (len(s),round(m,3),round(m/se,2) if se else np.nan)
d['ret']=np.where(d.w==1,(d.b-1)*.98,-1)
fe={}
for dep,x in d.groupby('dep'):
    e=x.drop_duplicates('ev').sort_values('ini').ev.tolist(); n=len(e)
    for i,z in enumerate(e): fe[z]='T' if i<n/2 else 'E' if i<n*.75 else 'C'
d['f']=d.ev.map(fe)
out=[]
def add(n,x): out.append([n]+[z for f in 'TEC' for z in est(x[x.f==f])]+list(est(x)))
for dep,x in d.groupby('dep'):
    g=x[x.ms.isin(['winner','winner-including-super-over','full-time-result'])|x.mk.str.contains('^Winner|^Match winner|Full-time result',regex=True)]
    g=g[g.mk==g.mk.value_counts().index[0]] 
    fav=g[g.cs!='draw'].groupby('ev').b.transform('min')
    g=g.assign(fav=fav)
    for n,k in(('local',g.cs=='home'),('visitante',g.cs=='away'),('empate',g.cs=='draw'),('favorito',(g.b==g.fav)&(g.cs!='draw')),('no favorito',(g.b>g.fav)&(g.cs!='draw')),('local no fav',(g.b>g.fav)&(g.cs=='home')),('visitante fav',(g.b==g.fav)&(g.cs=='away'))): add(f'{dep} {n}',g[k])
    for a,b in((1,1.2),(1.2,1.5),(1.5,2),(2,3),(3,5),(5,10),(10,30),(30,1000)): add(f'{dep} ganador [{a},{b})',g[(g.b>=a)&(g.b<b)])
    t=x[x.mk.str.contains('ver/under|ver / under|Total',regex=True)]
    if len(t):
        t=t[t.b.between(1.7,2.3)]
        add(f'{dep} total Mas',t[t.cs.str.contains('over')]); add(f'{dep} total Menos',t[t.cs.str.contains('under')])
o=pd.DataFrame(out,columns=['regla','nT','roiT','zT','nE','roiE','zE','nC','roiC','zC','n','roi','z']); o.to_pickle('T_smk.pkl'); print(o[o.n>=15].to_string(index=False))
