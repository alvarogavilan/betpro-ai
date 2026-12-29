"""Bloque 2 del protocolo: córners y lluvia prevista. Uso: corners.py <dir datos>"""
import sys,warnings,gzip,json,re; warnings.filterwarnings('ignore'); sys.path.insert(0,__file__.rsplit('/',1)[0]); from base import *
from scipy.stats import nbinom
D=sys.argv[1]; T=pd.read_pickle(D+'/T.pkl'); T=T[(T.tipo=='europa')&~T.techo].sort_values('ini').reset_index(drop=True); T['c']=T.HC+T.AC
L=pd.concat([pd.DataFrame(dict(i=T.index,eq=T.pais+T[a],f=T[x],k=T[y])) for a,x,y in(('local','HC','AC'),('visit','AC','HC'))]).sort_values('i',kind='stable')
L['m']=L.groupby('eq').apply(lambda d:(d.f+d.k).shift(1).rolling(20,min_periods=8).mean()).reset_index(level=0,drop=True) if False else L.assign(s=L.f+L.k).groupby('eq').s.transform(lambda v:v.shift(1).rolling(20,min_periods=8).mean())
T['mm']=L.groupby('i').m.mean(); T.loc[L[L.m.isna()].i.unique(),'mm']=np.nan
T['lig']=T.groupby('div').c.transform(lambda v:v.shift(1).rolling(300,min_periods=100).mean())
M=T[T.mm.notna()&T.lig.notna()&T.l0.notna()&T.vA.notna()].copy(); X=np.c_[np.ones(len(M)),M.lig,M.mm-M.lig,M.l0,(M.ph-M.pa).abs(),M.ph-M.pa]; M['e']=np.nan; r=0
for f,de in(('E','E'),('L','E'),('C','EL')):
    k=(M.fase.isin(list(de))&M.c.notna()).values; w=np.linalg.lstsq(X[k],M.c.values[k],rcond=None)[0]; j=(M.fase==f).values; M.loc[j,'e']=X[j]@w; v=((M.c.values[k]-X[k]@w)**2).mean(); m=M.c[k].mean(); r=m*m/max(v-m,.1); M.loc[j,'r']=r
over=lambda e,r,l: nbinom.sf(np.floor(l),r,r/(r+e))
ls=np.arange(7.5,14); P=np.c_[[over(M.e.values,M.r.values,l) for l in ls]].T; b=np.abs(P-.5).argmin(1); M['li']=ls[b]; M['p']=P[np.arange(len(M)),b]
C=cond(M,'A'); C={'seco (<0,1 mm)':M.rA<.1,**{k:C[k] for k in('lluvia≥2','lluvia≥5','temporal','viento≥35')}}
def fila(n,q):
    q=q[q.c.notna()&q.e.notna()]
    if len(q)<30: return
    y=(q.c>q.li)*1.; _,d,z=zd(q.c-q.e,q.fecha); _,a,za=zd(y-q.p,q.fecha); print(f'{n:34s} n {len(q):6d} córners {q.c.mean():.2f} frente a {q.e.mean():.2f} ({100*d/q.e.mean():+.1f} %, z {z:+.1f}) · Más en la línea central {y.mean():.1%} frente a {q.p.mean():.1%} ({100*a:+.1f} pp, z {za:+.1f}) · cuota para empatar {1/y.mean():.2f}')
for n,m in C.items():
    fila(n,M[m.values]); 
    for f,fn in(('E','ENTRENO'),('L','ELEGIR'),('C','CIEGO')): fila('   '+fn,M[m.values&(M.fase==f).values])
print('\nPor liga, lluvia ≥2'); [fila('  '+d,M[(C['lluvia≥2']&(M['div']==d)).values]) for d in sorted(M['div'].unique())]
# ---- Kalshi
R=[]
for s,dv in(('KXEPLCORNERS','E0'),('KXLALIGACORNERS','SP1')):
    g=M[(M['div']==dv)&(M.fecha>='2026-04-01')]; ev={}
    for l in gzip.open(f'{D}/k/{s}.gz','rt'): x=json.loads(l); ev.setdefault(x['k'].split('-')[1],[]).append(x)
    q=lambda s:re.sub('[^A-Z]','',s.upper())
    def sub(c,n):
        it=iter(n); return all(ch in it for ch in c)
    AL={'RBB':'Betis','MCF':'Malaga','RCC':'Celta','ALA':'Alaves','ELC':'Elche','OSA':'Osasuna','GET':'Getafe','MCI':'Man City','MUN':'Man United','NFO':"Nott'm Forest",'WOL':'Wolves','RMA':'Real Madrid','ATM':'Ath Madrid','ATH':'Ath Bilbao','RSO':'Sociedad','RVC':'Vallecano','ESP':'Espanol','LEE':'Leeds','CFC':'Chelsea','CHE':'Chelsea','BAR':'Barcelona','RAC':'Santander','DEP':'La Coruna','VCF':'Valencia','VIL':'Villarreal','CEL':'Celta','OVI':'Oviedo','BUR':'Burnley','COV':'Coventry','HUL':'Hull','IPS':'Ipswich','LFC':'Liverpool','LIV':'Liverpool','AVL':'Aston Villa','BRI':'Brighton','BHA':'Brighton'}
    ok=0; mal=[]
    for e,ms in ev.items():
        d=pd.to_datetime(e[:7],format='%y%b%d'); a,b=e[7:10],e[10:13]; t=lambda c,n:(AL.get(c)==n) if c in AL else sub(c,q(n)) and q(n)[0]==c[0]
        z=g[(g.fecha-d).abs()<=pd.Timedelta(days=1)]; z=z[[t(a,x) and t(b,y) for x,y in zip(z.local,z.visit)]]
        if len(z)!=1: mal.append(e); continue
        z=z.iloc[0]; ok+=1; lim=(z.ini-pd.Timedelta(minutes=30)).timestamp(); o=[]
        for x in ms:
            v=[c for c in x['m'] if c[0]<=lim]
            if v and v[-1][1] is not None and v[-1][2] is not None: o.append((x['L'],v[-1][1]/100,v[-1][2]/100,x['y']))
            y=float(x['y']) if str(x['y'])[:1].isdigit() else float(x['y']=='yes')
            if z.c==z.c and (z.c>=x['L'])!=(y>.5): mal.append(('LIQ',e,x['L'],z.c,y))
        o=[k for k in o if k[2]-k[1]<=.06]
        if not o: continue
        L_,bi,as_,_=min(o,key=lambda k:abs((k[1]+k[2])/2-.5)); R.append(dict(div=dv,fecha=z.fecha,r=z.rA,v=z.vA,c=z.c,e=z.e,L=L_,bid=bi,ask=as_,nivel=L_-.5+((bi+as_)/2-.5)*8,ini=z.ini))
    print('\n',s,'partidos',len(ev),'cruzados',ok,'fallos',[x for x in mal if x[0]!='LIQ'][:12],'sin cruzar',sum(x[0]!='LIQ' for x in mal),'liquidación distinta',[x for x in mal if x[0]=='LIQ'])
R=pd.DataFrame(R); R=R[R.c.notna()]; w=R.c>=R.L; com=lambda p:.07*p*(1-p); R['mas']=np.where(w,1-R.ask,-R.ask)-com(R.ask); R['mas']/=R.ask+com(R.ask); n=1-R.bid; R['menos']=(np.where(~w,1-n,-n)-com(n))/(n+com(n))
print('Kalshi con precio',len(R),'horquilla media',(R.ask-R.bid).mean().round(3))
for nm,m in(('seco',R.r<.1),('lluvia≥2',R.r>=2),('lluvia≥5',R.r>=5),('temporal',(R.r>=2)&(R.v>=25)),('todos',R.r>=0)):
    q=R[m]; print(f"  {nm:10s} n {len(q):4d} córners {q.c.mean():.2f} · nivel mercado {q.nivel.mean():.2f} · modelo sin tiempo {q.e.mean():.2f} · Más {q.mas.mean():+.1%} z {zd(q.mas,q.fecha)[2]:+.2f} · Menos {q.menos.mean():+.1%}")
A=np.c_[np.ones(len(R)),R.e,np.log1p(R.r)]; k,ss,*_=np.linalg.lstsq(A,R.nivel,rcond=None); se=np.sqrt(np.diag(np.linalg.inv(A.T@A))*ss[0]/(len(R)-3)); print('nivel del mercado ~ cte, esperado, log(1+lluvia):',k.round(3),'error',se.round(3)); R.drop(columns='ini').round(3).to_csv(__file__.rsplit('/',1)[0]+'/kalshi_corners.csv',index=False)
