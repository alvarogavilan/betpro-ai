import sys,collections; import sig; from sig import *
if 'ciego' in sys.argv: sig.FASES.append('C')
l='nhl'; d=pd.read_pickle(f'mod_{l}.pkl'); R=pickle.load(open(f'res_{l}.pkl','rb')); ju=pd.read_csv(f'jug_{l}.csv.gz',dtype=str); p=pd.read_csv(f'part_{l}.csv',dtype=str); p=p[p.temp!='1'].sort_values('t')
ju['sa']=[R.get((e,q,'SAg')) for e,q in zip(ju.e,ju.quien)]; go=ju[ju.sa.notna()&(ju.sa>0)].sort_values('sa').groupby(['e','eq']).tail(1); por=dict(zip(zip(go.e,go['eq']),go.quien)); SA=dict(zip(zip(go.e,go['eq']),go.sa))
H=collections.defaultdict(list); C={}
for r in p.itertuples():
    t=pd.Timestamp(r.t).timestamp()
    for q,o in((r.h,r.a),(r.a,r.h)):
        v=H[q]; ult=v[-1] if v else None; g=por.get((r.e,q)); u=[x[1] for x in v[-20:]]; n1=max(set(u),key=u.count) if len(u)>=8 else None
        C[(r.e,q)]=dict(b2b=bool(ult and t-ult[0]<30*3600),sup=bool(n1 and g and g!=n1 and u.count(g)<=.35*len(u)),sc=np.mean([x[2] for x in v[-15:]]) if len(v)>=8 else np.nan,sf=np.mean([x[3] for x in v[-15:]]) if len(v)>=8 else np.nan,desc=(t-ult[0])/86400 if ult else 9)
    for q,o in((r.h,r.a),(r.a,r.h)): H[q].append((t,por.get((r.e,q)),SA.get((r.e,q),np.nan),SA.get((r.e,o),np.nan)))
D=dict(b2b=False,sup=False,sc=np.nan,sf=np.nan,desc=np.nan)
for k in D: d['p_'+k]=[C.get((e,q),D)[k] for e,q in zip(d.e,d.equipo)]; d['r_'+k]=[C.get((e,q),D)[k] for e,q in zip(d.e,d.riv)]
d['den']=d.hn=='COL'; d['casa']=d.equipo==d.h
print('suplente',d[d.p_sup].groupby('fase').e.nunique().to_dict())
d['mv']=np.where(d.lv==d.lo,(1/d.vo)/(1/d.vo+1/d.vu)-d.po,np.sign(d.lv-d.lo)*.06); d['jr']=d.groupby('tipo').po.rank(pct=True); d['jl']=d.groupby('tipo').lo.rank(pct=True)
qd=d[d.fase!='C']; Q=lambda c,p_,m:qd.loc[m.loc[qd.index],c].quantile(p_)
G={t:[t] for t in d.tipo.unique() if ((d.tipo==t)&(d.fase!='C')).sum()>=300}; G['equipo/periodo']=[t for t in d.tipo.unique() if 'Period Total' in t or 'Team Total' in t]
FA=[('a ciegas',lambda m:m),('propio b2b',lambda m:m&d.p_b2b),('rival b2b',lambda m:m&d.r_b2b),('portero suplente propio',lambda m:m&d.p_sup),('portero suplente rival',lambda m:m&d.r_sup),('Denver',lambda m:m&d.den),('casa',lambda m:m&d.casa),('fuera',lambda m:m&~d.casa),
('rival concede tiros',lambda m:m&(d.r_sc>=Q('r_sc',.85,m))),('rival concede pocos',lambda m:m&(d.r_sc<=Q('r_sc',.15,m))),('rival tira mucho',lambda m:m&(d.r_sf>=Q('r_sf',.85,m))),('rival tira poco',lambda m:m&(d.r_sf<=Q('r_sf',.15,m))),('rival tira mucho y propio concede',lambda m:m&(d.r_sf>=Q('r_sf',.7,m))&(d.p_sc>=Q('p_sc',.7,m))),
('estrella linea top10%',lambda m:m&(d.jl>=.9)),('prob top10%',lambda m:m&(d.jr>=.9)),('prob baja10%',lambda m:m&(d.jr<=.1)),('racha5>=80%',lambda m:m&(d.n>=5)&(d.h5>=.8)),('racha5<=20%',lambda m:m&(d.n>=5)&(d.h5<=.2)),('racha10 alta',lambda m:m&(d.n>=10)&(d.h10-d.h40>=.25)),('racha10 baja',lambda m:m&(d.n>=10)&(d.h10-d.h40<=-.25)),
('historial >> precio',lambda m:m&(d.n>=25)&(d.h40-d.po>=.12)),('historial << precio',lambda m:m&(d.n>=25)&(d.h40-d.po<=-.12)),('rival concede (tipo)',lambda m:m&(d.conc>=Q('conc',.85,m))),('rival no concede (tipo)',lambda m:m&(d.conc<=Q('conc',.15,m))),('descanso>=4',lambda m:m&(d.p_desc>=4)&(d.p_desc<30))]
for n,ts in G.items():
    m=d.tipo.isin(ts)
    for a,fn in FA:
        mk=fn(m)
        for s in 'ou':
            for pr in('ap','ult'): ev(d,f'{n}: {a}',mk,s,pr)
    for u in(.03,.05):
        for s in 'ou': ev(d,f'{n}: sube {u}',m&(d.mv>=u),s,'ult'); ev(d,f'{n}: baja {u}',m&(d.mv<=-u),s,'ult')
f,pa=informe(minE=200,minL=80,top=20); print('--- PASAN'); print(pa.round(3).to_string()); f.to_csv(f'sig_{l}.csv',index=False)
