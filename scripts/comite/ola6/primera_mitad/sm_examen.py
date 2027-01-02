import pickle,json,re,sys,numpy as np,pandas as pd,collections
from scipy.stats import poisson; from scipy.optimize import minimize_scalar
CI='--ciego' in sys.argv; T,RES=pickle.load(open('dat/SM.pkl','rb')); d=json.load(open('/tmp/claude-0/s/121186258727/scratchpad/fc/fc.json'))
A=collections.defaultdict(lambda:[0,0,0,0])
for p in d['partidos']:
    if p[1]>20261208 or p[4] is None or p[5] is None: continue
    a=A[p[0]]; a[0]+=1; a[1]+=p[4]+p[5]>0; a[2]+=p[4]+p[5]; a[3]+=(p[6]or 0)+(p[7]or 0)
t=[sum(a[i] for a in A.values()) for i in range(4)]; M=(t[1]/t[0],t[2]/t[0],t[2]/t[3]); INF={i:((a[1]+60*M[0])/(a[0]+60),(a[2]+60*M[1])/(a[0]+60),(a[2]+300*t[3]/t[0]*M[2])/(a[3]+300*t[3]/t[0])) for i,a in A.items()}; print('media',M)
SYN={'1':'first','2':'second'}; HAND={}
def tok(s): return set(w for w in re.sub('[^a-z0-9]+',' ',s.lower().replace('ü','u').replace('é','e')).split() if w not in('league','liga','the','de','a','division','first','pro'))
LG={i:(tok(l['pais'].replace('-',' ')),tok(l['nombre'])) for i,l in enumerate(d['ligas']) if i in A}
NAMES={'england-championship':'England Championship','england-league-1':'England League One','england-league-2':'England League Two','england-premier-league':'England Premier League','england-national-league':'England National League','england-national-league-south':'England National League South','england-national-league-north':'England National League North','italy-serie-a':'Italy Serie A','italy-serie-b':'Italy Serie B','spain-la-liga':'Spain La Liga','spain-la-liga-2':'Spain Segunda','germany-bundesliga':'Germany Bundesliga','germany-2-bundesliga':'Germany 2. Bundesliga','germany-3-liga':'Germany 3. Liga'}
full={i:f"{l['pais']} {l['nombre']}" for i,l in enumerate(d['ligas']) if i in A}
def mapa(c):
    if c in NAMES:
        for i,n in full.items():
            if n.lower()==NAMES[c].lower(): return i
    w=tok(c.replace('-',' ')); best=None
    for i,(p,n) in LG.items():
        if not p<=w: continue
        r=w-p; s=len(r&n)*2-len(r^n); mu=('women' in w)!=('women' in n)
        if mu: continue
        if best is None or s>best[0]: best=(s,i)
    return best[1] if best and (best[0]>=0 or sum(p<=w for p,_ in LG.values())==1 and not (w-LG[best[1]][0])&{'cup','2','ii','3','b'}) else None
GR=re.compile('^(england-(premier|championship|league-|fa-cup|efl|carabao)|spain-(la-liga|copa)|italy-(serie-[ab]$|coppa)|germany-(bundesliga$|2-bundesliga|dfb)|france-(ligue-[12]|cup|coupe)|uefa)')
R=[]; mp={}
for ev,v in T.items():
    if ev not in RES or 'h0.5o' not in v and 'h1.5o' not in v: continue
    rs=RES[ev]; c=v['comp']; mp.setdefault(c,mapa(c)); i=mp[c]; q=INF.get(i,M); o=[]
    for L in(1.5,2.5,3.5):
        z=v.get(f'f{L}o')
        if z and z[1] and z[2] and z[2]/z[1]<1.35: o.append((L,(1/z[1]+1/z[2])/2))
    la=minimize_scalar(lambda x:sum((poisson.sf(L,x)-p)**2 for L,p in o),bounds=(.4,8),method='bounded').x if o else np.nan
    for L in(.5,1.5,2.5):
        ids=[v.get(f'h{L}{s}') for s in 'ou']; w={s:(rs.get(z[0])=='winner') for s,z in zip('ou',ids) if z}
        if sum(w.values())!=1: continue   # sin resolver
        for s,z in zip('ou',ids):
            if z and z[1]:
                k=1+(z[1]-1)*.98; po=poisson.sf(L,la*q[2]) if la==la else np.nan; lay=z[2]
                R.append((ev,v['n'],c,i,v['ini'][:10],v['ini'],L,s,k,lay,w[s],po if s=='o' else 1-po,q[0],q[1],bool(GR.match(c))))
D=pd.DataFrame(R,columns='ev n comp i f ini L s k lay w q pct g1 gr'.split()); D=D[D.k.between(1.05,10)]; D['r']=D.w*D.k-1
e=D.drop_duplicates('ev').sort_values('ini').ini.values; c1,c2=e[len(e)//2],e[3*len(e)//4]; D['fa']=np.where(D.ini<c1,1,np.where(D.ini<c2,2,3)); print(len(e),'partidos; cortes',c1[:10],c2[:10],'emparejadas',sum(x is not None for x in mp.values()),'de',len(mp))
if '--mapa' in sys.argv: print({k:(full[x] if x is not None else None) for k,x in mp.items()})
def z(x):
    if len(x)<5: return 0,0,0,0
    h=(x.r-x.r.mean()).groupby(x.f).sum(); return len(x),100*x.r.mean(),x.r.sum()/np.sqrt((h**2).sum()),100*x.w.mean()
g3=D.drop_duplicates('ev').g1.quantile([1/3,2/3]).values; X=lambda L,s:D[(D.L==L)&(D.s==s)]; V={}
for L in(.5,1.5,2.5):
    for s in 'ou': x=X(L,s); V[f"V1-6 reparto {'Más' if s=='o' else 'Menos'} {L}"]=x[x.q-1/x.k>=.03]
V['V7 Más 0,5 ligas ≥74 %']=X(.5,'o')[lambda x:x.pct>=.74]; V['V8 Más 1,5 ligas goleadoras']=X(1.5,'o')[lambda x:x.g1>=g3[1]]
V['V9 Menos 0,5 ligas secas']=X(.5,'u')[lambda x:x.g1<=g3[0]]; V['V10 Menos 1,5 ligas secas']=X(1.5,'u')[lambda x:x.g1<=g3[0]]
for s in 'ou':
    for L in(.5,1.5): V[f"V11-14 menores {'Más' if s=='o' else 'Menos'} {L}"]=X(L,s)[lambda x:~x.gr]
for k,x in V.items():
    a,b,c=[z(x[x.fa==i]) for i in(1,2,3)]; ok=a[0]>=60 and b[0]>=30 and min(a[1],b[1])>0 and min(a[2],b[2])>=1
    f=lambda a:f'n{a[0]:4d} {a[1]:+6.1f}% z{a[2]:+.2f} ac{a[3]:.0f}'; print(k.ljust(32),'ENT',f(a),'| ELE',f(b),'|',('CIEGO '+f(c)) if CI and ok else f'ciego n{c[0]}','PASA' if ok else '')
y=D[(D.fa<3)&(D.L==.5)&(D.s=='o')&D.lay.notna()]; y=y.assign(p=(1/y.k+1/y.lay)/2); print('Más 0,5, precio medio vs real · grandes',y[y.gr][['p','w']].mean().round(3).tolist(),'menores',y[~y.gr][['p','w']].mean().round(3).tolist(),'ligas ≥74 %',y[y.pct>=.74][['p','w']].mean().round(3).tolist(),'cuota media',y[y.pct>=.74].k.mean().round(3))
