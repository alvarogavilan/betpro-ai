"""P6-P9 MLB: marcas de fin de temporada. Paso 1 con actas 2023-26; paso 2 con props ESPN BET/DraftKings 2024-26."""
import gzip,json,re,unicodedata,pickle,warnings; import pandas as pd,numpy as np; warnings.filterwarnings('ignore')
D='/home/user/ag_datos/ola2_inventor_deportes/eeuu/'
N=lambda s:re.sub(r'[^a-z]','',re.sub(r'\b(jr|sr|ii|iii|iv)\b','',unicodedata.normalize('NFKD',str(s).lower()).encode('ascii','ignore').decode().replace('.',' ')))
BA=['PA','AB','H','D','T','HR','R','RBI','BB','K','SB','TB']; b=[];p=[]
for y in range(2023,2027):
    for l in gzip.open(D+f'mlb_{y}.jsonl.gz','rt'):
        g=json.loads(l)
        if g['tipo']!='R': continue
        for s in('home','away'):
            for x in g[s]['bat']: b.append([y,g['pk'],g['t'],g['d'],g[s]['id'],x[0],x[1],int(x[2])%100==0]+x[4:16])
            for i,x in enumerate(g[s]['pit']): p.append([y,g['pk'],g['t'],g['d'],g[s]['id'],x[0],x[1]]+x[2:13])
b=pd.DataFrame(b,columns=['y','pk','t','d','eq','id','nom','tit']+BA).sort_values('t'); p=pd.DataFrame(p,columns=['y','pk','t','d','eq','id','nom','outs','h','r','er','bb','k','hr','bf','np','gs','w']).sort_values('t')
ge=b.drop_duplicates(['y','eq','pk'])[['y','eq','pk','t','d']].sort_values('t'); ge['rest']=ge.groupby(['y','eq']).cumcount(ascending=False)
b=b.merge(ge[['eq','pk','rest']],on=['eq','pk']); p=p.merge(ge[['eq','pk','rest']],on=['eq','pk'])
g=b.groupby(['y','id']); 
for c in('AB','H','HR','RBI','BB','PA'): b['c_'+c]=g[c].cumsum()-b[c]
b['ba']=b.c_H/b.c_AB
s=p[p.gs==1].copy(); q=s.groupby(['y','id']); s['n']=q.cumcount(); s['ult']=q.cumcount(ascending=False)
pg=p.groupby(['y','id']); p['ck']=pg.k.cumsum()-p.k; p['co']=pg.outs.cumsum()-p.outs; s=s.merge(p[['pk','id','ck','co']],on=['pk','id']); q=s.groupby(['y','id'])
s['mk']=(q.k.cumsum()-s.k)/s.n; s['mo']=(q.outs.cumsum()-s.outs)/s.n; s['mnp']=(q.np.cumsum()-s.np)/s.n
s=s[s.n>=10]; f=s[s.rest<=5]; last=f.groupby(['y','id']).t.transform('max')==f.t; f=f[last]  # última salida (la última semana)
def z(x): x=np.asarray(x,float); return f'n{len(x)} {x.mean():+.3f} z{x.mean()/(x.std(ddof=1)/np.sqrt(len(x))):+.1f}' if len(x)>2 else f'n{len(x)}'
fk=np.min([np.where(h-f.ck>0,h-f.ck,99) for h in(150,200,250)],axis=0); ko=(fk>=1)&(fk<=10)
print('P6 ponches − media, casos',z((f.k-f.mk)[ko]),'| resto última salida',z((f.k-f.mk)[~ko]),'| lanzamientos',z((f.np-f.mnp)[ko]),z((f.np-f.mnp)[~ko]),'| llega',np.mean(f.k[ko]>=fk[ko]))
fo=np.min([np.where(h*3-f.co>0,h*3-f.co,999) for h in(150,162,180,200)],axis=0); oo=(fo>=9)&(fo<=24)
print('P7 outs − media, casos',z((f.outs-f.mo)[oo]),'| resto',z((f.outs-f.mo)[~oo]),'| lanz.',z((f.np-f.mnp)[oo]),'| llega',np.mean(f.outs[oo]>=fo[oo]),'| llega justo',np.mean((f.outs-fo)[oo]==0))
F=f.assign(ko=ko,oo=oo)
u=b[(b.rest<=2)&(b.c_AB>=400)&b.tit]; mh=u.c_H/u.c_PA
A=u.ba.between(.2955,.29999); C=u.ba.between(.300,.3035); hr=u.c_HR.isin([19,29,39,49]); rb=u.c_RBI.isin([98,99,78,79]) 
for n,c in(('.296-.2999',A),('.300-.3035',C),('resto',~A&~C&u.ba.between(.26,.33))): x=u[c]; print('P8/9 media',n,'| hits/AP − media',z((x.H-x.c_H/x.c_PA*x.PA)),'| bases por bolas/AP − media',z(x.BB-x.c_BB/x.c_PA*x.PA),'| turnos',round(x.PA.mean(),2))
print('P8 HR a 1 del número',z((u.HR-u.c_HR/u.c_PA*u.PA)[hr]),'resto',z((u.HR-u.c_HR/u.c_PA*u.PA)[~hr]),'| RBI 98-99',z((u.RBI-u.c_RBI/u.c_PA*u.PA)[u.c_RBI.isin([98,99])]))
# ¿se sienta el de .300 en el último partido?
hoy=ge[ge.rest==0]; r=b[(b.rest>0)].groupby(['y','id']).agg(H=('H','sum'),AB=('AB','sum'),eq=('eq','last'),pk=('pk','last')); r=r[r.AB>=400]; r['ba']=r.H/r.AB; r=r.reset_index().merge(hoy[['y','eq','pk']].rename(columns={'pk':'ult'}),on=['y','eq']); jug=set(zip(b.pk[b.tit],b.id[b.tit])); r['juega']=[(a,c) in jug for a,c in zip(r.ult,r.id)]
for n,c in(('.296-.2999',r.ba.between(.2955,.29999)),('.300-.3035',r.ba.between(.3,.3035)),('.304-.33',r.ba.between(.3036,.33)),('.26-.295',r.ba.between(.26,.295))): print('  titular el último día',n,round(r.juega[c].mean(),2),'n',c.sum())
# cuota
d=pd.read_csv(D+'pares_mlb.csv.gz',low_memory=False,dtype={'e':str,'quien':str,'prov':str},usecols=['e','t','prov','tipo','quien','lo','oo','ou','lv','vo','vu']); d=d[d.tipo.isin(['Total Hits','Total Strikeouts','Total Outs Recorded','Total Home Runs Hit','Total RBIs'])]
R=pickle.load(open(D+'res_mlb.pkl','rb')); nm=pd.read_csv(D+'jug_mlb.csv.gz',dtype=str).drop_duplicates('quien').set_index('quien').nombre; d['y']=[R.get(k) for k in zip(d.e,d.quien,d.tipo)]; d['k']=d.quien.map(nm).map(N); d['t']=pd.to_datetime(d.t,utc=True)
for c in('lo','oo','ou','lv','vo','vu'): d[c]=pd.to_numeric(d[c].astype(str).str.replace('+','',regex=False),errors='coerce')
m=1/d.oo+1/d.ou; d=d[(m>1.01)&(m<1.2)&d.y.notna()]; d['eqq']=(d.oo-1.9).abs(); d=d.sort_values(['e','quien','tipo','eqq']).drop_duplicates(['e','quien','tipo'])
def cuota(q,tipo,lado='o'):
    q=q.assign(k=q.nom.map(N),dia=pd.to_datetime(q.t,utc=True)); x=d[d.tipo==tipo].merge(q[['k','dia']],on='k'); x=x[(x.t-x.dia).abs()<pd.Timedelta('5h')]; return z(np.where(x.y==x.lo,0,np.where((x.y>x.lo)==(lado=='o'),(x.oo if lado=='o' else x.ou)-1,-1)))
print('CUOTA P6 Más ponches',cuota(F[F.ko],'Total Strikeouts'),'| resto última salida',cuota(F[~F.ko],'Total Strikeouts')); print('CUOTA P7 Más outs',cuota(F[F.oo],'Total Outs Recorded'),'| resto',cuota(F[~F.oo],'Total Outs Recorded'))
print('CUOTA P8 .296-.2999 Más hits',cuota(u[A],'Total Hits'),'| .300-.3035 Menos hits',cuota(u[C],'Total Hits','u'),'| resto Más',cuota(u[~A&~C],'Total Hits')); print('CUOTA P8 HR',cuota(u[hr],'Total Home Runs Hit'),'RBI',cuota(u[u.c_RBI.isin([98,99])],'Total RBIs'))
